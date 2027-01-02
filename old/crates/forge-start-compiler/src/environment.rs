use std::{
    collections::{HashMap, HashSet},
    error::Error,
    fmt,
};

use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, ImportDeclaration, ImportDeclarationSpecifier,
        Statement,
    },
};
use oxc_semantic::{Scoping, Semantic, SymbolId};
use oxc_span::{GetSpan, Span};

use crate::{
    AnalysisError, Framework, Syntax, module_semantic, parse_module, resolved_symbol,
    route_handler::{Bindings, contains_span},
};
use EnvironmentTransformError::UnsupportedModule;

/// Why an environment projection could not be proven safe.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub enum EnvironmentTransformError {
    /// Oxc rejected the source or the projected syntax.
    Syntax(AnalysisError),
    /// A helper form, capture, or surviving opposite-target edge was not proven safe.
    UnsupportedModule,
}

impl fmt::Display for EnvironmentTransformError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Syntax(error) => error.fmt(formatter),
            Self::UnsupportedModule => {
                formatter.write_str("unsupported environment function or private dependency")
            }
        }
    }
}

impl Error for EnvironmentTransformError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Syntax(error) => Some(error),
            Self::UnsupportedModule => None,
        }
    }
}

type TransformError = EnvironmentTransformError;

/// Browser output uses client implementations; SSR and providers use server implementations.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EnvironmentTarget {
    Browser,
    Server,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Factory {
    Client,
    Server,
    Isomorphic,
}

impl Factory {
    fn named(name: &str) -> Option<Self> {
        match name {
            "createClientOnlyFn" => Some(Self::Client),
            "createServerOnlyFn" => Some(Self::Server),
            "createIsomorphicFn" => Some(Self::Isomorphic),
            _ => None,
        }
    }
}

#[derive(Default)]
struct Factories {
    named: HashMap<SymbolId, Factory>,
    namespaces: HashSet<SymbolId>,
}

impl Factories {
    fn record(&mut self, import: &ImportDeclaration<'_>, framework: Framework) {
        if import.source.value != framework.start_module() || import.import_kind.is_type() {
            return;
        }
        for specifier in import.specifiers.iter().flatten() {
            match specifier {
                ImportDeclarationSpecifier::ImportSpecifier(named)
                    if !named.import_kind.is_type() =>
                {
                    if let Some(factory) = Factory::named(named.imported.name().as_str())
                        && let Some(symbol) = named.local.symbol_id.get()
                    {
                        self.named.insert(symbol, factory);
                    }
                }
                ImportDeclarationSpecifier::ImportNamespaceSpecifier(namespace) => {
                    self.namespaces.extend(namespace.local.symbol_id.get());
                }
                _ => {}
            }
        }
    }

    fn resolve(&self, callee: &Expression<'_>, scoping: &Scoping) -> Option<(Factory, Span)> {
        match callee.get_inner_expression() {
            Expression::Identifier(reference) => Some((
                *self.named.get(&resolved_symbol(scoping, reference)?)?,
                reference.span,
            )),
            Expression::StaticMemberExpression(member) if !member.optional => {
                let Expression::Identifier(reference) = member.object.get_inner_expression() else {
                    return None;
                };
                self.namespaces
                    .contains(&resolved_symbol(scoping, reference)?)
                    .then_some((
                        Factory::named(member.property.name.as_str())?,
                        reference.span,
                    ))
            }
            _ => None,
        }
    }
}

struct Rewrite {
    span: Span,
    selected: Option<Span>,
    statement_boundary: bool,
    fallback: &'static str,
    private_callbacks: Vec<SymbolId>,
    shared_callback: Option<SymbolId>,
}

