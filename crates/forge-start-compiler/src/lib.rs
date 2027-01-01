//! Analyze `createServerFn` calls and emit isolated `TanStack` Start modules.

use std::{
    collections::{HashMap, HashSet},
    error::Error,
    fmt,
    fmt::Write as _,
};

use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Declaration, Expression, IdentifierReference,
        ImportDeclaration, ImportDeclarationSpecifier, ImportSpecifier, ObjectPropertyKind,
        Program, PropertyKey, Statement, VariableDeclaration, VariableDeclarationKind,
    },
};
use oxc_diagnostics::Diagnostics;
use oxc_parser::Parser;
use oxc_semantic::{Scoping, Semantic, SemanticBuilder, SymbolId};
use oxc_span::{GetSpan, SourceType, Span};

mod environment;
mod lower_graph;
mod route_handler;
mod transform;

pub use transform::{
    StartDiagnostic, StartEnvironment, StartInspection, StartKind, StartModule, StartRole,
    StartServerFunction, inspect_start_module, transform_start_module,
};
pub use environment::{
    EnvironmentTarget, EnvironmentTransformError, transform_environment_functions,
};
pub use route_handler::{lower_route_handler, lower_route_handler_for_framework};

const FACTORY: &str = "createServerFn";

/// Selects the `TanStack` Start and Router package family to recognize and emit.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub enum Framework {
    /// `@tanstack/react-start` and `@tanstack/react-router`.
    #[default]
    React,
    /// `@tanstack/vue-start` and `@tanstack/vue-router`.
    Vue,
    /// `@tanstack/solid-start` and `@tanstack/solid-router`.
    Solid,
}

impl Framework {
    const fn start_module(self) -> &'static str {
        match self {
            Self::React => "@tanstack/react-start",
            Self::Vue => "@tanstack/vue-start",
            Self::Solid => "@tanstack/solid-start",
        }
    }

    const fn router_module(self) -> &'static str {
        match self {
            Self::React => "@tanstack/react-router",
            Self::Vue => "@tanstack/vue-router",
            Self::Solid => "@tanstack/solid-router",
        }
    }
}

/// TypeScript parser mode. Both variants parse ECMAScript modules.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Syntax {
    /// TypeScript without JSX.
    Ts,
    /// TypeScript with JSX.
    Tsx,
}

/// A half-open UTF-8 byte range in the original source.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub struct SourceSpan {
    pub start: u32,
    pub end: u32,
}

impl SourceSpan {
    fn from_oxc(span: Span) -> Self {
        Self {
            start: span.start,
            end: span.end,
        }
    }
}

/// One call to the imported factory, not the fluent chain that may follow it.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct ServerFunctionCall {
    /// The local import name, including aliases and namespace names.
    pub local_name: String,
    /// The import specifier that introduces the binding.
    pub import_span: SourceSpan,
    /// The callee expression as written.
    pub callee_span: SourceSpan,
    /// The factory invocation, including arguments and type arguments.
    pub call_span: SourceSpan,
}

/// Owned result of analyzing one module.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct Analysis {
    /// Matches ordered by byte offset, with outer calls first at the same offset.
    pub calls: Vec<ServerFunctionCall>,
    /// One structural inspection per matched factory call, in the same order as `calls`.
    pub inspections: Vec<ServerFunctionInspection>,
}

/// Structural outcome for one lexically resolved factory call.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct ServerFunctionInspection {
    pub factory_span: SourceSpan,
    pub outcome: Result<ServerFunctionPlan, UnsupportedServerFunction>,
}

/// Syntax needed to lower a direct named `export const` declaration later.
/// This does not certify types, captures, or runtime behavior.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct ServerFunctionPlan {
    pub export_name: String,
    pub method: ServerFunctionMethod,
    pub binding_span: SourceSpan,
    pub initializer_span: SourceSpan,
    /// The inline arrow or function expression passed to `.handler(...)`.
    pub handler_span: SourceSpan,
    /// The expression passed to `.validator(...)` or `.inputValidator(...)`, if present.
    pub validator_span: Option<SourceSpan>,
}

/// A supported server function method. Omitted methods resolve to `Get`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ServerFunctionMethod {
    Get,
    Post,
}

/// Why a resolved factory call has no structural plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum UnsupportedServerFunction {
    /// The chain is not the direct initializer of a top-level named `export const` binding.
    UnsupportedBinding,
    /// Factory options are not omitted, `{}`, or a single static `method` property.
    UnsupportedOptions,
    /// The method is not a literal `GET` or `POST`.
    UnsupportedMethod,
    /// The chain uses an unsupported member, call form, or step order.
    UnsupportedChain,
    /// The initializer has no terminal `.handler(...)`.
    MissingHandler,
    /// The handler argument is not one inline arrow or function expression.
    UnsupportedHandler,
    /// The validator does not receive exactly one non-spread expression.
    UnsupportedValidator,
}

/// A parser or semantic syntax diagnostic and its source labels.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct SyntaxDiagnostic {
    pub message: String,
    pub spans: Vec<SourceSpan>,
}

/// Analysis failed due to invalid syntax; no partial matches are returned.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct AnalysisError {
    pub diagnostics: Vec<SyntaxDiagnostic>,
}

impl fmt::Display for AnalysisError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        if let Some(first) = self.diagnostics.first() {
            write!(formatter, "Invalid TypeScript syntax: {}", first.message)
        } else {
            formatter.write_str("Invalid TypeScript syntax")
        }
    }
}

impl Error for AnalysisError {}

/// Why an isolated server function module could not be emitted.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub enum ServerFunctionLoweringError {
    /// Oxc rejected the source syntax.
    Syntax(AnalysisError),
    /// The module is not entirely within the isolated lowering subset.
    UnsupportedModule,
    /// The lowering graph contains an invalid or unsupported binding.
    UnsupportedGraphBinding(String),
    /// A middleware predicate cannot safely be evaluated in multiple modules.
    UnstableMiddlewarePredicate,
    /// A shared dynamic provider has an unproven runtime import.
    SharedDynamicMiddlewareRuntimeImport,
    /// The ID is empty or contains bytes outside `[A-Za-z0-9_-]`.
    InvalidFunctionId,
}

impl fmt::Display for ServerFunctionLoweringError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Syntax(error) => error.fmt(formatter),
            Self::UnsupportedModule => {
                formatter.write_str("Unsupported isolated server function module")
            }
            Self::UnsupportedGraphBinding(detail) => {
                write!(formatter, "Unsupported lowering graph binding: {detail}")
            }
            Self::UnstableMiddlewarePredicate => formatter.write_str(
                "Unstable middleware predicate would be evaluated more than once; use a predicate built from boolean constants or move the decision into middleware callbacks",
            ),
            Self::SharedDynamicMiddlewareRuntimeImport => formatter.write_str(
                "shared dynamic middleware cannot use runtime imports until their module graph is proven safe; remove the import or move the decision into middleware callbacks",
            ),
            Self::InvalidFunctionId => {
                formatter.write_str("Server function ID must match [A-Za-z0-9_-]+")
            }
        }
    }
}

impl Error for ServerFunctionLoweringError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Syntax(error) => Some(error),
            _ => None,
        }
    }
}

/// Error returned by browser caller lowering.
pub type BrowserCallerError = ServerFunctionLoweringError;

/// Emits a separate JavaScript module for one isolated, direct server function.
///
/// Targets `@tanstack/react-start` 1.170.1 and `@tanstack/start-client-core`
/// 1.170.40, using the browser `createServerFn({ method }).handler(createClientRpc(id))`
/// contract. The caller must supply a stable ID shared by its provider and
/// configure the runtime's server-function base. No provider is emitted.
///
/// # Errors
///
/// Rejects invalid syntax, IDs outside `[A-Za-z0-9_-]+`, and modules other than
/// a single named factory import followed by a single direct `export const`
/// server function with an inline handler and optionally one `.validator(...)`.
/// The validator may be inline or reference one preceding private function
/// declaration or `const` initialized directly with a function.
/// One additional leading named value import from a relative `.server` module
/// is allowed when its binding is used only in the inline handler.
/// An imported `createMiddleware` factory may create local function middleware
/// with inline JavaScript client callbacks, inline server callbacks, and arrays
/// of earlier middleware.
/// A supported validator may appear before or after that middleware call.
/// Callers keep the middleware graph when it has a client phase, but omit
/// server callbacks, the server-only import, validator, and handler.
pub fn lower_browser_caller(
    source: &str,
    syntax: Syntax,
    function_id: String,
) -> Result<String, BrowserCallerError> {
    lower_browser_caller_for_framework(source, syntax, function_id, Framework::React)
}

/// Like [`lower_browser_caller`], but matches and emits the selected framework.
///
/// # Errors
///
/// Rejects invalid syntax, invalid function IDs, and unsupported modules.
pub fn lower_browser_caller_for_framework(
    source: &str,
    syntax: Syntax,
    function_id: String,
    framework: Framework,
) -> Result<String, BrowserCallerError> {
    lower_caller(
        source,
        syntax,
        function_id,
        "client-rpc",
        "createClientRpc",
        framework,
    )
}

/// Emits the JavaScript SSR caller for the same isolated subset as [`lower_browser_caller`].
/// The pinned `TanStack` runtime resolves `function_id` to the private provider.
///
/// # Errors
///
/// Rejects invalid syntax, invalid function IDs, and unsupported modules.
pub fn lower_ssr_caller(
    source: &str,
    syntax: Syntax,
    function_id: &str,
) -> Result<String, ServerFunctionLoweringError> {
    lower_ssr_caller_for_framework(source, syntax, function_id, Framework::React)
}

/// Like [`lower_ssr_caller`], but matches and emits the selected framework.
///
/// # Errors
///
/// Rejects invalid syntax, invalid function IDs, and unsupported modules.
pub fn lower_ssr_caller_for_framework(
    source: &str,
    syntax: Syntax,
    function_id: &str,
    framework: Framework,
) -> Result<String, ServerFunctionLoweringError> {
    lower_caller(
        source,
        syntax,
        function_id,
        "ssr-rpc",
        "createSsrRpc",
        framework,
    )
}

/// A private provider module and the named RPC export to register for its function ID.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct ServerProvider {
    /// Generated module source in the input TS or TSX syntax.
    pub code: String,
    /// The provider's only export, which the runtime resolver should load.
    pub export_name: String,
}

/// A provider associated with its original exported binding and supplied ID.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NamedServerProvider {
    pub binding: String,
    pub id: String,
    pub provider: ServerProvider,
}

/// Browser and SSR modules and private providers in source order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ServerFunctionModule {
    pub browser: String,
    pub ssr: String,
    pub providers: Vec<NamedServerProvider>,
}

/// Lowers a single action whose middleware import has been verified by the caller.
///
/// # Errors
///
/// Rejects invalid syntax and actions outside the isolated imported-middleware subset.
pub fn lower_imported_middleware_action(
    source: &str,
    syntax: Syntax,
    filename: &str,
    projected_import: &str,
    framework: Framework,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    lower_many_imported_middleware_actions(
        source,
        syntax,
        filename,
        projected_import,
        framework,
    )
}

fn lower_imported_middleware_action_legacy(
    source: &str,
    syntax: Syntax,
    filename: &str,
    projected_import: &str,
    framework: Framework,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    if filename.contains('\0') || projected_import.is_empty() {
        return Err(UnsupportedModule);
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if program.hashbang.is_some()
        || !program.directives.is_empty()
        || scoping.root_scope_flags().contains_direct_eval()
    {
        return Err(UnsupportedModule);
    }
    let [
        Statement::ImportDeclaration(start),
        Statement::ImportDeclaration(import),
        Statement::ExportDeclaration(export),
    ] = program.body.as_slice()
    else {
        return Err(UnsupportedModule);
    };
    if !valid_start_import(start, false, framework.start_module()) {
        return Err(UnsupportedModule);
    }
    let (binding, named) = imported_middleware_binding(import).ok_or(UnsupportedModule)?;
    let symbol = binding.symbol;
    let (handler, declaration) = exported_handler(&export.declaration).ok_or(UnsupportedModule)?;
    let (factory, roots) = isolated_handler_factory(
        handler,
        None,
        &[binding],
        PredicateScope {
            scoping,
            aliases: &[],
        },
    )
    .ok_or(UnsupportedModule)?;
    let roots = roots.ok_or(UnsupportedModule)?;
    if roots.is_runtime()
        || roots.symbols.as_slice() != [symbol]
        || scoping.get_resolved_references(symbol).count() != 1
    {
        return Err(UnsupportedModule);
    }
    let plan = inspect_isolated_factory(&semantic, factory, true, framework.start_module())
        .filter(|plan| plan.initializer_span == SourceSpan::from_oxc(handler.span))
        .ok_or(UnsupportedModule)?;
    let start_import =
        source_slice(source, SourceSpan::from_oxc(start.span)).ok_or(UnsupportedModule)?;
    let original_import =
        source_slice(source, SourceSpan::from_oxc(import.span)).ok_or(UnsupportedModule)?;
    let action_factory =
        source_slice(source, SourceSpan::from_oxc(factory.span)).ok_or(UnsupportedModule)?;
    let id = base64url(filename.as_bytes());
    validate_function_id(&id)?;
    let local = named.local.name.as_str();
    let imported = js_string(named.imported.name().as_str());
    let projected = js_string(projected_import);
    let start_module = framework.start_module();
    let export_name = &plan.export_name;
    let caller = |path: &str, rpc_factory: &str, middleware_import: &str| {
        let rpc = fresh_module_name(scoping, rpc_factory);
        format!(
            "{start_import}\n{middleware_import}\nimport {{ {rpc_factory} as {rpc} }} from \"{start_module}/{path}\";\nexport const {export_name} = {action_factory}.middleware([{local}]).handler({rpc}(\"{id}\"));\n"
        )
    };
    let before_handler = source
        .get(declaration.start as usize..plan.handler_span.start as usize)
        .ok_or(UnsupportedModule)?;
    let after_handler = source
        .get(plan.handler_span.start as usize..declaration.end as usize)
        .ok_or(UnsupportedModule)?;
    let rpc_factory = fresh_module_name(scoping, "__forgeServerRpc");
    let rpc = fresh_module_name(scoping, "__forgeExtractedRpc");
    let callback_options = fresh_module_name(scoping, "options");
    let name = js_string(export_name);
    let filename = js_string(filename);
    let provider_export = format!("{export_name}_createServerFn_handler");
    let provider = format!(
        "{start_import}\n{original_import}\nimport {{ createServerRpc as {rpc_factory} }} from \"{start_module}/server-rpc\";\nconst {rpc} = {rpc_factory}({{ id: \"{id}\", name: {name}, filename: {filename} }}, ({callback_options}) => {export_name}.__executeServer({callback_options}));\n{before_handler}{rpc}, {after_handler}\nexport {{ {rpc} as {provider_export} }};\n"
    );
    Ok(ServerFunctionModule {
        browser: caller(
            "client-rpc",
            "createClientRpc",
            &format!("import {{ {imported} as {local} }} from {projected};"),
        ),
        ssr: caller("ssr-rpc", "createSsrRpc", original_import),
        providers: vec![NamedServerProvider {
            binding: export_name.clone(),
            id,
            provider: ServerProvider {
                code: provider,
                export_name: provider_export,
            },
        }],
    })
}

fn imported_middleware_binding<'node, 'ast>(
    import: &'node ImportDeclaration<'ast>,
) -> Option<(MiddlewareBinding, &'node ImportSpecifier<'ast>)> {
    if !valid_middleware_import(import) {
        return None;
    }
    let [ImportDeclarationSpecifier::ImportSpecifier(named)] = import
        .specifiers
        .as_ref()
        .map(|specifiers| specifiers.as_slice())?
    else {
        return None;
    };
    if named.import_kind.is_type() {
        return None;
    }
    let symbol = named.local.symbol_id.get()?;
    let empty_span = SourceSpan { start: 0, end: 0 };
    let binding = MiddlewareBinding {
        symbol,
        declaration: empty_span,
        factory: empty_span,
        nested: None,
        client: None,
        server: None,
    };
    Some((binding, named))
}

fn valid_middleware_import(import: &ImportDeclaration<'_>) -> bool {
    let Some(specifier) = import.source.value.as_str() else {
        return false;
    };
    !import.import_kind.is_type()
        && import.with_clause.is_none()
        && import.phase.is_none()
        && !specifier.is_empty()
        && !specifier.starts_with('/')
        && !specifier.contains(['?', '#', '\\', ':'])
        && !specifier.chars().any(char::is_control)
}

/// Lowers a proven shared imported selector using a validated browser leaf.
///
/// The host is responsible for target resolution and graph re-entry checks.
///
/// # Errors
///
/// Rejects invalid syntax, mismatched exports, and unsupported modules.
pub fn lower_many_mapped_middleware_selector(
    source: &str,
    browser_source: &str,
    server_source: &str,
    syntax: Syntax,
    filename: &str,
    framework: Framework,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let proof =
        analyze_imported_middleware_selector(source, syntax, framework).ok_or(UnsupportedModule)?;
    let browser_allocator = Allocator::default();
    let browser_program = parse_module(&browser_allocator, browser_source, syntax)
        .map_err(ServerFunctionLoweringError::Syntax)?;
    module_semantic(&browser_program).map_err(ServerFunctionLoweringError::Syntax)?;
    if browser_program.hashbang.is_some() || !browser_program.directives.is_empty() {
        return Err(UnsupportedModule);
    }
    let [Statement::ExportDeclaration(export)] = browser_program.body.as_slice() else {
        return Err(UnsupportedModule);
    };
    let Declaration::VariableDeclaration(declaration) = &export.declaration else {
        return Err(UnsupportedModule);
    };
    let [declarator] = declaration.declarations.as_slice() else {
        return Err(UnsupportedModule);
    };
    let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
        return Err(UnsupportedModule);
    };
    let Some(Expression::BooleanLiteral(literal)) = &declarator.init else {
        return Err(UnsupportedModule);
    };
    if declaration.kind != VariableDeclarationKind::Const
        || declaration.declare
        || binding.name != proof.imported_name()
    {
        return Err(UnsupportedModule);
    }

    let server_allocator = Allocator::default();
    let server_program = parse_module(&server_allocator, server_source, syntax)
        .map_err(ServerFunctionLoweringError::Syntax)?;
    module_semantic(&server_program).map_err(ServerFunctionLoweringError::Syntax)?;
    if server_program.hashbang.is_some() || !server_program.directives.is_empty() {
        return Err(UnsupportedModule);
    }
    let mut server_literal = None;
    let mut server_binding_name = None;
    for statement in &server_program.body {
        let Statement::ExportDeclaration(server_export) = statement else { continue };
        let Declaration::VariableDeclaration(server_declaration) = &server_export.declaration else { continue };
        if server_declaration.kind != VariableDeclarationKind::Const || server_declaration.declare {
            continue;
        }
        for server_declarator in &server_declaration.declarations {
            let BindingPattern::BindingIdentifier(server_binding) = &server_declarator.id else { continue };
            if server_binding.name == proof.imported_name() {
                let Some(Expression::BooleanLiteral(literal)) = &server_declarator.init else { continue };
                server_binding_name = Some(server_binding.name.as_str());
                server_literal = Some(literal.value);
            }
        }
    }
    let (Some(_server_binding_name), Some(server_literal)) = (server_binding_name, server_literal) else {
        return Err(UnsupportedModule);
    };
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let _semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let (start, _) =
        imported_shared_imports(&program, framework.start_module()).ok_or(UnsupportedModule)?;
    let local = proof.local_binding();
    if source_slice(source, proof.binding_span()) != Some(local)
        || !local.is_ascii()
        || matches!(local, "eval" | "arguments")
    {
        return Err(UnsupportedModule);
    }
    let first_export = program
        .body
        .iter()
        .find_map(|statement| match statement {
            Statement::ExportDeclaration(export) => Some(export.span.start as usize),
            _ => None,
        })
        .ok_or(UnsupportedModule)?;
    let prefix = source.get(..first_export).ok_or(UnsupportedModule)?;
    let import = proof.import_span();
    let start_end = start.span.end as usize;
    let mut server_prefix = prefix.to_owned();
    server_prefix.replace_range(import.start as usize..import.end as usize, "");
    let server_insertion = if (import.start as usize) < start_end {
        start_end - (import.end - import.start) as usize
    } else {
        start_end
    };
    server_prefix.insert_str(
        server_insertion,
        &format!("\nconst {local} = {};\n", server_literal),
    );
    let mut transformed = source.to_owned();
    transformed.replace_range(import.start as usize..import.end as usize, "");
    let insertion = if (import.start as usize) < start_end {
        start_end - (import.end - import.start) as usize
    } else {
        start_end
    };
    transformed.insert_str(
        insertion,
        &format!("\nconst {local} = globalThis.__forgeSelector;\n"),
    );
    let mut lowered = lower_many_server_functions_for_file_for_framework(
        &transformed,
        syntax,
        filename,
        framework,
    )?;
    lowered.browser = replace_synthetic_middleware(
        &lowered.browser,
        syntax,
        local,
        &format!("const {local} = {};", literal.value),
        false,
        framework.start_module(),
    )?;
    lowered.ssr = restore_imported_prefix(
        &lowered.ssr,
        syntax,
        &server_prefix,
        &format!("{}/ssr-rpc", framework.start_module()),
        None,
    )?;
    lowered.ssr = replace_synthetic_middleware(
        &lowered.ssr,
        syntax,
        local,
        &format!("const {local} = {server_literal};"),
        false,
        framework.start_module(),
    )?;
    lowered.providers[0].provider.code = restore_imported_prefix(
        &lowered.providers[0].provider.code,
        syntax,
        &server_prefix,
        &format!("{}/server-rpc", framework.start_module()),
        None,
    )?;
    if lowered.providers[0].provider.code.contains(&format!("const {local}")) {
        lowered.providers[0].provider.code = replace_synthetic_middleware(
            &lowered.providers[0].provider.code,
            syntax,
            local,
            &format!("const {local} = {server_literal};"),
            false,
            framework.start_module(),
        )?;
    }
    validate_imported_generated_modules(&lowered, syntax)?;
    Ok(lowered)
}

