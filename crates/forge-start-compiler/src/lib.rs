//! Analyze `createServerFn` calls and emit isolated `TanStack` Start modules.

use std::{collections::HashMap, error::Error, fmt, fmt::Write as _};

use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{
        ArrayExpressionElement, BindingPattern, CallExpression, Declaration, Expression,
        IdentifierReference, ImportDeclaration, ImportDeclarationSpecifier, ObjectPropertyKind,
        Program, PropertyKey, Statement, VariableDeclarationKind,
    },
};
use oxc_diagnostics::Diagnostics;
use oxc_parser::Parser;
use oxc_semantic::{Scoping, Semantic, SemanticBuilder, SymbolId};
use oxc_span::{GetSpan, SourceType, Span};

mod route_handler;
pub use route_handler::lower_route_handler;

const START_MODULE: &str = "@tanstack/react-start";
const FACTORY: &str = "createServerFn";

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
/// An imported `createMiddleware` factory may create directly declared server-only
/// function middleware values, each used exactly once in one middleware array.
/// A supported validator may appear before or after that middleware call.
/// The additional import, validator, middleware, and handler are not emitted
/// in the caller.
pub fn lower_browser_caller(
    source: &str,
    syntax: Syntax,
    function_id: String,
) -> Result<String, BrowserCallerError> {
    lower_caller(source, syntax, function_id, "client-rpc", "createClientRpc")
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
    lower_caller(source, syntax, function_id, "ssr-rpc", "createSsrRpc")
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
    use ServerFunctionLoweringError::UnsupportedModule;

    if filename.contains('\0') {
        return Err(UnsupportedModule);
    }
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let bindings: Vec<String> = if let Some(isolated) = isolated_plan(&program, &semantic) {
        vec![isolated.function.export_name]
    } else {
        let count = analyze_module(&semantic).inspections.len();
        many_module_parts(&program, &semantic, count)
            .ok_or(UnsupportedModule)?
            .1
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
    lower_many_server_functions(source, syntax, &pairs, filename)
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
/// Multiple actions must be separate direct exports, without private declarations
/// or references to other actions. Each may use at most one relative server import,
/// subject to the same handler-only checks as single-action lowering.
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
    use ServerFunctionLoweringError::UnsupportedModule;

    validate_many_ids(ids)?;
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    if semantic.scoping().root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    if let Some(isolated) = isolated_plan(&program, &semantic) {
        let [(binding, id)] = ids else {
            return Err(UnsupportedModule);
        };
        if *binding != isolated.function.export_name {
            return Err(UnsupportedModule);
        }
        return Ok(ServerFunctionModule {
            browser: lower_browser_caller(source, syntax, (*id).into())?,
            ssr: lower_ssr_caller(source, syntax, id)?,
            providers: vec![NamedServerProvider {
                binding: (*binding).into(),
                id: (*id).into(),
                provider: lower_server_provider(source, syntax, id, filename)?,
            }],
        });
    }
    let (imports, exports) =
        many_module_parts(&program, &semantic, ids.len()).ok_or(UnsupportedModule)?;
    let scoping = semantic.scoping();
    let mut used_imports = vec![false; imports.len()];
    let mut browser = format!(
        "import {{ createServerFn }} from \"{START_MODULE}\";\nimport {{ createClientRpc }} from \"{START_MODULE}/client-rpc\";\n"
    );
    let mut ssr = format!(
        "import {{ createServerFn }} from \"{START_MODULE}\";\nimport {{ createSsrRpc }} from \"{START_MODULE}/ssr-rpc\";\n"
    );
    let mut providers = Vec::new();
    for (index, (export_span, binding, _)) in exports.iter().enumerate() {
        let id = ids
            .iter()
            .find(|(name, _)| name == binding)
            .map(|(_, id)| *id)
            .ok_or(UnsupportedModule)?;
        let mut spans = Vec::new();
        for (import_index, (span, symbol)) in imports.iter().enumerate() {
            let include = symbol.is_none_or(|symbol| {
                scoping.get_resolved_references(symbol).any(|reference| {
                    let reference_span = semantic.nodes().get_node(reference.node_id()).span();
                    reference_span.start >= export_span.start
                        && reference_span.end <= export_span.end
                })
            });
            if include {
                used_imports[import_index] = true;
                spans.push(*span);
            }
        }
        spans.push(*export_span);
        spans.sort_unstable_by_key(|span| span.start);
        let mut isolated_source = String::new();
        for span in spans {
            isolated_source.push_str(source_slice(source, span).ok_or(UnsupportedModule)?);
            isolated_source.push('\n');
        }
        let isolated_allocator = Allocator::default();
        let isolated_program = parse_module(&isolated_allocator, &isolated_source, syntax)
            .map_err(ServerFunctionLoweringError::Syntax)?;
        let isolated_semantic =
            module_semantic(&isolated_program).map_err(ServerFunctionLoweringError::Syntax)?;
        let plan = isolated_plan(&isolated_program, &isolated_semantic)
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
            provider: lower_server_provider_ordered(&isolated_source, syntax, id, filename, true)?,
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

fn many_module_parts<'source>(
    program: &'source Program<'_>,
    semantic: &Semantic<'_>,
    id_count: usize,
) -> Option<(Vec<ManyImport>, Vec<ManyExport<'source>>)> {
    if program.hashbang.is_some() || !program.directives.is_empty() {
        return None;
    }
    let mut imports = Vec::new();
    let mut exports = Vec::new();
    let mut start_count = 0;
    for statement in &program.body {
        match statement {
            Statement::ImportDeclaration(import)
                if import.import_kind.is_type() && import.with_clause.is_none() =>
            {
                imports.push((SourceSpan::from_oxc(import.span), None));
            }
            Statement::ImportDeclaration(import)
                if import.source.value == START_MODULE && valid_start_import(import, false) =>
            {
                start_count += 1;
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
            _ => return None,
        }
    }
    if start_count != 1 || exports.len() < 2 || exports.len() != id_count {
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
    Some((imports, exports))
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
    lower_server_provider_ordered(source, syntax, function_id, filename, false)
}

fn lower_server_provider_ordered(
    source: &str,
    syntax: Syntax,
    function_id: &str,
    filename: &str,
    source_order: bool,
) -> Result<ServerProvider, ServerFunctionLoweringError> {
    use ServerFunctionLoweringError::UnsupportedModule;

    validate_function_id(function_id)?;
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let scoping = semantic.scoping();
    if scoping.root_scope_flags().contains_direct_eval() {
        return Err(UnsupportedModule);
    }
    let mut isolated = isolated_plan(&program, &semantic).ok_or(UnsupportedModule)?;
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
    let name = js_string(&function_name);
    let filename = js_string(filename);
    let code = format!(
        "{imports}\
         import {{ createServerRpc as {rpc_factory} }} from \"{START_MODULE}/server-rpc\";\n\
         {private_declarations}\
         const {rpc} = {rpc_factory}({{ id: \"{function_id}\", name: {name}, filename: {filename} }}, \
         (options) => {function_name}.__executeServer(options));\n\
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
) -> Result<String, ServerFunctionLoweringError> {
    let function_id = function_id.as_ref();
    validate_function_id(function_id)?;
    let allocator = Allocator::default();
    let program =
        parse_module(&allocator, source, syntax).map_err(ServerFunctionLoweringError::Syntax)?;
    let semantic = module_semantic(&program).map_err(ServerFunctionLoweringError::Syntax)?;
    let plan = isolated_plan(&program, &semantic)
        .ok_or(ServerFunctionLoweringError::UnsupportedModule)?
        .function;
    let export_name = plan.export_name;
    let method = match plan.method {
        ServerFunctionMethod::Get => "GET",
        ServerFunctionMethod::Post => "POST",
    };
    Ok(format!(
        "import {{ createServerFn }} from \"{START_MODULE}\";\n\
         import {{ {rpc_factory} }} from \"{START_MODULE}/{rpc_path}\";\n\
         const caller = createServerFn({{ method: \"{method}\" }}).handler({rpc_factory}(\"{function_id}\"));\n\
         export {{ caller as {export_name} }};\n"
    ))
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
}

fn isolated_plan(program: &Program<'_>, semantic: &Semantic<'_>) -> Option<IsolatedPlan> {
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
    let (import, server_import) = if first_import.source.value == START_MODULE {
        (first_import, second_import)
    } else {
        (second_import?, Some(first_import))
    };
    let middleware_import = middleware_import_symbol(import);
    let mut validator_binding = None;
    let mut middleware_bindings = Vec::new();
    let mut private_declaration_spans = Vec::new();
    let export = loop {
        match next {
            Statement::ExportDeclaration(export) => break export,
            statement => {
                if let Some(symbol) = middleware_import.and_then(|symbol| {
                    server_middleware_symbol(statement, symbol, semantic.scoping())
                }) {
                    middleware_bindings.push(symbol);
                } else {
                    let symbol = named_validator_symbol(statement)?;
                    if validator_binding.replace(symbol).is_some() {
                        return None;
                    }
                }
                private_declaration_spans.push(SourceSpan::from_oxc(statement.span()));
                next = remaining.next()?;
            }
        }
    };
    if remaining.next().is_some() {
        return None;
    }
    if program.hashbang.is_some()
        || !program.directives.is_empty()
        || !valid_start_import(import, !middleware_bindings.is_empty())
    {
        return None;
    }

    let Declaration::VariableDeclaration(declaration) = &export.declaration else {
        return None;
    };
    let [declarator] = declaration.declarations.as_slice() else {
        return None;
    };
    let Some(Expression::CallExpression(handler)) = &declarator.init else {
        return None;
    };
    let factory = isolated_handler_factory(
        handler,
        validator_binding,
        &middleware_bindings,
        semantic.scoping(),
    )?;

    let [inspection] = <[_; 1]>::try_from(analyze_module(semantic).inspections).ok()?;
    let plan = if middleware_bindings.is_empty() {
        inspection.outcome.ok()?
    } else {
        let node = semantic.nodes().iter().find(|node| matches!(node.kind(), AstKind::CallExpression(call) if call.node_id.get() == factory.node_id.get()))?;
        inspect_factory(factory, semantic.nodes().ancestor_kinds(node.id()), true).ok()?
    };
    if let Some(server_import) = server_import
        && !handler_only_server_import(server_import, plan.handler_span, semantic)
    {
        return None;
    }
    import_spans.push(SourceSpan::from_oxc(first_import.span));
    if let Some(second_import) = second_import {
        import_spans.push(SourceSpan::from_oxc(second_import.span));
    }
    (inspection.factory_span == SourceSpan::from_oxc(factory.span)
        && plan.initializer_span == SourceSpan::from_oxc(handler.span))
    .then_some(IsolatedPlan {
        function: plan,
        import_spans,
        private_declaration_spans,
        declaration_span: SourceSpan::from_oxc(declaration.span),
    })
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

fn valid_start_import(import: &ImportDeclaration<'_>, middleware: bool) -> bool {
    let Some(specifiers) = import.specifiers.as_ref() else {
        return false;
    };
    import.source.value == START_MODULE
        && !import.import_kind.is_type()
        && import.with_clause.is_none()
        && specifiers.len() == if middleware { 2 } else { 1 }
        && specifiers.iter().any(|specifier| matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(named) if named.imported.name() == FACTORY && !named.import_kind.is_type()))
        && (!middleware || middleware_import_symbol(import).is_some())
}

fn handler_only_server_import(
    import: &ImportDeclaration<'_>,
    handler: SourceSpan,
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
        if span.start < handler.start || span.end > handler.end {
            return false;
        }
        has_value_use |= reference.is_value();
    }
    has_value_use
}

fn isolated_handler_factory<'node, 'arena>(
    handler: &'node CallExpression<'arena>,
    validator_symbol: Option<SymbolId>,
    middleware_symbols: &[SymbolId],
    scoping: &Scoping,
) -> Option<&'node CallExpression<'arena>> {
    let Expression::StaticMemberExpression(member) = &handler.callee else {
        return None;
    };
    let Expression::CallExpression(receiver) = &member.object else {
        return None;
    };
    let factory = if middleware_symbols.is_empty() {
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
        let [argument] = receiver.arguments.as_slice() else {
            return None;
        };
        let Some(Expression::ArrayExpression(array)) = argument.as_expression() else {
            return None;
        };
        let mut matched = Vec::new();
        for element in &array.elements {
            let ArrayExpressionElement::Identifier(reference) = element else {
                return None;
            };
            let symbol = resolved_symbol(scoping, reference)?;
            if !middleware_symbols.contains(&symbol) || matched.contains(&symbol) {
                return None;
            }
            matched.push(symbol);
        }
        let Expression::CallExpression(factory) = &member.object else {
            return None;
        };
        if member.property.name != "middleware"
            || receiver.optional
            || member.optional
            || receiver.type_arguments.is_some()
            || matched.len() != middleware_symbols.len()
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
    Some(factory)
}

fn server_middleware_symbol(
    statement: &Statement<'_>,
    imported: SymbolId,
    scoping: &Scoping,
) -> Option<SymbolId> {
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
    let Some(Expression::CallExpression(server)) = &declarator.init else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = &server.callee else {
        return None;
    };
    let Expression::CallExpression(factory) = &member.object else {
        return None;
    };
    let Expression::Identifier(reference) = &factory.callee else {
        return None;
    };
    let [argument] = server.arguments.as_slice() else {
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
    if member.property.name != "server"
        || member.optional
        || server.optional
        || server.type_arguments.is_some()
        || factory.optional
        || factory.type_arguments.is_some()
        || property.shorthand
        || !is_type
        || !matches!(&property.value, Expression::StringLiteral(value) if value.value == "function")
        || resolved_symbol(scoping, reference) != Some(imported)
        || !matches!(
            argument.as_expression(),
            Some(Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_))
        )
    {
        return None;
    }
    binding.symbol_id.get()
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
                declarator.init.as_ref()?,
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
    let allocator = Allocator::default();
    let program = parse_module(&allocator, source, syntax)?;
    Ok(analyze_module(&module_semantic(&program)?))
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

fn analyze_module(semantic: &Semantic<'_>) -> Analysis {
    let nodes = semantic.nodes();
    let scoping = semantic.scoping();
    let mut imports = HashMap::new();
    for node in nodes.iter() {
        let AstKind::ImportDeclaration(import) = node.kind() else {
            continue;
        };
        if import.source.value != START_MODULE || import.import_kind.is_type() {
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
