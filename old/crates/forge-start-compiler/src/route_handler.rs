use std::collections::{HashMap, HashSet};

use oxc_allocator::Allocator;
use oxc_ast::ast::{
    ArrayExpressionElement, ArrowFunctionBody, BindingPattern, Declaration, Expression,
    FormalParameters, FunctionBody, ImportDeclarationSpecifier, ObjectExpression, ObjectMethodKind,
    ObjectProperty, ObjectPropertyKind, Program, PropertyKey, Statement, VariableDeclarationKind,
};
use oxc_semantic::{Semantic, SymbolId};
use oxc_span::{GetSpan, Span};

use crate::{
    Framework, ServerFunctionLoweringError, Syntax, module_semantic, parse_module, resolved_symbol,
};
use ServerFunctionLoweringError::UnsupportedModule;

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
    lower_route_handler_for_framework(source, syntax, Framework::React)
}

/// Like [`lower_route_handler`], but matches the selected Router package.
///
/// # Errors
///
/// Rejects invalid syntax and route forms outside the supported static subset.
pub fn lower_route_handler_for_framework(
    source: &str,
    syntax: Syntax,
    framework: Framework,
) -> Result<(String, String), ServerFunctionLoweringError> {
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if scoping.root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    let (argument, route_export) = route_options(&program, &semantic, framework.router_module())?;
    let bindings = Bindings::new(&program, &semantic);
    let mut options_aliases = Vec::new();
    let Expression::ObjectExpression(options) = bindings.resolve(argument, |symbol, span| {
        if scoping.get_resolved_references(symbol).count() != 1 {
            return Err(UnsupportedModule);
        }
        options_aliases.push(span);
        Ok(())
    })?
    else {
        return Err(UnsupportedModule);
    };
    let mut validation = RouteValidation::new(&bindings);
    let (index, server) = validation.server_property(options)?;
    let span = server.span;
    let mut removed = vec![span];
    removed.extend(validation.private.values().copied());
    bindings.remove_runtime_dependencies(&validation.opaque, &mut removed);
    if validation
        .private
        .keys()
        .any(|symbol| !bindings.references_within(*symbol, &removed))
    {
        return Err(UnsupportedModule);
    }
    let mut keys: Vec<_> = validation.keys.into_iter().collect();
    keys.sort_unstable_by_key(|(_, span)| std::cmp::Reverse(span.start));
    for (symbol, span) in keys {
        if !removed.contains(&span) && bindings.references_within(symbol, &removed) {
            removed.push(span);
        }
    }
    let api_only = options.properties.len() == 1
        && program.body.iter().all(|statement| {
            let span = statement.span();
            matches!(statement, Statement::ImportDeclaration(_))
                || span == route_export
                || options_aliases.contains(&span)
                || removed.contains(&span)
        });
    let mut edits = private_imports(&program, &bindings, &removed, api_only)?;
    edits.extend(removed.iter().skip(1).map(|span| (span.start, span.end)));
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
        let replacement = if (start, end) == remove { "" } else { ";" };
        browser.replace_range(start as usize..end as usize, replacement);
    }
    let key = server.key.span();
    let mut guard = source.to_owned();
    let replacement = if server.key.as_expression().is_some() {
        "'__forge_route_handler__'"
    } else if server.shorthand {
        "__forge_route_handler__: server"
    } else {
        "__forge_route_handler__"
    };
    guard.replace_range(key.start as usize..key.end as usize, replacement);
    Ok((browser, guard))
}

fn route_options<'node, 'arena>(
    program: &'node Program<'arena>,
    semantic: &Semantic<'arena>,
    router_module: &str,
) -> Result<(&'node Expression<'arena>, Span), ServerFunctionLoweringError> {
    let scoping = semantic.scoping();
    let mut factories = Vec::new();
    for statement in &program.body {
        if let Statement::ImportDeclaration(import) = statement
            && import.source.value == router_module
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
        let options = argument.as_expression().ok_or(UnsupportedModule)?;
        if route.replace((options, export.span)).is_some() {
            return Err(UnsupportedModule);
        }
    }
    route.ok_or(UnsupportedModule)
}

