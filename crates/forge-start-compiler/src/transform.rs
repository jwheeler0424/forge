//! In-place Start transforms with dead-code elimination, following `@tanstack/start-plugin-core`.

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{
        CallExpression, Declaration, ExportDefaultDeclarationKind, Expression,
        ImportDeclarationSpecifier, JSXElementName, ObjectExpression, ObjectPropertyKind,
        PropertyKey, Statement,
    },
};
use oxc_parser::Parser;
use oxc_semantic::{NodeId, Semantic, SemanticBuilder, SymbolId};
use oxc_span::{GetSpan, SourceType, Span};

use crate::{Framework, Syntax, js_string};

/// Start factory families.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StartKind {
    /// `createServerFn`
    ServerFn,
    /// `createMiddleware`
    Middleware,
    /// `createIsomorphicFn`
    Isomorphic,
    /// `createServerOnlyFn`
    ServerOnly,
    /// `createClientOnlyFn`
    ClientOnly,
}

impl StartKind {
    fn from_factory(name: &str) -> Option<Self> {
        Some(match name {
            "createServerFn" => Self::ServerFn,
            "createMiddleware" => Self::Middleware,
            "createIsomorphicFn" => Self::Isomorphic,
            "createServerOnlyFn" => Self::ServerOnly,
            "createClientOnlyFn" => Self::ClientOnly,
            _ => return None,
        })
    }

    /// Stable wire name.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::ServerFn => "ServerFn",
            Self::Middleware => "Middleware",
            Self::Isomorphic => "Isomorphic",
            Self::ServerOnly => "ServerOnly",
            Self::ClientOnly => "ClientOnly",
        }
    }

    /// Parses [`Self::name`].
    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        [
            Self::ServerFn,
            Self::Middleware,
            Self::Isomorphic,
            Self::ServerOnly,
            Self::ClientOnly,
        ]
        .into_iter()
        .find(|kind| kind.name() == name)
    }
}

/// Whether a value is a Start factory or a builder produced by one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StartRole {
    /// The factory function itself.
    Factory(StartKind),
    /// A chain that can still be extended.
    Builder(StartKind),
}

/// Output environment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StartEnvironment {
    /// Browser bundle.
    Client,
    /// Server bundle caller.
    Ssr,
    /// Server bundle implementation of the module's server functions.
    Provider,
}

/// A located compile error.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartDiagnostic {
    /// 1-based line.
    pub line: usize,
    /// 1-based column in characters.
    pub column: usize,
    /// Human readable reason.
    pub reason: String,
}

/// A server function declared by a module.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartServerFunction {
    /// Top-level variable name.
    pub variable: String,
    /// Provider export name.
    pub export_name: String,
}

/// Facts needed to resolve kinds across modules.
#[derive(Debug, Default)]
pub struct StartInspection {
    /// `(local, imported, specifier)` bindings used like a factory or builder.
    pub needs: Vec<(String, String, String)>,
    /// Exports that are factories or builders.
    pub kinds: Vec<(String, StartRole)>,
    /// `(exported, imported, specifier)` re-exports.
    pub from: Vec<(String, String, String)>,
    /// `export * from` sources.
    pub stars: Vec<String>,
    /// Server functions declared here.
    pub functions: Vec<StartServerFunction>,
}

/// Inputs shared by inspection and transformation.
pub struct StartModule<'input> {
    /// Module source.
    pub source: &'input str,
    /// Parser mode.
    pub syntax: Syntax,
    /// App framework.
    pub framework: Framework,
    /// Roles of imported bindings, keyed by local name (or `namespace.member`).
    pub externals: &'input HashMap<String, StartRole>,
}

const ROUTE_FACTORIES: [&str; 6] = [
    "createFileRoute",
    "createLazyFileRoute",
    "createRootRoute",
    "createRootRouteWithContext",
    "createRoute",
    "createLazyRoute",
];

const CHAIN_METHODS: [&str; 6] = [
    "middleware",
    "validator",
    "inputValidator",
    "handler",
    "server",
    "client",
];

#[derive(Debug, Clone)]
enum Piece {
    Text(String),
    Source(u32, u32),
}

#[derive(Debug)]
struct Edit {
    start: u32,
    end: u32,
    pieces: Vec<Piece>,
}

fn with_semantic<T>(
    module: &StartModule<'_>,
    run: impl FnOnce(&Analyzer<'_, '_>) -> Result<T, StartDiagnostic>,
) -> Result<T, StartDiagnostic> {
    let allocator = Allocator::default();
    let source_type = match module.syntax {
        Syntax::Ts => SourceType::ts().with_module(true),
        Syntax::Tsx => SourceType::tsx().with_module(true),
    };
    let parsed = Parser::new(&allocator, module.source, source_type).parse();
    if !parsed.diagnostics.is_empty() {
        let (offset, reason) = parsed.diagnostics.into_iter().next().map_or_else(
            || (0, "syntax error".to_owned()),
            |error| {
                let offset = error
                    .labels
                    .first()
                    .map_or(0, |label| label.offset() as usize);
                (offset, error.message.to_string())
            },
        );
        return Err(diagnostic(module.source, offset, reason));
    }
    let program = allocator.alloc(parsed.program);
    let built = SemanticBuilder::new()
        .with_build_nodes(true)
        .with_check_syntax_error(true)
        .build(program);
    if !built.diagnostics.is_empty() {
        let error = built.diagnostics.into_iter().next();
        let (offset, reason) = error.map_or_else(
            || (0, "syntax error".to_owned()),
            |error| {
                let offset = error
                    .labels
                    .first()
                    .map_or(0, |label| label.offset() as usize);
                (offset, error.message.to_string())
            },
        );
        return Err(diagnostic(module.source, offset, reason));
    }
    let semantic = built.semantic;
    let analyzer = Analyzer::new(module, &semantic, &program.body);
    run(&analyzer)
}

fn diagnostic(source: &str, offset: usize, reason: impl Into<String>) -> StartDiagnostic {
    let mut offset = offset.min(source.len());
    while !source.is_char_boundary(offset) {
        offset -= 1;
    }
    let before = &source[..offset];
    StartDiagnostic {
        line: before.matches('\n').count() + 1,
        column: before.rsplit('\n').next().unwrap_or_default().chars().count() + 1,
        reason: reason.into(),
    }
}