/// Projects the public environment functions in one app-owned TypeScript module.
/// The caller must enforce app-local file ownership before passing source here.
///
/// # Errors
/// Rejects invalid syntax, unproven helper usage, and unsupported private captures.
pub fn transform_environment_functions(
    source: &str,
    syntax: Syntax,
    framework: Framework,
    target: EnvironmentTarget,
) -> Result<String, EnvironmentTransformError> {
    let allocator = Allocator::default();
    let program = parse_module(&allocator, source, syntax).map_err(TransformError::Syntax)?;
    let semantic = module_semantic(&program).map_err(TransformError::Syntax)?;
    let imports: Vec<_> = program
        .body
        .iter()
        .filter_map(|statement| match statement {
            Statement::ImportDeclaration(import) => Some(import.as_ref()),
            _ => None,
        })
        .collect();
    let mut factories = Factories::default();
    for import in &imports {
        factories.record(import, framework);
    }
    if factories.named.is_empty() && factories.namespaces.is_empty() {
        return Ok(source.to_owned());
    }
    if semantic.scoping().root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    let (rewrites, recognized) = collect_rewrites(&semantic, &factories, target)?;
    let mut bindings = Bindings::new(&program, &semantic);
    bindings.constants.retain(|_, (initializer, _)| {
        matches!(
            initializer.get_inner_expression(),
            Expression::ArrowFunctionExpression(_)
                | Expression::FunctionExpression(_)
                | Expression::StringLiteral(_)
                | Expression::NumericLiteral(_)
                | Expression::BooleanLiteral(_)
                | Expression::NullLiteral(_)
        )
    });
    let mut edits = Vec::new();
    let private_callbacks: HashSet<_> = rewrites
        .iter()
        .flat_map(|rewrite| rewrite.private_callbacks.iter().copied())
        .collect();
    let selected_callbacks: Vec<_> = rewrites
        .iter()
        .filter_map(|rewrite| rewrite.shared_callback.zip(rewrite.selected))
        .collect();
    for rewrite in rewrites {
        let boundary = if rewrite.statement_boundary { ";" } else { "" };
        if let Some(selected) = rewrite.selected {
            edits.push((
                Span::new(rewrite.span.start, selected.start),
                format!("{boundary}("),
            ));
            edits.push((Span::new(selected.end, rewrite.span.end), ")".to_owned()));
        } else {
            edits.push((rewrite.span, format!("{boundary}{}", rewrite.fallback)));
        }
    }
    let mut removed: Vec<_> = edits.iter().map(|(span, _)| *span).collect();
    let seeds = removed.clone();
    bindings.remove_runtime_dependencies(&seeds, &mut removed);
    edits.extend(
        removed
            .iter()
            .skip(seeds.len())
            .map(|span| (*span, ";".to_owned())),
    );
    validate_references(
        &bindings,
        &factories,
        &recognized,
        &removed,
        &semantic,
        &imports,
    )?;
    let selected_callbacks: HashSet<_> = selected_callbacks
        .into_iter()
        .filter_map(|(symbol, span)| (!contains_span(&removed, span)).then_some(symbol))
        .collect();
    if private_callbacks.into_iter().any(|symbol| {
        !selected_callbacks.contains(&symbol)
            && !contains_span(&removed, semantic.scoping().symbol_span(symbol))
            && !bindings.references_within(symbol, &removed)
    }) {
        return Err(UnsupportedModule);
    }
    validate_module_edges(&semantic, &removed, target)?;
    for import in imports {
        if let Some(edit) = prune_import(source, import, &bindings, &removed, target)? {
            edits.push(edit);
        }
    }
    let output = apply_edits(source, edits)?;
    let projected = parse_module(&allocator, &output, syntax).map_err(TransformError::Syntax)?;
    module_semantic(&projected).map_err(TransformError::Syntax)?;
    Ok(output)
}

fn apply_edits(source: &str, mut edits: Vec<(Span, String)>) -> Result<String, TransformError> {
    edits.sort_unstable_by_key(|(span, _)| (span.start, std::cmp::Reverse(span.end)));
    let mut output = String::new();
    let mut end = 0;
    for (span, replacement) in edits {
        if span.end <= end {
            continue;
        }
        if span.start < end {
            return Err(UnsupportedModule);
        }
        output.push_str(&source[end as usize..span.start as usize]);
        output.push_str(&replacement);
        end = span.end;
    }
    output.push_str(&source[end as usize..]);
    Ok(output)
}

