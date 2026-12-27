use std::collections::{HashMap, HashSet};

use oxc_allocator::Allocator;
use oxc_ast::ast::{
    BindingPattern, Declaration, ImportDeclarationSpecifier, Statement, VariableDeclarationKind,
};

use crate::{
    Framework, LoweringGraphModule, ServerFunctionLoweringError, module_semantic, parse_module,
    resolved_symbol,
};

#[derive(Clone)]
enum Binding {
    Local,
    Remote { specifier: String, name: String },
    Namespace,
}

#[derive(Default)]
struct Bindings {
    exports: HashMap<String, Binding>,
    imports: Vec<(String, String)>,
}

fn unsupported(module: &str, detail: impl std::fmt::Display) -> ServerFunctionLoweringError {
    ServerFunctionLoweringError::UnsupportedGraphBinding(format!("module {module:?}: {detail}"))
}

fn add_export(
    bindings: &mut Bindings,
    module: &str,
    name: &str,
    binding: Binding,
) -> Result<(), ServerFunctionLoweringError> {
    if bindings.exports.insert(name.to_owned(), binding).is_some() {
        return Err(unsupported(module, format!("duplicate export {name:?}")));
    }
    Ok(())
}

fn collect_bindings(
    module: &LoweringGraphModule<'_>,
    framework: Framework,
) -> Result<Bindings, ServerFunctionLoweringError> {
    let allocator = Allocator::default();
    let program = parse_module(&allocator, module.source, module.syntax)
        .map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let mut bindings = Bindings::default();
    let mut locals = HashMap::new();
    let mut bodyless_functions = HashSet::new();
    let mut implemented_functions = HashSet::new();

    for statement in &program.body {
        if let Statement::FunctionDeclaration(function) = statement
            && let Some(identifier) = &function.id
        {
            if function.body.is_none() || function.declare {
                bodyless_functions.insert(identifier.name.to_string());
            } else {
                implemented_functions.insert(identifier.name.to_string());
            }
        }
    }

    collect_imports(&program, module.id, framework, &mut bindings, &mut locals)?;

    for statement in &program.body {
        match statement {
            Statement::ExportDeclaration(export) => {
                collect_declaration_export(&export.declaration, module.id, &mut bindings)?;
            }
            Statement::ExportDefaultDeclaration(export) => {
                collect_default_export(
                    export,
                    module.id,
                    &semantic,
                    &locals,
                    &bodyless_functions,
                    &implemented_functions,
                    &mut bindings,
                )?;
            }
            Statement::ExportNamedDeclaration(export) if !export.export_kind.is_type() => {
                for item in &export.specifiers {
                    if item.export_kind.is_type() {
                        continue;
                    }
                    let local = item.local.name().to_string();
                    let exported = item.exported.name().to_string();
                    let binding = if let Some(binding) = locals.get(&local) {
                        binding.clone()
                    } else {
                        let symbol = semantic
                            .scoping()
                            .get_root_binding(local.as_str().into())
                            .ok_or_else(|| {
                                unsupported(module.id, format!("missing local export {local:?}"))
                            })?;
                        let flags = semantic.scoping().symbol_flags(symbol);
                        if !flags.is_value()
                            || flags.is_ambient()
                            || flags.is_const_enum()
                            || (bodyless_functions.contains(&local)
                                && !implemented_functions.contains(&local))
                        {
                            return Err(unsupported(
                                module.id,
                                format!("local export {local:?} is not a proven runtime binding"),
                            ));
                        }
                        Binding::Local
                    };
                    add_export(&mut bindings, module.id, &exported, binding)?;
                }
            }
            Statement::ExportFromDeclaration(export) if !export.export_kind.is_type() => {
                collect_re_exports(export, module.id, framework, &mut bindings)?;
            }
            Statement::ExportAllDeclaration(export) if !export.export_kind.is_type() => {
                return Err(unsupported(module.id, "star export is not supported"));
            }
            Statement::TSExportAssignment(_)
            | Statement::TSNamespaceExportDeclaration(_)
            | Statement::TSImportEqualsDeclaration(_) => {
                return Err(unsupported(
                    module.id,
                    "TypeScript module assignment is not supported",
                ));
            }
            _ => {}
        }
    }
    Ok(bindings)
}