pub(super) struct Bindings<'node, 'arena> {
    semantic: &'node Semantic<'arena>,
    pub(super) constants: HashMap<SymbolId, (&'node Expression<'arena>, Span)>,
    functions: HashMap<SymbolId, Span>,
}

impl<'node, 'arena> Bindings<'node, 'arena> {
    pub(super) fn new(program: &'node Program<'arena>, semantic: &'node Semantic<'arena>) -> Self {
        let constants = program
            .body
            .iter()
            .filter_map(|statement| {
                let Statement::VariableDeclaration(declaration) = statement else {
                    return None;
                };
                let [declarator] = declaration.declarations.as_slice() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
                    return None;
                };
                if declaration.kind != VariableDeclarationKind::Const {
                    return None;
                }
                Some((
                    binding.symbol_id.get()?,
                    (declarator.init.as_ref()?, declaration.span),
                ))
            })
            .collect();
        let functions = program
            .body
            .iter()
            .filter_map(|statement| {
                let Statement::FunctionDeclaration(function) = statement else {
                    return None;
                };
                let symbol = function.id.as_ref()?.symbol_id.get()?;
                (function.body.is_some()
                    && semantic.scoping().symbol_redeclarations(symbol).is_empty())
                .then_some((symbol, function.span))
            })
            .collect();
        Self {
            semantic,
            constants,
            functions,
        }
    }

    fn resolve(
        &self,
        mut expression: &'node Expression<'arena>,
        mut visit: impl FnMut(SymbolId, Span) -> Result<(), ServerFunctionLoweringError>,
    ) -> Result<&'node Expression<'arena>, ServerFunctionLoweringError> {
        loop {
            expression = expression.get_inner_expression();
            let Expression::Identifier(reference) = expression else {
                return Ok(expression);
            };
            let Some(symbol) = resolved_symbol(self.semantic.scoping(), reference) else {
                return Ok(expression);
            };
            let Some(&(initializer, span)) = self.constants.get(&symbol) else {
                return Ok(expression);
            };
            if span.end > reference.span.start {
                return Err(UnsupportedModule);
            }
            visit(symbol, span)?;
            expression = initializer;
        }
    }

    pub(super) fn references_within(&self, symbol: SymbolId, removed: &[Span]) -> bool {
        self.reference_spans(symbol)
            .all(|reference| contains_span(removed, reference))
    }

    pub(super) fn reference_spans(&self, symbol: SymbolId) -> impl Iterator<Item = Span> + '_ {
        self.semantic
            .scoping()
            .get_resolved_references(symbol)
            .map(|reference| self.semantic.nodes().get_node(reference.node_id()).span())
    }

    pub(super) fn remove_runtime_dependencies(&self, opaque: &[Span], removed: &mut Vec<Span>) {
        if opaque.is_empty() {
            return;
        }
        let mut candidates: Vec<_> = self
            .constants
            .iter()
            .map(|(&symbol, &(_, span))| (symbol, span))
            .chain(self.functions.iter().map(|(&symbol, &span)| (symbol, span)))
            .filter(|&(_, span)| !removed.contains(&span))
            .collect();
        let mut reachable = Vec::new();
        let mut frontier = opaque.to_vec();
        while !frontier.is_empty() {
            let mut next = Vec::new();
            candidates.retain(|&(symbol, span)| {
                if self
                    .reference_spans(symbol)
                    .any(|reference| contains_span(&frontier, reference))
                {
                    reachable.push((symbol, span));
                    next.push(span);
                    false
                } else {
                    true
                }
            });
            frontier = next;
        }
        let required = removed.len();
        loop {
            removed.extend(reachable.iter().map(|&(_, span)| span));
            let count = reachable.len();
            reachable.retain(|&(symbol, _)| self.references_within(symbol, removed));
            if reachable.len() == count {
                break;
            }
            removed.truncate(required);
        }
    }
}

pub(super) fn contains_span(spans: &[Span], reference: Span) -> bool {
    spans
        .iter()
        .any(|span| reference.start >= span.start && reference.end <= span.end)
}