fn statement_boundary(call: &CallExpression<'_>, semantic: &Semantic<'_>) -> bool {
    let nodes = semantic.nodes();
    nodes.ancestor_kinds(call.node_id.get()).any(|kind| {
        matches!(kind, AstKind::ExpressionStatement(statement) if statement.span.start == call.span.start
            && matches!(nodes.parent_kind(statement.node_id.get()), AstKind::Program(_)
                | AstKind::BlockStatement(_) | AstKind::FunctionBody(_) | AstKind::SwitchCase(_) | AstKind::StaticBlock(_)))
    })
}

fn collect_rewrites(
    semantic: &Semantic<'_>,
    factories: &Factories,
    target: EnvironmentTarget,
) -> Result<(Vec<Rewrite>, HashSet<Span>), TransformError> {
    let scoping = semantic.scoping();
    let mut covered = HashSet::new();
    let mut recognized = HashSet::new();
    let mut rewrites = Vec::new();
    for node in semantic.nodes().iter() {
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        if covered.contains(&call.span) {
            continue;
        }
        if let Some((factory @ (Factory::Client | Factory::Server), reference)) =
            factories.resolve(&call.callee, scoping)
        {
            let callback = callback(call)?;
            recognized.insert(reference);
            let (matches, fallback) = match factory {
                Factory::Client => (
                    target == EnvironmentTarget::Browser,
                    "(() => { throw new globalThis.Error('createClientOnlyFn() functions can only be called on the client!'); })",
                ),
                _ => (
                    target == EnvironmentTarget::Server,
                    "(() => { throw new globalThis.Error('createServerOnlyFn() functions can only be called on the server!'); })",
                ),
            };
            rewrites.push(Rewrite {
                span: call.span,
                selected: matches.then(|| callback.span()),
                statement_boundary: statement_boundary(call, semantic),
                fallback,
                private_callbacks: if matches {
                    Vec::new()
                } else {
                    callback_symbol(callback, scoping).into_iter().collect()
                },
                shared_callback: matches
                    .then(|| callback_symbol(callback, scoping))
                    .flatten(),
            });
        } else if let Some((reference, chain, mut rewrite)) =
            isomorphic(call, factories, scoping, target)?
        {
            if chain.len() < 3 {
                validate_partial_builder(call, semantic)?;
            }
            recognized.insert(reference);
            covered.extend(chain);
            rewrite.statement_boundary = statement_boundary(call, semantic);
            rewrites.push(rewrite);
        }
    }
    Ok((rewrites, recognized))
}

fn callback<'node, 'arena>(
    call: &'node CallExpression<'arena>,
) -> Result<&'node Expression<'arena>, TransformError> {
    let [argument] = call.arguments.as_slice() else {
        return Err(UnsupportedModule);
    };
    let expression = argument.as_expression().ok_or(UnsupportedModule)?;
    if call.optional
        || matches!(expression.get_inner_expression(), Expression::Identifier(reference) if reference.name == "eval")
        || !matches!(
            expression.get_inner_expression(),
            Expression::ArrowFunctionExpression(_)
                | Expression::FunctionExpression(_)
                | Expression::Identifier(_)
        )
    {
        return Err(UnsupportedModule);
    }
    Ok(expression)
}

fn callback_symbol(expression: &Expression<'_>, scoping: &Scoping) -> Option<SymbolId> {
    let Expression::Identifier(reference) = expression.get_inner_expression() else {
        return None;
    };
    resolved_symbol(scoping, reference)
}