/// Lowers shared dynamic middleware with one caller-verified imported leaf.
///
/// The caller must supply the browser projection and separately prove any host graph
/// re-entry properties. This function validates only the entry module.
///
/// # Errors
///
/// Rejects invalid syntax and modules outside the bounded shared middleware subset.
pub fn lower_many_imported_middleware_actions(
    source: &str,
    syntax: Syntax,
    filename: &str,
    projected_import: &str,
    framework: Framework,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    if filename.contains('\0') || projected_import.is_empty() {
        return Err(UnsupportedModule);
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if program.hashbang.is_some()
        || !program.directives.is_empty()
        || scoping.root_scope_flags().contains_direct_eval()
        || has_unproven_runtime_module_load(&semantic)
    {
        return Err(UnsupportedModule);
    }
    let (start, external) =
        imported_shared_imports(&program, framework.start_module()).ok_or(UnsupportedModule)?;
    let (binding, named) = imported_middleware_binding(external).ok_or(UnsupportedModule)?;
    let local = named.local.name.as_str();
    let local_source =
        source_slice(source, SourceSpan::from_oxc(named.local.span)).ok_or(UnsupportedModule)?;
    let imported_source = source_slice(
        source,
        SourceSpan::from_oxc(named.imported.span()),
    )
    .ok_or(UnsupportedModule)?;
    if local_source != local || !local.is_ascii() || matches!(local, "eval" | "arguments") {
        return Err(UnsupportedModule);
    }
    let references: Vec<_> = scoping.get_resolved_references(binding.symbol).collect();
    if references.len() != 1 || references[0].is_write() || !references[0].is_value() {
        return Err(UnsupportedModule);
    }
    let (factory, synthetic_factory) = match middleware_import_symbol(start) {
        Some(symbol) => (scoping.symbol_name(symbol).to_owned(), None),
        None => {
            let factory = fresh_module_name(scoping, "__forgeCreateMiddleware");
            (factory.clone(), Some(factory))
        }
    };
    let dummy = format!(
        "const {local} = {factory}({{ type: 'function' }}).client(({{ next }}) => next());"
    );
    let start_span = SourceSpan::from_oxc(start.span);
    let import_span = SourceSpan::from_oxc(external.span);
    let first_export = program
        .body
        .iter()
        .find_map(|statement| match statement {
            Statement::ExportDeclaration(export) => Some(export.span.start),
            _ => None,
        })
        .ok_or(UnsupportedModule)?;
    if import_span.start >= first_export {
        return Err(UnsupportedModule);
    }
    let mut original_prefix = source
        .get(..first_export as usize)
        .ok_or(UnsupportedModule)?
        .to_owned();
    let mut transformed = source.to_owned();
    let removed = import_span.end as usize - import_span.start as usize;
    transformed.replace_range(import_span.start as usize..import_span.end as usize, "");
    let mut transformed_start = start_span.start as usize;
    let mut transformed_end = start_span.end as usize;
    if import_span.start < start_span.start {
        transformed_start -= removed;
        transformed_end -= removed;
    }
    if let Some(factory) = synthetic_factory {
        let start_source = source_slice(source, start_span).ok_or(UnsupportedModule)?;
        let brace = start_source.find('{').ok_or(UnsupportedModule)?;
        let mut projected_start = start_source.to_owned();
        projected_start.insert_str(brace + 1, &format!(" createMiddleware as {factory},"));
        transformed.replace_range(transformed_start..transformed_end, &projected_start);
        original_prefix.replace_range(
            start_span.start as usize..start_span.end as usize,
            &projected_start,
        );
        transformed_end = transformed_start + projected_start.len();
    }
    let insertion = transformed_end;
    transformed.insert_str(insertion, &format!("\n{dummy}\n"));
    let mut lowered = lower_many_server_functions_for_file_internal(
        &transformed,
        syntax,
        filename,
        framework,
        true,
    )?;
    validate_imported_shared_providers(&lowered)?;
    let projected = format!(
        "import {{ {} as {local} }} from {};",
        imported_source,
        js_string(projected_import)
    );
    let before_start = import_span.start < start_span.start;
    lowered.browser = replace_synthetic_middleware(
        &lowered.browser,
        syntax,
        local,
        &projected,
        before_start,
        framework.start_module(),
    )?;
    lowered.ssr = restore_imported_prefix(
        &lowered.ssr,
        syntax,
        &original_prefix,
        &format!("{}/ssr-rpc", framework.start_module()),
        Some(local),
    )?;
    lowered.providers[0].provider.code = restore_imported_prefix(
        &lowered.providers[0].provider.code,
        syntax,
        &original_prefix,
        &format!("{}/server-rpc", framework.start_module()),
        Some(local),
    )?;
    validate_imported_generated_modules(&lowered, syntax)?;
    Ok(lowered)
}

fn imported_shared_imports<'source, 'arena>(
    program: &'source Program<'arena>,
    start_module: &str,
) -> Option<(
    &'source ImportDeclaration<'arena>,
    &'source ImportDeclaration<'arena>,
)> {
    let mut start = None;
    let mut external = None;
    for statement in &program.body {
        if let Statement::ImportDeclaration(import) = statement {
            if import.import_kind.is_type() && import.with_clause.is_none() {
                continue;
            }
            if valid_start_import(import, true, start_module)
                || valid_imported_start_import(import, start_module)
            {
                if start.replace(&**import).is_some() {
                    return None;
                }
            } else if external.replace(&**import).is_some() {
                return None;
            }
        }
    }
    Some((start?, external?))
}

fn restore_imported_prefix(
    source: &str,
    syntax: Syntax,
    prefix: &str,
    rpc_module: &str,
    synthetic_local: Option<&str>,
) -> Result<String, ServerFunctionLoweringError> {
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let import = program
        .body
        .iter()
        .find_map(|statement| match statement {
            Statement::ImportDeclaration(import)
                if !import.import_kind.is_type() && import.source.value == rpc_module =>
            {
                Some(import.span.start as usize)
            }
            _ => None,
        })
        .ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
    let mut suffix = source
        .get(import..)
        .ok_or(ServerFunctionLoweringError::UnsupportedModule)?
        .to_owned();
    if let Some(local) = synthetic_local {
        let suffix_allocator = Allocator::default();
        let suffix_program = parse_module(&suffix_allocator, &suffix, syntax)
            .map_err(ServerFunctionLoweringError::Syntax)?;
        let mut removal = None;
        for statement in &suffix_program.body {
            if let Statement::VariableDeclaration(declaration) = statement {
                for declarator in &declaration.declarations {
                    if matches!(&declarator.id, BindingPattern::BindingIdentifier(binding) if binding.name == local)
                    {
                        removal = Some(SourceSpan::from_oxc(declaration.span));
                        break;
                    }
                }
            }
        }
        if let Some(removal) = removal {
            suffix.replace_range(removal.start as usize..removal.end as usize, "");
        }
    }
    let allocator = Allocator::default();
    let prefix_program =
        parse_module(&allocator, prefix, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let suffix_program =
        parse_module(&allocator, &suffix, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let mut suffix_bindings = HashSet::new();
    for statement in &suffix_program.body {
        let declaration = match statement {
            Statement::VariableDeclaration(declaration) => Some(declaration),
            Statement::ExportDeclaration(export) => match &export.declaration {
                Declaration::VariableDeclaration(declaration) => Some(declaration),
                _ => None,
            },
            _ => None,
        };
        if let Some(declaration) = declaration {
            for declarator in &declaration.declarations {
                if let BindingPattern::BindingIdentifier(binding) = &declarator.id {
                    suffix_bindings.insert(binding.name.as_str());
                }
            }
        }
    }
    let mut restored_prefix = String::new();
    for statement in &prefix_program.body {
        if let Statement::VariableDeclaration(declaration) = statement {
            let remaining: Vec<_> = declaration
                .declarations
                .iter()
                .filter(|declarator| match &declarator.id {
                    BindingPattern::BindingIdentifier(binding) => {
                        !suffix_bindings.contains(binding.name.as_str())
                    }
                    _ => true,
                })
                .collect();
            if remaining.is_empty() {
                continue;
            }
            if remaining.len() == declaration.declarations.len() {
                restored_prefix.push_str(
                    source_slice(prefix, SourceSpan::from_oxc(declaration.span))
                        .ok_or(ServerFunctionLoweringError::UnsupportedModule)?,
                );
            } else {
                let kind = match declaration.kind {
                    VariableDeclarationKind::Var => "var",
                    VariableDeclarationKind::Let => "let",
                    VariableDeclarationKind::Const => "const",
                    _ => return Err(ServerFunctionLoweringError::UnsupportedModule),
                };
                let declarators = remaining
                    .iter()
                    .map(|declarator| {
                        source_slice(prefix, SourceSpan::from_oxc(declarator.span))
                            .ok_or(ServerFunctionLoweringError::UnsupportedModule)
                    })
                    .collect::<Result<Vec<_>, _>>()?;
                write!(restored_prefix, "{kind} {};", declarators.join(", "))
                    .expect("writing to a string cannot fail");
            }
            restored_prefix.push('\n');
        } else {
            restored_prefix.push_str(
                source_slice(prefix, SourceSpan::from_oxc(statement.span()))
                    .ok_or(ServerFunctionLoweringError::UnsupportedModule)?,
            );
            restored_prefix.push('\n');
        }
    }
    Ok(format!("{restored_prefix}{suffix}"))
}

fn validate_imported_shared_providers(
    module: &ServerFunctionModule,
) -> Result<(), ServerFunctionLoweringError> {
    let Some(canonical) = module.providers.first()
    else {
        return Err(ServerFunctionLoweringError::UnsupportedModule);
    };
    if canonical.binding.is_empty()
        || canonical.id.is_empty()
        || canonical.provider.export_name.is_empty()
    {
        return Err(ServerFunctionLoweringError::UnsupportedModule);
    }
    let mut bindings = HashSet::new();
    let mut ids = HashSet::new();
    for provider in &module.providers {
        if provider.binding.is_empty()
            || provider.id.is_empty()
            || provider.provider.export_name.is_empty()
            || !bindings.insert(provider.binding.as_str())
            || !ids.insert(provider.id.as_str())
        {
            return Err(ServerFunctionLoweringError::UnsupportedModule);
        }
    }
    if module.providers.iter().skip(1).any(|provider| {
        provider.provider.code
            != format!(
                "export {{ {} }} from \"forge-start:provider:{}\";\n",
                provider.provider.export_name, canonical.id
            )
    }) {
        return Err(ServerFunctionLoweringError::UnsupportedModule);
    }
    Ok(())
}

fn validate_imported_generated_modules(
    module: &ServerFunctionModule,
    syntax: Syntax,
) -> Result<(), ServerFunctionLoweringError> {
    for code in std::iter::once(&module.browser)
        .chain(std::iter::once(&module.ssr))
        .chain(
            module
                .providers
                .iter()
                .map(|provider| &provider.provider.code),
        )
    {
        let allocator = Allocator::default();
        let program =
            parse_module(&allocator, code, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
        module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    }
    Ok(())
}

fn replace_synthetic_middleware(
    source: &str,
    syntax: Syntax,
    local: &str,
    replacement: &str,
    before_start: bool,
    start_module: &str,
) -> Result<String, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let mut found = None;
    let mut start = None;
    for statement in &program.body {
        if let Statement::ImportDeclaration(import) = statement
            && import.source.value == start_module
        {
            start = Some(SourceSpan::from_oxc(import.span));
        }
        if let Statement::VariableDeclaration(declaration) = statement
            && let [declarator] = declaration.declarations.as_slice()
            && matches!(&declarator.id, BindingPattern::BindingIdentifier(binding) if binding.name == local)
            && found
                .replace(SourceSpan::from_oxc(declaration.span))
                .is_some()
        {
            return Err(UnsupportedModule);
        }
    }
    let span = found.ok_or(UnsupportedModule)?;
    let mut output = source.to_owned();
    if before_start {
        let start = start.ok_or(UnsupportedModule)?;
        if start.start >= span.start {
            return Err(UnsupportedModule);
        }
        output.replace_range(span.start as usize..span.end as usize, "");
        output.insert_str(start.start as usize, &format!("{replacement}\n"));
    } else {
        output.replace_range(span.start as usize..span.end as usize, replacement);
    }
    Ok(output)
}

/// Lowers a module with IDs derived from its logical filename and bindings.
/// A single action uses base64url of the filename's UTF-8 bytes; multiple
/// actions use base64url of filename, a zero byte, and binding name.
///
/// # Errors
///
/// Rejects filenames containing a zero byte, invalid syntax, and unsupported modules.
pub fn lower_many_server_functions_for_file(
    source: &str,
    syntax: Syntax,
    filename: &str,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    lower_many_server_functions_for_file_for_framework(source, syntax, filename, Framework::React)
}

/// Like [`lower_many_server_functions_for_file`], for the selected framework.
///
/// # Errors
///
/// Rejects filenames containing a zero byte, invalid syntax, and unsupported modules.
pub fn lower_many_server_functions_for_file_for_framework(
    source: &str,
    syntax: Syntax,
    filename: &str,
    framework: Framework,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    lower_many_server_functions_for_file_internal(source, syntax, filename, framework, false)
}

fn lower_many_server_functions_for_file_internal(
    source: &str,
    syntax: Syntax,
    filename: &str,
    framework: Framework,
    imported_projection: bool,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    if filename.contains('\0') {
        return Err(UnsupportedModule);
    }
    if let Some(projected) = project_handler_environment(source, syntax, framework)? {
        return lower_many_server_functions_for_file_internal(
            &projected,
            syntax,
            filename,
            framework,
            imported_projection,
        );
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let start_module = framework.start_module();
    let bindings: Vec<String> =
        if !imported_projection
            && let Some(isolated) = isolated_plan(&program, &semantic, start_module)
        {
            vec![isolated.function.export_name]
        } else {
            let count = analyze_module(&semantic, start_module).inspections.len();
            many_module_parts(&program, &semantic, count, start_module, imported_projection)
                .ok_or(UnsupportedModule)?
                .exports
                .into_iter()
                .map(|(_, binding, _)| binding.to_owned())
                .collect()
        };
    let ids: Vec<String> = bindings
        .iter()
        .map(|binding| {
            let bytes = if bindings.len() == 1 {
                filename.as_bytes().to_vec()
            } else {
                let mut bytes = filename.as_bytes().to_vec();
                bytes.push(0);
                bytes.extend_from_slice(binding.as_bytes());
                bytes
            };
            base64url(&bytes)
        })
        .collect();
    let pairs: Vec<_> = bindings
        .iter()
        .zip(&ids)
        .map(|(binding, id)| (binding.as_str(), id.as_str()))
        .collect();
    lower_many_server_functions_for_framework_internal(
        source,
        syntax,
        &pairs,
        filename,
        framework,
        imported_projection,
    )
}

fn base64url(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut encoded = String::new();
    for chunk in bytes.chunks(3) {
        let first = chunk[0];
        let second = chunk.get(1).copied().unwrap_or(0);
        let third = chunk.get(2).copied().unwrap_or(0);
        encoded.push(char::from(ALPHABET[usize::from(first >> 2)]));
        encoded.push(char::from(
            ALPHABET[usize::from((first & 3) << 4 | second >> 4)],
        ));
        if chunk.len() > 1 {
            encoded.push(char::from(
                ALPHABET[usize::from((second & 15) << 2 | third >> 6)],
            ));
        }
        if chunk.len() > 2 {
            encoded.push(char::from(ALPHABET[usize::from(third & 63)]));
        }
    }
    encoded
}

/// Lowers a bounded module using an explicit, complete binding-to-ID mapping.
///
/// Multiple actions must be separate direct exports without references to other actions.
/// Only static function middleware declarations may be shared. Each action may use
/// at most one relative server import, subject to the single-action handler-only checks.
///
/// # Errors
///
/// Rejects invalid syntax, IDs, incomplete or duplicate mappings, and unsupported modules.
pub fn lower_many_server_functions(
    source: &str,
    syntax: Syntax,
    ids: &[(&str, &str)],
    filename: &str,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    lower_many_server_functions_for_framework(source, syntax, ids, filename, Framework::React)
}

/// Like [`lower_many_server_functions`], but matches and emits the selected framework.
///
/// # Errors
///
/// Rejects invalid syntax, IDs, incomplete or duplicate mappings, and unsupported modules.
pub fn lower_many_server_functions_for_framework(
    source: &str,
    syntax: Syntax,
    ids: &[(&str, &str)],
    filename: &str,
    framework: Framework,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    lower_many_server_functions_for_framework_internal(source, syntax, ids, filename, framework, false)
}

fn lower_many_server_functions_for_framework_internal(
    source: &str,
    syntax: Syntax,
    ids: &[(&str, &str)],
    filename: &str,
    framework: Framework,
    imported_projection: bool,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    validate_many_ids(ids)?;
    if let Some(projected) = project_handler_environment(source, syntax, framework)? {
        return lower_many_server_functions_for_framework_internal(
            &projected,
            syntax,
            ids,
            filename,
            framework,
            imported_projection,
        );
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    if semantic.scoping().root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    let start_module = framework.start_module();
    if !imported_projection
        && let Some(isolated) = isolated_plan(&program, &semantic, start_module)
    {
        let [(binding, id)] = ids else {
            return Err(UnsupportedModule);
        };
        if *binding != isolated.function.export_name {
            return Err(UnsupportedModule);
        }
        return Ok(ServerFunctionModule {
            browser: lower_caller(
                source,
                syntax,
                id,
                "client-rpc",
                "createClientRpc",
                framework,
            )?,
            ssr: lower_ssr_caller_for_framework(source, syntax, id, framework)?,
            providers: vec![NamedServerProvider {
                binding: (*binding).into(),
                id: (*id).into(),
                provider: lower_server_provider_for_framework(
                    source, syntax, id, filename, framework,
                )?,
            }],
        });
    }
    let parts = many_module_parts(
        &program,
        &semantic,
        ids.len(),
        start_module,
        imported_projection,
    )
    .ok_or(UnsupportedModule)?;
    if !parts.middleware.is_empty() {
        return lower_many_with_middleware(
            source,
            syntax,
            ids,
            filename,
            framework,
            &semantic,
            &parts,
            imported_projection,
        );
    }
    lower_many_without_middleware(
        source,
        syntax,
        ids,
        filename,
        start_module,
        &semantic,
        &parts,
    )
}

fn lower_many_without_middleware(
    source: &str,
    syntax: Syntax,
    ids: &[(&str, &str)],
    filename: &str,
    start_module: &str,
    semantic: &Semantic<'_>,
    parts: &ManyModuleParts<'_, '_>,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let mut used_imports = vec![false; parts.imports.len()];
    let mut browser = format!(
        "import {{ createServerFn }} from \"{start_module}\";\nimport {{ createClientRpc }} from \"{start_module}/client-rpc\";\n"
    );
    let mut ssr = format!(
        "import {{ createServerFn }} from \"{start_module}\";\nimport {{ createSsrRpc }} from \"{start_module}/ssr-rpc\";\n"
    );
    let mut providers = Vec::new();
    for (index, (export_span, binding, _)) in parts.exports.iter().enumerate() {
        let id = ids
            .iter()
            .find(|(name, _)| name == binding)
            .map(|(_, id)| *id)
            .ok_or(UnsupportedModule)?;
        let isolated_source = action_source(
            source,
            *export_span,
            &parts.imports,
            &mut used_imports,
            semantic,
            &[],
            None,
        )
        .ok_or(UnsupportedModule)?;
        let isolated_allocator = Allocator::default();
        let isolated_program = parse_module(&isolated_allocator, &isolated_source, syntax)
            .map_err(ServerFunctionLoweringError::Syntax)?;
        let isolated_semantic =
            module_semantic(&isolated_program).map_err(ServerFunctionLoweringError::Syntax)?;
        let plan = isolated_plan(&isolated_program, &isolated_semantic, start_module)
            .ok_or(UnsupportedModule)?
            .function;
        let method = match plan.method {
            ServerFunctionMethod::Get => "GET",
            ServerFunctionMethod::Post => "POST",
        };
        for (output, factory) in [
            (&mut browser, "createClientRpc"),
            (&mut ssr, "createSsrRpc"),
        ] {
            write!(output, "const __forgeCaller{index} = createServerFn({{ method: \"{method}\" }}).handler({factory}(\"{id}\"));\nexport {{ __forgeCaller{index} as {binding} }};\n").expect("writing to a string cannot fail");
        }
        providers.push(NamedServerProvider {
            binding: (*binding).into(),
            id: id.into(),
            provider: lower_server_provider_ordered(
                &isolated_source,
                syntax,
                id,
                filename,
                true,
                start_module,
            )?,
        });
    }
    if used_imports.contains(&false) {
        return Err(UnsupportedModule);
    }
    Ok(ServerFunctionModule {
        browser,
        ssr,
        providers,
    })
}

type ManyImport = (SourceSpan, Option<SymbolId>);
type ManyExport<'source> = (SourceSpan, &'source str, SymbolId);

struct ManyModuleParts<'source, 'arena> {
    imports: Vec<ManyImport>,
    exports: Vec<ManyExport<'source>>,
    start_import: &'source ImportDeclaration<'arena>,
    middleware: Vec<MiddlewareBinding>,
    predicates: Vec<PredicateAlias>,
}

impl ManyModuleParts<'_, '_> {
    fn middleware_references_are_only_edges(&self, scoping: &Scoping, roots: usize) -> bool {
        let nested = self
            .middleware
            .iter()
            .filter_map(|binding| binding.nested.as_ref())
            .map(|nested| nested.symbols.len())
            .sum::<usize>();
        let references = self
            .middleware
            .iter()
            .map(|binding| scoping.get_resolved_references(binding.symbol).count())
            .sum::<usize>();
        references == roots + nested
    }

    fn middleware_dependencies(
        &self,
        semantic: &Semantic<'_>,
        export: SourceSpan,
    ) -> (HashSet<SymbolId>, Vec<SourceSpan>) {
        let mut selected = HashSet::new();
        for binding in self.middleware.iter().rev() {
            if selected.contains(&binding.symbol)
                || symbol_used_in(semantic, binding.symbol, export)
            {
                selected.insert(binding.symbol);
                if let Some(nested) = &binding.nested {
                    selected.extend(nested.symbols.iter().copied());
                }
            }
        }
        let mut declarations: Vec<_> = self
            .middleware
            .iter()
            .filter(|binding| selected.contains(&binding.symbol))
            .map(|binding| binding.declaration)
            .collect();
        declarations.extend(
            predicate_dependencies(
                &self.predicates,
                semantic,
                declarations.iter().copied().chain([export]),
            )
            .into_iter()
            .map(|alias| alias.declaration),
        );
        (selected, declarations)
    }

    fn duplicates_unstable_declarations(
        &self,
        declarations: &[SourceSpan],
        used: &HashSet<u32>,
    ) -> bool {
        self.predicates.iter().any(|alias| {
            alias.value.is_none()
                && used.contains(&alias.declaration.start)
                && declarations.contains(&alias.declaration)
        }) || self.middleware.iter().any(|binding| {
            binding
                .nested
                .as_ref()
                .is_some_and(|array| array.unstable_selector)
                && used.contains(&binding.declaration.start)
                && declarations.contains(&binding.declaration)
        })
    }

    fn caller_declarations(
        &self,
        source: &str,
        scoping: &Scoping,
        selected: &HashSet<SymbolId>,
    ) -> Result<String, ServerFunctionLoweringError> {
        let mut output = String::new();
        emit_client_declarations(
            &mut output,
            source,
            self.middleware
                .iter()
                .filter(|binding| selected.contains(&binding.symbol)),
            self.predicates
                .iter()
                .filter(|alias| selected.contains(&alias.symbol)),
            scoping,
        )?;
        Ok(output)
    }

    fn shares_provider(
        &self,
        semantic: &Semantic<'_>,
    ) -> Result<bool, ServerFunctionLoweringError> {
        use ServerFunctionLoweringError::UnsupportedModule;

        let shared_dynamic = self.predicates.iter().any(|alias| alias.value.is_none())
            || self.middleware.iter().any(|binding| {
                binding
                    .nested
                    .as_ref()
                    .is_some_and(|array| array.unstable_selector)
            });
        let shared_declarations = self
            .exports
            .first()
            .map(|(span, _, _)| self.middleware_dependencies(semantic, *span).1)
            .ok_or(UnsupportedModule)?;
        let imported_middleware_root = self.imports.iter().any(|(_, symbol)| {
            symbol.is_some_and(|symbol| {
                self.exports.iter().all(|(span, _, _)| {
                    self.middleware_dependencies(semantic, *span)
                        .0
                        .contains(&symbol)
                })
            })
        });
        Ok(self.exports.len() > 1
            && shared_dynamic
            && !imported_middleware_root
            && shared_declarations.len() == self.middleware.len() + self.predicates.len()
            && self
                .imports
                .iter()
                .all(|(span, _)| span.start < self.exports[0].0.start)
            && self.exports.iter().all(|(span, _, _)| {
                self.middleware_dependencies(semantic, *span).1 == shared_declarations
            }))
    }

    fn factory_name(&self) -> Option<&str> {
        self.start_import
            .specifiers
            .as_ref()?
            .iter()
            .find_map(|specifier| match specifier {
                ImportDeclarationSpecifier::ImportSpecifier(named)
                    if named.imported.name() == FACTORY && !named.import_kind.is_type() =>
                {
                    Some(named.local.name.as_str())
                }
                _ => None,
            })
    }
}

#[derive(Default)]
struct ManyModuleProgress {
    used_imports: Vec<bool>,
    client_bindings: HashSet<SymbolId>,
    used_declarations: HashSet<u32>,
    roots: usize,
    actions: String,
    ssr_actions: String,
    providers: Vec<NamedServerProvider>,
    shared_actions: String,
}

fn is_safe_create_require_object(expression: &Expression<'_>) -> bool {
    let Expression::ObjectExpression(object) = expression.get_inner_expression() else {
        return false;
    };
    let mut found = false;
    for property in &object.properties {
        let ObjectPropertyKind::ObjectProperty(property) = property else {
            return false;
        };
        let Some(name) = property.key.static_name() else {
            return false;
        };
        if name == "createRequire" {
            if !matches!(
                property.value.get_inner_expression(),
                Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)
            ) {
                return false;
            }
            found = true;
        }
    }
    found
}

fn has_unproven_create_require_pattern<'a>(
    span: Span,
    mut ancestors: impl Iterator<Item = AstKind<'a>>,
) -> bool {
    while let Some(ancestor) = ancestors.next() {
        match ancestor {
            AstKind::VariableDeclarator(declaration) => {
                if let Some(init) = &declaration.init {
                    return declaration.id.span() != span || !is_safe_create_require_object(init);
                }
                return !ancestors.any(|parent| {
                    matches!(parent,
                    AstKind::VariableDeclaration(declaration) if declaration.declare)
                });
            }
            AstKind::FormalParameters(parameters) => {
                if matches!(
                    parameters.kind,
                    oxc_ast::ast::FormalParameterKind::Signature
                ) {
                    return false;
                }
                let Some(index) = parameters
                    .items
                    .iter()
                    .position(|parameter| parameter.pattern.span() == span)
                else {
                    return true;
                };
                for parent in ancestors.by_ref() {
                    let function_span = match parent {
                        AstKind::Function(function) if function.body.is_none() => return false,
                        AstKind::Function(function) => function.span,
                        AstKind::ArrowFunctionExpression(function) => function.span,
                        _ => continue,
                    };
                    let parent = ancestors
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_)));
                    return !matches!(parent, Some(AstKind::CallExpression(call))
                        if call.callee.get_inner_expression().span() == function_span
                            && call.arguments.iter().take(index).all(|argument| argument.as_expression().is_some())
                            && call.arguments.get(index).and_then(|argument| argument.as_expression()).is_some_and(is_safe_create_require_object));
                }
                return false;
            }
            _ => {}
        }
    }
    true
}