struct RouteValidation<'node, 'arena, 'bindings> {
    bindings: &'bindings Bindings<'node, 'arena>,
    private: HashMap<SymbolId, Span>,
    keys: HashMap<SymbolId, Span>,
    opaque: Vec<Span>,
}

impl<'node, 'arena> RouteValidation<'node, 'arena, '_> {
    fn new<'bindings>(
        bindings: &'bindings Bindings<'node, 'arena>,
    ) -> RouteValidation<'node, 'arena, 'bindings> {
        RouteValidation {
            bindings,
            private: HashMap::new(),
            keys: HashMap::new(),
            opaque: Vec::new(),
        }
    }

    fn resolve_private(
        &mut self,
        expression: &'node Expression<'arena>,
    ) -> Result<&'node Expression<'arena>, ServerFunctionLoweringError> {
        self.bindings.resolve(expression, |symbol, span| {
            self.private.insert(symbol, span);
            Ok(())
        })
    }

    fn key(
        &mut self,
        key: &'node PropertyKey<'arena>,
    ) -> Result<&'node str, ServerFunctionLoweringError> {
        match key {
            PropertyKey::StaticIdentifier(key) => Ok(key.name.as_str()),
            PropertyKey::StaticStringLiteral(key) => key.value.as_str().ok_or(UnsupportedModule),
            key => {
                let expression = key.as_expression().ok_or(UnsupportedModule)?;
                let Expression::StringLiteral(key) =
                    self.bindings.resolve(expression, |symbol, span| {
                        self.keys.insert(symbol, span);
                        Ok(())
                    })?
                else {
                    return Err(UnsupportedModule);
                };
                key.value.as_str().ok_or(UnsupportedModule)
            }
        }
    }

    fn server_property(
        &mut self,
        options: &'node ObjectExpression<'arena>,
    ) -> Result<(usize, &'node ObjectProperty<'arena>), ServerFunctionLoweringError> {
        let mut server = None;
        for (index, item) in options.properties.iter().enumerate() {
            let ObjectPropertyKind::ObjectProperty(property) = item else {
                return Err(UnsupportedModule);
            };
            match self.key(&property.key)? {
                "server" if server.is_none() => server = Some((index, property)),
                "server" | "__proto__" => return Err(UnsupportedModule),
                _ => {}
            }
        }
        let (index, server) = server.ok_or(UnsupportedModule)?;
        let Expression::ObjectExpression(server_options) = self.resolve_private(&server.value)?
        else {
            return Err(UnsupportedModule);
        };
        let mut names = HashSet::new();
        for item in &server_options.properties {
            let ObjectPropertyKind::ObjectProperty(property) = item else {
                return Err(UnsupportedModule);
            };
            let name = self.key(&property.key)?;
            if !names.insert(name) {
                return Err(UnsupportedModule);
            }
            match name {
                "handlers" => self.handlers(&property.value)?,
                "middleware" => self.middleware(&property.value)?,
                _ => return Err(UnsupportedModule),
            }
        }
        if names.is_empty() {
            return Err(UnsupportedModule);
        }
        Ok((index, server))
    }

    fn handlers(
        &mut self,
        expression: &'node Expression<'arena>,
    ) -> Result<(), ServerFunctionLoweringError> {
        let expression = self.resolve_private(expression)?;
        match expression {
            Expression::ObjectExpression(methods) => self.handler_methods(methods, false),
            Expression::ConditionalExpression(conditional) => {
                self.opaque.push(conditional.test.span());
                for branch in [&conditional.consequent, &conditional.alternate] {
                    self.handlers(branch)?;
                }
                Ok(())
            }
            Expression::ArrowFunctionExpression(callback) if !callback.r#async => {
                let result = match &callback.body {
                    ArrowFunctionBody::FunctionBody(body) => returned_expression(body),
                    body => body.as_expression(),
                };
                self.handler_factory(expression.span(), &callback.params, result)
            }
            Expression::FunctionExpression(callback)
                if !callback.r#async && !callback.generator =>
            {
                let result = callback.body.as_deref().and_then(returned_expression);
                self.handler_factory(expression.span(), &callback.params, result)
            }
            _ => self.runtime_expression(expression),
        }
    }

    fn handler_factory(
        &mut self,
        span: Span,
        params: &'node FormalParameters<'arena>,
        result: Option<&'node Expression<'arena>>,
    ) -> Result<(), ServerFunctionLoweringError> {
        self.opaque.push(span);
        if let Some(result) = result
            && let Some(methods) = self.created_handlers(params, result)?
        {
            return self.handler_methods(methods, true);
        }
        Ok(())
    }

    fn handler_methods(
        &mut self,
        methods: &'node ObjectExpression<'arena>,
        descriptors: bool,
    ) -> Result<(), ServerFunctionLoweringError> {
        if methods.properties.is_empty() {
            return Err(UnsupportedModule);
        }
        let mut names = HashSet::new();
        for item in &methods.properties {
            let key = match item {
                ObjectPropertyKind::SpreadProperty(property) => {
                    self.opaque.push(property.span);
                    continue;
                }
                ObjectPropertyKind::ObjectProperty(property) => {
                    let value = self.resolve_private(&property.value)?;
                    match value {
                        Expression::ObjectExpression(descriptor) if descriptors => {
                            self.handler_descriptor(descriptor)?;
                        }
                        _ => self.handler(value)?,
                    }
                    &property.key
                }
                ObjectPropertyKind::MethodProperty(property)
                    if property.kind == ObjectMethodKind::Method =>
                {
                    &property.key
                }
                ObjectPropertyKind::MethodProperty(_) => return Err(UnsupportedModule),
            };
            let name = match self.key(key) {
                Ok(name) => name,
                Err(error) => {
                    let Some(expression) = key.as_expression() else {
                        return Err(error);
                    };
                    self.opaque.push(expression.span());
                    continue;
                }
            };
            if !matches!(
                name,
                "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS" | "ANY"
            ) || !names.insert(name)
            {
                return Err(UnsupportedModule);
            }
        }
        Ok(())
    }

    fn created_handlers(
        &mut self,
        params: &'node FormalParameters<'arena>,
        result: &'node Expression<'arena>,
    ) -> Result<Option<&'node ObjectExpression<'arena>>, ServerFunctionLoweringError> {
        let Expression::CallExpression(call) = result.get_inner_expression() else {
            return Ok(None);
        };
        let Expression::Identifier(reference) = call.callee.get_inner_expression() else {
            return Ok(None);
        };
        let [parameter] = params.items.as_slice() else {
            return Ok(None);
        };
        let BindingPattern::ObjectPattern(pattern) = &parameter.pattern else {
            return Ok(None);
        };
        let Some(property) = pattern.properties.iter().find(|property| {
            matches!(&property.key, PropertyKey::StaticIdentifier(key) if key.name == "createHandlers")
        }) else {
            return Ok(None);
        };
        let BindingPattern::BindingIdentifier(factory) = &property.value else {
            return Ok(None);
        };
        if resolved_symbol(self.bindings.semantic.scoping(), reference) != factory.symbol_id.get() {
            return if reference.name == "createHandlers" {
                Err(UnsupportedModule)
            } else {
                Ok(None)
            };
        }
        if call.optional {
            return Ok(None);
        }
        let [argument] = call.arguments.as_slice() else {
            return Ok(None);
        };
        let Some(argument) = argument.as_expression() else {
            return Ok(None);
        };
        let argument = self.resolve_private(argument)?;
        Ok(match argument {
            Expression::ObjectExpression(methods) => Some(methods),
            _ => None,
        })
    }

    fn handler_descriptor(
        &mut self,
        descriptor: &'node ObjectExpression<'arena>,
    ) -> Result<(), ServerFunctionLoweringError> {
        let mut handler = false;
        let mut middleware = false;
        for item in &descriptor.properties {
            match item {
                ObjectPropertyKind::ObjectProperty(property) => match self.key(&property.key)? {
                    "handler" if !handler => {
                        let value = self.resolve_private(&property.value)?;
                        self.handler(value)?;
                        handler = true;
                    }
                    "middleware" if !middleware => {
                        self.middleware(&property.value)?;
                        middleware = true;
                    }
                    _ => return Err(UnsupportedModule),
                },
                ObjectPropertyKind::MethodProperty(property)
                    if property.kind == ObjectMethodKind::Method
                        && !handler
                        && self.key(&property.key)? == "handler" =>
                {
                    handler = true;
                }
                _ => return Err(UnsupportedModule),
            }
        }
        if !handler {
            return Err(UnsupportedModule);
        }
        Ok(())
    }

    fn handler(&mut self, expression: &Expression<'_>) -> Result<(), ServerFunctionLoweringError> {
        match expression {
            Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_) => Ok(()),
            Expression::Identifier(reference) => {
                let symbol = resolved_symbol(self.bindings.semantic.scoping(), reference)
                    .ok_or(UnsupportedModule)?;
                if let Some(span) = self.bindings.functions.get(&symbol) {
                    self.private.insert(symbol, *span);
                    Ok(())
                } else {
                    self.runtime_expression(expression)
                }
            }
            _ => self.runtime_expression(expression),
        }
    }

    fn runtime_expression(
        &mut self,
        expression: &Expression<'_>,
    ) -> Result<(), ServerFunctionLoweringError> {
        match expression {
            Expression::Identifier(reference)
                if resolved_symbol(self.bindings.semantic.scoping(), reference).is_some() => {}
            Expression::AssignmentExpression(_)
            | Expression::AwaitExpression(_)
            | Expression::CallExpression(_)
            | Expression::ChainExpression(_)
            | Expression::ComputedMemberExpression(_)
            | Expression::ConditionalExpression(_)
            | Expression::LogicalExpression(_)
            | Expression::NewExpression(_)
            | Expression::SequenceExpression(_)
            | Expression::StaticMemberExpression(_)
            | Expression::TaggedTemplateExpression(_) => {}
            _ => return Err(UnsupportedModule),
        }
        self.opaque.push(expression.span());
        Ok(())
    }

    fn middleware(
        &mut self,
        expression: &'node Expression<'arena>,
    ) -> Result<(), ServerFunctionLoweringError> {
        let expression = self.resolve_private(expression)?;
        match expression {
            Expression::ArrayExpression(array) => {
                for element in &array.elements {
                    if let ArrayExpressionElement::SpreadElement(spread) = element {
                        self.middleware(&spread.argument)?;
                    } else {
                        let value = element.as_expression().ok_or(UnsupportedModule)?;
                        self.runtime_expression(value.get_inner_expression())?;
                    }
                }
                Ok(())
            }
            Expression::ConditionalExpression(conditional) => {
                self.opaque.push(conditional.test.span());
                self.middleware(&conditional.consequent)?;
                self.middleware(&conditional.alternate)
            }
            _ => self.runtime_expression(expression),
        }
    }
}