fn collect_declaration_export(
    declaration: &Declaration<'_>,
    module: &str,
    bindings: &mut Bindings,
) -> Result<(), ServerFunctionLoweringError> {
    match declaration {
        Declaration::VariableDeclaration(declaration)
            if !declaration.declare && declaration.kind == VariableDeclarationKind::Const =>
        {
            for declarator in &declaration.declarations {
                let BindingPattern::BindingIdentifier(identifier) = &declarator.id else {
                    return Err(unsupported(
                        module,
                        "destructured export declaration is not supported",
                    ));
                };
                add_export(bindings, module, identifier.name.as_str(), Binding::Local)?;
            }
        }
        Declaration::FunctionDeclaration(function)
            if !function.declare && function.body.is_some() =>
        {
            let name = function
                .id
                .as_ref()
                .ok_or_else(|| unsupported(module, "anonymous named function export"))?;
            add_export(bindings, module, name.name.as_str(), Binding::Local)?;
        }
        Declaration::ClassDeclaration(class) if !class.declare => {
            let name = class
                .id
                .as_ref()
                .ok_or_else(|| unsupported(module, "anonymous named class export"))?;
            add_export(bindings, module, name.name.as_str(), Binding::Local)?;
        }
        Declaration::TSTypeAliasDeclaration(_) | Declaration::TSInterfaceDeclaration(_) => {}
        _ => {
            return Err(unsupported(
                module,
                "export declaration form is not supported",
            ));
        }
    }
    Ok(())
}

fn collect_default_export(
    export: &oxc_ast::ast::ExportDefaultDeclaration<'_>,
    module: &str,
    semantic: &oxc_semantic::Semantic<'_>,
    locals: &HashMap<String, Binding>,
    bodyless_functions: &HashSet<String>,
    implemented_functions: &HashSet<String>,
    bindings: &mut Bindings,
) -> Result<(), ServerFunctionLoweringError> {
    if matches!(
        export.declaration,
        oxc_ast::ast::ExportDefaultDeclarationKind::TSInterfaceDeclaration(_)
    ) {
        return Ok(());
    }
    match &export.declaration {
        oxc_ast::ast::ExportDefaultDeclarationKind::FunctionDeclaration(function)
            if function.declare || function.body.is_none() =>
        {
            return Err(unsupported(
                module,
                "default function has no runtime implementation",
            ));
        }
        oxc_ast::ast::ExportDefaultDeclarationKind::ClassDeclaration(class) if class.declare => {
            return Err(unsupported(
                module,
                "default class has no runtime implementation",
            ));
        }
        _ => {}
    }
    if let Some(oxc_ast::ast::Expression::Identifier(reference)) = export
        .declaration
        .as_expression()
        .map(oxc_ast::ast::Expression::get_inner_expression)
    {
        let name = reference.name.as_str();
        let symbol = resolved_symbol(semantic.scoping(), reference)
            .ok_or_else(|| unsupported(module, format!("missing default export {name:?}")))?;
        let flags = semantic.scoping().symbol_flags(symbol);
        if !locals.contains_key(name)
            && (!flags.is_value()
                || flags.is_ambient()
                || flags.is_const_enum()
                || (bodyless_functions.contains(name) && !implemented_functions.contains(name)))
        {
            return Err(unsupported(
                module,
                format!("default export {name:?} is not a proven runtime binding"),
            ));
        }
    }
    add_export(bindings, module, "default", Binding::Local)
}

fn collect_re_exports(
    export: &oxc_ast::ast::ExportFromDeclaration<'_>,
    module: &str,
    framework: Framework,
    bindings: &mut Bindings,
) -> Result<(), ServerFunctionLoweringError> {
    let specifier = export
        .source
        .value
        .as_str()
        .ok_or_else(|| unsupported(module, "non-UTF-8 re-export specifier"))?;
    if specifier == framework.start_module() {
        return Err(unsupported(
            module,
            "framework re-exports are not supported",
        ));
    }
    for item in &export.specifiers {
        if item.export_kind.is_type() {
            continue;
        }
        let name = item.local.name().to_string();
        let exported = item.exported.name().to_string();
        add_export(
            bindings,
            module,
            &exported,
            Binding::Remote {
                specifier: specifier.to_owned(),
                name,
            },
        )?;
    }
    Ok(())
}