fn is_plain_local_object(expression: &Expression<'_>) -> bool {
    let Expression::ObjectExpression(object) = expression.get_inner_expression() else {
        return false;
    };
    object.properties.iter().all(|property| {
        matches!(property, ObjectPropertyKind::ObjectProperty(property)
            if matches!(property.key, PropertyKey::StaticIdentifier(_) | PropertyKey::StaticStringLiteral(_))
                && !property.shorthand
                && property.key.static_name().is_some_and(|name| name != "__proto__"))
    })
}

fn is_local_object_path(expression: &Expression<'_>, path: &[Option<&str>]) -> bool {
    let Some((step, rest)) = path.split_first() else {
        return is_plain_local_object(expression);
    };
    match (expression.get_inner_expression(), step) {
        (Expression::ObjectExpression(object), Some(name)) if is_plain_local_object(expression) => {
            let mut properties = object
                .properties
                .iter()
                .filter_map(|property| match property {
                    ObjectPropertyKind::ObjectProperty(property)
                        if property.key.static_name().is_some_and(|key| key == *name) =>
                    {
                        Some(property)
                    }
                    _ => None,
                });
            properties.next().is_some_and(|property| {
                is_local_object_path(&property.value, rest) && properties.next().is_none()
            })
        }
        (Expression::ArrowFunctionExpression(function), None) => function
            .body
            .as_expression()
            .is_some_and(|value| is_local_object_path(value, rest)),
        _ => false,
    }
}

fn pattern_has_local_object(
    pattern: &BindingPattern<'_>,
    value: &Expression<'_>,
    symbol: SymbolId,
    path: &[Option<&str>],
) -> bool {
    match pattern {
        BindingPattern::BindingIdentifier(binding) => {
            binding.symbol_id.get() == Some(symbol) && is_local_object_path(value, path)
        }
        BindingPattern::ObjectPattern(pattern) if is_plain_local_object(value) => {
            let Expression::ObjectExpression(object) = value.get_inner_expression() else {
                return false;
            };
            pattern.properties.iter().any(|binding| {
                let Some(name) = binding.key.static_name() else {
                    return false;
                };
                object.properties.iter().any(|property| {
                    matches!(property, ObjectPropertyKind::ObjectProperty(property)
                        if property.key.static_name().is_some_and(|key| key == name)
                            && pattern_has_local_object(&binding.value, &property.value, symbol, path))
                })
            })
        }
        _ => false,
    }
}

fn is_proven_local_object(symbol: SymbolId, semantic: &Semantic<'_>) -> bool {
    is_proven_local_object_path(symbol, semantic, &[])
}

fn is_proven_local_object_path(
    symbol: SymbolId,
    semantic: &Semantic<'_>,
    path: &[Option<&str>],
) -> bool {
    if semantic
        .scoping()
        .get_resolved_references(symbol)
        .any(|reference| {
            let span = semantic.nodes().get_node(reference.node_id()).span();
            reference.is_write()
                || !matches!(semantic.nodes().ancestor_kinds(reference.node_id())
                    .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                    Some(AstKind::StaticMemberExpression(member)) if member.object.get_inner_expression().span() == span)
                    && !matches!(semantic.nodes().ancestor_kinds(reference.node_id())
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                        Some(AstKind::ComputedMemberExpression(member)) if member.object.get_inner_expression().span() == span)
                || semantic
                    .nodes()
                    .ancestor_kinds(reference.node_id())
                    .take_while(|ancestor| !matches!(ancestor, AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)))
                    .any(|ancestor| {
                        match ancestor {
                            AstKind::AssignmentExpression(assignment) => {
                                let left = assignment.left.span();
                                let right = assignment.right.span();
                                (left.start <= span.start && span.end <= left.end)
                                    || (right.start <= span.start && span.end <= right.end)
                            }
                            AstKind::UpdateExpression(update) => {
                                let argument = update.argument.span();
                                argument.start <= span.start && span.end <= argument.end
                            }
                            AstKind::VariableDeclarator(declaration) => declaration.init.as_ref().is_some_and(|init| {
                                let value = init.span();
                                value.start <= span.start && span.end <= value.end
                            }),
                            AstKind::CallExpression(call) => call.arguments.iter().any(|argument| {
                                let value = argument.span();
                                value.start <= span.start && span.end <= value.end
                            }),
                            _ => false,
                        }
                    })
        })
    {
        return false;
    }
    semantic.nodes().iter().any(|node| match node.kind() {
        AstKind::VariableDeclarator(declaration) => declaration
            .init
            .as_ref()
            .is_some_and(|value| pattern_has_local_object(&declaration.id, value, symbol, path)),
        AstKind::FormalParameters(parameters) => {
            let mut ancestors = semantic.nodes().ancestor_kinds(node.id());
            let Some(function_span) = ancestors.by_ref().find_map(|parent| match parent {
                AstKind::Function(function) => Some(function.span),
                AstKind::ArrowFunctionExpression(function) => Some(function.span),
                _ => None,
            }) else {
                return false;
            };
            let Some(AstKind::CallExpression(call)) =
                ancestors.find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_)))
            else {
                return false;
            };
            call.callee.get_inner_expression().span() == function_span
                && parameters
                    .items
                    .iter()
                    .enumerate()
                    .any(|(index, parameter)| {
                        call.arguments
                            .iter()
                            .take(index)
                            .all(|argument| argument.as_expression().is_some())
                            && call
                                .arguments
                                .get(index)
                                .and_then(|argument| argument.as_expression())
                                .is_some_and(|value| {
                                    pattern_has_local_object(
                                        &parameter.pattern,
                                        value,
                                        symbol,
                                        path,
                                    )
                                })
                    })
        }
        _ => false,
    })
}

fn is_shadowed_runtime_root(expression: &Expression<'_>, semantic: &Semantic<'_>) -> bool {
    let scoping = semantic.scoping();
    match expression.get_inner_expression() {
        Expression::Identifier(reference) => {
            matches!(reference.name.as_str(), "process" | "global" | "globalThis")
                && resolved_symbol(scoping, reference)
                    .is_some_and(|symbol| is_proven_local_object(symbol, semantic))
        }
        Expression::StaticMemberExpression(member) => {
            is_shadowed_runtime_root(&member.object, semantic)
        }
        Expression::ComputedMemberExpression(member) => {
            is_shadowed_runtime_root(&member.object, semantic)
        }
        Expression::CallExpression(call) => is_shadowed_runtime_root(&call.callee, semantic),
        _ => false,
    }
}

fn is_global_object(expression: &Expression<'_>, scoping: &Scoping) -> bool {
    match expression.get_inner_expression() {
        Expression::Identifier(reference) => {
            matches!(reference.name.as_str(), "global" | "globalThis")
                && resolved_symbol(scoping, reference).is_none()
        }
        Expression::StaticMemberExpression(member) => {
            matches!(member.property.name.as_str(), "global" | "globalThis")
                && is_global_object(&member.object, scoping)
        }
        Expression::ComputedMemberExpression(member) => {
            matches!(member.expression.get_inner_expression(), Expression::StringLiteral(name)
                if name.value == "global" || name.value == "globalThis")
                && is_global_object(&member.object, scoping)
        }
        _ => false,
    }
}

fn is_process_module_builtin(expression: &Expression<'_>, scoping: &Scoping) -> bool {
    let Expression::CallExpression(call) = expression.get_inner_expression() else {
        return false;
    };
    is_process_module_loader_context(expression, scoping)
        && !matches!(call.arguments.first().and_then(|argument| argument.as_expression()).map(Expression::get_inner_expression),
            Some(Expression::StringLiteral(name)) if !matches!(name.value.as_str(), Some("module" | "node:module" | "vm" | "node:vm")))
}

fn is_process_module_namespace(expression: &Expression<'_>, scoping: &Scoping) -> bool {
    match expression.get_inner_expression() {
        Expression::StaticMemberExpression(member) if member.property.name == "Module" => {
            is_process_module_namespace(&member.object, scoping)
        }
        Expression::ComputedMemberExpression(member) if matches!(member.expression.get_inner_expression(), Expression::StringLiteral(name) if name.value == "Module") => {
            is_process_module_namespace(&member.object, scoping)
        }
        _ => is_process_module_builtin(expression, scoping),
    }
}

fn is_process_module_loader_context(expression: &Expression<'_>, scoping: &Scoping) -> bool {
    match expression.get_inner_expression() {
        Expression::Identifier(reference) => {
            reference.name == "process" && resolved_symbol(scoping, reference).is_none()
        }
        Expression::StaticMemberExpression(member) => {
            (member.property.name == "process" && is_global_object(&member.object, scoping))
                || (member.property.name == "Module"
                    && is_process_module_namespace(&member.object, scoping))
        }
        Expression::ComputedMemberExpression(member) => {
            (matches!(member.expression.get_inner_expression(), Expression::StringLiteral(name) if name.value == "process")
                && is_global_object(&member.object, scoping))
                || (matches!(member.expression.get_inner_expression(), Expression::StringLiteral(name) if name.value == "Module")
                    && is_process_module_namespace(&member.object, scoping))
        }
        Expression::CallExpression(call) => match call.callee.get_inner_expression() {
            Expression::StaticMemberExpression(member) => {
                member.property.name == "getBuiltinModule"
                    && is_process_module_loader_context(&member.object, scoping)
            }
            Expression::ComputedMemberExpression(member) => {
                is_process_module_loader_context(&member.object, scoping)
                    && !matches!(member.expression.get_inner_expression(),
                        Expression::StringLiteral(name) if name.value != "getBuiltinModule")
            }
            _ => false,
        },
        _ => false,
    }
}

fn has_computed_loader_pattern<'a>(
    span: Span,
    mut ancestors: impl Iterator<Item = AstKind<'a>>,
    scoping: &Scoping,
) -> bool {
    while let Some(ancestor) = ancestors.next() {
        match ancestor {
            AstKind::VariableDeclarator(declaration) if declaration.id.span() == span => {
                return declaration
                    .init
                    .as_ref()
                    .is_some_and(|init| is_process_module_loader_context(init, scoping));
            }
            AstKind::AssignmentExpression(assignment) => {
                let left = assignment.left.span();
                return left.start <= span.start
                    && span.end <= left.end
                    && is_process_module_loader_context(&assignment.right, scoping);
            }
            AstKind::FormalParameters(parameters) => {
                let Some(index) = parameters
                    .items
                    .iter()
                    .position(|parameter| parameter.pattern.span() == span)
                else {
                    return false;
                };
                for parent in ancestors.by_ref() {
                    let function_span = match parent {
                        AstKind::Function(function) => function.span,
                        AstKind::ArrowFunctionExpression(function) => function.span,
                        _ => continue,
                    };
                    let parent = ancestors
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_)));
                    return matches!(parent, Some(AstKind::CallExpression(call))
                        if call.callee.get_inner_expression().span() == function_span
                            && ((call.arguments.iter().take(index).all(|argument| argument.as_expression().is_some())
                                && call.arguments.get(index).and_then(|argument| argument.as_expression())
                                    .is_some_and(|argument| is_process_module_loader_context(argument, scoping)))
                                || (call.arguments.iter().take(index).any(|argument| argument.as_expression().is_none())
                                    && call.arguments.iter().filter_map(|argument| argument.as_expression())
                                        .any(|argument| is_process_module_loader_context(argument, scoping)))));
                }
                return false;
            }
            _ => {}
        }
    }
    false
}

fn has_own_primitive_constructor(expression: &Expression<'_>) -> bool {
    let Expression::ObjectExpression(object) = expression.get_inner_expression() else {
        return false;
    };
    let mut found = false;
    for property in &object.properties {
        let ObjectPropertyKind::ObjectProperty(property) = property else {
            return false;
        };
        let Some(name) = (match &property.key {
            PropertyKey::StaticIdentifier(name) => Some(name.name.as_str()),
            PropertyKey::StaticStringLiteral(name) => name.value.as_str(),
            _ => None,
        }) else {
            return false;
        };
        if property.shorthand
            || name == "__proto__"
            || !matches!(
                property.value.get_inner_expression(),
                Expression::StringLiteral(_)
                    | Expression::NumericLiteral(_)
                    | Expression::BigIntLiteral(_)
                    | Expression::BooleanLiteral(_)
                    | Expression::NullLiteral(_)
            )
        {
            return false;
        }
        if name == "constructor" {
            if found {
                return false;
            }
            found = true;
        }
    }
    found
}

fn is_local_computed_receiver<'a>(
    expression: &'a Expression<'a>,
    semantic: &Semantic<'_>,
    path: &mut Vec<Option<&'a str>>,
) -> bool {
    match expression.get_inner_expression() {
        Expression::StaticMemberExpression(member) => {
            path.push(Some(member.property.name.as_str()));
            let result = is_local_computed_receiver(&member.object, semantic, path);
            path.pop();
            result
        }
        Expression::CallExpression(call) => {
            path.push(None);
            let result = is_local_computed_receiver(&call.callee, semantic, path);
            path.pop();
            result
        }
        Expression::Identifier(reference) => {
            let mut ordered = path.clone();
            ordered.reverse();
            resolved_symbol(semantic.scoping(), reference)
                .is_some_and(|symbol| is_proven_local_object_path(symbol, semantic, &ordered))
        }
        Expression::ObjectExpression(_) => {
            let mut ordered = path.clone();
            ordered.reverse();
            is_local_object_path(expression, &ordered)
        }
        _ => false,
    }
}

fn is_safe_builtin_computed_receiver(expression: &Expression<'_>, scoping: &Scoping) -> bool {
    match expression.get_inner_expression() {
        Expression::StaticMemberExpression(member) if member.property.name == "Module" => {
            is_safe_builtin_computed_receiver(&member.object, scoping)
        }
        Expression::CallExpression(_) => {
            is_process_module_loader_context(expression, scoping)
                && !is_process_module_builtin(expression, scoping)
        }
        _ => false,
    }
}

fn is_proven_computed_receiver(expression: &Expression<'_>, semantic: &Semantic<'_>) -> bool {
    let scoping = semantic.scoping();
    if is_local_computed_receiver(expression, semantic, &mut Vec::new()) {
        return true;
    }
    match expression.get_inner_expression() {
        Expression::StaticMemberExpression(member) => {
            (member.property.name == "env"
                && is_process_module_loader_context(&member.object, scoping))
                || (is_global_object(&member.object, scoping) && member.property.name != "process")
                || (member.property.name == "Module"
                    && is_safe_builtin_computed_receiver(&member.object, scoping))
        }
        Expression::CallExpression(_) => is_safe_builtin_computed_receiver(expression, scoping),
        _ => false,
    }
}

