use oxc_allocator::Allocator;
use oxc_ast::ast::{
    BindingPattern, Declaration, Expression, ImportDeclarationSpecifier, ObjectExpression,
    ObjectProperty, ObjectPropertyKind, Program, PropertyKey, Statement, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};

use crate::{ServerFunctionLoweringError, Syntax, module_semantic, parse_module, resolved_symbol};

/// Removes a statically proven file route's server options from browser source.
///
/// Returns browser source and a guard source with only the recognized key masked.
///
/// # Errors
///
/// Rejects invalid syntax and route forms outside the supported static subset.
pub fn lower_route_handler(
    source: &str,
    syntax: Syntax,
) -> Result<(String, String), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if scoping.root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    let options = route_options(&program, &semantic)?;
    let (index, server) = server_property(options)?;
    let span = server.span;
    let api_only = options.properties.len() == 1
        && program.body.iter().all(|statement| match statement {
            Statement::ImportDeclaration(_) => true,
            Statement::ExportDeclaration(export) => {
                export.span.start <= options.span.start && export.span.end >= options.span.end
            }
            _ => false,
        });
    let mut edits = private_imports(&program, &semantic, span, api_only)?;
    let remove = if let Some(next) = options.properties.get(index + 1) {
        (span.start, next.span().start)
    } else if index > 0 {
        (options.properties[index - 1].span().end, span.end)
    } else {
        (span.start, options.span.end - 1)
    };
    edits.push(remove);
    edits.sort_unstable_by_key(|edit| edit.0);
    let mut browser = source.to_owned();
    for (start, end) in edits.into_iter().rev() {
        browser.replace_range(start as usize..end as usize, "");
    }
    let key = server.key.span();
    let mut guard = source.to_owned();
    guard.replace_range(
        key.start as usize..key.end as usize,
        "__forge_route_handler__",
    );
    Ok((browser, guard))
}

fn route_options<'node, 'arena>(
    program: &'node Program<'arena>,
    semantic: &Semantic<'arena>,
) -> Result<&'node ObjectExpression<'arena>, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let scoping = semantic.scoping();
    let mut factories = Vec::new();
    for statement in &program.body {
        if let Statement::ImportDeclaration(import) = statement
            && import.source.value == "@tanstack/react-router"
            && !import.import_kind.is_type()
        {
            for specifier in import.specifiers.iter().flatten() {
                if let ImportDeclarationSpecifier::ImportSpecifier(named) = specifier
                    && named.imported.name() == "createFileRoute"
                    && !named.import_kind.is_type()
                    && let Some(symbol) = named.local.symbol_id.get()
                {
                    factories.push(symbol);
                }
            }
        }
    }
    let [factory] = factories.as_slice() else {
        return Err(UnsupportedModule);
    };
    let mut route = None;
    for statement in &program.body {
        let Statement::ExportDeclaration(export) = statement else {
            continue;
        };
        let Declaration::VariableDeclaration(declaration) = &export.declaration else {
            continue;
        };
        if declaration.kind != VariableDeclarationKind::Const || declaration.declarations.len() != 1
        {
            continue;
        }
        let declarator = &declaration.declarations[0];
        let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
            continue;
        };
        if binding.name != "Route" {
            continue;
        }
        let Some(Expression::CallExpression(options_call)) = &declarator.init else {
            return Err(UnsupportedModule);
        };
        let Expression::CallExpression(path_call) = &options_call.callee else {
            return Err(UnsupportedModule);
        };
        let Expression::Identifier(reference) = &path_call.callee else {
            return Err(UnsupportedModule);
        };
        if resolved_symbol(scoping, reference) != Some(*factory)
            || options_call.optional
            || path_call.optional
            || options_call.type_arguments.is_some()
            || path_call.type_arguments.is_some()
            || !matches!(path_call.arguments.as_slice(), [argument] if matches!(argument.as_expression(), Some(Expression::StringLiteral(_))))
        {
            return Err(UnsupportedModule);
        }
        let [argument] = options_call.arguments.as_slice() else {
            return Err(UnsupportedModule);
        };
        let Some(Expression::ObjectExpression(options)) = argument.as_expression() else {
            return Err(UnsupportedModule);
        };
        if route.replace(options.as_ref()).is_some() {
            return Err(UnsupportedModule);
        }
    }
    route.ok_or(UnsupportedModule)
}

fn server_property<'node, 'arena>(
    options: &'node ObjectExpression<'arena>,
) -> Result<(usize, &'node ObjectProperty<'arena>), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let mut server = None;
    for (index, item) in options.properties.iter().enumerate() {
        let ObjectPropertyKind::ObjectProperty(property) = item else {
            return Err(UnsupportedModule);
        };
        if property.shorthand {
            return Err(UnsupportedModule);
        }
        let name = match &property.key {
            PropertyKey::StaticIdentifier(key) => key.name.as_str(),
            PropertyKey::StaticStringLiteral(key) => key.value.as_str().ok_or(UnsupportedModule)?,
            _ => return Err(UnsupportedModule),
        };
        if name == "server" && server.replace((index, property)).is_some() {
            return Err(UnsupportedModule);
        }
    }
    let (index, server) = server.ok_or(UnsupportedModule)?;
    let Expression::ObjectExpression(server_options) = &server.value else {
        return Err(UnsupportedModule);
    };
    let [ObjectPropertyKind::ObjectProperty(handlers)] = server_options.properties.as_slice()
    else {
        return Err(UnsupportedModule);
    };
    if handlers.shorthand
        || !matches!(&handlers.key, PropertyKey::StaticIdentifier(key) if key.name == "handlers")
    {
        return Err(UnsupportedModule);
    }
    let Expression::ObjectExpression(methods) = &handlers.value else {
        return Err(UnsupportedModule);
    };
    if methods.properties.is_empty() {
        return Err(UnsupportedModule);
    }
    for method in &methods.properties {
        let ObjectPropertyKind::ObjectProperty(property) = method else {
            return Err(UnsupportedModule);
        };
        let name = match &property.key {
            PropertyKey::StaticIdentifier(key) => key.name.as_str(),
            PropertyKey::StaticStringLiteral(key) => key.value.as_str().ok_or(UnsupportedModule)?,
            _ => return Err(UnsupportedModule),
        };
        if property.shorthand
            || !matches!(
                name,
                "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS"
            )
            || !matches!(
                property.value,
                Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
            )
        {
            return Err(UnsupportedModule);
        }
    }
    Ok((index, server))
}