fn validate_partial_builder(
    call: &CallExpression<'_>,
    semantic: &Semantic<'_>,
) -> Result<(), TransformError> {
    let nodes = semantic.nodes();
    let parent = nodes.ancestor_kinds(call.node_id.get()).find(|kind| {
        !matches!(
            kind,
            AstKind::ParenthesizedExpression(_)
                | AstKind::TSAsExpression(_)
                | AstKind::TSSatisfiesExpression(_)
                | AstKind::TSNonNullExpression(_)
                | AstKind::TSTypeAssertion(_)
        )
    });
    match parent {
        Some(AstKind::VariableDeclarator(declaration)) => {
            let BindingPattern::BindingIdentifier(binding) = &declaration.id else {
                return Err(UnsupportedModule);
            };
            let symbol = binding.symbol_id.get().ok_or(UnsupportedModule)?;
            if semantic.scoping().get_resolved_references(symbol).any(|reference| {
                let id = reference.node_id();
                let span = nodes.get_node(id).span();
                !matches!(nodes.parent_kind(id), AstKind::CallExpression(use_call) if use_call.callee.get_inner_expression().span() == span)
            }) {
                return Err(UnsupportedModule);
            }
        }
        Some(AstKind::CallExpression(parent))
            if parent.callee.get_inner_expression().span() == call.span => {}
        Some(AstKind::ExportDefaultDeclaration(_) | AstKind::ExpressionStatement(_)) => {}
        _ => return Err(UnsupportedModule),
    }
    Ok(())
}

type Isomorphic = (Span, Vec<Span>, Rewrite);

fn isomorphic(
    mut call: &CallExpression<'_>,
    factories: &Factories,
    scoping: &Scoping,
    target: EnvironmentTarget,
) -> Result<Option<Isomorphic>, TransformError> {
    let span = call.span;
    let mut chain = Vec::new();
    let mut steps = Vec::new();
    loop {
        chain.push(call.span);
        if let Some((Factory::Isomorphic, reference)) = factories.resolve(&call.callee, scoping) {
            if call.optional || !call.arguments.is_empty() {
                return Err(UnsupportedModule);
            }
            let mut selected = None;
            let mut shared_callback = None;
            let mut seen = HashSet::new();
            let mut private_callbacks = Vec::new();
            for (method, step) in steps {
                if !seen.insert(method) || !matches!(method, "client" | "server") {
                    return Err(UnsupportedModule);
                }
                let implementation = callback(step)?;
                if (method == "client") == (target == EnvironmentTarget::Browser) {
                    selected = Some(implementation.span());
                    shared_callback = callback_symbol(implementation, scoping);
                } else {
                    private_callbacks.extend(callback_symbol(implementation, scoping));
                }
            }
            return Ok(Some((
                reference,
                chain,
                Rewrite {
                    span,
                    selected,
                    statement_boundary: false,
                    fallback: "(() => {})",
                    private_callbacks,
                    shared_callback,
                },
            )));
        }
        let Expression::StaticMemberExpression(member) = call.callee.get_inner_expression() else {
            return Ok(None);
        };
        let Expression::CallExpression(inner) = member.object.get_inner_expression() else {
            return Ok(None);
        };
        if member.optional {
            return Ok(None);
        }
        steps.push((member.property.name.as_str(), call));
        call = inner;
    }
}