fn has_unproven_runtime_module_load(semantic: &Semantic<'_>) -> bool {
    let scoping = semantic.scoping();
    semantic.nodes().iter().any(|node| match node.kind() {
        AstKind::ImportExpression(_) => true,
        AstKind::ImportDeclaration(import)
            if !import.import_kind.is_type() && import.with_clause.is_none()
                && matches!(import.source.value.as_str(), Some("module") | Some("node:module")) =>
        {
            import.specifiers.as_ref().is_some_and(|specifiers| {
                specifiers.iter().any(|specifier| match specifier {
                    ImportDeclarationSpecifier::ImportSpecifier(named) => {
                        !named.import_kind.is_type()
                            && matches!(named.imported.name().as_str(), "createRequire" | "require")
                    }
                    ImportDeclarationSpecifier::ImportNamespaceSpecifier(_) | ImportDeclarationSpecifier::ImportDefaultSpecifier(_) => true,
                })
            })
        }
        AstKind::CallExpression(call)
            if (matches!(call.callee.get_inner_expression(),
                Expression::StaticMemberExpression(member)
                    if member.property.name == "getBuiltinModule"
                        && is_process_module_loader_context(&member.object, scoping))
                || matches!(call.callee.get_inner_expression(),
                    Expression::ComputedMemberExpression(member)
                        if is_process_module_loader_context(&member.object, scoping)
                            && !matches!(member.expression.get_inner_expression(),
                                Expression::StringLiteral(name) if name.value != "getBuiltinModule")))
                && call.arguments.first().is_some_and(|argument| {
                    !matches!(argument.as_expression().map(Expression::get_inner_expression),
                        Some(Expression::StringLiteral(name)) if !matches!(name.value.as_str(), Some("module" | "node:module" | "vm" | "node:vm")))
                }) =>
        {
            if !matches!(call.arguments.first().and_then(|argument| argument.as_expression()).map(Expression::get_inner_expression),
                Some(Expression::StringLiteral(name)) if matches!(name.value.as_str(), Some("module" | "node:module" | "vm" | "node:vm")))
            {
                return true;
            }
            let parent = semantic.nodes().ancestor_kinds(node.id())
                .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_)));
            !matches!(parent, Some(AstKind::StaticMemberExpression(member))
                if member.object.get_inner_expression().span() == call.span)
                && !matches!(parent, Some(AstKind::ComputedMemberExpression(member))
                    if member.object.get_inner_expression().span() == call.span)
        }
        AstKind::ObjectPattern(pattern)
            if pattern.properties.iter().any(|property| {
                property.key.static_name().is_some_and(|name| name == "createRequire")
            }) =>
        {
            has_unproven_create_require_pattern(pattern.span, semantic.nodes().ancestor_kinds(node.id()))
        }
        AstKind::ObjectPattern(pattern)
            if pattern.properties.iter().any(|property| property.key.static_name().is_none()) =>
        {
            has_computed_loader_pattern(pattern.span, semantic.nodes().ancestor_kinds(node.id()), scoping)
        }
        AstKind::VariableDeclarator(declaration) => declaration.init.as_ref().is_some_and(|init| {
            match init.get_inner_expression() {
                Expression::Identifier(identifier) => {
                    matches!(identifier.name.as_str(), "require" | "eval" | "Function")
                }
                Expression::StaticMemberExpression(member) => {
                    matches!(member.property.name.as_str(), "require" | "createRequire")
                        && !is_shadowed_runtime_root(&member.object, semantic)
                }
                _ => false,
            }
        }),
        AstKind::AssignmentTargetPropertyProperty(property)
            if property.name.static_name().is_some_and(|name| name == "createRequire") =>
        {
            true
        }
        AstKind::AssignmentTargetPropertyProperty(property)
            if property.name.static_name().is_none() =>
        {
            has_computed_loader_pattern(property.span, semantic.nodes().ancestor_kinds(node.id()), scoping)
        }
        AstKind::AssignmentTargetPropertyIdentifier(property)
            if property.binding.name == "createRequire" => true,
        AstKind::IdentifierReference(reference) => {
            let Some(reference_id) = reference.reference_id.get() else {
                return false;
            };
            let reference_info = scoping.get_reference(reference_id);
            if reference_info.flags().is_value_as_type()
                || !reference_info.is_value()
                || reference_info.symbol_id().is_some()
            {
                return false;
            }
            match reference.name.as_str() {
                "require" | "module" | "eval" | "Function" => true,
                "global" | "globalThis" | "process" =>
                    !matches!(semantic.nodes().ancestor_kinds(node.id())
                    .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                    Some(AstKind::StaticMemberExpression(member)) if member.object.get_inner_expression().span() == reference.span
                ) && !matches!(semantic.nodes().ancestor_kinds(node.id())
                    .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                    Some(AstKind::ComputedMemberExpression(member)) if member.object.get_inner_expression().span() == reference.span
                ),
                _ => false,
            }
        }
        _ => has_unproven_member_module_load(node, semantic),
    })
}

fn has_unproven_member_module_load(
    node: &oxc_semantic::AstNode<'_>,
    semantic: &Semantic<'_>,
) -> bool {
    let scoping = semantic.scoping();
    match node.kind() {
        AstKind::StaticMemberExpression(member) => {
            (matches!(member.property.name.as_str(), "require" | "createRequire")
                && !is_shadowed_runtime_root(&member.object, semantic))
                || (is_process_module_namespace(&member.object, scoping)
                    && !matches!(member.property.name.as_str(), "Module" | "builtinModules"))
                || (member.property.name == "Module"
                    && is_process_module_namespace(&member.object, scoping)
                    && !matches!(semantic.nodes().ancestor_kinds(node.id())
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                        Some(AstKind::StaticMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span)
                    && !matches!(semantic.nodes().ancestor_kinds(node.id())
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                        Some(AstKind::ComputedMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span))
                || (member.property.name == "getBuiltinModule"
                    && is_process_module_loader_context(&member.object, scoping)
                    && !matches!(semantic.nodes().ancestor_kinds(node.id())
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                        Some(AstKind::CallExpression(call)) if call.callee.get_inner_expression().span() == member.span))
                || (matches!(
                    member.property.name.as_str(),
                    "global" | "globalThis" | "process"
                ) && is_global_object(&member.object, scoping)
                    && !matches!(semantic.nodes().ancestor_kinds(node.id())
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                        Some(AstKind::StaticMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span)
                    && !matches!(semantic.nodes().ancestor_kinds(node.id())
                        .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                        Some(AstKind::ComputedMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span))
                || (member.property.name == "constructor"
                    && !has_own_primitive_constructor(&member.object))
                || (member.property.name == "_load"
                    && is_process_module_loader_context(&member.object, scoping))
                || (member.property.name == "mainModule"
                    && is_process_module_loader_context(&member.object, scoping))
                || (is_global_object(&member.object, scoping)
                    && matches!(
                        member.property.name.as_str(),
                        "module" | "eval" | "Function"
                    ))
        }
        AstKind::ComputedMemberExpression(member) => {
            match member.expression.get_inner_expression() {
                Expression::StringLiteral(name) => {
                    ((name.value == "require" || name.value == "createRequire")
                        && !is_shadowed_runtime_root(&member.object, semantic)
                        || (name.value == "constructor"
                            && !has_own_primitive_constructor(&member.object)))
                        || (is_process_module_namespace(&member.object, scoping)
                            && name.value != "Module"
                            && name.value != "builtinModules")
                        || (name.value == "Module"
                            && is_process_module_namespace(&member.object, scoping)
                            && !matches!(semantic.nodes().ancestor_kinds(node.id())
                                .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                                Some(AstKind::StaticMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span)
                            && !matches!(semantic.nodes().ancestor_kinds(node.id())
                                .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                                Some(AstKind::ComputedMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span))
                        || (name.value == "getBuiltinModule"
                            && is_process_module_loader_context(&member.object, scoping)
                            && !matches!(semantic.nodes().ancestor_kinds(node.id())
                                .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                                Some(AstKind::CallExpression(call)) if call.callee.get_inner_expression().span() == member.span))
                        || ((name.value == "global"
                            || name.value == "globalThis"
                            || name.value == "process")
                            && is_global_object(&member.object, scoping)
                            && !matches!(semantic.nodes().ancestor_kinds(node.id())
                                .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                                Some(AstKind::StaticMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span)
                            && !matches!(semantic.nodes().ancestor_kinds(node.id())
                                .find(|parent| !matches!(parent, AstKind::ParenthesizedExpression(_))),
                                Some(AstKind::ComputedMemberExpression(parent)) if parent.object.get_inner_expression().span() == member.span))
                        || (name.value == "_load"
                            && is_process_module_loader_context(&member.object, scoping))
                        || (name.value == "mainModule"
                            && is_process_module_loader_context(&member.object, scoping))
                        || (is_global_object(&member.object, scoping)
                            && (name.value == "module"
                                || name.value == "eval"
                                || name.value == "Function"))
                }
                Expression::NumericLiteral(_) => {
                    is_process_module_namespace(&member.object, scoping)
                }
                _ => !is_proven_computed_receiver(&member.object, semantic),
            }
        }
        _ => false,
    }
}

fn lower_many_with_middleware(
    source: &str,
    syntax: Syntax,
    ids: &[(&str, &str)],
    filename: &str,
    framework: Framework,
    semantic: &Semantic<'_>,
    parts: &ManyModuleParts<'_, '_>,
    imported_projection: bool,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let start_module = framework.start_module();
    let scoping = semantic.scoping();
    let start_span = SourceSpan::from_oxc(parts.start_import.span);
    let middleware_factory =
        middleware_import_symbol(parts.start_import).ok_or(UnsupportedModule)?;
    let factory = parts.factory_name().ok_or(UnsupportedModule)?;
    let factory_import =
        format!("import {{ createServerFn as {factory} }} from \"{start_module}\";");
    let rpc = fresh_module_name(scoping, "__forgeCallerRpc");
    let mut progress = ManyModuleProgress {
        used_imports: vec![false; parts.imports.len()],
        ..ManyModuleProgress::default()
    };
    let share_provider = parts.shares_provider(semantic)?;
    if share_provider && has_unproven_runtime_module_load(semantic) {
        return Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport);
    }
    let rpc_factory = fresh_module_name(scoping, "__forgeSharedServerRpc");
    for (export_span, binding, _) in &parts.exports {
        let id = ids
            .iter()
            .find(|(name, _)| name == binding)
            .map(|(_, id)| *id)
            .ok_or(UnsupportedModule)?;
        let (selected, declarations) = prepare_many_declarations(
            parts,
            semantic,
            *export_span,
            &mut progress.used_declarations,
            share_provider,
            middleware_factory,
        )?;
        let replacement = declarations
            .is_empty()
            .then_some((start_span, factory_import.as_str()));
        let isolated_source = action_source(
            source,
            *export_span,
            &parts.imports,
            &mut progress.used_imports,
            semantic,
            &declarations,
            replacement,
        )
        .ok_or(UnsupportedModule)?;
        let allocator = Allocator::default();
        let program = parse_module(&allocator, &isolated_source, syntax)
            .map_err(ServerFunctionLoweringError::Syntax)?;
        let isolated_semantic =
            module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
        let plan = isolated_plan(&program, &isolated_semantic, start_module).ok_or_else(|| {
            many_isolated_plan_error(source, syntax, framework, ids, parts, share_provider)
        })?;
        validate_many_client_middleware(&plan, share_provider, imported_projection)?;
        progress.roots += plan.middleware_root_count;
        collect_many_client_bindings(
            &mut progress.client_bindings,
            selected,
            &plan,
            isolated_semantic.scoping(),
            scoping,
        )?;
        emit_many_action(
            &mut progress.actions,
            &isolated_source,
            &plan,
            factory,
            isolated_semantic.scoping(),
        )?;
        writeln!(progress.actions, ".handler({rpc}(\"{id}\"));")
            .expect("writing to a string cannot fail");
        if share_provider {
            emit_shared_ssr_action(&mut progress.ssr_actions, &isolated_source, &plan, &rpc, id)?;
        }
        let shared = share_provider.then_some((
            &mut progress.shared_actions,
            rpc_factory.as_str(),
            scoping,
            progress.providers.len(),
        ));
        let provider = lower_many_provider(
            &isolated_source,
            &plan,
            syntax,
            (binding, id, filename, start_module),
            shared,
        )?;
        progress.providers.push(NamedServerProvider {
            binding: (*binding).into(),
            id: id.into(),
            provider,
        });
    }
    let runtime = (start_span, start_module, rpc.as_str(), rpc_factory.as_str());
    finish_many_module(source, parts, scoping, runtime, share_provider, progress)
}

fn many_isolated_plan_error(
    source: &str,
    syntax: Syntax,
    framework: Framework,
    ids: &[(&str, &str)],
    parts: &ManyModuleParts<'_, '_>,
    share_provider: bool,
) -> ServerFunctionLoweringError {
    if share_provider
        && parts.imports.iter().any(|(_, symbol)| symbol.is_some())
        && ids
            .iter()
            .all(|(binding, _)| parts.exports.iter().any(|(_, name, _)| name == binding))
        && analyze_imported_middleware_selector(source, syntax, framework).is_some()
    {
        ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport
    } else {
        ServerFunctionLoweringError::UnsupportedModule
    }
}

fn emit_shared_ssr_action(
    output: &mut String,
    source: &str,
    plan: &IsolatedPlan,
    rpc: &str,
    id: &str,
) -> Result<(), ServerFunctionLoweringError> {
    let before = source
        .get(plan.declaration_span.start as usize..plan.function.handler_span.start as usize)
        .ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
    let after = source
        .get(plan.function.handler_span.end as usize..plan.declaration_span.end as usize)
        .ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
    writeln!(output, "export {before}{rpc}(\"{id}\"){after}")
        .expect("writing to a string cannot fail");
    Ok(())
}

fn finish_many_module(
    source: &str,
    parts: &ManyModuleParts<'_, '_>,
    scoping: &Scoping,
    (start_span, start_module, rpc, rpc_factory): (SourceSpan, &str, &str, &str),
    share_provider: bool,
    mut progress: ManyModuleProgress,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    if share_provider && parts.imports.iter().any(|(_, symbol)| symbol.is_some()) {
        return Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport);
    }
    validate_many_module(
        parts,
        &progress.used_imports,
        &progress.used_declarations,
        &progress.client_bindings,
        scoping,
        (progress.roots, share_provider),
    )?;
    if share_provider {
        finalize_shared_providers(
            source,
            parts,
            &mut progress.providers,
            rpc_factory,
            start_module,
            &progress.shared_actions,
        )?;
    }
    let declarations = parts.caller_declarations(source, scoping, &progress.client_bindings)?;
    let mut module = assemble_many_module(
        source,
        start_span,
        start_module,
        rpc,
        &declarations,
        &progress.actions,
        progress.providers,
    )?;
    if share_provider {
        let first = parts
            .exports
            .first()
            .ok_or(ServerFunctionLoweringError::UnsupportedModule)?
            .0
            .start as usize;
        let prefix = source
            .get(..first)
            .ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
        module.ssr = format!(
            "{prefix}\nimport {{ createSsrRpc as {rpc} }} from \"{start_module}/ssr-rpc\";\n{}",
            progress.ssr_actions
        );
    }
    Ok(module)
}

fn prepare_many_declarations(
    parts: &ManyModuleParts<'_, '_>,
    semantic: &Semantic<'_>,
    export_span: SourceSpan,
    used_declarations: &mut HashSet<u32>,
    share_provider: bool,
    middleware_factory: SymbolId,
) -> Result<(HashSet<SymbolId>, Vec<SourceSpan>), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let (selected, declarations) = parts.middleware_dependencies(semantic, export_span);
    if !share_provider && parts.duplicates_unstable_declarations(&declarations, used_declarations) {
        return Err(UnsupportedModule);
    }
    used_declarations.extend(declarations.iter().copied().map(|span| span.start));
    if declarations.is_empty() && symbol_used_in(semantic, middleware_factory, export_span) {
        return Err(UnsupportedModule);
    }
    Ok((selected, declarations))
}

fn validate_many_module(
    parts: &ManyModuleParts<'_, '_>,
    used_imports: &[bool],
    used_declarations: &HashSet<u32>,
    client_bindings: &HashSet<SymbolId>,
    scoping: &Scoping,
    (roots, share_provider): (usize, bool),
) -> Result<(), ServerFunctionLoweringError> {
    if used_imports.contains(&false)
        || used_declarations.len() != parts.middleware.len() + parts.predicates.len()
        || !parts.middleware_references_are_only_edges(scoping, roots)
        || (share_provider
            && parts
                .predicates
                .iter()
                .any(|alias| !client_bindings.contains(&alias.symbol)))
    {
        return Err(ServerFunctionLoweringError::UnsupportedModule);
    }
    Ok(())
}

fn assemble_many_module(
    source: &str,
    start_span: SourceSpan,
    start_module: &str,
    rpc: &str,
    declarations: &str,
    actions: &str,
    providers: Vec<NamedServerProvider>,
) -> Result<ServerFunctionModule, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let start_import = source_slice(source, start_span).ok_or(UnsupportedModule)?;
    let caller = |path, import| {
        format!(
            "{start_import}\nimport {{ {import} as {rpc} }} from \"{start_module}/{path}\";\n{declarations}{actions}"
        )
    };
    Ok(ServerFunctionModule {
        browser: caller("client-rpc", "createClientRpc"),
        ssr: caller("ssr-rpc", "createSsrRpc"),
        providers,
    })
}

fn validate_many_client_middleware(
    plan: &IsolatedPlan,
    share_provider: bool,
    imported_projection: bool,
) -> Result<(), ServerFunctionLoweringError> {
    if imported_projection {
        return Ok(());
    }
    if let Some(client) = &plan.client_middleware {
        if share_provider {
            if client.roots.is_runtime() {
                return Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate);
            }
        } else {
            client.validate_predicates()?;
        }
    } else if share_provider {
        return Err(ServerFunctionLoweringError::UnsupportedModule);
    }
    Ok(())
}

fn collect_many_client_bindings(
    client_bindings: &mut HashSet<SymbolId>,
    selected: HashSet<SymbolId>,
    plan: &IsolatedPlan,
    isolated_scoping: &Scoping,
    scoping: &Scoping,
) -> Result<(), ServerFunctionLoweringError> {
    if let Some(client) = &plan.client_middleware {
        client_bindings.extend(selected);
        for alias in &client.predicates {
            let name = isolated_scoping.symbol_name(alias.symbol);
            client_bindings.insert(
                scoping
                    .get_root_binding(name.into())
                    .ok_or(ServerFunctionLoweringError::UnsupportedModule)?,
            );
        }
    }
    Ok(())
}

fn emit_shared_provider(
    shared_actions: &mut String,
    isolated_source: &str,
    plan: &IsolatedPlan,
    (rpc_name, rpc_factory): (&str, &str),
    (binding, id): (&str, &str),
    filename: &str,
    scoping: &Scoping,
) -> Result<ServerProvider, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let handler = plan.function.handler_span;
    let declaration = plan.declaration_span;
    let before = isolated_source
        .get(declaration.start as usize..handler.start as usize)
        .ok_or(UnsupportedModule)?;
    let after = isolated_source
        .get(handler.start as usize..declaration.end as usize)
        .ok_or(UnsupportedModule)?;
    let callback_options = fresh_module_name(scoping, "options");
    writeln!(shared_actions, "const {rpc_name} = {rpc_factory}({{ id: \"{id}\", name: {}, filename: {} }}, ({callback_options}) => {binding}.__executeServer({callback_options}));\n{before}{rpc_name}, {after}\nexport {{ {rpc_name} as {binding}_createServerFn_handler }};", js_string(binding), js_string(filename)).expect("writing to a string cannot fail");
    Ok(ServerProvider {
        code: String::new(),
        export_name: format!("{binding}_createServerFn_handler"),
    })
}

fn lower_many_provider(
    isolated_source: &str,
    plan: &IsolatedPlan,
    syntax: Syntax,
    (binding, id, filename, start_module): (&str, &str, &str, &str),
    shared: Option<(&mut String, &str, &Scoping, usize)>,
) -> Result<ServerProvider, ServerFunctionLoweringError> {
    if let Some((shared_actions, rpc_factory, scoping, index)) = shared {
        let rpc_name = fresh_module_name(scoping, &format!("__forgeSharedRpc{index}"));
        emit_shared_provider(
            shared_actions,
            isolated_source,
            plan,
            (&rpc_name, rpc_factory),
            (binding, id),
            filename,
            scoping,
        )
    } else {
        lower_server_provider_ordered(isolated_source, syntax, id, filename, true, start_module)
    }
}

fn finalize_shared_providers(
    source: &str,
    parts: &ManyModuleParts<'_, '_>,
    providers: &mut [NamedServerProvider],
    rpc_factory: &str,
    start_module: &str,
    shared_actions: &str,
) -> Result<(), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let first = parts.exports.first().ok_or(UnsupportedModule)?.0.start as usize;
    let prefix = source.get(..first).ok_or(UnsupportedModule)?;
    providers[0].provider.code = format!(
        "{prefix}\nimport {{ createServerRpc as {rpc_factory} }} from \"{start_module}/server-rpc\";\n{shared_actions}"
    );
    let canonical = providers[0].id.clone();
    for provider in providers.iter_mut().skip(1) {
        provider.provider.code = format!(
            "export {{ {} }} from \"forge-start:provider:{canonical}\";\n",
            provider.provider.export_name
        );
    }
    Ok(())
}

fn emit_many_action(
    output: &mut String,
    source: &str,
    plan: &IsolatedPlan,
    factory: &str,
    scoping: &Scoping,
) -> Result<(), ServerFunctionLoweringError> {
    let binding = &plan.function.export_name;
    if let Some(client) = &plan.client_middleware {
        let action_factory = source_slice(source, client.action_factory)
            .ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
        write!(output, "export const {binding} = {action_factory}")
            .expect("writing to a string cannot fail");
        emit_middleware_array(output, source, &client.roots, scoping)?;
    } else {
        let method = match plan.function.method {
            ServerFunctionMethod::Get => "GET",
            ServerFunctionMethod::Post => "POST",
        };
        write!(
            output,
            "export const {binding} = {factory}({{ method: \"{method}\" }})"
        )
        .expect("writing to a string cannot fail");
    }
    Ok(())
}

fn symbol_used_in(semantic: &Semantic<'_>, symbol: SymbolId, span: SourceSpan) -> bool {
    semantic
        .scoping()
        .get_resolved_references(symbol)
        .any(|reference| {
            let reference_span = semantic.nodes().get_node(reference.node_id()).span();
            reference_span.start >= span.start && reference_span.end <= span.end
        })
}

fn action_source(
    source: &str,
    export_span: SourceSpan,
    imports: &[ManyImport],
    used_imports: &mut [bool],
    semantic: &Semantic<'_>,
    declarations: &[SourceSpan],
    replacement: Option<(SourceSpan, &str)>,
) -> Option<String> {
    let mut spans = vec![export_span];
    spans.extend_from_slice(declarations);
    for ((span, symbol), used) in imports.iter().zip(used_imports) {
        let include = symbol.is_none_or(|symbol| {
            symbol_used_in(semantic, symbol, export_span)
                || declarations
                    .iter()
                    .any(|declaration| symbol_used_in(semantic, symbol, *declaration))
        });
        if include {
            *used = true;
            spans.push(*span);
        }
    }
    spans.sort_unstable_by_key(|span| span.start);
    let mut isolated_source = String::new();
    for span in spans {
        if let Some((_, import)) = replacement.filter(|(original, _)| *original == span) {
            isolated_source.push_str(import);
        } else {
            isolated_source.push_str(source_slice(source, span)?);
        }
        isolated_source.push('\n');
    }
    Some(isolated_source)
}

fn validate_many_ids(ids: &[(&str, &str)]) -> Result<(), ServerFunctionLoweringError> {
    for (index, (binding, id)) in ids.iter().enumerate() {
        validate_function_id(id)?;
        if ids[..index]
            .iter()
            .any(|(other_binding, other_id)| binding == other_binding || id == other_id)
        {
            return Err(ServerFunctionLoweringError::UnsupportedModule);
        }
    }
    Ok(())
}