fn returned_expression<'node, 'arena>(
    body: &'node FunctionBody<'arena>,
) -> Option<&'node Expression<'arena>> {
    match body.statements.as_slice() {
        [Statement::ReturnStatement(statement)] if body.directives.is_empty() => {
            statement.argument.as_ref()
        }
        _ => None,
    }
}

fn private_imports(
    program: &Program<'_>,
    bindings: &Bindings<'_, '_>,
    removed: &[Span],
    api_only: bool,
) -> Result<Vec<(u32, u32)>, ServerFunctionLoweringError> {
    let scoping = bindings.semantic.scoping();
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
        if import.import_kind.is_type() {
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
            if (api_only || scoping.get_resolved_references(symbol).next().is_some())
                && bindings.references_within(symbol, removed)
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
            || bindings
                .constants
                .get(&symbol)
                .is_some_and(|(_, span)| removed.contains(span))
            || bindings
                .functions
                .get(&symbol)
                .is_some_and(|span| removed.contains(span))
        {
            continue;
        }
        if scoping.get_resolved_references(symbol).next().is_some()
            && bindings.references_within(symbol, removed)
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
    fn strips_binding_resolved_route_options_and_handlers() {
        let source = r"import { createFileRoute as route } from '@tanstack/react-router';
            import { secret } from './private';
            const serverKey = 'server';
            const verb = 'GET';
            const GET = () => new Response(secret + 'private body');
            const handlers = { [verb]: GET, POST() { return new Response(secret); } };
            const server = { handlers };
            const options = { [serverKey]: server, component: () => 'page' };
            const config = options;
            export const Route = route('/')((config as object));";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        for private in [
            "./private",
            "private body",
            "const GET",
            "const handlers",
            "const server =",
        ] {
            assert!(!browser.contains(private), "{browser}");
        }
        assert!(browser.contains("component: () => 'page'"));
        assert!(guard.contains("private body"));
        assert!(guard.contains("__forge_route_handler__"));
        let allocator = Allocator::default();
        assert!(parse_module(&allocator, &browser, Syntax::Ts).is_ok());
        assert!(parse_module(&allocator, &guard, Syntax::Ts).is_ok());
    }

    #[test]
    fn strips_statically_conditional_handler_objects() {
        for enabled in ["true", "false"] {
            let source = format!(
                "import {{ createFileRoute }} from '@tanstack/react-router';
                 import {{ primary }} from './primary-private';
                 import {{ fallback }} from './fallback-private';
                 const enabled = {enabled};
                 const choosePrimary = enabled;
                 const alternateHandlers = {{ POST: () => fallback() }};
                 const handlers = choosePrimary
                     ? {{ GET() {{ return primary(); }} }} : alternateHandlers;
                 export const Route = createFileRoute('/')({{
                     server: {{ handlers }}, component: () => 'page',
                 }});"
            );
            let (browser, guard) = lower_route_handler(&source, Syntax::Ts).unwrap();
            for private in [
                "primary-private",
                "fallback-private",
                "const enabled",
                "choosePrimary",
                "alternateHandlers",
                "const handlers",
                "server:",
            ] {
                assert!(!browser.contains(private), "{browser}");
            }
            assert!(browser.contains("component: () => 'page'"));
            assert_eq!(
                guard,
                source.replacen("server:", "__forge_route_handler__:", 1)
            );
            let allocator = Allocator::default();
            assert!(parse_module(&allocator, &browser, Syntax::Ts).is_ok());
            assert!(parse_module(&allocator, &guard, Syntax::Ts).is_ok());
        }
    }

    #[test]
    fn strips_runtime_conditional_and_computed_handler_objects() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import { chooseMethod, loadHandlers, makeHandler, readFlag } from './private.server';
            import { pageState } from './page';
            const enabled = readFlag(pageState);
            const handlers = enabled
                ? { [chooseMethod()]: makeHandler(), ...loadHandlers() }
                : loadHandlers();
            export const Route = createFileRoute('/')({
                server: { handlers }, component: () => pageState,
            });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        for private in ["./private.server", "enabled", "handlers"] {
            assert!(!browser.contains(private), "{browser}");
        }
        assert!(browser.contains("import { pageState } from './page'"));
        assert!(browser.contains("component: () => pageState"));
        assert_eq!(
            guard,
            source.replacen("server:", "__forge_route_handler__:", 1)
        );
    }

    #[test]
    fn rejects_unproven_conditional_handler_bindings() {
        for (setup, handlers) in [
            (
                "let enabled = true;",
                "enabled ? { GET() {} } : { POST() {} }",
            ),
            (
                "const alternate = { POST() {} }; consume(alternate);",
                "true ? { GET() {} } : alternate",
            ),
        ] {
            let source = format!(
                "import {{ createFileRoute }} from '@tanstack/react-router'; {setup}
                 export const Route = createFileRoute('/')({{ server: {{ handlers: {handlers} }} }});"
            );
            assert!(
                matches!(
                    lower_route_handler(&source, Syntax::Ts),
                    Err(UnsupportedModule)
                ),
                "{source}"
            );
        }
    }

    #[test]
    fn strips_route_middleware_with_or_without_handlers() {
        for handlers in ["", ", handlers: { GET: () => new Response() }"] {
            let source = format!(
                "import {{ createFileRoute }} from '@tanstack/react-router';
                 import {{ auth }} from './private';
                 const middleware = [auth];
                 export const Route = createFileRoute('/')({{
                     server: {{ middleware{handlers} }}, component: () => null,
                 }});"
            );
            let (browser, guard) = lower_route_handler(&source, Syntax::Ts).unwrap();
            assert!(!browser.contains("./private"));
            assert!(!browser.contains("const middleware"));
            assert!(browser.contains("component: () => null"));
            assert!(guard.contains("./private"));
        }
    }

    #[test]
    fn strips_opaque_middleware_from_proven_server_options() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import { choose, load, wrap } from './private.server';
            import { pageState } from './page';
            const settings = { load, wrap };
            function privateList() { return settings.load(pageState); }
            const middleware = choose(pageState) ? privateList() : [...privateList(), settings.wrap(pageState)];
            const handlers = ({ createHandlers }) => createHandlers({
                GET: { handler() {}, middleware: privateList() },
            });
            export const Route = createFileRoute('/')({
                server: { middleware, handlers }, component: () => pageState,
            });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        for private in [
            "./private.server",
            "settings",
            "privateList",
            "middleware",
            "handlers",
        ] {
            assert!(!browser.contains(private), "{browser}");
        }
        assert!(browser.contains("import { pageState } from './page'"));
        assert!(browser.contains("component: () => pageState"));
        assert_eq!(
            guard,
            source.replacen("server:", "__forge_route_handler__:", 1)
        );
    }

    #[test]
    fn keeps_browser_middleware_and_rejects_mixed_middleware_dependencies() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import { makePrivate } from './private.server';
            import { makeBrowser } from './browser';
            const browserMiddleware = makeBrowser();
            const routeMiddleware = makePrivate(browserMiddleware);
            export const Route = createFileRoute('/')({
                server: { middleware: routeMiddleware }, middleware: browserMiddleware,
            });";
        let (browser, _) = lower_route_handler(source, Syntax::Ts).unwrap();
        assert!(browser.contains("const browserMiddleware = makeBrowser();"));
        assert!(browser.contains("middleware: browserMiddleware"));
        assert!(!browser.contains("./private.server"));
        assert!(!browser.contains("routeMiddleware"));

        for mixed in [
            source.replace("middleware: browserMiddleware", "middleware: routeMiddleware"),
            source.replace(
                "import { makePrivate } from './private.server';\n            import { makeBrowser } from './browser';",
                "import { makePrivate, makeBrowser } from './mixed';",
            ),
        ] {
            assert!(matches!(
                lower_route_handler(&mixed, Syntax::Ts),
                Err(UnsupportedModule)
            ));
        }
    }

    #[test]
    fn strips_documented_create_handlers_callback() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import { audit, auth } from './private';
            function respond() { return new Response('private response'); }
            const POST = { middleware: [audit], handler: respond };
            const handlers = ({ createHandlers: build }) => build({ GET: respond, POST });
            export const Route = createFileRoute('/')({ server: { middleware: [auth], handlers } });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        for private in [
            "./private",
            "function respond",
            "private response",
            "const POST",
            "const handlers",
        ] {
            assert!(!browser.contains(private), "{browser}");
        }
        assert!(guard.contains("createHandlers: build"));
        assert!(guard.contains("middleware: [auth]"));
        assert!(guard.contains("middleware: [audit]"));
    }

    #[test]
    fn strips_runtime_handler_factory_and_its_exclusive_dependencies() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import { readMethod, secret } from './private.server';
            import { render } from './page';
            const settings = { readMethod, secret };
            function buildMethods() {
                const methods = {};
                for (const method of settings.readMethod()) {
                    methods[method] = () => new Response(settings.secret);
                }
                return methods;
            }
            const handlers = ({ createHandlers: build }) => {
                const methods = buildMethods();
                return build(methods);
            };
            export const Route = createFileRoute('/')({
                server: { handlers }, component: () => render(),
            });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        for private in ["./private.server", "settings", "buildMethods", "handlers"] {
            assert!(!browser.contains(private), "{browser}");
        }
        assert!(browser.contains("component: () => render()"));
        assert_eq!(
            guard,
            source.replacen("server:", "__forge_route_handler__:", 1)
        );
    }

    #[test]
    fn retains_runtime_dependencies_with_browser_references() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            import { readShared } from './shared';
            import { readPrivate } from './private.server';
            const serverKey = 'server';
            function shared() { return readShared(); }
            function choose() { return readPrivate() ? fallback : shared; }
            function fallback() { return choose; }
            export const Route = createFileRoute('/')({
                [serverKey]: { handlers: () => { const key = serverKey; return choose()(key); } },
                component: () => { const choose = shared(); return choose; },
            });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        for private in [
            "./private.server",
            "function choose",
            "fallback",
            "serverKey",
        ] {
            assert!(!browser.contains(private), "{browser}");
        }
        assert!(browser.contains("import { readShared } from './shared'"));
        assert!(browser.contains("function shared() { return readShared(); }"));
        assert!(browser.contains("const choose = shared()"));
        assert_eq!(
            guard,
            source.replacen("[serverKey]", "['__forge_route_handler__']", 1)
        );
        let allocator = Allocator::default();
        assert!(parse_module(&allocator, &browser, Syntax::Ts).is_ok());
    }

    #[test]
    fn keeps_statement_boundary_when_removing_private_declarations() {
        let source = r"import { createFileRoute } from '@tanstack/react-router';
            preparePage()
            const server = { handlers: { GET() {} } };
            (() => renderPage())()
            export const Route = createFileRoute('/')({ server });";
        let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
        let allocator = Allocator::default();
        let program = parse_module(&allocator, &browser, Syntax::Ts).unwrap();
        assert_eq!(
            program
                .body
                .iter()
                .filter(|statement| matches!(statement, Statement::ExpressionStatement(_)))
                .count(),
            2
        );
        assert!(guard.contains("__forge_route_handler__: server"));
    }

    #[test]
    fn rejects_escaped_or_unproven_bindings() {
        for (setup, options) in [
            (
                "const options = { server: { handlers: { GET() {} } } }; escape(options);",
                "options",
            ),
            (
                "const server = { handlers: { GET() {} } }; server.handlers = other;",
                "{ server }",
            ),
            (
                "export const GET = () => new Response('private');",
                "{ server: { handlers: { GET } } }",
            ),
            (
                "const handlers = { GET() {} }; const alias = handlers; escape(alias);",
                "{ server: { handlers } }",
            ),
            (
                "const key = getKey();",
                "{ [key]: { handlers: { GET() {} } } }",
            ),
            (
                "const key = 'server';",
                "{ [key]: { handlers: { GET() {} } }, server: { handlers: { GET() {} } } }",
            ),
            (
                "",
                "{ server: { handlers: { get GET() { return other; } } } }",
            ),
            (
                "",
                "{ server: { handlers: ({ createHandlers: build }) => createHandlers({ GET() {} }) } }",
            ),
            (
                "",
                "{ server: { handlers: ({ createHandlers }) => createHandlers({ GET: { handler() {}, middleware: [missing] } }) } }",
            ),
            (
                "function respond() {} consume(respond);",
                "{ server: { handlers: { GET: respond } } }",
            ),
        ] {
            let source = format!(
                "import {{ createFileRoute }} from '@tanstack/react-router'; {setup}
                 export const Route = createFileRoute('/')({options});"
            );
            assert!(
                lower_route_handler(&source, Syntax::Ts).is_err(),
                "{source}"
            );
        }
    }

    #[test]
    fn rejects_unproven_route_shapes() {
        for options in [
            "{ ...other, server: { handlers: { GET: () => new Response() } } }",
            "{ server: { handlers: { GET: handler } } }",
            "{ server: { handlers: { GET: () => new Response() }, middleware: [,] } }",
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