fn private_imports(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    span: Span,
    api_only: bool,
) -> Result<Vec<(u32, u32)>, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let scoping = semantic.scoping();
    let mut edits = Vec::new();
    let mut import_symbols = Vec::new();
    for statement in &program.body {
        let Statement::ImportDeclaration(import) = statement else {
            continue;
        };
        let Some(specifiers) = import.specifiers.as_ref() else {
            if api_only {
                edits.push((import.span.start, import.span.end));
            }
            continue;
        };
        if specifiers.is_empty() {
            if api_only {
                edits.push((import.span.start, import.span.end));
            }
            continue;
        }
        if import.import_kind.is_type()
            || (!api_only && (import.with_clause.is_some() || import.phase.is_some()))
        {
            continue;
        }
        let mut exclusive_count = 0;
        for specifier in specifiers {
            let local = match specifier {
                ImportDeclarationSpecifier::ImportSpecifier(named)
                    if !named.import_kind.is_type() =>
                {
                    &named.local
                }
                ImportDeclarationSpecifier::ImportDefaultSpecifier(default) => &default.local,
                ImportDeclarationSpecifier::ImportNamespaceSpecifier(namespace) => &namespace.local,
                ImportDeclarationSpecifier::ImportSpecifier(_) => {
                    return Err(UnsupportedModule);
                }
            };
            let Some(symbol) = local.symbol_id.get() else {
                return Err(UnsupportedModule);
            };
            import_symbols.push(symbol);
            let references: Vec<_> = scoping.get_resolved_references(symbol).collect();
            if (api_only || !references.is_empty())
                && references.iter().all(|reference| {
                    let reference_span = semantic.nodes().get_node(reference.node_id()).span();
                    reference_span.start >= span.start && reference_span.end <= span.end
                })
            {
                exclusive_count += 1;
            }
        }
        if exclusive_count == specifiers.len() {
            edits.push((import.span.start, import.span.end));
        } else if exclusive_count > 0 {
            return Err(UnsupportedModule);
        }
    }
    for symbol in scoping.symbol_ids() {
        if scoping.symbol_scope_id(symbol) != scoping.root_scope_id()
            || import_symbols.contains(&symbol)
        {
            continue;
        }
        let references: Vec<_> = scoping.get_resolved_references(symbol).collect();
        if !references.is_empty()
            && references.iter().all(|reference| {
                let reference_span = semantic.nodes().get_node(reference.node_id()).span();
                reference_span.start >= span.start && reference_span.end <= span.end
            })
        {
            return Err(UnsupportedModule);
        }
    }
    Ok(edits)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prunes_api_only_imports_and_trailing_comma() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import './private';
            import {} from './empty';
            import { secret } from './secret';
            import data from './private.json' with { type: 'json' };
            export const Route = createFileRoute('/api')({
                server: { handlers: { GET: () => new Response(secret + data) } },
            });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        assert!(!browser.contains("./private"));
        assert!(!browser.contains("./empty"));
        assert!(!browser.contains("./secret"));
        assert!(!browser.contains("./private.json"));
        assert!(browser.contains("createFileRoute('/api')({\n                });"));
        assert!(guard.contains("__forge_route_handler__"));
        let allocator = Allocator::default();
        assert!(parse_module(&allocator, &browser, Syntax::Ts).is_ok());
    }

    #[test]
    fn retains_page_side_effect_imports() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import './page-side-effect';
            export const Route = createFileRoute('/')({
                server: { handlers: { GET: () => new Response() } },
                component: () => null,
            });";
        let (browser, _) = lower_route_handler(source, Syntax::Ts).unwrap();
        assert!(browser.contains("./page-side-effect"));
    }

    #[test]
    fn rejects_mixed_imports_and_private_module_captures() {
        for source in [
            r"import { createFileRoute } from '@tanstack/react-router';
               import { secret, visible } from './values';
                    export const Route = createFileRoute('/')({ server: { handlers: { GET: () => new Response(secret) } }, component: visible });",
            r"import { createFileRoute } from '@tanstack/react-router';
               const secret = 'private';
               export const Route = createFileRoute('/')({ server: { handlers: { GET: () => new Response(secret) } } });",
        ] {
            assert!(lower_route_handler(source, Syntax::Ts).is_err());
        }
    }

    #[test]
    fn rejects_unproven_route_shapes() {
        for options in [
            "{ ...other, server: { handlers: { GET: () => new Response() } } }",
            "{ ['server']: { handlers: { GET: () => new Response() } } }",
            "{ server: { handlers: { GET: handler } } }",
            "{ server: { handlers: { GET: () => new Response() }, middleware: [] } }",
        ] {
            let source = format!(
                "import {{ createFileRoute }} from '@tanstack/react-router'; export const Route = createFileRoute('/')({options});"
            );
            assert!(
                lower_route_handler(&source, Syntax::Ts).is_err(),
                "{options}"
            );
        }
    }
}