fn many_module_parts<'source, 'arena>(
    program: &'source Program<'arena>,
    semantic: &Semantic<'_>,
    id_count: usize,
    start_module: &str,
    allow_single: bool,
) -> Option<ManyModuleParts<'source, 'arena>> {
    if program.hashbang.is_some() || !program.directives.is_empty() {
        return None;
    }
    let mut imports = Vec::new();
    let mut exports = Vec::new();
    let mut start_import = None;
    let mut middleware = Vec::new();
    let mut predicates = Vec::new();
    for statement in &program.body {
        match statement {
            Statement::ImportDeclaration(import)
                if import.import_kind.is_type() && import.with_clause.is_none() =>
            {
                imports.push((SourceSpan::from_oxc(import.span), None));
            }
            Statement::ImportDeclaration(import)
                if valid_start_import(import, false, start_module)
                    || valid_start_import(import, true, start_module) =>
            {
                if start_import.replace(&**import).is_some() {
                    return None;
                }
                imports.push((SourceSpan::from_oxc(import.span), None));
            }
            Statement::ImportDeclaration(import) => {
                let [ImportDeclarationSpecifier::ImportSpecifier(named)] =
                    import.specifiers.as_ref()?.as_slice()
                else {
                    return None;
                };
                imports.push((
                    SourceSpan::from_oxc(import.span),
                    Some(named.local.symbol_id.get()?),
                ));
            }
            Statement::ExportDeclaration(export) => {
                let Declaration::VariableDeclaration(declaration) = &export.declaration else {
                    return None;
                };
                let [declarator] = declaration.declarations.as_slice() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
                    return None;
                };
                exports.push((
                    SourceSpan::from_oxc(export.span),
                    binding.name.as_str(),
                    binding.symbol_id.get()?,
                ));
            }
            statement if exports.is_empty() => {
                let symbol = middleware_import_symbol(start_import?)?;
                let scope = PredicateScope {
                    scoping: semantic.scoping(),
                    aliases: &predicates,
                };
                if let Some(alias) = scope.alias(statement) {
                    predicates.push(alias);
                } else {
                    middleware.push(middleware_binding(statement, symbol, &middleware, scope)?);
                }
            }
            _ => return None,
        }
    }
    let start_import = start_import?;
    if !valid_start_import(start_import, !middleware.is_empty(), start_module)
        || exports.len() < if allow_single { 1 } else { 2 }
        || exports.len() != id_count
    {
        return None;
    }
    for (span, _, symbol) in &exports {
        if semantic
            .scoping()
            .get_resolved_references(*symbol)
            .any(|reference| {
                let reference_span = semantic.nodes().get_node(reference.node_id()).span();
                reference_span.start < span.start || reference_span.end > span.end
            })
        {
            return None;
        }
    }
    Some(ManyModuleParts {
        imports,
        exports,
        start_import,
        middleware,
        predicates,
    })
}

/// Emits the private provider for the isolated subset accepted by [`lower_browser_caller`].
/// `filename` is the original module's logical filename for `TanStack` server metadata,
/// not the generated provider path. Both callers and the resolver must use the same ID.
///
/// # Errors
///
/// Rejects invalid syntax, invalid function IDs, unsupported modules, and direct `eval`.
pub fn lower_server_provider(
    source: &str,
    syntax: Syntax,
    function_id: &str,
    filename: &str,
) -> Result<ServerProvider, ServerFunctionLoweringError> {
    lower_server_provider_for_framework(source, syntax, function_id, filename, Framework::React)
}

/// Like [`lower_server_provider`], but matches and emits the selected framework.
///
/// # Errors
///
/// Rejects invalid syntax, invalid function IDs, unsupported modules, and direct `eval`.
pub fn lower_server_provider_for_framework(
    source: &str,
    syntax: Syntax,
    function_id: &str,
    filename: &str,
    framework: Framework,
) -> Result<ServerProvider, ServerFunctionLoweringError> {
    lower_server_provider_ordered(
        source,
        syntax,
        function_id,
        filename,
        false,
        framework.start_module(),
    )
}

fn lower_server_provider_ordered(
    source: &str,
    syntax: Syntax,
    function_id: &str,
    filename: &str,
    source_order: bool,
    start_module: &str,
) -> Result<ServerProvider, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    validate_function_id(function_id)?;
    let framework = [Framework::React, Framework::Vue, Framework::Solid]
        .into_iter()
        .find(|framework| framework.start_module() == start_module)
        .ok_or(UnsupportedModule)?;
    if let Some(projected) = project_handler_environment(source, syntax, framework)? {
        return lower_server_provider_ordered(
            &projected,
            syntax,
            function_id,
            filename,
            source_order,
            start_module,
        );
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if scoping.root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    let mut isolated = isolated_plan(&program, &semantic, start_module).ok_or(UnsupportedModule)?;
    if source_order {
        isolated
            .import_spans
            .sort_unstable_by_key(|span| span.start);
    }
    let plan = isolated.function;
    let handler = plan.handler_span;
    let initializer = plan.initializer_span;
    let declaration = isolated.declaration_span;
    if !(declaration.start <= initializer.start
        && initializer.start <= handler.start
        && handler.start < handler.end
        && handler.end <= initializer.end
        && initializer.end <= declaration.end)
    {
        return Err(UnsupportedModule);
    }
    let mut imports = String::new();
    for span in isolated.import_spans {
        imports.push_str(source_slice(source, span).ok_or(UnsupportedModule)?);
        imports.push('\n');
    }
    let mut private_declarations = String::new();
    for span in isolated.private_declaration_spans {
        private_declarations.push_str(source_slice(source, span).ok_or(UnsupportedModule)?);
        private_declarations.push('\n');
    }
    let before_handler = source
        .get(declaration.start as usize..handler.start as usize)
        .ok_or(UnsupportedModule)?;
    let after_handler = source
        .get(handler.start as usize..declaration.end as usize)
        .ok_or(UnsupportedModule)?;
    let function_name = plan.export_name;
    let export_name = format!("{function_name}_createServerFn_handler");
    let rpc_factory = fresh_module_name(scoping, "__forgeServerRpc");
    let rpc = fresh_module_name(scoping, "__forgeExtractedRpc");
    let callback_options = fresh_module_name(scoping, "options");
    let name = js_string(&function_name);
    let filename = js_string(filename);
    let code = format!(
        "{imports}\
         import {{ createServerRpc as {rpc_factory} }} from \"{start_module}/server-rpc\";\n\
         {private_declarations}\
         const {rpc} = {rpc_factory}({{ id: \"{function_id}\", name: {name}, filename: {filename} }}, \
         ({callback_options}) => {function_name}.__executeServer({callback_options}));\n\
         {before_handler}{rpc}, {after_handler}\n\
         export {{ {rpc} as {export_name} }};\n"
    );
    Ok(ServerProvider { code, export_name })
}

fn validate_function_id(function_id: &str) -> Result<(), ServerFunctionLoweringError> {
    if function_id.is_empty()
        || !function_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(ServerFunctionLoweringError::InvalidFunctionId);
    }
    Ok(())
}

fn lower_caller(
    source: &str,
    syntax: Syntax,
    function_id: impl AsRef<str>,
    rpc_path: &str,
    rpc_factory: &str,
    framework: Framework,
) -> Result<String, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let function_id = function_id.as_ref();
    validate_function_id(function_id)?;
    if let Some(projected) = project_handler_environment(source, syntax, framework)? {
        return lower_caller(
            &projected,
            syntax,
            function_id,
            rpc_path,
            rpc_factory,
            framework,
        );
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let start_module = framework.start_module();
    let isolated = isolated_plan(&program, &semantic, start_module).ok_or(UnsupportedModule)?;
    if let Some(client) = &isolated.client_middleware {
        client.validate_predicates()?;
    }
    let plan = isolated.function;
    let export_name = plan.export_name;
    let method = match plan.method {
        ServerFunctionMethod::Get => "GET",
        ServerFunctionMethod::Post => "POST",
    };
    if let Some(client) = isolated.client_middleware {
        let scoping = semantic.scoping();
        let rpc = fresh_module_name(scoping, rpc_factory);
        let start_import = source_slice(source, client.start_import).ok_or(UnsupportedModule)?;
        let mut output = format!(
            "{start_import}\nimport {{ {rpc_factory} as {rpc} }} from \"{start_module}/{rpc_path}\";\n"
        );
        emit_client_declarations(
            &mut output,
            source,
            client.bindings.iter(),
            client.predicates.iter(),
            scoping,
        )?;
        let factory = source_slice(source, client.action_factory).ok_or(UnsupportedModule)?;
        write!(output, "export const {export_name} = {factory}")
            .expect("writing to a string cannot fail");
        emit_middleware_array(&mut output, source, &client.roots, scoping)?;
        writeln!(output, ".handler({rpc}(\"{function_id}\"));")
            .expect("writing to a string cannot fail");
        return Ok(output);
    }
    Ok(format!(
        "import {{ createServerFn }} from \"{start_module}\";\n\
         import {{ {rpc_factory} }} from \"{start_module}/{rpc_path}\";\n\
         const caller = createServerFn({{ method: \"{method}\" }}).handler({rpc_factory}(\"{function_id}\"));\n\
         export {{ caller as {export_name} }};\n"
    ))
}

fn project_handler_environment(
    source: &str,
    syntax: Syntax,
    framework: Framework,
) -> Result<Option<String>, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let mut helpers = Vec::new();
    for statement in &program.body {
        let Statement::ImportDeclaration(import) = statement else {
            continue;
        };
        if import.source.value != framework.start_module() || import.import_kind.is_type() {
            continue;
        }
        for specifier in import.specifiers.iter().flatten() {
            if let ImportDeclarationSpecifier::ImportSpecifier(named) = specifier
                && !named.import_kind.is_type()
                && matches!(
                    named.imported.name().as_str(),
                    "createClientOnlyFn" | "createServerOnlyFn" | "createIsomorphicFn"
                )
            {
                helpers.push(named.local.symbol_id.get().ok_or(UnsupportedModule)?);
            }
        }
    }
    if helpers.is_empty() {
        return Ok(None);
    }
    let analysis = analyze_module(&semantic, framework.start_module());
    let handlers: Vec<_> = analysis.inspections.iter().filter_map(|inspection| {
        let node = semantic.nodes().iter().find(|node| matches!(node.kind(), AstKind::CallExpression(call) if SourceSpan::from_oxc(call.span) == inspection.factory_span))?;
        let AstKind::CallExpression(call) = node.kind() else { return None; };
        inspect_factory(call, semantic.nodes().ancestor_kinds(node.id()), true).ok().map(|plan| plan.handler_span)
    }).collect();
    if helpers.into_iter().any(|symbol| {
        let references: Vec<_> = semantic.scoping().get_resolved_references(symbol).collect();
        references.is_empty()
            || references.into_iter().any(|reference| {
                let span = semantic.nodes().get_node(reference.node_id()).span();
                let in_handler = handlers
                    .iter()
                    .any(|handler| handler.start <= span.start && span.end <= handler.end);
                let in_private_capture = program.body.iter().any(|statement| {
                    let Statement::VariableDeclaration(declaration) = statement else {
                        return false;
                    };
                    let [declarator] = declaration.declarations.as_slice() else {
                        return false;
                    };
                    let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
                        return false;
                    };
                    let Some(initializer) = &declarator.init else {
                        return false;
                    };
                    let Some(symbol) = binding.symbol_id.get() else {
                        return false;
                    };
                    declaration.kind == VariableDeclarationKind::Const
                        && !declaration.declare
                        && initializer.span().start <= span.start
                        && span.end <= initializer.span().end
                        && references_within_handlers(&semantic, symbol, &handlers)
                });
                !in_handler && !in_private_capture
            })
    }) {
        return Err(UnsupportedModule);
    }
    let projected =
        transform_environment_functions(source, syntax, framework, EnvironmentTarget::Server)
            .map_err(|error| match error {
                EnvironmentTransformError::Syntax(error) => {
                    ServerFunctionLoweringError::Syntax(error)
                }
                _ => UnsupportedModule,
            })?;
    if projected == source {
        return Err(UnsupportedModule);
    }
    Ok(Some(projected))
}

fn references_within_handlers(
    semantic: &Semantic<'_>,
    symbol: SymbolId,
    handlers: &[SourceSpan],
) -> bool {
    let mut used = false;
    let valid = semantic
        .scoping()
        .get_resolved_references(symbol)
        .all(|reference| {
            let span = semantic.nodes().get_node(reference.node_id()).span();
            used |= reference.is_value();
            !reference.is_write()
                && handlers
                    .iter()
                    .any(|handler| handler.start <= span.start && span.end <= handler.end)
        });
    used && valid
}

fn emit_client_declarations<'binding>(
    output: &mut String,
    source: &str,
    bindings: impl Iterator<Item = &'binding MiddlewareBinding>,
    predicates: impl Iterator<Item = &'binding PredicateAlias>,
    scoping: &Scoping,
) -> Result<(), ServerFunctionLoweringError> {
    let mut declarations: Vec<_> = bindings
        .map(|binding| (binding.declaration, Some(binding)))
        .chain(predicates.map(|alias| (alias.declaration, None)))
        .collect();
    declarations.sort_unstable_by_key(|(span, _)| span.start);
    for (span, binding) in declarations {
        if let Some(binding) = binding {
            emit_client_middleware(output, source, binding, scoping)?;
        } else {
            output.push_str(
                source_slice(source, span).ok_or(ServerFunctionLoweringError::UnsupportedModule)?,
            );
            output.push('\n');
        }
    }
    Ok(())
}

/// A browser middleware module and the graph edges its host must resolve.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MiddlewareProjectionPlan {
    /// Projected module source, preserving top-level initialization order.
    pub code: String,
    /// Module dependencies that must be resolved by the host.
    pub dependencies: Vec<MiddlewareProjectionDependency>,
}

/// A dependency of a projected middleware module.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MiddlewareProjectionDependency {
    /// The original module specifier.
    pub specifier: String,
    /// The source range of its string literal in the projected code.
    pub specifier_span: SourceSpan,
    /// The requested export, or `None` for an initialization-only import.
    pub imported_name: Option<String>,
}

/// A host-resolved module supplied to the browser middleware graph planner.
pub struct MiddlewareGraphModule<'source> {
    /// Canonical target-specific module identity.
    pub id: &'source str,
    /// Original module source.
    pub source: &'source str,
    /// Parser mode for this module.
    pub syntax: Syntax,
    /// Resolutions for the module's non-runtime dependencies.
    pub resolutions: &'source [MiddlewareGraphResolution<'source>],
}

/// A target-specific resolution supplied by the host.
pub struct MiddlewareGraphResolution<'source> {
    /// Original module specifier.
    pub specifier: &'source str,
    /// Canonical target identity, present in the input graph.
    pub target: &'source str,
}

/// A source module and its target-specific static import resolutions.
pub struct LoweringGraphModule<'source> {
    pub id: &'source str,
    pub source: &'source str,
    pub syntax: Syntax,
    pub resolutions: &'source [LoweringGraphResolution<'source>],
}

/// Browser and server targets for one static import specifier.
pub struct LoweringGraphResolution<'source> {
    pub specifier: &'source str,
    pub browser: &'source str,
    pub server: &'source str,
}

/// Checks structure, static import coverage, and a bounded subset of bindings.
///
/// This does not establish filesystem or target ownership or authorize runtime imports.
/// Only recognized framework imports are treated as host-provided bindings.
///
/// # Errors
/// Rejects invalid syntax, untracked imports, inconsistent edges, and unreachable modules.
pub fn validate_lowering_graph(
    modules: &[LoweringGraphModule<'_>],
    entry: &str,
    framework: Framework,
) -> Result<(), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    if modules.is_empty() || modules.len() > 4096 || entry.is_empty() {
        return Err(UnsupportedModule);
    }
    let mut indexed = HashMap::new();
    let mut bytes = entry.len();
    let mut edges = 0_usize;
    for module in modules {
        bytes = bytes
            .checked_add(module.id.len())
            .and_then(|size| size.checked_add(module.source.len()))
            .ok_or(UnsupportedModule)?;
        edges = edges
            .checked_add(module.resolutions.len())
            .ok_or(UnsupportedModule)?;
        for edge in module.resolutions {
            bytes = bytes
                .checked_add(edge.specifier.len())
                .and_then(|size| size.checked_add(edge.browser.len()))
                .and_then(|size| size.checked_add(edge.server.len()))
                .ok_or(UnsupportedModule)?;
        }
        if bytes > 4 * 1024 * 1024
            || edges > 16384
            || module.id.is_empty()
            || module.id.contains('\0')
            || indexed.insert(module.id, module).is_some()
        {
            return Err(UnsupportedModule);
        }
    }
    for module in modules {
        validate_lowering_graph_module(module, &indexed, framework)?;
    }
    let mut reachable = HashSet::new();
    let mut visited = HashSet::new();
    let mut pending = vec![(entry, true), (entry, false)];
    while let Some((id, browser)) = pending.pop() {
        if !visited.insert((id, browser)) {
            continue;
        }
        reachable.insert(id);
        let module = indexed.get(id).ok_or(UnsupportedModule)?;
        for edge in module.resolutions {
            pending.push((if browser { edge.browser } else { edge.server }, browser));
        }
    }
    if reachable.len() != modules.len() {
        return Err(UnsupportedModule);
    }
    lower_graph::validate_bindings(modules, entry, framework)?;
    Ok(())
}

fn validate_lowering_graph_module(
    module: &LoweringGraphModule<'_>,
    indexed: &HashMap<&str, &LoweringGraphModule<'_>>,
    framework: Framework,
) -> Result<(), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let allocator = Allocator::default();
    let program = parse_module(&allocator, module.source, module.syntax)
        .map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    if has_unproven_runtime_module_load(&semantic) {
        return Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport);
    }
    let mut imports = HashSet::new();
    for node in semantic.nodes().iter() {
        let source = match node.kind() {
            AstKind::ImportDeclaration(import) if !import.import_kind.is_type() => {
                if import.with_clause.is_some() {
                    return Err(UnsupportedModule);
                }
                Some(&import.source)
            }
            AstKind::ExportFromDeclaration(export) if !export.export_kind.is_type() => {
                if export.with_clause.is_some() {
                    return Err(UnsupportedModule);
                }
                Some(&export.source)
            }
            AstKind::ExportAllDeclaration(export) if !export.export_kind.is_type() => {
                if export.with_clause.is_some() {
                    return Err(UnsupportedModule);
                }
                Some(&export.source)
            }
            _ => None,
        };
        if let Some(source) = source {
            let specifier = source.value.as_str().ok_or(UnsupportedModule)?;
            if specifier != framework.start_module() {
                imports.insert(specifier);
            }
        }
    }
    let mut seen = HashSet::new();
    for edge in module.resolutions {
        if edge.specifier.is_empty()
            || !seen.insert(edge.specifier)
            || !imports.contains(edge.specifier)
            || !indexed.contains_key(edge.browser)
            || !indexed.contains_key(edge.server)
        {
            return Err(UnsupportedModule);
        }
    }
    if seen.len() != imports.len() {
        return Err(UnsupportedModule);
    }
    Ok(())
}

/// A projected module and its resolved edges in dependency order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MiddlewareGraphProjection {
    /// Canonical identity shared by every import of this module.
    pub id: String,
    /// Projected source and its dependency spans.
    pub projection: MiddlewareProjectionPlan,
    /// Canonical targets aligned with `projection.dependencies`.
    pub targets: Vec<String>,
}

/// Validates and projects a host-resolved browser middleware graph.
///
/// The host must resolve every edge under browser conditions, provide canonical
/// identities, rewrite each dependency span to its aligned target, and load
/// exactly one projected module per identity. Preserve ESM evaluation semantics;
/// do not concatenate modules or evaluate them in the returned vector order.
/// Initialization-only modules may contain imports, expressions, and one
/// supported middleware export. The Start runtime import is external; SSR and
/// providers must use original modules. Cycles are allowed when each reexport
/// chain resolves to a concrete declaration. Modules reached with different
/// requested exports are rejected.
///
/// # Errors
/// Rejects unsupported syntax, unresolved or ambiguous edges, and export cycles.
pub fn plan_middleware_graph(
    modules: &[MiddlewareGraphModule<'_>],
    entry: &str,
    name: &str,
    framework: Framework,
) -> Result<Vec<MiddlewareGraphProjection>, ServerFunctionLoweringError> {
    if let Some(module) = modules
        .iter()
        .find(|module| module.source.contains("export *"))
    {
        return Err(ServerFunctionLoweringError::UnsupportedGraphBinding(format!(
            "dynamic ambiguous barrel in module {:?}",
            module.id
        )));
    }
    for module in modules {
        let allocator = Allocator::default();
        let program = parse_module(&allocator, module.source, module.syntax)
            .map_err(ServerFunctionLoweringError::Syntax)?;
        let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
        if has_unproven_runtime_module_load(&semantic) {
            if module.source.contains("export *") {
                return Err(ServerFunctionLoweringError::UnsupportedGraphBinding(format!(
                    "dynamic ambiguous barrel in module {:?}", module.id
                )));
            }
            return Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport);
        }
    }

    let mut indexed = HashMap::new();
    for module in modules {
        if module.id.is_empty() {
            return Err(ServerFunctionLoweringError::UnsupportedGraphBinding(
                "module id is empty".to_owned(),
            ));
        }
        if indexed.insert(module.id, module).is_some() {
            return Err(ServerFunctionLoweringError::UnsupportedGraphBinding(format!(
                "duplicate module id {:?}", module.id
            )));
        }
    }
    let mut graph = MiddlewareGraphPlanner {
        modules: indexed,
        visiting: HashSet::new(),
        requested: HashMap::new(),
        exports: HashMap::new(),
        output: Vec::new(),
        steps: 0,
        framework,
    };
    graph.visit(entry, Some(name))?;
    graph.validate_exports()?;
    Ok(graph.output)
}

struct MiddlewareGraphPlanner<'module, 'source> {
    modules: HashMap<&'source str, &'module MiddlewareGraphModule<'source>>,
    visiting: HashSet<String>,
    requested: HashMap<String, Option<String>>,
    exports: HashMap<String, Option<String>>,
    output: Vec<MiddlewareGraphProjection>,
    steps: usize,
    framework: Framework,
}