fn collect_imports(
    program: &oxc_ast::ast::Program<'_>,
    module: &str,
    framework: Framework,
    bindings: &mut Bindings,
    locals: &mut HashMap<String, Binding>,
) -> Result<(), ServerFunctionLoweringError> {
    for statement in &program.body {
        let Statement::ImportDeclaration(import) = statement else {
            continue;
        };
        if import.import_kind.is_type() {
            continue;
        }
        if import.phase.is_some() {
            return Err(unsupported(module, "import phases are not supported"));
        }
        let specifier = import
            .source
            .value
            .as_str()
            .ok_or_else(|| unsupported(module, "non-UTF-8 import specifier"))?;
        for item in import.specifiers.iter().flatten() {
            let (local, name) = match item {
                ImportDeclarationSpecifier::ImportSpecifier(item) if item.import_kind.is_type() => {
                    continue;
                }
                ImportDeclarationSpecifier::ImportSpecifier(item) => (
                    item.local.name.as_str(),
                    Some(item.imported.name().to_string()),
                ),
                ImportDeclarationSpecifier::ImportDefaultSpecifier(item) => {
                    (item.local.name.as_str(), Some("default".to_owned()))
                }
                ImportDeclarationSpecifier::ImportNamespaceSpecifier(item) => {
                    (item.local.name.as_str(), None)
                }
            };
            let binding = if specifier == framework.start_module() {
                if !matches!(name.as_deref(), Some("createServerFn" | "createMiddleware")) {
                    return Err(unsupported(
                        module,
                        format!("unrecognized framework import {name:?}"),
                    ));
                }
                Binding::Local
            } else if let Some(name) = name {
                bindings.imports.push((specifier.to_owned(), name.clone()));
                Binding::Remote {
                    specifier: specifier.to_owned(),
                    name,
                }
            } else {
                Binding::Namespace
            };
            locals.insert(local.to_owned(), binding);
        }
    }
    Ok(())
}

pub(super) fn validate_bindings(
    modules: &[LoweringGraphModule<'_>],
    entry: &str,
    framework: Framework,
) -> Result<(), ServerFunctionLoweringError> {
    let mut indexed = HashMap::new();
    for module in modules {
        indexed.insert(module.id, (module, collect_bindings(module, framework)?));
    }
    let mut pending = vec![(entry, true), (entry, false)];
    let mut visited = HashSet::new();
    let mut steps = 0_usize;
    while let Some((id, browser)) = pending.pop() {
        if !visited.insert((id, browser)) {
            continue;
        }
        let (module, bindings) = indexed
            .get(id)
            .ok_or_else(|| unsupported(id, "missing module"))?;
        for edge in module.resolutions {
            pending.push((if browser { edge.browser } else { edge.server }, browser));
        }
        for (specifier, name) in bindings
            .imports
            .iter()
            .map(|(specifier, name)| (specifier.as_str(), name.as_str()))
            .chain(
                bindings
                    .exports
                    .values()
                    .filter_map(|binding| match binding {
                        Binding::Remote { specifier, name } => {
                            Some((specifier.as_str(), name.as_str()))
                        }
                        _ => None,
                    }),
            )
        {
            let mut current_id = id;
            let mut current_specifier = specifier;
            let mut current_name = name;
            let mut path = HashSet::new();
            loop {
                steps += 1;
                if steps > 65536 {
                    return Err(unsupported(id, "binding resolution limit exceeded"));
                }
                let (current_module, _) = indexed
                    .get(current_id)
                    .ok_or_else(|| unsupported(current_id, "missing module"))?;
                let edge = current_module
                    .resolutions
                    .iter()
                    .find(|edge| edge.specifier == current_specifier)
                    .ok_or_else(|| {
                        unsupported(
                            current_id,
                            format!("missing resolution for {current_specifier:?}"),
                        )
                    })?;
                current_id = if browser { edge.browser } else { edge.server };
                if !path.insert((current_id, current_name)) {
                    return Err(unsupported(
                        id,
                        format!("cyclic re-export of {current_name:?}"),
                    ));
                }
                let (_, target) = indexed
                    .get(current_id)
                    .ok_or_else(|| unsupported(current_id, "missing module"))?;
                match target.exports.get(current_name) {
                    Some(Binding::Local | Binding::Namespace) => break,
                    Some(Binding::Remote { specifier, name }) => {
                        current_specifier = specifier;
                        current_name = name;
                    }
                    None => {
                        return Err(unsupported(
                            current_id,
                            format!("missing export {current_name:?}"),
                        ));
                    }
                }
            }
        }
    }
    Ok(())
}