fn validate_references(
    bindings: &Bindings<'_, '_>,
    factories: &Factories,
    recognized: &HashSet<Span>,
    removed: &[Span],
    semantic: &Semantic<'_>,
    imports: &[&ImportDeclaration<'_>],
) -> Result<(), TransformError> {
    let scoping = semantic.scoping();
    let mut safe = recognized.clone();
    for node in semantic.nodes().iter() {
        if let AstKind::StaticMemberExpression(member) = node.kind()
            && Factory::named(member.property.name.as_str()).is_none()
            && let Expression::Identifier(reference) = member.object.get_inner_expression()
        {
            safe.insert(reference.span);
        }
    }
    for symbol in factories.named.keys().chain(&factories.namespaces) {
        if bindings
            .reference_spans(*symbol)
            .any(|span| !safe.contains(&span) && !contains_span(removed, span))
        {
            return Err(UnsupportedModule);
        }
    }
    let imported: HashSet<_> = imports
        .iter()
        .flat_map(|import| import.specifiers.iter().flatten())
        .filter_map(|specifier| specifier.local().symbol_id.get())
        .collect();
    for symbol in scoping.symbol_ids() {
        let declaration = scoping.symbol_span(symbol);
        if !imported.contains(&symbol)
            && !contains_span(removed, declaration)
            && bindings
                .reference_spans(symbol)
                .any(|span| contains_span(removed, span))
            && bindings.references_within(symbol, removed)
        {
            return Err(UnsupportedModule);
        }
    }
    Ok(())
}

fn opposite_module(path: &str, target: EnvironmentTarget) -> bool {
    let environment = if target == EnvironmentTarget::Browser {
        "server"
    } else {
        "client"
    };
    path.split(['?', '#'])
        .next()
        .unwrap_or(path)
        .split(['/', '\\'])
        .any(|segment| {
            let mut parts = segment.split('.');
            parts.next() == Some(environment) || parts.any(|part| part == environment)
        })
}

fn validate_module_edges(
    semantic: &Semantic<'_>,
    removed: &[Span],
    target: EnvironmentTarget,
) -> Result<(), TransformError> {
    for node in semantic.nodes().iter() {
        if contains_span(removed, node.span()) {
            continue;
        }
        let source = match node.kind() {
            AstKind::ExportAllDeclaration(export) if !export.export_kind.is_type() => {
                Some(&export.source)
            }
            AstKind::ExportFromDeclaration(export) if !export.export_kind.is_type() => {
                Some(&export.source)
            }
            AstKind::ImportExpression(import) => match import.source.get_inner_expression() {
                Expression::StringLiteral(source) => Some(source.as_ref()),
                _ => None,
            },
            _ => None,
        };
        if let Some(source) = source
            && opposite_module(source.value.as_str().ok_or(UnsupportedModule)?, target)
        {
            return Err(UnsupportedModule);
        }
    }
    Ok(())
}

fn prune_import(
    source: &str,
    import: &ImportDeclaration<'_>,
    bindings: &Bindings<'_, '_>,
    removed: &[Span],
    target: EnvironmentTarget,
) -> Result<Option<(Span, String)>, TransformError> {
    if import.import_kind.is_type() {
        return Ok(None);
    }
    let opposite = opposite_module(
        import.source.value.as_str().ok_or(UnsupportedModule)?,
        target,
    );
    let mut named = Vec::new();
    let mut clauses = Vec::new();
    let mut pruned = false;
    for specifier in import.specifiers.iter().flatten() {
        let symbol = specifier.local().symbol_id.get().ok_or(UnsupportedModule)?;
        let type_only = matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(named) if named.import_kind.is_type());
        if !type_only
            && bindings.reference_spans(symbol).next().is_some()
            && bindings.references_within(symbol, removed)
        {
            pruned = true;
            continue;
        }
        let text = specifier.span().source_text(source);
        if matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(_)) {
            named.push(text);
        } else {
            clauses.push(text.to_owned());
        }
    }
    if opposite && (!pruned || !clauses.is_empty() || !named.is_empty()) {
        return Err(UnsupportedModule);
    }
    if !pruned {
        return Ok(None);
    }
    if import.phase.is_some() {
        return Err(UnsupportedModule);
    }
    if !named.is_empty() {
        clauses.push(format!("{{ {} }}", named.join(", ")));
    }
    let replacement = if clauses.is_empty() {
        ";".to_owned()
    } else {
        format!(
            "import {} from {}",
            clauses.join(", "),
            Span::new(import.source.span.start, import.span.end).source_text(source)
        )
    };
    Ok(Some((import.span, replacement)))
}