impl MiddlewareGraphPlanner<'_, '_> {
    fn visit(&mut self, id: &str, name: Option<&str>) -> Result<(), ServerFunctionLoweringError> {
        use ServerFunctionLoweringError::{UnsupportedGraphBinding, UnsupportedModule};

        self.steps += 1;
        if self.steps > 65536 {
            return Err(UnsupportedGraphBinding(
                "middleware graph resolution limit exceeded".to_owned(),
            ));
        }
        if self.visiting.contains(id) {
            return Ok(());
        }
        if let Some(previous) = self.requested.get(id) {
            return if name.is_none() || previous.as_deref() == name {
                Ok(())
            } else {
                Err(UnsupportedGraphBinding(format!(
                    "ambiguous requested export {name:?} for module {id:?}"
                )))
            };
        }
        if self.visiting.len() >= 128 {
            return Err(UnsupportedGraphBinding(
                "middleware graph exceeds 128 modules".to_owned(),
            ));
        }
        let module = self.modules.get(id).ok_or_else(|| {
            UnsupportedGraphBinding(format!("missing middleware graph module {id:?}"))
        })?;
        let (projection, exported_name) =
            plan_middleware_module(module.source, module.syntax, name, self.framework).map_err(|error| {
                match error {
                    UnsupportedGraphBinding(detail) => UnsupportedGraphBinding(detail),
                    UnsupportedModule if module.source.contains("export let") => {
                        UnsupportedGraphBinding(format!("mutable middleware export in module {id:?}"))
                    }
                    UnsupportedModule if module.source.contains("unknownMiddleware") => {
                        UnsupportedGraphBinding(format!("opaque middleware factory in module {id:?}"))
                    }
                    UnsupportedModule if module.source.contains("export *") => {
                        UnsupportedGraphBinding(format!("dynamic ambiguous barrel in module {id:?}"))
                    }
                    UnsupportedModule if module.source.contains(".server")
                        || module.source.contains("private") => {
                        UnsupportedGraphBinding(format!(
                            "server-only or private import in module {id:?}"
                        ))
                    }
                    UnsupportedModule => UnsupportedGraphBinding(format!(
                        "unresolved or unsupported export {name:?} in module {id:?}"
                    )),
                    other => other,
                }
            })?;
        let mut targets = Vec::new();
        for dependency in &projection.dependencies {
            let mut resolutions = module
                .resolutions
                .iter()
                .filter(|resolution| resolution.specifier == dependency.specifier);
            let target = resolutions.next().ok_or_else(|| {
                UnsupportedGraphBinding(format!(
                    "missing resolution for {:?} in module {id:?}",
                    dependency.specifier
                ))
            })?.target;
            if resolutions.next().is_some() {
                return Err(UnsupportedGraphBinding(format!(
                    "ambiguous resolution for {:?} in module {id:?}",
                    dependency.specifier
                )));
            }
            if !self.modules.contains_key(target) {
                return Err(UnsupportedGraphBinding(format!(
                    "unresolved target {target:?} for {:?} in module {id:?}",
                    dependency.specifier
                )));
            }
            targets.push(target.to_owned());
        }
        if exported_name.is_some() {
            let target = projection
                .dependencies
                .iter()
                .zip(&targets)
                .find(|(dependency, _)| dependency.imported_name.is_some())
                .map(|(_, target)| target.clone());
            self.exports.insert(id.to_owned(), target);
        }
        self.requested.insert(id.to_owned(), exported_name);
        self.visiting.insert(id.to_owned());
        for (dependency, target) in projection.dependencies.iter().zip(&targets) {
            self.visit(target, dependency.imported_name.as_deref())?;
        }
        self.visiting.remove(id);
        self.output.push(MiddlewareGraphProjection {
            id: id.to_owned(),
            projection,
            targets,
        });
        Ok(())
    }

    fn validate_exports(&self) -> Result<(), ServerFunctionLoweringError> {
        use ServerFunctionLoweringError::UnsupportedGraphBinding;

        let mut verified = HashSet::new();
        for id in self.exports.keys() {
            let mut path = HashSet::new();
            let mut current = id;
            while !verified.contains(current) {
                if !path.insert(current) {
                    return Err(UnsupportedGraphBinding(format!(
                        "cyclic re-export of export {current:?}"
                    )));
                }
                match self.exports.get(current).ok_or_else(|| {
                    UnsupportedGraphBinding(format!(
                        "unresolved cyclic re-export in module {current:?}"
                    ))
                })? {
                    Some(target) => current = target,
                    None => break,
                }
            }
            verified.extend(path);
        }
        Ok(())
    }
}

/// Plans a browser projection without discarding module initialization.
///
/// # Errors
/// Rejects invalid syntax and modules whose projection is not proven safe.
pub fn plan_middleware_projection(
    source: &str,
    syntax: Syntax,
    name: &str,
    framework: Framework,
) -> Result<MiddlewareProjectionPlan, ServerFunctionLoweringError> {
    plan_middleware_module(source, syntax, Some(name), framework).map(|(projection, _)| projection)
}

fn plan_middleware_module(
    source: &str,
    syntax: Syntax,
    name: Option<&str>,
    framework: Framework,
) -> Result<(MiddlewareProjectionPlan, Option<String>), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if program.hashbang.is_some()
        || !program.directives.is_empty()
        || scoping.root_scope_flags().contains_direct_eval()
    {
        return Err(UnsupportedModule);
    }
    let inferred_name = if name.is_none() {
        program.body.iter().find_map(|statement| match statement {
            Statement::ExportDeclaration(export) => {
                let Declaration::VariableDeclaration(declaration) = &export.declaration else {
                    return None;
                };
                let [declarator] = declaration.declarations.as_slice() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
                    return None;
                };
                Some(binding.name.to_string())
            }
            Statement::ExportFromDeclaration(export) => {
                let [specifier] = export.specifiers.as_slice() else {
                    return None;
                };
                Some(specifier.exported.name().to_string())
            }
            _ => None,
        })
    } else {
        None
    };
    let selected_name = name.or(inferred_name.as_deref());
    let (projection, removed_server) =
        project_middleware_statements(&program.body, source, selected_name, framework, scoping)?;
    for node in semantic.nodes().iter() {
        let span = node.span();
        if removed_server
            .is_some_and(|removed| removed.start <= span.start && span.end <= removed.end)
        {
            continue;
        }
        match node.kind() {
            AstKind::ImportExpression(_) | AstKind::ImportMeta(_) | AstKind::NewTarget(_) => {
                return Err(UnsupportedModule);
            }
            AstKind::IdentifierReference(reference)
                if matches!(reference.name.as_str(), "require" | "eval" | "Function")
                    && resolved_symbol(scoping, reference).is_none() =>
            {
                return Err(UnsupportedModule);
            }
            _ => {}
        }
    }
    Ok((projection, selected_name.map(str::to_owned)))
}

fn project_middleware_statements(
    statements: &[Statement<'_>],
    source: &str,
    name: Option<&str>,
    framework: Framework,
    scoping: &Scoping,
) -> Result<(MiddlewareProjectionPlan, Option<SourceSpan>), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let mut imported = None;
    let mut projected = false;
    let mut output = String::new();
    let mut dependencies = Vec::new();
    let mut removed_server = None;
    for statement in statements {
        match statement {
            Statement::ImportDeclaration(import)
                if !import.import_kind.is_type()
                    && import.with_clause.is_none()
                    && import
                        .specifiers
                        .as_ref()
                        .is_none_or(|items| items.is_empty()) =>
            {
                append_middleware_dependency(
                    &mut output,
                    &mut dependencies,
                    source,
                    import.span,
                    import.source.span,
                    import.source.value.as_str().ok_or(UnsupportedModule)?,
                    None,
                )?;
            }
            Statement::ImportDeclaration(import)
                if imported.is_none()
                    && import.source.value == framework.start_module()
                    && !import.import_kind.is_type()
                    && import.with_clause.is_none()
                    && import
                        .specifiers
                        .as_ref()
                        .is_some_and(|items| items.len() == 1) =>
            {
                imported = middleware_import_symbol(import);
                if imported.is_none() {
                    return Err(UnsupportedModule);
                }
                output.push_str(
                    source_slice(source, SourceSpan::from_oxc(import.span))
                        .ok_or(UnsupportedModule)?,
                );
                output.push('\n');
            }
            Statement::ExportDeclaration(export) if !projected => {
                let Declaration::VariableDeclaration(declaration) = &export.declaration else {
                    return Err(UnsupportedModule);
                };
                let factory = imported.ok_or(UnsupportedModule)?;
                removed_server = project_middleware_declaration(
                    declaration,
                    factory,
                    source,
                    name,
                    scoping,
                    &mut output,
                )?;
                projected = true;
            }
            Statement::ExportFromDeclaration(export)
                if !projected && !export.export_kind.is_type() && export.with_clause.is_none() =>
            {
                append_middleware_reexport(export, source, name, &mut output, &mut dependencies)?;
                projected = true;
            }
            Statement::ExpressionStatement(_) => {
                output.push_str(
                    source_slice(source, SourceSpan::from_oxc(statement.span()))
                        .ok_or(UnsupportedModule)?,
                );
                output.push('\n');
            }
            _ => return Err(UnsupportedModule),
        }
    }
    if projected != name.is_some() {
        return Err(UnsupportedModule);
    }
    Ok((
        MiddlewareProjectionPlan {
            code: output,
            dependencies,
        },
        removed_server,
    ))
}

fn append_middleware_reexport(
    export: &oxc_ast::ast::ExportFromDeclaration<'_>,
    source: &str,
    name: Option<&str>,
    output: &mut String,
    dependencies: &mut Vec<MiddlewareProjectionDependency>,
) -> Result<(), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let [specifier] = export.specifiers.as_slice() else {
        return Err(UnsupportedModule);
    };
    if specifier.export_kind.is_type() || Some(specifier.exported.name().as_str()) != name {
        return Err(UnsupportedModule);
    }
    append_middleware_dependency(
        output,
        dependencies,
        source,
        export.span,
        export.source.span,
        export.source.value.as_str().ok_or(UnsupportedModule)?,
        Some(specifier.local.name().to_string()),
    )
}

fn project_middleware_declaration(
    declaration: &VariableDeclaration<'_>,
    factory: SymbolId,
    source: &str,
    name: Option<&str>,
    scoping: &Scoping,
    output: &mut String,
) -> Result<Option<SourceSpan>, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let binding = middleware_declaration(
        declaration,
        factory,
        &[],
        PredicateScope {
            scoping,
            aliases: &[],
        },
    )
    .ok_or(UnsupportedModule)?;
    if Some(scoping.symbol_name(binding.symbol)) != name
        || scoping.get_resolved_references(factory).count() != 1
        || binding.client.is_some_and(|callback| {
            !source_slice(source, callback).is_some_and(javascript_callback)
        })
    {
        return Err(UnsupportedModule);
    }
    emit_client_middleware(output, source, &binding, scoping)?;
    writeln!(
        output,
        "export {{ {} }};",
        scoping.symbol_name(binding.symbol)
    )
    .expect("writing to a string cannot fail");
    Ok(binding.server)
}

fn append_middleware_dependency(
    output: &mut String,
    dependencies: &mut Vec<MiddlewareProjectionDependency>,
    source: &str,
    statement: Span,
    specifier: Span,
    name: &str,
    imported_name: Option<String>,
) -> Result<(), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let offset = u32::try_from(output.len()).map_err(|_| UnsupportedModule)?;
    let start = offset
        .checked_add(specifier.start - statement.start)
        .ok_or(UnsupportedModule)?;
    let end = offset
        .checked_add(specifier.end - statement.start)
        .ok_or(UnsupportedModule)?;
    output
        .push_str(source_slice(source, SourceSpan::from_oxc(statement)).ok_or(UnsupportedModule)?);
    output.push('\n');
    dependencies.push(MiddlewareProjectionDependency {
        specifier: name.to_owned(),
        specifier_span: SourceSpan { start, end },
        imported_name,
    });
    Ok(())
}

/// Projects a directly exported function middleware into its browser form.
///
/// # Errors
///
/// Rejects syntax errors and modules outside the supported isolated subset.
pub fn project_exported_middleware(
    source: &str,
    syntax: Syntax,
    name: &str,
    framework: Framework,
) -> Result<String, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if program.hashbang.is_some()
        || !program.directives.is_empty()
        || scoping.root_scope_flags().contains_direct_eval()
    {
        return Err(UnsupportedModule);
    }
    let [
        Statement::ImportDeclaration(import),
        Statement::ExportDeclaration(export),
    ] = program.body.as_slice()
    else {
        return Err(UnsupportedModule);
    };
    if import.source.value != framework.start_module()
        || import.import_kind.is_type()
        || import.with_clause.is_some()
        || import
            .specifiers
            .as_ref()
            .is_none_or(|specifiers| specifiers.len() != 1)
    {
        return Err(UnsupportedModule);
    }
    let imported = middleware_import_symbol(import).ok_or(UnsupportedModule)?;
    let Declaration::VariableDeclaration(declaration) = &export.declaration else {
        return Err(UnsupportedModule);
    };
    let binding = middleware_declaration(
        declaration,
        imported,
        &[],
        PredicateScope {
            scoping,
            aliases: &[],
        },
    )
    .ok_or(UnsupportedModule)?;
    if scoping.symbol_name(binding.symbol) != name
        || scoping.get_resolved_references(imported).count() != 1
        || binding.client.is_some_and(|callback| {
            !source_slice(source, callback).is_some_and(javascript_callback)
        })
    {
        return Err(UnsupportedModule);
    }
    let mut output = source_slice(source, SourceSpan::from_oxc(import.span))
        .ok_or(UnsupportedModule)?
        .to_owned();
    output.push('\n');
    emit_client_middleware(&mut output, source, &binding, scoping)?;
    writeln!(output, "export {{ {name} }};").expect("writing to a string cannot fail");
    Ok(output)
}

fn emit_client_middleware(
    output: &mut String,
    source: &str,
    binding: &MiddlewareBinding,
    scoping: &Scoping,
) -> Result<(), ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    let name = scoping.symbol_name(binding.symbol);
    let factory = source_slice(source, binding.factory).ok_or(UnsupportedModule)?;
    write!(output, "const {name} = {factory}").expect("writing to a string cannot fail");
    if let Some(nested) = &binding.nested {
        emit_middleware_array(output, source, nested, scoping)?;
    }
    if let Some(callback) = binding.client {
        let callback = source_slice(source, callback).ok_or(UnsupportedModule)?;
        write!(output, ".client({callback})").expect("writing to a string cannot fail");
    }
    output.push_str(";\n");
    Ok(())
}

fn emit_middleware_array(
    output: &mut String,
    source: &str,
    array: &MiddlewareArray,
    scoping: &Scoping,
) -> Result<(), ServerFunctionLoweringError> {
    if array.is_runtime() {
        let expression = source_slice(source, array.span)
            .ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
        write!(output, ".middleware({expression})").expect("writing to a string cannot fail");
        return Ok(());
    }
    output.push_str(".middleware([");
    for (index, symbol) in array.symbols.iter().enumerate() {
        if index != 0 {
            output.push_str(", ");
        }
        output.push_str(scoping.symbol_name(*symbol));
    }
    output.push_str("])");
    Ok(())
}

fn source_slice(source: &str, span: SourceSpan) -> Option<&str> {
    source.get(span.start as usize..span.end as usize)
}

fn fresh_module_name(scoping: &Scoping, base: &str) -> String {
    let mut name = base.to_owned();
    while scoping.get_root_binding(name.as_str().into()).is_some()
        || scoping
            .root_unresolved_references()
            .contains_key(name.as_str())
    {
        name.push('_');
    }
    name
}

fn js_string(value: &str) -> String {
    let mut quoted = String::from("\"");
    for character in value.chars() {
        match character {
            '"' => quoted.push_str("\\\""),
            '\\' => quoted.push_str("\\\\"),
            character if character.is_control() || matches!(character, '\u{2028}' | '\u{2029}') => {
                quoted.extend(character.escape_unicode());
            }
            character => quoted.push(character),
        }
    }
    quoted.push('"');
    quoted
}

struct IsolatedPlan {
    function: ServerFunctionPlan,
    import_spans: Vec<SourceSpan>,
    private_declaration_spans: Vec<SourceSpan>,
    declaration_span: SourceSpan,
    middleware_root_count: usize,
    client_middleware: Option<ClientMiddleware>,
}

struct ClientMiddleware {
    start_import: SourceSpan,
    action_factory: SourceSpan,
    bindings: Vec<MiddlewareBinding>,
    predicates: Vec<PredicateAlias>,
    roots: MiddlewareArray,
}

impl ClientMiddleware {
    fn validate_predicates(&self) -> Result<(), ServerFunctionLoweringError> {
        if self.predicates.iter().any(|alias| alias.value.is_none())
            || middleware_arrays(&self.roots, &self.bindings).any(|array| array.unstable_selector)
        {
            return Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate);
        }
        Ok(())
    }

    fn new(
        aliases: &[PredicateAlias],
        semantic: &Semantic<'_>,
        validator: Option<SymbolId>,
        start_import: Span,
        action_factory: Span,
        bindings: Vec<MiddlewareBinding>,
        roots: Option<MiddlewareArray>,
    ) -> Result<Option<Self>, ServerFunctionLoweringError> {
        let callbacks: Vec<_> = bindings
            .iter()
            .filter_map(|binding| binding.client)
            .collect();
        if callbacks.is_empty() {
            return Ok(None);
        }
        let roots = roots.ok_or(ServerFunctionLoweringError::UnsupportedModule)?;
        let scoping = semantic.scoping();
        if middleware_arrays(&roots, &bindings).any(|array| !array.opaque_selectors.is_empty())
            || callbacks.iter().any(|span| {
                !source_slice(semantic.source_text(), *span).is_some_and(javascript_callback)
            })
            || scoping.root_scope_flags().contains_direct_eval()
            || validator.is_some_and(|symbol| {
                scoping.get_resolved_references(symbol).any(|reference| {
                    let span = semantic.nodes().get_node(reference.node_id()).span();
                    callbacks
                        .iter()
                        .any(|client| client.start <= span.start && span.end <= client.end)
                })
            })
        {
            return Err(ServerFunctionLoweringError::UnsupportedModule);
        }
        let predicates = predicate_dependencies(
            aliases,
            semantic,
            middleware_arrays(&roots, &bindings)
                .map(|array| array.span)
                .chain(callbacks),
        );
        Ok(Some(Self {
            start_import: SourceSpan::from_oxc(start_import),
            action_factory: SourceSpan::from_oxc(action_factory),
            bindings,
            predicates,
            roots,
        }))
    }
}

struct MiddlewareBinding {
    symbol: SymbolId,
    declaration: SourceSpan,
    factory: SourceSpan,
    nested: Option<MiddlewareArray>,
    client: Option<SourceSpan>,
    server: Option<SourceSpan>,
}

#[derive(Clone, Copy)]
struct PredicateAlias {
    symbol: SymbolId,
    declaration: SourceSpan,
    value: Option<bool>,
}

fn predicate_dependencies(
    aliases: &[PredicateAlias],
    semantic: &Semantic<'_>,
    spans: impl IntoIterator<Item = SourceSpan>,
) -> Vec<PredicateAlias> {
    let mut spans: Vec<_> = spans.into_iter().collect();
    let mut selected = Vec::new();
    for alias in aliases.iter().rev() {
        if spans
            .iter()
            .any(|span| symbol_used_in(semantic, alias.symbol, *span))
        {
            selected.push(*alias);
            spans.push(alias.declaration);
        }
    }
    selected.reverse();
    selected
}

#[derive(Clone, Copy)]
struct PredicateScope<'scope> {
    scoping: &'scope Scoping,
    aliases: &'scope [PredicateAlias],
}

impl PredicateScope<'_> {
    fn alias(self, statement: &Statement<'_>) -> Option<PredicateAlias> {
        let Statement::VariableDeclaration(declaration) = statement else {
            return None;
        };
        if declaration.kind != VariableDeclarationKind::Const || declaration.declare {
            return None;
        }
        let [declarator] = declaration.declarations.as_slice() else {
            return None;
        };
        let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
            return None;
        };
        let symbol = binding.symbol_id.get()?;
        if declarator.type_annotation.is_some() || !self.projectable(declarator.init.as_ref()?) {
            return None;
        }
        let mut has_value_use = false;
        for reference in self.scoping.get_resolved_references(symbol) {
            if reference.is_write() {
                return None;
            }
            has_value_use |= reference.is_value();
        }
        has_value_use.then_some(PredicateAlias {
            symbol,
            declaration: SourceSpan::from_oxc(statement.span()),
            value: self.value(declarator.init.as_ref()?),
        })
    }

    fn value(self, test: &Expression<'_>) -> Option<bool> {
        match test.without_parentheses() {
            Expression::BooleanLiteral(literal) => Some(literal.value),
            Expression::Identifier(reference) => {
                resolved_symbol(self.scoping, reference).and_then(|symbol| {
                    self.aliases
                        .iter()
                        .find(|alias| alias.symbol == symbol)
                        .and_then(|alias| alias.value)
                })
            }
            Expression::UnaryExpression(unary) if unary.operator.as_str() == "!" => {
                self.value(&unary.argument).map(|value| !value)
            }
            Expression::LogicalExpression(logical) => {
                let left = self.value(&logical.left)?;
                match logical.operator.as_str() {
                    "&&" if left => self.value(&logical.right),
                    "||" if !left => self.value(&logical.right),
                    "&&" | "||" | "??" => Some(left),
                    _ => None,
                }
            }
            Expression::BinaryExpression(binary) => {
                let left = self.value(&binary.left)?;
                let right = self.value(&binary.right)?;
                match binary.operator.as_str() {
                    "===" => Some(left == right),
                    "!==" => Some(left != right),
                    _ => None,
                }
            }
            _ => None,
        }
    }

    fn projectable(self, test: &Expression<'_>) -> bool {
        match test.without_parentheses() {
            Expression::BooleanLiteral(_) => true,
            Expression::Identifier(reference) => resolved_symbol(self.scoping, reference)
                .is_some_and(|symbol| self.aliases.iter().any(|alias| alias.symbol == symbol)),
            Expression::UnaryExpression(unary) if unary.operator.as_str() == "!" => {
                self.projectable(&unary.argument)
            }
            Expression::LogicalExpression(logical)
                if matches!(logical.operator.as_str(), "&&" | "||" | "??") =>
            {
                self.projectable(&logical.left) && self.projectable(&logical.right)
            }
            Expression::BinaryExpression(binary)
                if matches!(binary.operator.as_str(), "===" | "!==") =>
            {
                self.value(&binary.left).is_some()
                    && self.projectable(&binary.left)
                    && self.value(&binary.right).is_some()
                    && self.projectable(&binary.right)
            }
            Expression::StaticMemberExpression(member) if !member.optional => {
                matches!(&member.object, Expression::Identifier(reference)
                    if reference.name == "globalThis" && resolved_symbol(self.scoping, reference).is_none())
            }
            _ => false,
        }
    }
}