/// Reports server functions and the cross-module facts of one module.
///
/// # Errors
///
/// Returns a located diagnostic for syntax errors and unsupported declarations.
pub fn inspect_start_module(
    module: &StartModule<'_>,
) -> Result<StartInspection, StartDiagnostic> {
    with_semantic(module, |analyzer| analyzer.inspect())
}

/// Rewrites one module for an environment and removes code that became unused.
///
/// `ids` maps server function export names to public IDs.
///
/// # Errors
///
/// Returns a located diagnostic when a Start declaration cannot be compiled safely.
pub fn transform_start_module(
    module: &StartModule<'_>,
    environment: StartEnvironment,
    filename: &str,
    ids: &HashMap<String, String>,
) -> Result<String, StartDiagnostic> {
    with_semantic(module, |analyzer| {
        analyzer.transform(environment, filename, ids)
    })
}

struct Analyzer<'m, 'a> {
    module: &'m StartModule<'m>,
    semantic: &'m Semantic<'a>,
    body: &'m [Statement<'a>],
    imports: HashMap<SymbolId, (String, String)>,
}

struct Unit {
    symbols: Vec<SymbolId>,
    span: Span,
}

impl<'m, 'a> Analyzer<'m, 'a> {
    fn new(
        module: &'m StartModule<'m>,
        semantic: &'m Semantic<'a>,
        body: &'m [Statement<'a>],
    ) -> Self {
        let mut imports = HashMap::new();
        for statement in body {
            let Statement::ImportDeclaration(declaration) = statement else {
                continue;
            };
            let specifier = declaration.source.value.as_str().unwrap_or_default().to_owned();
            for item in declaration.specifiers.iter().flatten() {
                let (local, imported) = match item {
                    ImportDeclarationSpecifier::ImportSpecifier(item) => {
                        (&item.local, item.imported.name().to_string())
                    }
                    ImportDeclarationSpecifier::ImportDefaultSpecifier(item) => {
                        (&item.local, "default".to_owned())
                    }
                    ImportDeclarationSpecifier::ImportNamespaceSpecifier(item) => {
                        (&item.local, "*".to_owned())
                    }
                };
                imports.insert(local.symbol_id(), (specifier.clone(), imported));
            }
        }
        Self {
            module,
            semantic,
            body,
            imports,
        }
    }

    fn error(&self, span: Span, reason: impl Into<String>) -> StartDiagnostic {
        diagnostic(self.module.source, span.start as usize, reason)
    }

    fn is_start_module(&self, specifier: &str) -> bool {
        specifier == self.module.framework.start_module()
            || specifier == "@tanstack/start-client-core"
            || specifier == "@tanstack/start-fn-stubs"
    }

    fn symbol(&self, expression: &Expression<'a>) -> Option<SymbolId> {
        let Expression::Identifier(identifier) = unwrap(expression) else {
            return None;
        };
        self.semantic
            .scoping()
            .get_reference(identifier.reference_id())
            .symbol_id()
    }

    fn symbol_role(&self, symbol: SymbolId, seen: &mut HashSet<SymbolId>) -> Option<StartRole> {
        if !seen.insert(symbol) {
            return None;
        }
        if let Some((specifier, imported)) = self.imports.get(&symbol) {
            if self.is_start_module(specifier) {
                return StartKind::from_factory(imported).map(StartRole::Factory);
            }
            let local = self.semantic.scoping().symbol_name(symbol);
            return self.module.externals.get(local).copied();
        }
        let declaration = self.semantic.scoping().symbol_declaration(symbol);
        let AstKind::VariableDeclarator(declarator) = self.semantic.nodes().kind(declaration) else {
            return None;
        };
        declarator.id.get_binding_identifier()?;
        self.role(declarator.init.as_ref()?, seen)
    }

    fn namespace_member_role(&self, object: &Expression<'a>, member: &str) -> Option<StartRole> {
        let symbol = self.symbol(object)?;
        let (specifier, imported) = self.imports.get(&symbol)?;
        if imported != "*" {
            return None;
        }
        if self.is_start_module(specifier) {
            return StartKind::from_factory(member).map(StartRole::Factory);
        }
        let local = self.semantic.scoping().symbol_name(symbol);
        self.module
            .externals
            .get(&format!("{local}.{member}"))
            .copied()
    }

    fn role(&self, expression: &Expression<'a>, seen: &mut HashSet<SymbolId>) -> Option<StartRole> {
        match unwrap(expression) {
            Expression::Identifier(_) => self.symbol_role(self.symbol(expression)?, seen),
            Expression::StaticMemberExpression(member) => {
                self.namespace_member_role(&member.object, member.property.name.as_str())
            }
            Expression::CallExpression(call) => self.call_role(call, seen),
            _ => None,
        }
    }

    fn call_role(
        &self,
        call: &CallExpression<'a>,
        seen: &mut HashSet<SymbolId>,
    ) -> Option<StartRole> {
        if let Some(StartRole::Factory(kind)) = self.role(&call.callee, &mut seen.clone()) {
            return (!matches!(kind, StartKind::ServerOnly | StartKind::ClientOnly))
                .then_some(StartRole::Builder(kind));
        }
        let Expression::StaticMemberExpression(member) = unwrap(&call.callee) else {
            return None;
        };
        let method = member.property.name.as_str();
        match self.role(&member.object, seen)? {
            StartRole::Builder(kind)
                if CHAIN_METHODS.contains(&method)
                    && !(kind == StartKind::ServerFn && method == "handler") =>
            {
                Some(StartRole::Builder(kind))
            }
            _ => None,
        }
    }

    fn expression_role(&self, expression: &Expression<'a>) -> Option<StartRole> {
        self.role(expression, &mut HashSet::new())
    }

    /// First ancestor that is not a parenthesis or TypeScript wrapper, with the wrapped child.
    fn parent(&self, mut node: NodeId) -> (NodeId, Span) {
        let mut child = self.semantic.nodes().kind(node).span();
        loop {
            node = self.semantic.nodes().parent_id(node);
            match self.semantic.nodes().kind(node) {
                AstKind::ParenthesizedExpression(_)
                | AstKind::TSAsExpression(_)
                | AstKind::TSSatisfiesExpression(_)
                | AstKind::TSNonNullExpression(_)
                | AstKind::TSInstantiationExpression(_) => {
                    child = self.semantic.nodes().kind(node).span();
                }
                _ => return (node, child),
            }
        }
    }

    fn is_top_level(&self, declaration: NodeId) -> bool {
        match self.semantic.nodes().parent_kind(declaration) {
            AstKind::Program(_) => true,
            AstKind::ExportDeclaration(_) => {
                let export = self.semantic.nodes().parent_id(declaration);
                matches!(
                    self.semantic.nodes().parent_kind(export),
                    AstKind::Program(_)
                )
            }
            _ => false,
        }
    }

    /// The top-level variable a server function is assigned to.
    fn assigned_variable(&self, node: NodeId) -> Option<(String, NodeId, Span)> {
        let (parent, _) = self.parent(node);
        let AstKind::VariableDeclarator(declarator) = self.semantic.nodes().kind(parent) else {
            return None;
        };
        let name = declarator.id.get_binding_identifier()?.name.to_string();
        let declaration = self.semantic.nodes().parent_id(parent);
        if !self.is_top_level(declaration) {
            return None;
        }
        let export = self.semantic.nodes().parent_id(declaration);
        let statement = match self.semantic.nodes().kind(export) {
            AstKind::ExportDeclaration(export) => export.span,
            _ => self.semantic.nodes().kind(declaration).span(),
        };
        Some((name, parent, statement))
    }

    fn server_functions(
        &self,
    ) -> Result<Vec<(StartServerFunction, &'a CallExpression<'a>, NodeId, Span)>, StartDiagnostic>
    {
        let mut functions = Vec::new();
        let mut names = HashSet::new();
        for node in self.semantic.nodes().iter() {
            let AstKind::CallExpression(call) = node.kind() else {
                continue;
            };
            let Expression::StaticMemberExpression(member) = unwrap(&call.callee) else {
                continue;
            };
            if member.property.name != "handler"
                || self.expression_role(&member.object)
                    != Some(StartRole::Builder(StartKind::ServerFn))
            {
                continue;
            }
            if call
                .arguments
                .first()
                .and_then(|argument| argument.as_expression())
                .is_none()
            {
                return Err(self.error(
                    call.span,
                    "createServerFn().handler() requires a function argument",
                ));
            }
            let Some((variable, declarator, statement)) = self.assigned_variable(node.id()) else {
                return Err(self.error(
                    call.span,
                    "createServerFn().handler() must be assigned to a top-level variable",
                ));
            };
            let mut export_name = format!("{variable}_createServerFn_handler");
            let mut version = 1;
            while !names.insert(export_name.clone()) {
                export_name = format!("{variable}_createServerFn_handler_{version}");
                version += 1;
            }
            functions.push((
                StartServerFunction {
                    variable,
                    export_name,
                },
                call,
                declarator,
                statement,
            ));
        }
        functions.sort_by_key(|(_, call, ..)| call.span.end);
        Ok(functions)
    }

    /// Rejects uses the compiler cannot follow, which would ship server code to the browser.
    fn check_escapes(&self) -> Result<(), StartDiagnostic> {
        let scoping = self.semantic.scoping();
        for node in self.semantic.nodes().iter() {
            match node.kind() {
                AstKind::ImportExpression(import) => {
                    if let Expression::StringLiteral(source) = &import.source
                        && source.value.as_str().is_some_and(|value| self.is_start_module(value))
                    {
                        return Err(self.error(
                            import.span,
                            "Start factories must be imported statically",
                        ));
                    }
                }
                AstKind::CallExpression(call) => {
                    if self.call_role(call, &mut HashSet::new())
                        == Some(StartRole::Builder(StartKind::ServerFn))
                    {
                        self.check_builder_use(node.id())?;
                    }
                }
                AstKind::IdentifierReference(identifier) => {
                    let reference = scoping.get_reference(identifier.reference_id());
                    if !reference.is_value() {
                        continue;
                    }
                    let Some(symbol) = reference.symbol_id() else {
                        continue;
                    };
                    if let Some((specifier, imported)) = self.imports.get(&symbol)
                        && imported == "*"
                        && self.is_start_module(specifier)
                    {
                        let (parent, _) = self.parent(node.id());
                        if !matches!(
                            self.semantic.nodes().kind(parent),
                            AstKind::StaticMemberExpression(_)
                                | AstKind::JSXMemberExpression(_)
                                | AstKind::ExportSpecifier(_)
                        ) {
                            return Err(self.error(
                                identifier.span,
                                "a Start namespace import may only be used as `namespace.member`",
                            ));
                        }
                        continue;
                    }
                    match self.symbol_role(symbol, &mut HashSet::new()) {
                        Some(StartRole::Factory(_)) => self.check_factory_use(node.id())?,
                        Some(StartRole::Builder(StartKind::ServerFn)) => {
                            self.check_builder_use(node.id())?;
                        }
                        _ => {}
                    }
                }
                AstKind::StaticMemberExpression(member) => {
                    if matches!(
                        self.namespace_member_role(&member.object, member.property.name.as_str()),
                        Some(StartRole::Factory(_))
                    ) {
                        self.check_factory_use(node.id())?;
                    }
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn is_alias_or_export(&self, parent: NodeId) -> bool {
        match self.semantic.nodes().kind(parent) {
            AstKind::VariableDeclarator(declarator) => {
                declarator.id.get_binding_identifier().is_some()
            }
            AstKind::ExportSpecifier(_) | AstKind::ExportDefaultDeclaration(_) => true,
            _ => false,
        }
    }

    fn check_factory_use(&self, node: NodeId) -> Result<(), StartDiagnostic> {
        let (parent, child) = self.parent(node);
        let called = matches!(
            self.semantic.nodes().kind(parent),
            AstKind::CallExpression(call) if call.callee.span() == child
        );
        if called || self.is_alias_or_export(parent) {
            return Ok(());
        }
        Err(self.error(
            child,
            "Start factories must be called directly; passing them as values cannot be compiled",
        ))
    }

    fn check_builder_use(&self, node: NodeId) -> Result<(), StartDiagnostic> {
        let (parent, child) = self.parent(node);
        if self.is_alias_or_export(parent) {
            return Ok(());
        }
        if let AstKind::StaticMemberExpression(member) = self.semantic.nodes().kind(parent) {
            let (call, member_span) = self.parent(parent);
            if member.property.name != "handler"
                || matches!(
                    self.semantic.nodes().kind(call),
                    AstKind::CallExpression(call) if call.callee.span() == member_span
                )
            {
                return Ok(());
            }
        }
        Err(self.error(
            child,
            "an unfinished createServerFn() builder must be chained directly or assigned to a \
             variable; builders returned from functions or passed as arguments cannot be compiled",
        ))
    }

    fn inspect(&self) -> Result<StartInspection, StartDiagnostic> {
        let mut inspection = StartInspection {
            functions: self
                .server_functions()?
                .into_iter()
                .map(|(function, ..)| function)
                .collect(),
            ..StartInspection::default()
        };
        self.collect_needs(&mut inspection);
        self.collect_exports(&mut inspection);
        Ok(inspection)
    }

    fn collect_needs(&self, inspection: &mut StartInspection) {
        let scoping = self.semantic.scoping();
        let mut needs = BTreeMap::new();
        for (symbol, (specifier, imported)) in &self.imports {
            if self.is_start_module(specifier) {
                continue;
            }
            let local = scoping.symbol_name(*symbol);
            for reference in scoping.get_resolved_references(*symbol) {
                if !reference.is_value() {
                    continue;
                }
                if imported != "*" {
                    needs.insert(local.to_owned(), (imported.clone(), specifier.clone()));
                } else if let AstKind::StaticMemberExpression(member) =
                    self.semantic.nodes().parent_kind(reference.node_id())
                {
                    let name = member.property.name.as_str();
                    needs.insert(format!("{local}.{name}"), (name.to_owned(), specifier.clone()));
                }
            }
        }
        inspection.needs = needs
            .into_iter()
            .map(|(local, (imported, specifier))| (local, imported, specifier))
            .collect();
    }

    fn export_symbol(&self, inspection: &mut StartInspection, exported: &str, symbol: SymbolId) {
        if let Some((specifier, imported)) = self.imports.get(&symbol) {
            if self.is_start_module(specifier) {
                if let Some(kind) = StartKind::from_factory(imported) {
                    inspection
                        .kinds
                        .push((exported.to_owned(), StartRole::Factory(kind)));
                }
            } else {
                inspection
                    .from
                    .push((exported.to_owned(), imported.clone(), specifier.clone()));
            }
        } else if let Some(role) = self.symbol_role(symbol, &mut HashSet::new()) {
            inspection.kinds.push((exported.to_owned(), role));
        }
    }

    fn collect_exports(&self, inspection: &mut StartInspection) {
        let root = self.semantic.scoping().root_scope_id();
        let lookup = |name: &str| {
            self.semantic
                .scoping()
                .iter_bindings_in(root)
                .find(|symbol| self.semantic.scoping().symbol_name(*symbol) == name)
        };
        for statement in self.body {
            match statement {
                Statement::ExportDeclaration(export) => {
                    if let Declaration::VariableDeclaration(declaration) = &export.declaration {
                        for declarator in &declaration.declarations {
                            if let Some(binding) = declarator.id.get_binding_identifier() {
                                self.export_symbol(inspection, &binding.name, binding.symbol_id());
                            }
                        }
                    }
                }
                Statement::ExportNamedDeclaration(export) => {
                    for specifier in &export.specifiers {
                        if let Some(symbol) = lookup(specifier.local.name().as_ref()) {
                            let exported = specifier.exported.name().to_string();
                            self.export_symbol(inspection, &exported, symbol);
                        }
                    }
                }
                Statement::ExportFromDeclaration(export) => {
                    let Some(source) = export.source.value.as_str() else {
                        continue;
                    };
                    for specifier in &export.specifiers {
                        let exported = specifier.exported.name().to_string();
                        let local = specifier.local.name().to_string();
                        if self.is_start_module(source) {
                            if let Some(kind) = StartKind::from_factory(&local) {
                                inspection
                                    .kinds
                                    .push((exported, StartRole::Factory(kind)));
                            }
                        } else {
                            inspection.from.push((exported, local, source.to_owned()));
                        }
                    }
                }
                Statement::ExportDefaultDeclaration(export) => {
                    let Some(expression) = export.declaration.as_expression() else {
                        continue;
                    };
                    if let Some(symbol) = self.symbol(expression) {
                        self.export_symbol(inspection, "default", symbol);
                    } else if let Some(role) = self.expression_role(expression) {
                        inspection.kinds.push(("default".to_owned(), role));
                    }
                }
                Statement::ExportAllDeclaration(export) if export.exported.is_none() => {
                    if let Some(source) = export.source.value.as_str() {
                        inspection.stars.push(source.to_owned());
                    }
                }
                _ => {}
            }
        }
    }

    fn transform(
        &self,
        environment: StartEnvironment,
        filename: &str,
        ids: &HashMap<String, String>,
    ) -> Result<String, StartDiagnostic> {
        self.check_escapes()?;
        let mut edits = Vec::new();
        let functions = self.server_functions()?;
        let client = environment == StartEnvironment::Client;
        self.rewrite_calls(environment, &mut edits)?;

        let scope_names: HashSet<&str> = self.semantic.scoping().symbol_names().collect();
        let mut helper = "__forgeStartRpc".to_owned();
        while scope_names.contains(helper.as_str()) {
            helper.push('_');
        }
        let mut provided = Vec::new();
        for (function, call, declarator, statement) in &functions {
            let id = ids.get(&function.export_name).ok_or_else(|| {
                self.error(call.span, "missing server function ID for this declaration")
            })?;
            let handler = call.arguments[0].span();
            let end = call.arguments.last().map_or(handler.end, |last| last.span().end);
            let pieces = if environment == StartEnvironment::Provider {
                let mut name = function.export_name.clone();
                while scope_names.contains(name.as_str()) {
                    name.push('_');
                }
                edits.push(Edit {
                    start: statement.start,
                    end: statement.start,
                    pieces: vec![Piece::Text(format!(
                        "const {name} = {helper}({{ id: {}, name: {}, filename: {} }}, (opts) => {}.__executeServer(opts));\n",
                        js_string(id),
                        js_string(&function.variable),
                        js_string(filename),
                        function.variable,
                    ))],
                });
                provided.push((name.clone(), function.export_name.clone(), *declarator));
                vec![
                    Piece::Text(format!("{name}, ")),
                    Piece::Source(handler.start, handler.end),
                ]
            } else {
                vec![Piece::Text(format!("{helper}({})", js_string(id)))]
            };
            edits.push(Edit {
                start: handler.start,
                end,
                pieces,
            });
        }
        if client {
            self.strip_server_routes(&mut edits)?;
        } else {
            self.strip_client_only_children(&mut edits);
        }
        if environment == StartEnvironment::Provider {
            self.strip_exports(&mut edits);
        }
        let required: HashSet<NodeId> = provided.iter().map(|(.., node)| *node).collect();
        self.eliminate_dead_code(environment, &required, &mut edits);

        if !functions.is_empty() {
            let (name, entry) = match environment {
                StartEnvironment::Client => ("createClientRpc", "client-rpc"),
                StartEnvironment::Ssr => ("createSsrRpc", "ssr-rpc"),
                StartEnvironment::Provider => ("createServerRpc", "server-rpc"),
            };
            let start = self.body.first().map_or(0, |statement| statement.span().start);
            edits.push(Edit {
                start,
                end: start,
                pieces: vec![Piece::Text(format!(
                    "import {{ {name} as {helper} }} from \"{}/{entry}\";\n",
                    self.module.framework.start_module()
                ))],
            });
        }
        sort_edits(&mut edits);
        let mut output = String::with_capacity(self.module.source.len());
        let length = u32::try_from(self.module.source.len()).unwrap_or(u32::MAX);
        self.render(&edits, 0, length, None, &mut output);
        if !provided.is_empty() {
            let list: Vec<_> = provided
                .iter()
                .map(|(local, exported, _)| format!("{local} as {exported}"))
                .collect();
            output.push_str("\nexport { ");
            output.push_str(&list.join(", "));
            output.push_str(" };\n");
        }
        Ok(output)
    }

    fn rewrite_calls(
        &self,
        environment: StartEnvironment,
        edits: &mut Vec<Edit>,
    ) -> Result<(), StartDiagnostic> {
        let client = environment == StartEnvironment::Client;
        for node in self.semantic.nodes().iter() {
            let AstKind::CallExpression(call) = node.kind() else {
                continue;
            };
            if let Some(StartRole::Factory(
                kind @ (StartKind::ServerOnly | StartKind::ClientOnly),
            )) = self.expression_role(&call.callee)
            {
                let (wanted, factory, side) = if kind == StartKind::ServerOnly {
                    (!client, "createServerOnlyFn", "server")
                } else {
                    (client, "createClientOnlyFn", "client")
                };
                let Some(argument) = call.arguments.first().and_then(|item| item.as_expression())
                else {
                    return Err(
                        self.error(call.span, format!("{factory}() requires a function argument"))
                    );
                };
                let replacement = if wanted {
                    let span = argument.span();
                    vec![
                        Piece::Text("(".to_owned()),
                        Piece::Source(span.start, span.end),
                        Piece::Text(")".to_owned()),
                    ]
                } else {
                    vec![Piece::Text(format!(
                        "(() => {{ throw new Error(\"{factory}() functions can only be called on the {side}!\") }})"
                    ))]
                };
                edits.push(self.replace_call(node.id(), call.span, replacement));
                continue;
            }
            let Expression::StaticMemberExpression(member) = unwrap(&call.callee) else {
                continue;
            };
            let Some(StartRole::Builder(kind)) = self.expression_role(&member.object) else {
                continue;
            };
            let method = member.property.name.as_str();
            let validator = matches!(method, "validator" | "inputValidator");
            let strip = client
                && match kind {
                    StartKind::ServerFn => validator,
                    StartKind::Middleware => validator || method == "server",
                    _ => false,
                };
            if strip {
                edits.push(Edit {
                    start: member.object.span().end,
                    end: call.span.end,
                    pieces: Vec::new(),
                });
            }
            if kind == StartKind::Isomorphic && matches!(method, "server" | "client") {
                let (parent, _) = self.parent(node.id());
                let extended = matches!(
                    self.semantic.nodes().kind(parent),
                    AstKind::StaticMemberExpression(outer)
                        if matches!(outer.property.name.as_str(), "server" | "client")
                );
                if !extended {
                    let target = if client { "client" } else { "server" };
                    let replacement = match self.implementation(call, target)? {
                        Some(span) => vec![
                            Piece::Text("(".to_owned()),
                            Piece::Source(span.start, span.end),
                            Piece::Text(")".to_owned()),
                        ],
                        None => vec![Piece::Text("(() => {})".to_owned())],
                    };
                    edits.push(self.replace_call(node.id(), call.span, replacement));
                }
            }
        }
        Ok(())
    }

    fn replace_call(&self, node: NodeId, span: Span, mut pieces: Vec<Piece>) -> Edit {
        if matches!(
            self.semantic.nodes().parent_kind(node),
            AstKind::ExpressionStatement(_)
        ) {
            pieces.insert(0, Piece::Text(";".to_owned()));
        }
        Edit {
            start: span.start,
            end: span.end,
            pieces,
        }
    }

    fn implementation(
        &self,
        mut call: &CallExpression<'a>,
        target: &str,
    ) -> Result<Option<Span>, StartDiagnostic> {
        loop {
            let Expression::StaticMemberExpression(member) = unwrap(&call.callee) else {
                return Ok(None);
            };
            if member.property.name == target {
                let Some(argument) = call.arguments.first().and_then(|item| item.as_expression())
                else {
                    return Err(self.error(
                        call.span,
                        format!("createIsomorphicFn().{target}() requires a function argument"),
                    ));
                };
                return Ok(Some(argument.span()));
            }
            let Expression::CallExpression(inner) = unwrap(&member.object) else {
                return Ok(None);
            };
            call = inner;
        }
    }

    fn route_options(&self, call: &'a CallExpression<'a>) -> Option<&'a Expression<'a>> {
        let name = |expression: &Expression<'a>| -> Option<String> {
            let Expression::Identifier(identifier) = unwrap(expression) else {
                return None;
            };
            Some(
                self.symbol(expression)
                    .and_then(|symbol| self.imports.get(&symbol))
                    .map_or_else(|| identifier.name.to_string(), |(_, name)| name.clone()),
            )
        };
        let curried = [
            "createFileRoute",
            "createLazyFileRoute",
            "createRootRouteWithContext",
            "createLazyRoute",
        ];
        let is_route = match unwrap(&call.callee) {
            Expression::CallExpression(inner) => {
                name(&inner.callee).is_some_and(|name| curried.contains(&name.as_str()))
            }
            callee => name(callee).is_some_and(|name| {
                ROUTE_FACTORIES.contains(&name.as_str()) && !curried.contains(&name.as_str())
            }),
        };
        is_route
            .then(|| call.arguments.first()?.as_expression())
            .flatten()
    }

    fn object(&self, expression: &'a Expression<'a>) -> Option<&'a ObjectExpression<'a>> {
        match unwrap(expression) {
            Expression::ObjectExpression(object) => Some(object),
            Expression::Identifier(_) => {
                let declaration = self
                    .semantic
                    .scoping()
                    .symbol_declaration(self.symbol(expression)?);
                let AstKind::VariableDeclarator(declarator) =
                    self.semantic.nodes().kind(declaration)
                else {
                    return None;
                };
                match unwrap(declarator.init.as_ref()?) {
                    Expression::ObjectExpression(object) => Some(object),
                    _ => None,
                }
            }
            _ => None,
        }
    }

    /// A property name, following computed keys bound to string constants.
    fn key_name(&self, key: &PropertyKey<'a>) -> Option<String> {
        if let Some(name) = key.static_name() {
            return name.as_str().map(str::to_owned);
        }
        let mut expression = key.as_expression()?;
        let mut seen = HashSet::new();
        loop {
            if let Expression::StringLiteral(literal) = unwrap(expression) {
                return literal.value.as_str().map(str::to_owned);
            }
            let symbol = self.symbol(expression)?;
            if !seen.insert(symbol) {
                return None;
            }
            let declaration = self.semantic.scoping().symbol_declaration(symbol);
            let AstKind::VariableDeclarator(declarator) = self.semantic.nodes().kind(declaration)
            else {
                return None;
            };
            expression = declarator.init.as_ref()?;
        }
    }

    /// Client bundles never carry a route's `server` option.
    fn strip_server_routes(&self, edits: &mut Vec<Edit>) -> Result<(), StartDiagnostic> {
        let mut routed = false;
        let mut api_only = true;
        let mut removed = HashSet::new();
        for node in self.semantic.nodes().iter() {
            let AstKind::CallExpression(call) = node.kind() else {
                continue;
            };
            let Some(options) = self.route_options(call) else {
                continue;
            };
            routed = true;
            let Some(object) = self.object(options) else {
                api_only = false;
                continue;
            };
            for property in &object.properties {
                let ObjectPropertyKind::ObjectProperty(property) = property else {
                    api_only = false;
                    continue;
                };
                if !self
                    .key_name(&property.key)
                    .is_some_and(|name| name == "server")
                {
                    api_only = false;
                    continue;
                }
                if removed.insert(property.span.start) {
                    edits.push(Edit {
                        start: property.span.start,
                        end: after_comma(self.module.source, property.span.end),
                        pieces: Vec::new(),
                    });
                }
            }
        }
        if !routed {
            return Ok(());
        }
        // An API-only route file's otherwise unused imports exist for its server handlers.
        if api_only && !removed.is_empty() {
            for statement in self.body {
                if let Statement::ImportDeclaration(declaration) = statement
                    && declaration.specifiers.iter().flatten().all(|specifier| {
                        let symbol = match specifier {
                            ImportDeclarationSpecifier::ImportSpecifier(item) => &item.local,
                            ImportDeclarationSpecifier::ImportDefaultSpecifier(item) => &item.local,
                            ImportDeclarationSpecifier::ImportNamespaceSpecifier(item) => &item.local,
                        }
                        .symbol_id();
                        self.semantic
                            .scoping()
                            .get_resolved_references(symbol)
                            .next()
                            .is_none()
                    })
                {
                    edits.push(Edit {
                        start: declaration.span.start,
                        end: declaration.span.end,
                        pieces: Vec::new(),
                    });
                }
            }
        }
        for node in self.semantic.nodes().iter() {
            let AstKind::ObjectProperty(property) = node.kind() else {
                continue;
            };
            if !property.key.static_name().is_some_and(|name| name == "server")
                || removed.contains(&property.span.start)
                || edits.iter().any(|edit| {
                    edit.pieces.is_empty()
                        && edit.start <= property.span.start
                        && property.span.end <= edit.end
                })
            {
                continue;
            }
            let Some(value) = self.object(&property.value) else {
                continue;
            };
            let handles = value.properties.iter().any(|property| {
                matches!(
                    property,
                    ObjectPropertyKind::ObjectProperty(property)
                        if property.key.static_name().is_some_and(|name| name == "handlers")
                )
            });
            if handles {
                return Err(self.error(
                    property.span,
                    "server route handlers must be written inline in the route options object",
                ));
            }
        }
        Ok(())
    }

    fn strip_client_only_children(&self, edits: &mut Vec<Edit>) {
        let router = self.module.framework.router_module();
        for node in self.semantic.nodes().iter() {
            let AstKind::JSXElement(element) = node.kind() else {
                continue;
            };
            let JSXElementName::IdentifierReference(name) = &element.opening_element.name else {
                continue;
            };
            let imported = self
                .semantic
                .scoping()
                .get_reference(name.reference_id())
                .symbol_id()
                .and_then(|symbol| self.imports.get(&symbol));
            if !imported.is_some_and(|(source, name)| source == router && name == "ClientOnly") {
                continue;
            }
            if let Some(closing) = &element.closing_element {
                edits.push(Edit {
                    start: element.opening_element.span.end,
                    end: closing.span.start,
                    pieces: Vec::new(),
                });
            }
        }
    }

    fn strip_exports(&self, edits: &mut Vec<Edit>) {
        let mut remove = |start: u32, end: u32| {
            edits.push(Edit {
                start,
                end,
                pieces: Vec::new(),
            });
        };
        for statement in self.body {
            match statement {
                Statement::ExportDeclaration(export) => {
                    remove(export.span.start, export.declaration.span().start);
                }
                Statement::ExportNamedDeclaration(export) => {
                    remove(export.span.start, export.span.end);
                }
                Statement::ExportFromDeclaration(export) => {
                    remove(export.span.start, export.span.end);
                }
                Statement::ExportDefaultDeclaration(export) => match &export.declaration {
                    ExportDefaultDeclarationKind::FunctionDeclaration(function)
                        if function.id.is_some() =>
                    {
                        remove(export.span.start, function.span.start);
                    }
                    ExportDefaultDeclarationKind::ClassDeclaration(class) if class.id.is_some() => {
                        remove(export.span.start, class.span.start);
                    }
                    declaration => {
                        if matches!(
                            declaration.as_expression(),
                            Some(Expression::Identifier(_))
                        ) {
                            remove(export.span.start, export.span.end);
                        }
                    }
                },
                _ => {}
            }
        }
    }

    fn removable_units(
        &self,
        environment: StartEnvironment,
    ) -> BTreeMap<NodeId, Unit> {
        let scoping = self.semantic.scoping();
        let nodes = self.semantic.nodes();
        let provider = environment == StartEnvironment::Provider;
        let mut units: BTreeMap<NodeId, Unit> = BTreeMap::new();
        for symbol in scoping.symbol_ids() {
            let mut node = scoping.symbol_declaration(symbol);
            if let Some((..)) = self.imports.get(&symbol) {
                // Semantic may record the declaration instead of the specifier.
                node = nodes
                    .iter()
                    .find(|candidate| match candidate.kind() {
                        AstKind::ImportSpecifier(item) => item.local.symbol_id() == symbol,
                        AstKind::ImportDefaultSpecifier(item) => item.local.symbol_id() == symbol,
                        AstKind::ImportNamespaceSpecifier(item) => item.local.symbol_id() == symbol,
                        _ => false,
                    })
                    .map_or(node, oxc_semantic::AstNode::id);
            }
            let exported = |declaration: NodeId| {
                !provider
                    && matches!(
                        nodes.parent_kind(declaration),
                        AstKind::ExportDeclaration(_) | AstKind::ExportDefaultDeclaration(_)
                    )
            };
            let removable = match nodes.kind(node) {
                AstKind::ImportSpecifier(_)
                | AstKind::ImportDefaultSpecifier(_)
                | AstKind::ImportNamespaceSpecifier(_) => true,
                AstKind::VariableDeclarator(_) => {
                    let declaration = nodes.parent_id(node);
                    !exported(declaration)
                        && matches!(
                            nodes.parent_kind(declaration),
                            AstKind::Program(_)
                                | AstKind::ExportDeclaration(_)
                                | AstKind::BlockStatement(_)
                                | AstKind::FunctionBody(_)
                        )
                }
                AstKind::Function(function) => function.is_declaration() && !exported(node),
                AstKind::Class(class) => class.is_declaration() && !exported(node),
                _ => false,
            };
            if removable {
                units
                    .entry(node)
                    .or_insert_with(|| Unit {
                        symbols: Vec::new(),
                        span: nodes.kind(node).span(),
                    })
                    .symbols
                    .push(symbol);
            }
        }
        units
    }

    /// Removes bindings that were used before the rewrite and are unreachable after it.
    fn eliminate_dead_code(
        &self,
        environment: StartEnvironment,
        required: &HashSet<NodeId>,
        edits: &mut Vec<Edit>,
    ) {
        sort_edits(edits);
        let scoping = self.semantic.scoping();
        let nodes = self.semantic.nodes();
        let units = self.removable_units(environment);
        let positions = |symbol: SymbolId| {
            scoping
                .get_resolved_references(symbol)
                .filter(|reference| reference.is_value())
                .map(move |reference| nodes.kind(reference.node_id()).span().start)
        };
        let referenced = |unit: &Unit| {
            unit.symbols.iter().any(|symbol| {
                positions(*symbol)
                    .any(|position| position < unit.span.start || position >= unit.span.end)
            })
        };
        let eligible: BTreeMap<NodeId, &Unit> = units
            .iter()
            .filter(|(_, unit)| referenced(unit))
            .map(|(node, unit)| (*node, unit))
            .collect();

        let mut edges: HashMap<NodeId, Vec<NodeId>> = HashMap::new();
        let mut queue: VecDeque<NodeId> = required.iter().copied().collect();
        for (node, unit) in &eligible {
            for symbol in &unit.symbols {
                for position in positions(*symbol) {
                    if !is_kept(edits, position) {
                        continue;
                    }
                    let owner = eligible
                        .iter()
                        .filter(|(_, owner)| {
                            owner.span.start <= position && position < owner.span.end
                        })
                        .min_by_key(|(_, owner)| owner.span.end - owner.span.start)
                        .map(|(owner, _)| *owner);
                    match owner {
                        Some(owner) => edges.entry(owner).or_default().push(*node),
                        None => queue.push_back(*node),
                    }
                }
            }
        }
        let mut live = HashSet::new();
        while let Some(node) = queue.pop_front() {
            if live.insert(node) {
                queue.extend(edges.get(&node).into_iter().flatten().copied());
            }
        }
        let dead: HashSet<NodeId> = eligible
            .keys()
            .filter(|node| !live.contains(node))
            .copied()
            .collect();
        if dead.is_empty() {
            return;
        }
        let dead_spans: HashSet<u32> = dead.iter().map(|node| eligible[node].span.start).collect();
        let unused: HashSet<u32> = units
            .iter()
            .filter(|(node, _)| !eligible.contains_key(node))
            .map(|(_, unit)| unit.span.start)
            .collect();

        let mut handled = HashSet::new();
        for node in &dead {
            match nodes.kind(*node) {
                AstKind::Function(function) => edits.push(Edit {
                    start: function.span.start,
                    end: function.span.end,
                    pieces: Vec::new(),
                }),
                AstKind::Class(class) => edits.push(Edit {
                    start: class.span.start,
                    end: class.span.end,
                    pieces: Vec::new(),
                }),
                AstKind::VariableDeclarator(_) => {
                    let parent = nodes.parent_id(*node);
                    let AstKind::VariableDeclaration(declaration) = nodes.kind(parent) else {
                        continue;
                    };
                    if !handled.insert(declaration.span.start) {
                        continue;
                    }
                    let mut pieces = Vec::new();
                    for declarator in &declaration.declarations {
                        if dead_spans.contains(&declarator.span.start) {
                            continue;
                        }
                        pieces.push(Piece::Text(if pieces.is_empty() {
                            format!("{} ", declaration.kind.as_str())
                        } else {
                            ", ".to_owned()
                        }));
                        pieces.push(Piece::Source(declarator.span.start, declarator.span.end));
                    }
                    if !pieces.is_empty() {
                        pieces.push(Piece::Text(";".to_owned()));
                    }
                    edits.push(Edit {
                        start: declaration.span.start,
                        end: declaration.span.end,
                        pieces,
                    });
                }
                _ => {}
            }
        }
        self.eliminate_imports(&dead_spans, &unused, edits);
    }

    fn eliminate_imports(
        &self,
        dead: &HashSet<u32>,
        unused: &HashSet<u32>,
        edits: &mut Vec<Edit>,
    ) {
        for statement in self.body {
            let Statement::ImportDeclaration(declaration) = statement else {
                continue;
            };
            let Some(specifiers) = &declaration.specifiers else {
                continue;
            };
            if !specifiers
                .iter()
                .any(|specifier| dead.contains(&specifier.span().start))
            {
                continue;
            }
            let source = self.module.source;
            let text = |span: Span| source[span.start as usize..span.end as usize].to_owned();
            let mut clauses = Vec::new();
            let mut named = Vec::new();
            for specifier in specifiers {
                let start = specifier.span().start;
                if dead.contains(&start) || unused.contains(&start) {
                    continue;
                }
                match specifier {
                    ImportDeclarationSpecifier::ImportSpecifier(item) => {
                        if !item.import_kind.is_type() {
                            named.push(text(item.span));
                        }
                    }
                    other => clauses.push(text(other.span())),
                }
            }
            // A specifier that only types use would keep the module loaded.
            let has_values = !clauses.is_empty() || !named.is_empty();
            let pieces = if has_values {
                if !named.is_empty() {
                    clauses.push(format!("{{ {} }}", named.join(", ")));
                }
                let tail = text(Span::new(declaration.source.span.start, declaration.span.end));
                vec![Piece::Text(format!(
                    "import {} from {tail}",
                    clauses.join(", ")
                ))]
            } else {
                Vec::new()
            };
            edits.push(Edit {
                start: declaration.span.start,
                end: declaration.span.end,
                pieces,
            });
        }
    }

    fn render(
        &self,
        edits: &[Edit],
        start: u32,
        end: u32,
        parent: Option<usize>,
        output: &mut String,
    ) {
        let source = self.module.source;
        let mut position = start;
        for (index, edit) in edits.iter().enumerate() {
            if edit.start < position
                || edit.end > end
                || parent.is_some_and(|parent| index <= parent)
            {
                continue;
            }
            output.push_str(&source[position as usize..edit.start as usize]);
            let before = output.len();
            for piece in &edit.pieces {
                match piece {
                    Piece::Text(text) => output.push_str(text),
                    Piece::Source(from, to) => {
                        self.render(edits, *from, *to, Some(index), output);
                    }
                }
            }
            // Keep later line numbers stable for bundler diagnostics.
            let lines = |text: &str| text.matches('\n').count();
            let original = lines(&source[edit.start as usize..edit.end as usize]);
            for _ in lines(&output[before..])..original {
                output.push('\n');
            }
            position = edit.end;
        }
        output.push_str(&source[position as usize..end as usize]);
    }
}

fn sort_edits(edits: &mut [Edit]) {
    edits.sort_by_key(|edit| (edit.start, edit.start != edit.end, u32::MAX - edit.end));
}

/// Whether a source position survives the (sorted) edits.
fn is_kept(edits: &[Edit], position: u32) -> bool {
    let Some((index, edit)) = edits
        .iter()
        .enumerate()
        .find(|(_, edit)| edit.start <= position && position < edit.end)
    else {
        return true;
    };
    edit.pieces.iter().any(|piece| {
        matches!(piece, Piece::Source(from, to)
            if *from <= position && position < *to && is_kept(&edits[index + 1..], position))
    })
}

fn unwrap<'e, 'a>(mut expression: &'e Expression<'a>) -> &'e Expression<'a> {
    loop {
        expression = match expression {
            Expression::ParenthesizedExpression(inner) => &inner.expression,
            Expression::TSAsExpression(inner) => &inner.expression,
            Expression::TSSatisfiesExpression(inner) => &inner.expression,
            Expression::TSNonNullExpression(inner) => &inner.expression,
            Expression::TSInstantiationExpression(inner) => &inner.expression,
            other => return other,
        };
    }
}

fn after_comma(source: &str, end: u32) -> u32 {
    let rest = &source.as_bytes()[end as usize..];
    let mut index = 0;
    while index < rest.len() {
        match rest[index] {
            byte if byte.is_ascii_whitespace() => index += 1,
            b',' => return end + u32::try_from(index + 1).unwrap_or(0),
            b'/' if rest.get(index + 1) == Some(&b'/') => {
                while index < rest.len() && rest[index] != b'\n' {
                    index += 1;
                }
            }
            b'/' if rest.get(index + 1) == Some(&b'*') => {
                index += 2;
                while index + 1 < rest.len() && &rest[index..index + 2] != b"*/" {
                    index += 1;
                }
                index += 2;
            }
            _ => break,
        }
    }
    end
}