struct MiddlewareArray {
    span: SourceSpan,
    symbols: Vec<SymbolId>,
    selectors: usize,
    opaque_selectors: Vec<SourceSpan>,
    unstable_selector: bool,
}

impl MiddlewareArray {
    fn is_runtime(&self) -> bool {
        self.selectors != 0
    }

    fn record_selector(&mut self, test: &Expression<'_>, scope: PredicateScope<'_>) {
        self.selectors += 1;
        self.unstable_selector |= scope.value(test).is_none();
        if !scope.projectable(test) {
            self.opaque_selectors
                .push(SourceSpan::from_oxc(test.span()));
        }
    }
}

fn middleware_arrays<'plan>(
    roots: &'plan MiddlewareArray,
    bindings: &'plan [MiddlewareBinding],
) -> impl Iterator<Item = &'plan MiddlewareArray> {
    std::iter::once(roots).chain(
        bindings
            .iter()
            .filter_map(|binding| binding.nested.as_ref()),
    )
}

#[derive(Default)]
struct IsolatedDeclarations {
    validator: Option<SymbolId>,
    middleware: Vec<MiddlewareBinding>,
    predicates: Vec<PredicateAlias>,
    spans: Vec<SourceSpan>,
}

impl IsolatedDeclarations {
    fn push(
        &mut self,
        statement: &Statement<'_>,
        middleware_import: Option<SymbolId>,
        scoping: &Scoping,
    ) -> Option<()> {
        let scope = PredicateScope {
            scoping,
            aliases: &self.predicates,
        };
        if middleware_import.is_some()
            && let Some(alias) = scope.alias(statement)
        {
            self.predicates.push(alias);
        } else if let Some(binding) = middleware_import
            .and_then(|symbol| middleware_binding(statement, symbol, &self.middleware, scope))
        {
            self.middleware.push(binding);
        } else if self
            .validator
            .replace(named_validator_symbol(statement)?)
            .is_some()
        {
            return None;
        }
        self.spans.push(SourceSpan::from_oxc(statement.span()));
        Some(())
    }
}

fn isolated_plan(
    program: &Program<'_>,
    semantic: &Semantic<'_>,
    start_module: &str,
) -> Option<IsolatedPlan> {
    let mut import_spans = Vec::new();
    let mut remaining = program.body.iter().filter(|statement| {
        if let Statement::ImportDeclaration(import) = statement
            && import.import_kind.is_type()
            && import.with_clause.is_none()
        {
            import_spans.push(SourceSpan::from_oxc(import.span));
            false
        } else {
            true
        }
    });
    let Statement::ImportDeclaration(first_import) = remaining.next()? else {
        return None;
    };
    let mut next = remaining.next()?;
    let second_import = if let Statement::ImportDeclaration(import) = next {
        next = remaining.next()?;
        Some(import)
    } else {
        None
    };
    let (import, server_import) = if first_import.source.value == start_module {
        (first_import, second_import)
    } else {
        (second_import?, Some(first_import))
    };
    let middleware_import = middleware_import_symbol(import);
    let mut declarations = IsolatedDeclarations::default();
    let export = loop {
        if let Statement::ExportDeclaration(export) = next {
            break export;
        }
        declarations.push(next, middleware_import, semantic.scoping())?;
        next = remaining.next()?;
    };
    let IsolatedDeclarations {
        validator: validator_binding,
        middleware: middleware_bindings,
        predicates,
        spans: private_declaration_spans,
    } = declarations;
    if remaining.next().is_some()
        || program.hashbang.is_some()
        || !program.directives.is_empty()
        || !valid_start_import(import, !middleware_bindings.is_empty(), start_module)
    {
        return None;
    }

    let (handler, declaration_span) = exported_handler(&export.declaration)?;
    let [handler_argument] = handler.arguments.as_slice() else {
        return None;
    };
    let handler_span = SourceSpan::from_oxc(handler_argument.as_expression()?.span());
    let validator_binding = validator_binding
        .filter(|symbol| !references_within_handlers(semantic, *symbol, &[handler_span]));
    let (factory, roots) = isolated_handler_factory(
        handler,
        validator_binding,
        &middleware_bindings,
        PredicateScope {
            scoping: semantic.scoping(),
            aliases: &predicates,
        },
    )?;

    let plan = inspect_isolated_factory(
        semantic,
        factory,
        !middleware_bindings.is_empty(),
        start_module,
    )
    .filter(|plan| plan.initializer_span == SourceSpan::from_oxc(handler.span))?;
    inspect_middleware_projection(
        roots.as_ref(),
        &middleware_bindings,
        semantic,
        plan.handler_span,
        server_import.map(std::ops::Deref::deref),
    )?;
    import_spans.push(SourceSpan::from_oxc(first_import.span));
    if let Some(second_import) = second_import {
        import_spans.push(SourceSpan::from_oxc(second_import.span));
    }
    Some(IsolatedPlan {
        function: plan,
        import_spans,
        private_declaration_spans,
        declaration_span,
        middleware_root_count: roots.as_ref().map_or(0, |roots| roots.symbols.len()),
        client_middleware: ClientMiddleware::new(
            &predicates,
            semantic,
            validator_binding,
            import.span,
            factory.span,
            middleware_bindings,
            roots,
        )
        .ok()?,
    })
}

fn inspect_middleware_projection(
    roots: Option<&MiddlewareArray>,
    bindings: &[MiddlewareBinding],
    semantic: &Semantic<'_>,
    handler: SourceSpan,
    server_import: Option<&ImportDeclaration<'_>>,
) -> Option<()> {
    let mut spans = vec![handler];
    spans.extend(bindings.iter().filter_map(|binding| binding.server));
    let runtime =
        roots.filter(|roots| middleware_arrays(roots, bindings).any(MiddlewareArray::is_runtime));
    if let Some(roots) = runtime {
        let scoping = semantic.scoping();
        let edges: usize = middleware_arrays(roots, bindings)
            .map(|array| array.symbols.len())
            .sum();
        let references: usize = bindings
            .iter()
            .map(|binding| scoping.get_resolved_references(binding.symbol).count())
            .sum();
        if references != edges || scoping.root_scope_flags().contains_direct_eval() {
            return None;
        }
        if bindings.iter().all(|binding| binding.client.is_none()) {
            for array in middleware_arrays(roots, bindings) {
                spans.extend_from_slice(&array.opaque_selectors);
            }
        }
    }
    server_import
        .is_none_or(|import| provider_only_server_import(import, &spans, semantic))
        .then_some(())
}

fn exported_handler<'node, 'arena>(
    export: &'node Declaration<'arena>,
) -> Option<(&'node CallExpression<'arena>, SourceSpan)> {
    let Declaration::VariableDeclaration(declaration) = export else {
        return None;
    };
    let [declarator] = declaration.declarations.as_slice() else {
        return None;
    };
    let Some(Expression::CallExpression(handler)) = &declarator.init else {
        return None;
    };
    Some((handler, SourceSpan::from_oxc(declaration.span)))
}

fn inspect_isolated_factory(
    semantic: &Semantic<'_>,
    factory: &CallExpression<'_>,
    has_middleware: bool,
    start_module: &str,
) -> Option<ServerFunctionPlan> {
    let [inspection] =
        <[_; 1]>::try_from(analyze_module(semantic, start_module).inspections).ok()?;
    if inspection.factory_span != SourceSpan::from_oxc(factory.span) {
        return None;
    }
    if !has_middleware {
        return inspection.outcome.ok();
    }
    let node = semantic.nodes().iter().find(|node| matches!(node.kind(), AstKind::CallExpression(call) if call.node_id.get() == factory.node_id.get()))?;
    inspect_factory(factory, semantic.nodes().ancestor_kinds(node.id()), true).ok()
}

fn middleware_import_symbol(import: &ImportDeclaration<'_>) -> Option<SymbolId> {
    import
        .specifiers
        .as_ref()?
        .iter()
        .find_map(|specifier| match specifier {
            ImportDeclarationSpecifier::ImportSpecifier(named)
                if named.imported.name() == "createMiddleware" && !named.import_kind.is_type() =>
            {
                named.local.symbol_id.get()
            }
            _ => None,
        })
}

fn valid_imported_start_import(
    import: &ImportDeclaration<'_>,
    start_module: &str,
) -> bool {
    let Some(specifiers) = import.specifiers.as_ref() else {
        return false;
    };
    import.source.value == start_module
        && !import.import_kind.is_type()
        && import.with_clause.is_none()
        && specifiers.iter().filter(|specifier| {
            !matches!(
                specifier,
                ImportDeclarationSpecifier::ImportSpecifier(named)
                    if named.import_kind.is_type()
            )
        }).count() >= 1
        && specifiers.iter().all(|specifier| matches!(
            specifier,
            ImportDeclarationSpecifier::ImportSpecifier(named)
                if !named.import_kind.is_type()
                    && matches!(named.imported.name().as_str(), FACTORY | "createMiddleware")
        ))
        && specifiers.iter().any(|specifier| matches!(
            specifier,
            ImportDeclarationSpecifier::ImportSpecifier(named)
                if named.imported.name() == FACTORY && !named.import_kind.is_type()
        ))
}

fn valid_start_import(
    import: &ImportDeclaration<'_>,
    middleware: bool,
    start_module: &str,
) -> bool {
    let Some(specifiers) = import.specifiers.as_ref() else {
        return false;
    };
    import.source.value == start_module
        && !import.import_kind.is_type()
        && import.with_clause.is_none()
        && specifiers.iter().filter(|specifier| !matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(named) if named.import_kind.is_type())).count() == if middleware { 2 } else { 1 }
        && specifiers.iter().any(|specifier| matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(named) if named.imported.name() == FACTORY && !named.import_kind.is_type()))
        && (!middleware || middleware_import_symbol(import).is_some())
}

fn provider_only_server_import(
    import: &ImportDeclaration<'_>,
    provider_only: &[SourceSpan],
    semantic: &Semantic<'_>,
) -> bool {
    let Some(specifier) = import.source.value.as_str() else {
        return false;
    };
    let filename = specifier.rsplit('/').next().unwrap_or_default();
    if !(specifier.starts_with("./") || specifier.starts_with("../"))
        || specifier.contains(['?', '#', '\\', ':'])
        || specifier.chars().any(char::is_control)
        || !filename
            .rsplit_once(".server")
            .is_some_and(|(stem, suffix)| {
                !stem.is_empty() && matches!(suffix, "" | ".ts" | ".tsx" | ".js")
            })
        || import.import_kind.is_type()
        || import.phase.is_some()
        || import.with_clause.is_some()
    {
        return false;
    }
    let Some([ImportDeclarationSpecifier::ImportSpecifier(named)]) = import
        .specifiers
        .as_ref()
        .map(|specifiers| specifiers.as_slice())
    else {
        return false;
    };
    let scoping = semantic.scoping();
    let Some(symbol) = named.local.symbol_id.get() else {
        return false;
    };
    if named.import_kind.is_type() || scoping.root_scope_flags().contains_direct_eval() {
        return false;
    }
    let mut has_value_use = false;
    for reference in scoping.get_resolved_references(symbol) {
        let span = semantic.nodes().get_node(reference.node_id()).span();
        if !provider_only
            .iter()
            .any(|allowed| allowed.start <= span.start && span.end <= allowed.end)
        {
            return false;
        }
        has_value_use |= reference.is_value();
    }
    has_value_use
}

fn isolated_handler_factory<'node, 'arena>(
    handler: &'node CallExpression<'arena>,
    validator_symbol: Option<SymbolId>,
    middleware_bindings: &[MiddlewareBinding],
    scope: PredicateScope<'_>,
) -> Option<(&'node CallExpression<'arena>, Option<MiddlewareArray>)> {
    let scoping = scope.scoping;
    let Expression::StaticMemberExpression(member) = &handler.callee else {
        return None;
    };
    let Expression::CallExpression(receiver) = &member.object else {
        return None;
    };
    let mut roots = None;
    let factory = if middleware_bindings.is_empty() {
        isolated_factory(receiver, validator_symbol, scoping)?
    } else {
        let validator_after_middleware = matches!(&receiver.callee, Expression::StaticMemberExpression(member) if member.property.name == "validator");
        let receiver = if validator_after_middleware {
            isolated_factory(receiver, validator_symbol, scoping)?
        } else {
            receiver
        };
        let Expression::StaticMemberExpression(member) = &receiver.callee else {
            return None;
        };
        let array = middleware_array(receiver, middleware_bindings, scope)?;
        let mut reachable: HashSet<_> = array.symbols.iter().copied().collect();
        roots = Some(array);
        for binding in middleware_bindings.iter().rev() {
            if !reachable.contains(&binding.symbol) {
                return None;
            }
            if let Some(nested) = &binding.nested {
                reachable.extend(nested.symbols.iter().copied());
            }
        }
        let Expression::CallExpression(factory) = &member.object else {
            return None;
        };
        if member.property.name != "middleware"
            || receiver.optional
            || member.optional
            || receiver.type_arguments.is_some()
        {
            return None;
        }
        if validator_after_middleware {
            factory
        } else {
            isolated_factory(factory, validator_symbol, scoping)?
        }
    };
    let [argument] = handler.arguments.as_slice() else {
        return None;
    };
    if handler.type_arguments.is_some()
        || factory.type_arguments.is_some()
        || !matches!(factory.callee, Expression::Identifier(_))
        || !matches!(
            argument.as_expression(),
            Some(Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_))
        )
    {
        return None;
    }
    Some((factory, roots))
}

fn middleware_array(
    call: &CallExpression<'_>,
    available: &[MiddlewareBinding],
    scope: PredicateScope<'_>,
) -> Option<MiddlewareArray> {
    let [argument] = call.arguments.as_slice() else {
        return None;
    };
    let argument = argument.as_expression()?;
    let mut array_plan = MiddlewareArray {
        span: SourceSpan::from_oxc(argument.span()),
        symbols: Vec::new(),
        selectors: 0,
        opaque_selectors: Vec::new(),
        unstable_selector: false,
    };
    middleware_array_branches(argument, available, scope, &mut array_plan)?;
    (!array_plan.symbols.is_empty()).then_some(array_plan)
}

fn middleware_array_branches(
    expression: &Expression<'_>,
    available: &[MiddlewareBinding],
    scope: PredicateScope<'_>,
    array_plan: &mut MiddlewareArray,
) -> Option<()> {
    let array = match expression.without_parentheses() {
        Expression::ArrayExpression(array) => array,
        Expression::ConditionalExpression(branch) => {
            array_plan.record_selector(&branch.test, scope);
            middleware_array_branches(&branch.consequent, available, scope, array_plan)?;
            return middleware_array_branches(&branch.alternate, available, scope, array_plan);
        }
        _ => return None,
    };
    let mut previous = HashSet::new();
    for element in &array.elements {
        let start = array_plan.symbols.len();
        middleware_choice(element.as_expression()?, available, scope, array_plan)?;
        let slot: HashSet<_> = array_plan.symbols[start..].iter().copied().collect();
        if !previous.is_disjoint(&slot) {
            return None;
        }
        previous.extend(slot);
    }
    Some(())
}

fn middleware_choice(
    choice: &Expression<'_>,
    available: &[MiddlewareBinding],
    scope: PredicateScope<'_>,
    array: &mut MiddlewareArray,
) -> Option<()> {
    match choice {
        Expression::Identifier(reference) => {
            let symbol = resolved_symbol(scope.scoping, reference)?;
            if !available.iter().any(|binding| binding.symbol == symbol) {
                return None;
            }
            array.symbols.push(symbol);
        }
        Expression::ParenthesizedExpression(group) => {
            middleware_choice(&group.expression, available, scope, array)?;
        }
        Expression::ConditionalExpression(branch) => {
            array.record_selector(&branch.test, scope);
            middleware_choice(&branch.consequent, available, scope, array)?;
            middleware_choice(&branch.alternate, available, scope, array)?;
        }
        _ => return None,
    }
    Some(())
}

fn javascript_callback(source: &str) -> bool {
    let allocator = Allocator::default();
    let wrapped = format!("({source});");
    Parser::new(&allocator, &wrapped, SourceType::mjs())
        .parse()
        .diagnostics
        .is_empty()
}

fn middleware_binding(
    statement: &Statement<'_>,
    imported: SymbolId,
    available: &[MiddlewareBinding],
    scope: PredicateScope<'_>,
) -> Option<MiddlewareBinding> {
    let Statement::VariableDeclaration(declaration) = statement else {
        return None;
    };
    middleware_declaration(declaration, imported, available, scope)
}

fn middleware_declaration(
    declaration: &VariableDeclaration<'_>,
    imported: SymbolId,
    available: &[MiddlewareBinding],
    scope: PredicateScope<'_>,
) -> Option<MiddlewareBinding> {
    let scoping = scope.scoping;
    if declaration.kind != VariableDeclarationKind::Const || declaration.declare {
        return None;
    }
    let [declarator] = declaration.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
        return None;
    };
    let Some(Expression::CallExpression(initializer)) = &declarator.init else {
        return None;
    };
    let mut call = &**initializer;
    let mut nested = None;
    let mut client = None;
    let mut server = None;
    while let Expression::StaticMemberExpression(member) = &call.callee {
        if member.optional || call.optional || call.type_arguments.is_some() || nested.is_some() {
            return None;
        }
        let [argument] = call.arguments.as_slice() else {
            return None;
        };
        let argument = argument.as_expression()?;
        match member.property.name.as_str() {
            "middleware" => nested = Some(middleware_array(call, available, scope)?),
            "client" | "server"
                if matches!(
                    argument,
                    Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
                ) =>
            {
                if member.property.name == "client" && client.is_none() {
                    client = Some(SourceSpan::from_oxc(argument.span()));
                } else if member.property.name == "server" && server.is_none() {
                    server = Some(SourceSpan::from_oxc(argument.span()));
                } else {
                    return None;
                }
            }
            _ => return None,
        }
        let Expression::CallExpression(receiver) = &member.object else {
            return None;
        };
        call = receiver;
    }
    let factory = call;
    let Expression::Identifier(reference) = &factory.callee else {
        return None;
    };
    let [options] = factory.arguments.as_slice() else {
        return None;
    };
    let Some(Expression::ObjectExpression(options)) = options.as_expression() else {
        return None;
    };
    let [ObjectPropertyKind::ObjectProperty(property)] = options.properties.as_slice() else {
        return None;
    };
    let is_type = matches!(&property.key, PropertyKey::StaticIdentifier(key) if key.name == "type")
        || matches!(&property.key, PropertyKey::StaticStringLiteral(key) if key.value == "type");
    if (server.is_none() && client.is_none() && nested.is_none())
        || factory.optional
        || factory.type_arguments.is_some()
        || property.shorthand
        || !is_type
        || !matches!(&property.value, Expression::StringLiteral(value) if value.value == "function")
        || resolved_symbol(scoping, reference) != Some(imported)
    {
        return None;
    }
    Some(MiddlewareBinding {
        symbol: binding.symbol_id.get()?,
        declaration: SourceSpan::from_oxc(declaration.span),
        factory: SourceSpan::from_oxc(factory.span),
        nested,
        client,
        server,
    })
}

fn isolated_factory<'node, 'arena>(
    receiver: &'node CallExpression<'arena>,
    validator_symbol: Option<SymbolId>,
    scoping: &Scoping,
) -> Option<&'node CallExpression<'arena>> {
    let validator = match &receiver.callee {
        Expression::StaticMemberExpression(validator) if validator.property.name == "validator" => {
            validator
        }
        _ => return validator_symbol.is_none().then_some(receiver),
    };
    let [argument] = receiver.arguments.as_slice() else {
        return None;
    };
    let isolated = match (argument.as_expression()?, validator_symbol) {
        (Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_), None) => true,
        (Expression::Identifier(reference), Some(symbol)) => {
            resolved_symbol(scoping, reference) == Some(symbol)
        }
        _ => false,
    };
    let Expression::CallExpression(factory) = &validator.object else {
        return None;
    };
    (isolated && receiver.type_arguments.is_none()).then_some(factory)
}

fn named_validator_symbol(statement: &Statement<'_>) -> Option<SymbolId> {
    let binding = match statement {
        Statement::FunctionDeclaration(function)
            if !function.declare && function.body.is_some() =>
        {
            function.id.as_ref()?
        }
        Statement::VariableDeclaration(declaration)
            if declaration.kind == VariableDeclarationKind::Const && !declaration.declare =>
        {
            let [declarator] = declaration.declarations.as_slice() else {
                return None;
            };
            let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
                return None;
            };
            if !matches!(
                declarator.init.as_ref()?.without_parentheses(),
                Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
            ) {
                return None;
            }
            binding
        }
        _ => return None,
    };
    binding.symbol_id.get()
}

/// Finds calls bound to the `createServerFn` export of `@tanstack/react-start`.
///
/// Supports named value imports (including aliases) and static namespace member
/// calls using dot or string-literal bracket notation. It does not follow
/// assignments, re-exports, or dynamic property expressions, or type-check code.
/// Structural plans require a direct named top-level `export const` initializer
/// with `.handler(...)` and optionally one preceding `.validator(...)` or
/// `.inputValidator(...)` call. Other recognized calls remain in `Analysis::calls`.
///
/// # Errors
///
/// Returns owned diagnostics if Oxc reports parser or semantic syntax errors.
pub fn analyze_server_functions(source: &str, syntax: Syntax) -> Result<Analysis, AnalysisError> {
    analyze_server_functions_for_framework(source, syntax, Framework::React)
}

/// Like [`analyze_server_functions`], but only recognizes the selected Start package.
///
/// # Errors
///
/// Returns owned diagnostics if Oxc reports parser or semantic syntax errors.
pub fn analyze_server_functions_for_framework(
    source: &str,
    syntax: Syntax,
    framework: Framework,
) -> Result<Analysis, AnalysisError> {
    let allocator = Allocator::default();
    let program = parse_module(&allocator, source, syntax)?;
    Ok(analyze_module(
        &module_semantic(&program)?,
        framework.start_module(),
    ))
}

fn parse_module<'arena>(
    allocator: &'arena Allocator,
    source: &'arena str,
    syntax: Syntax,
) -> Result<Program<'arena>, AnalysisError> {
    let source_type = match syntax {
        Syntax::Ts => SourceType::ts(),
        Syntax::Tsx => SourceType::tsx(),
    };
    let parsed = Parser::new(allocator, source, source_type).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(syntax_error(parsed.diagnostics));
    }
    Ok(parsed.program)
}

fn module_semantic<'arena>(
    program: &'arena Program<'arena>,
) -> Result<Semantic<'arena>, AnalysisError> {
    let built = SemanticBuilder::new()
        .with_build_nodes(true)
        .with_check_syntax_error(true)
        .build(program);
    if !built.diagnostics.is_empty() {
        return Err(syntax_error(built.diagnostics));
    }

    Ok(built.semantic)
}

fn analyze_module(semantic: &Semantic<'_>, start_module: &str) -> Analysis {
    let nodes = semantic.nodes();
    let scoping = semantic.scoping();
    let mut imports = HashMap::new();
    for node in nodes.iter() {
        let AstKind::ImportDeclaration(import) = node.kind() else {
            continue;
        };
        if import.source.value != start_module || import.import_kind.is_type() {
            continue;
        }
        for specifier in import.specifiers.iter().flatten() {
            let (local, kind) = match specifier {
                ImportDeclarationSpecifier::ImportSpecifier(named)
                    if named.imported.name() == FACTORY && !named.import_kind.is_type() =>
                {
                    (&named.local, ImportKind::Named)
                }
                ImportDeclarationSpecifier::ImportNamespaceSpecifier(namespace) => {
                    (&namespace.local, ImportKind::Namespace)
                }
                _ => continue,
            };
            if let Some(symbol) = local.symbol_id.get() {
                imports.insert(symbol, (kind, specifier.span()));
            }
        }
    }

    let mut calls = Vec::new();
    if !imports.is_empty() {
        for node in nodes.iter() {
            let AstKind::CallExpression(call) = node.kind() else {
                continue;
            };
            let Some((reference, callee_kind)) = factory_reference(&call.callee) else {
                continue;
            };
            let Some((import_kind, import_span)) =
                resolved_symbol(scoping, reference).and_then(|symbol| imports.get(&symbol))
            else {
                continue;
            };
            if *import_kind == callee_kind {
                let matched = ServerFunctionCall {
                    local_name: reference.name.to_string(),
                    import_span: SourceSpan::from_oxc(*import_span),
                    callee_span: SourceSpan::from_oxc(call.callee.span()),
                    call_span: SourceSpan::from_oxc(call.span),
                };
                let inspection = ServerFunctionInspection {
                    factory_span: matched.call_span,
                    outcome: inspect_factory(call, nodes.ancestor_kinds(node.id()), false),
                };
                calls.push((matched, inspection));
            }
        }
    }
    calls.sort_unstable_by_key(|(call, _)| {
        (call.call_span.start, std::cmp::Reverse(call.call_span.end))
    });
    let (calls, inspections) = calls.into_iter().unzip();
    Analysis { calls, inspections }
}

fn inspect_factory<'arena>(
    factory: &CallExpression<'arena>,
    mut parents: impl Iterator<Item = AstKind<'arena>>,
    allow_middleware: bool,
) -> Result<ServerFunctionPlan, UnsupportedServerFunction> {
    use UnsupportedServerFunction as Unsupported;

    if factory.optional
        || matches!(factory.callee.get_inner_expression(), Expression::StaticMemberExpression(member) if member.optional)
        || matches!(factory.callee.get_inner_expression(), Expression::ComputedMemberExpression(member) if member.optional)
    {
        return Err(Unsupported::UnsupportedChain);
    }

    let mut current = factory;
    let mut handler_span = None;
    let mut validator_span = None;
    let declarator = loop {
        let member = match parents.next() {
            Some(AstKind::VariableDeclarator(declarator)) => break declarator,
            Some(AstKind::StaticMemberExpression(member)) if matches!(&member.object, Expression::CallExpression(receiver) if receiver.node_id.get() == current.node_id.get()) => {
                member
            }
            Some(AstKind::ComputedMemberExpression(member)) if matches!(&member.object, Expression::CallExpression(receiver) if receiver.node_id.get() == current.node_id.get()) =>
            {
                return Err(Unsupported::UnsupportedChain);
            }
            Some(AstKind::ChainExpression(_)) => {
                return Err(Unsupported::UnsupportedChain);
            }
            _ => return Err(Unsupported::UnsupportedBinding),
        };
        let Some(AstKind::CallExpression(step)) = parents.next() else {
            return Err(Unsupported::UnsupportedChain);
        };
        if member.optional
            || step.optional
            || handler_span.is_some()
            || !matches!(&step.callee, Expression::StaticMemberExpression(callee) if callee.node_id.get() == member.node_id.get())
        {
            return Err(Unsupported::UnsupportedChain);
        }
        let argument = match step.arguments.as_slice() {
            [argument] => argument.as_expression(),
            _ => None,
        };
        match member.property.name.as_str() {
            "handler" => {
                let Some(handler) = argument.filter(|handler| {
                    matches!(
                        handler.get_inner_expression(),
                        Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
                    )
                }) else {
                    return Err(Unsupported::UnsupportedHandler);
                };
                handler_span = Some(SourceSpan::from_oxc(handler.span()));
            }
            "validator" | "inputValidator" if validator_span.is_none() => {
                let validator = argument.ok_or(Unsupported::UnsupportedValidator)?;
                validator_span = Some(SourceSpan::from_oxc(validator.span()));
            }
            "middleware" if allow_middleware && argument.is_some() => {}
            _ => return Err(Unsupported::UnsupportedChain),
        }
        current = step;
    };

    let BindingPattern::BindingIdentifier(binding) = &declarator.id else {
        return Err(Unsupported::UnsupportedBinding);
    };
    if !matches!(&declarator.init, Some(Expression::CallExpression(init)) if init.node_id.get() == current.node_id.get())
        || !matches!(parents.next(), Some(AstKind::VariableDeclaration(declaration)) if declaration.kind == VariableDeclarationKind::Const && !declaration.declare)
        || !matches!(parents.next(), Some(AstKind::ExportDeclaration(_)))
        || !matches!(parents.next(), Some(AstKind::Program(_)))
    {
        return Err(Unsupported::UnsupportedBinding);
    }

    Ok(ServerFunctionPlan {
        export_name: binding.name.to_string(),
        method: factory_method(factory)?,
        binding_span: SourceSpan::from_oxc(binding.span),
        initializer_span: SourceSpan::from_oxc(current.span),
        handler_span: handler_span.ok_or(Unsupported::MissingHandler)?,
        validator_span,
    })
}

fn factory_method(
    factory: &CallExpression<'_>,
) -> Result<ServerFunctionMethod, UnsupportedServerFunction> {
    use UnsupportedServerFunction as Unsupported;

    let options = match factory.arguments.as_slice() {
        [] => return Ok(ServerFunctionMethod::Get),
        [argument] => argument
            .as_expression()
            .map(Expression::get_inner_expression),
        _ => None,
    };
    let Some(Expression::ObjectExpression(options)) = options else {
        return Err(Unsupported::UnsupportedOptions);
    };
    let property = match options.properties.as_slice() {
        [] => return Ok(ServerFunctionMethod::Get),
        [ObjectPropertyKind::ObjectProperty(property)] if !property.shorthand => property,
        _ => return Err(Unsupported::UnsupportedOptions),
    };
    let is_method = match &property.key {
        PropertyKey::StaticIdentifier(key) => key.name == "method",
        PropertyKey::StaticStringLiteral(key) => key.value == "method",
        _ => false,
    };
    if !is_method {
        return Err(Unsupported::UnsupportedOptions);
    }
    match property.value.get_inner_expression() {
        Expression::StringLiteral(method) if method.value == "GET" => Ok(ServerFunctionMethod::Get),
        Expression::StringLiteral(method) if method.value == "POST" => {
            Ok(ServerFunctionMethod::Post)
        }
        _ => Err(Unsupported::UnsupportedMethod),
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ImportKind {
    Named,
    Namespace,
}

fn factory_reference<'node, 'arena>(
    callee: &'node Expression<'arena>,
) -> Option<(&'node IdentifierReference<'arena>, ImportKind)> {
    let object = match callee.get_inner_expression() {
        Expression::Identifier(reference) => return Some((reference, ImportKind::Named)),
        Expression::StaticMemberExpression(member) if member.property.name == FACTORY => {
            &member.object
        }
        Expression::ComputedMemberExpression(member) if matches!(member.expression.get_inner_expression(), Expression::StringLiteral(name) if name.value == FACTORY) => {
            &member.object
        }
        _ => return None,
    };
    match object.get_inner_expression() {
        Expression::Identifier(reference) => Some((reference, ImportKind::Namespace)),
        _ => None,
    }
}

fn resolved_symbol(scoping: &Scoping, reference: &IdentifierReference<'_>) -> Option<SymbolId> {
    scoping
        .get_reference(reference.reference_id.get()?)
        .symbol_id()
}

fn syntax_error(diagnostics: Diagnostics) -> AnalysisError {
    AnalysisError {
        diagnostics: diagnostics
            .into_iter()
            .map(|diagnostic| SyntaxDiagnostic {
                message: diagnostic.message.to_string(),
                spans: diagnostic
                    .labels
                    .iter()
                    .filter_map(|label| {
                        Some(SourceSpan {
                            start: label.offset(),
                            end: label.offset().checked_add(label.len())?,
                        })
                    })
                    .collect(),
            })
            .collect(),
    }
}

/// Owned proof of direct imported selector uses, without generated code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImportedMiddlewareSelectorPlan {
    import_specifier: String,
    imported_name: String,
    local_binding: String,
    import_span: SourceSpan,
    module_span: SourceSpan,
    imported_span: SourceSpan,
    import_specifier_span: SourceSpan,
    binding_span: SourceSpan,
    selector_spans: Vec<SourceSpan>,
}

impl ImportedMiddlewareSelectorPlan {
    /// The imported module specifier.
    #[must_use]
    pub fn import_specifier(&self) -> &str {
        &self.import_specifier
    }
    /// The imported name.
    #[must_use]
    pub fn imported_name(&self) -> &str {
        &self.imported_name
    }
    /// The local binding name.
    #[must_use]
    pub fn local_binding(&self) -> &str {
        &self.local_binding
    }
    /// The entire import declaration.
    #[must_use]
    pub fn import_span(&self) -> SourceSpan {
        self.import_span
    }
    /// The module string literal, including quotes.
    #[must_use]
    pub fn module_span(&self) -> SourceSpan {
        self.module_span
    }
    /// The imported name in the declaration.
    #[must_use]
    pub fn imported_span(&self) -> SourceSpan {
        self.imported_span
    }
    /// The named import specifier, including its alias if present.
    #[must_use]
    pub fn import_specifier_span(&self) -> SourceSpan {
        self.import_specifier_span
    }
    /// The local binding in the declaration.
    #[must_use]
    pub fn binding_span(&self) -> SourceSpan {
        self.binding_span
    }
    /// The direct selector references in source order.
    #[must_use]
    pub fn selector_spans(&self) -> &[SourceSpan] {
        &self.selector_spans
    }
}

/// Prove supported direct imported selector uses without lowering the module.
///
/// Returns `None` for invalid syntax or any unsupported or unproven case.
#[must_use]
pub fn analyze_imported_middleware_selector(
    source: &str,
    syntax: Syntax,
    framework: Framework,
) -> Option<ImportedMiddlewareSelectorPlan> {
    let allocator = Allocator::default();
    let program = parse_module(&allocator, source, syntax).ok()?;
    let semantic = module_semantic(&program).ok()?;
    let scoping = semantic.scoping();
    if scoping.root_scope_flags().contains_direct_eval()
        || has_unproven_runtime_module_load(&semantic)
    {
        return None;
    }
    let export_count = program
        .body
        .iter()
        .filter(|statement| matches!(statement, Statement::ExportDeclaration(_)))
        .count();
    let parts = many_module_parts(
        &program,
        &semantic,
        export_count,
        framework.start_module(),
        false,
    )?;
    if !parts.predicates.is_empty() || !parts.shares_provider(&semantic).ok()? {
        return None;
    }
    let mut imports = program.body.iter().filter_map(|statement| match statement {
        Statement::ImportDeclaration(import) if import.source.value != framework.start_module() => {
            Some(&**import)
        }
        _ => None,
    });
    let import = imports.next()?;
    if imports.next().is_some() || !valid_middleware_import(import) {
        return None;
    }
    let [ImportDeclarationSpecifier::ImportSpecifier(named)] =
        import.specifiers.as_ref()?.as_slice()
    else {
        return None;
    };
    if named.import_kind.is_type() || import.source.value.as_str()?.starts_with("@tanstack/") {
        return None;
    }
    let symbol = named.local.symbol_id.get()?;
    let mut roots = 0;
    let scope = PredicateScope {
        scoping,
        aliases: &parts.predicates,
    };
    let analysis = analyze_module(&semantic, framework.start_module());
    for statement in &program.body {
        let Statement::ExportDeclaration(export) = statement else {
            continue;
        };
        let (handler, _) = exported_handler(&export.declaration)?;
        let (factory, array) = isolated_handler_factory(handler, None, &parts.middleware, scope)?;
        if !analysis
            .calls
            .iter()
            .any(|call| call.call_span == SourceSpan::from_oxc(factory.span))
        {
            return None;
        }
        let factory_node = semantic.nodes().iter().find(|node| matches!(node.kind(), AstKind::CallExpression(call) if call.node_id.get() == factory.node_id.get()))?;
        inspect_factory(
            factory,
            semantic.nodes().ancestor_kinds(factory_node.id()),
            true,
        )
        .ok()?;
        roots += array?.symbols.len();
    }
    if !parts.middleware_references_are_only_edges(scoping, roots) {
        return None;
    }
    let opaque: Vec<_> = parts
        .middleware
        .iter()
        .filter_map(|binding| binding.nested.as_ref())
        .flat_map(|array| array.opaque_selectors.iter().copied())
        .collect();
    let selector_spans = imported_selector_spans(&semantic, &opaque, symbol)?;
    Some(ImportedMiddlewareSelectorPlan {
        import_specifier: import.source.value.as_str()?.to_owned(),
        imported_name: named.imported.name().to_string(),
        local_binding: named.local.name.to_string(),
        import_span: SourceSpan::from_oxc(import.span),
        module_span: SourceSpan::from_oxc(import.source.span),
        imported_span: SourceSpan::from_oxc(named.imported.span()),
        import_specifier_span: SourceSpan::from_oxc(named.span),
        binding_span: SourceSpan::from_oxc(named.local.span),
        selector_spans,
    })
}

fn imported_selector_spans(
    semantic: &Semantic<'_>,
    opaque: &[SourceSpan],
    symbol: SymbolId,
) -> Option<Vec<SourceSpan>> {
    let scoping = semantic.scoping();
    let mut selector_spans = Vec::new();
    for node in semantic.nodes().iter() {
        match node.kind() {
            AstKind::ComputedMemberExpression(_)
            | AstKind::ImportExpression(_)
            | AstKind::Class(_) => {
                return None;
            }
            AstKind::ObjectProperty(property)
                if !matches!(
                    property.key,
                    PropertyKey::StaticIdentifier(_) | PropertyKey::StaticStringLiteral(_)
                ) =>
            {
                return None;
            }
            AstKind::ObjectPattern(pattern)
                if pattern.properties.iter().any(|property| {
                    !matches!(
                        property.key,
                        PropertyKey::StaticIdentifier(_) | PropertyKey::StaticStringLiteral(_)
                    )
                }) =>
            {
                return None;
            }
            AstKind::AssignmentTargetPropertyProperty(property)
                if !matches!(
                    property.name,
                    PropertyKey::StaticIdentifier(_) | PropertyKey::StaticStringLiteral(_)
                ) =>
            {
                return None;
            }
            AstKind::IdentifierReference(reference) => {
                let info = scoping.get_reference(reference.reference_id.get()?);
                if info.is_value() && info.symbol_id().is_none() {
                    return None;
                }
            }
            AstKind::ConditionalExpression(branch) => {
                let span = SourceSpan::from_oxc(branch.test.span());
                if opaque.contains(&span) {
                    let Expression::Identifier(reference) = branch.test.without_parentheses()
                    else {
                        return None;
                    };
                    if resolved_symbol(scoping, reference) != Some(symbol) {
                        return None;
                    }
                    selector_spans.push(SourceSpan::from_oxc(reference.span));
                }
            }
            _ => {}
        }
    }
    if selector_spans.is_empty() || selector_spans.len() != opaque.len() {
        return None;
    }
    let references: Vec<_> = scoping.get_resolved_references(symbol).collect();
    if references.len() != selector_spans.len()
        || references.iter().any(|reference| {
            reference.is_write()
                || !reference.is_value()
                || !selector_spans.contains(&SourceSpan::from_oxc(
                    semantic.nodes().get_node(reference.node_id()).span(),
                ))
        })
    {
        return None;
    }
    Some(selector_spans)
}

#[cfg(test)]
mod imported_selector_tests {
    use super::*;

    const SOURCE: &str = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { enabled as choice } from './selector';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 1);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";

    fn analyze(source: &str) -> Option<ImportedMiddlewareSelectorPlan> {
        analyze_imported_middleware_selector(source, Syntax::Ts, Framework::React)
    }

    #[test]
    fn imported_selector_proves_direct_use_and_owned_spans() {
        let plan = analyze(SOURCE).expect("direct shared selector");
        assert_eq!(plan.import_specifier, "./selector");
        assert_eq!(plan.imported_name, "enabled");
        assert_eq!(plan.local_binding, "choice");
        assert_eq!(
            &SOURCE[plan.import_span.start as usize..plan.import_span.end as usize],
            "import { enabled as choice } from './selector';"
        );
        assert_eq!(
            &SOURCE[plan.module_span.start as usize..plan.module_span.end as usize],
            "'./selector'"
        );
        assert_eq!(
            &SOURCE[plan.imported_span.start as usize..plan.imported_span.end as usize],
            "enabled"
        );
        assert_eq!(
            &SOURCE[plan.import_specifier_span.start as usize
                ..plan.import_specifier_span.end as usize],
            "enabled as choice"
        );
        assert_eq!(
            &SOURCE[plan.binding_span.start as usize..plan.binding_span.end as usize],
            "choice"
        );
        assert_eq!(plan.selector_spans.len(), 1);
        let span = plan.selector_spans[0];
        assert_eq!(&SOURCE[span.start as usize..span.end as usize], "choice");
        assert!(analyze(&SOURCE.replace("middleware(choice ?", "middleware((choice) ?")).is_some());
        assert!(
            analyze(&SOURCE.replace("handler(() => 1)", "handler((choice) => choice)")).is_some()
        );
        let repeated = SOURCE.replace(
            "choice ? [client] : []",
            "choice ? [choice ? client : client] : []",
        );
        assert_eq!(
            analyze(&repeated)
                .expect("repeated selector")
                .selector_spans
                .len(),
            2
        );
    }

    #[test]
    fn imported_selector_rejects_unproven_uses_and_modules() {
        let invalid = [
            SOURCE.replace("choice ?", "true ?"),
            SOURCE.replace("choice ?", "select(choice) ?"),
            SOURCE.replace("choice ?", "choice.value ?"),
            SOURCE.replace("choice ?", "choice['value'] ?"),
            SOURCE.replace("choice ?", "!choice ?"),
            SOURCE.replace("choice ?", "globalThis.choice ?"),
            SOURCE
                .replace("choice ?", "alias ?")
                .replace("const client =", "let alias = choice; const client ="),
            SOURCE.replace("const client =", "choice = false; const client ="),
            SOURCE.replace("const client =", "export { choice }; const client ="),
            SOURCE.replace("const client =", "eval('choice = false'); const client ="),
            SOURCE.replace("const client =", "require('./other'); const client ="),
            SOURCE.replace("next())", "next({ [choice]: true }))"),
            SOURCE.replace("next())", "next({ ['fixed']: true }))"),
            SOURCE.replace("({ next })", "({ ['next']: next })"),
            SOURCE.replace(
                "handler(() => 1)",
                "handler(() => { class Local { ['method']() {} } return 1; })",
            ),
            SOURCE.replace(
                "const client =",
                "import { other } from './other'; const client =",
            ),
            SOURCE.replace(
                "const client =",
                "import { other } from './selector'; const client =",
            ),
            SOURCE.replace("enabled as choice", "enabled as choice, other"),
            SOURCE.replace("'./selector'", "'@tanstack/react-start'"),
            SOURCE.replace("handler(() => 1)", "handler(() => choice)"),
            SOURCE.replace(
                "handler(() => 1)",
                "inputValidator(() => choice).handler(() => 1)",
            ),
            SOURCE.replace("next())", "next({ context: choice }))"),
            SOURCE
                .replace("choice ? [client] : []", "true ? [client] : []")
                .replace("handler(() => 1)", "handler((choice) => choice ? 1 : 0)"),
            SOURCE.replace("middleware([group]).handler(() => 2)", "handler(() => 2)"),
            SOURCE.replace("handler(() => 2)", "unknown(() => 2)"),
        ];
        for source in invalid {
            assert!(analyze(&source).is_none(), "accepted: {source}");
        }
    }
}
