use std::{
    collections::HashMap,
    env,
    ffi::OsStr,
    io::{self, Read, Write},
    process::ExitCode,
};

use forge_start_compiler::{
    EnvironmentTarget, Framework, LoweringGraphModule, LoweringGraphResolution,
    MiddlewareGraphModule, MiddlewareGraphResolution, StartEnvironment, StartInspection,
    StartKind, StartModule, StartRole, Syntax, analyze_imported_middleware_selector,
    inspect_start_module, transform_start_module,
    analyze_server_functions_for_framework, lower_browser_caller_for_framework,
    lower_imported_middleware_action, lower_many_imported_middleware_actions,
    lower_many_mapped_middleware_selector, lower_many_server_functions_for_file_for_framework,
    lower_route_handler_for_framework, lower_server_provider_for_framework,
    lower_ssr_caller_for_framework, plan_middleware_graph, project_exported_middleware,
    transform_environment_functions, validate_lowering_graph,
};

const ABI_HEADER: &[u8] = b"FORGE_START_COMPILER 1\n";
const MAX_SOURCE_BYTES: u64 = 4 * 1024 * 1024;
const USAGE: &str = "usage: forge-start-compiler --help | --abi | (<ts|tsx> | lower-v1 <ts|tsx> <id> <filename> | lower-many-v1 <ts|tsx> <filename> | lower-imported-v1 <ts|tsx> <filename> <projected> | lower-many-imported-v1 <ts|tsx> <filename> <projected> | lower-selector-v1 <ts|tsx> <filename> --framework <react|vue|solid> | lower-graph-v1 <ts|tsx> | middleware-v1 <ts|tsx> <name> | graph-v1 <ts|tsx> | selector-v1 <ts|tsx> | route-v1 <ts|tsx> | env-v1 <ts|tsx> <browser|server>) [--framework react|vue|solid]";
const GRAPH_HELP: &str = "lower-graph-v1: experimental graph validation followed by ordinary entry lowering; target assignments are not used for emission and this is not graph-aware middleware support";
const SELECTOR_HELP: &str = "selector-v1: analysis only, emits no code; stdin is FORGE_START_SELECTOR_INPUT 1\\n<byte-length>\\n<source> (maximum 4194304 bytes total). Output is FORGE_START_SELECTOR 1\\n<specifier-length> <imported-length> <binding-length> <selector-count>\\n, followed by start/end byte-span lines for import, module, imported name, import specifier, binding, and each selector, then the three concatenated UTF-8 strings.";

fn main() -> ExitCode {
    run().unwrap_or_else(|_| fail(4, "could not write stdout"))
}

fn run() -> io::Result<ExitCode> {
    let mut args = env::args_os().skip(1);
    let first = args.next();
    let first = first.as_deref().and_then(OsStr::to_str);
    if matches!(first, Some("--help" | "--abi")) {
        if args.next().is_some() {
            return Ok(fail(2, USAGE));
        }
        return write_help_or_abi(first == Some("--abi"));
    }
    if first == Some("compile-v1") {
        let arguments: Option<Vec<String>> = args.map(|item| item.into_string().ok()).collect();
        return compile(&arguments.unwrap_or_default());
    }
    let Some(syntax) = parse_syntax(first, &mut args) else {
        return Ok(fail(2, USAGE));
    };
    let target = if first == Some("env-v1") {
        match args.next().as_deref().and_then(OsStr::to_str) {
            Some("browser") => Some(EnvironmentTarget::Browser),
            Some("server") => Some(EnvironmentTarget::Server),
            _ => return Ok(fail(2, USAGE)),
        }
    } else {
        None
    };
    let lowering = if first == Some("lower-v1") {
        let (Some(id), Some(filename)) = (args.next(), args.next()) else {
            return Ok(fail(2, "lower-v1 requires an ID and filename"));
        };
        let (Ok(id), Ok(filename)) = (id.into_string(), filename.into_string()) else {
            return Ok(fail(2, "lower-v1 arguments must be UTF-8"));
        };
        Some((id, filename))
    } else {
        None
    };
    let many_arguments = if matches!(first, Some("lower-many-v1" | "lower-selector-v1")) {
        let Some(filename) = args.next() else {
            return Ok(fail(2, "lower-many-v1 requires a filename"));
        };
        let Ok(filename) = filename.into_string() else {
            return Ok(fail(2, "lower-many-v1 filename must be UTF-8"));
        };
        Some(filename)
    } else {
        None
    };
    let (imported_arguments, middleware_name) = match projection_arguments(first, &mut args) {
        Ok(arguments) => arguments,
        Err(code) => return Ok(code),
    };
    let framework_args: Vec<_> = args.collect();
    if first == Some("lower-selector-v1") && framework_args.len() != 2 {
        return Ok(fail(2, USAGE));
    }
    let Some(framework) = parse_framework(&mut framework_args.into_iter()) else {
        return Ok(fail(2, USAGE));
    };

    let input = match read_source() {
        Ok(input) => input,
        Err(code) => return Ok(code),
    };
    let source = input.as_str();

    if first == Some("lower-selector-v1") {
        return write_selector_lowering(
            source,
            syntax,
            many_arguments.as_deref().unwrap_or_default(),
            framework,
        );
    }
    if first == Some("selector-v1") {
        return write_selector(source, syntax, framework);
    }
    if first == Some("lower-graph-v1") {
        return write_graph_lowering(source, syntax, framework);
    }
    if first == Some("graph-v1") {
        return write_graph(source, framework);
    }
    if let Some(target) = target {
        return write_environment(source, syntax, framework, target);
    }
    if first == Some("route-v1") {
        return write_route(source, syntax, framework);
    }
    if let Some((id, filename)) = lowering {
        return write_lowering(source, syntax, id, &filename, framework);
    }
    if let Some(filename) = many_arguments {
        return write_many_lowering(source, syntax, &filename, framework);
    }
    if let Some((filename, projected)) = imported_arguments {
        let result = if first == Some("lower-many-imported-v1") {
            lower_many_imported_middleware_actions(source, syntax, &filename, &projected, framework)
        } else {
            lower_imported_middleware_action(source, syntax, &filename, &projected, framework)
        };
        return write_many_result(result);
    }
    if let Some(name) = middleware_name {
        return write_middleware(source, syntax, &name, framework);
    }
    write_analysis(source, syntax, framework)
}

/// `compile-v1 <ts|tsx> <inspect|client|ssr|provider> <file> <framework>`; stdin is
/// `ext\t<local>\t<role>\t<kind>` and `id\t<export>\t<id>` lines, a blank line, then the source.
fn compile(arguments: &[String]) -> io::Result<ExitCode> {
    let [syntax, mode, filename, framework] = arguments else {
        return Ok(fail(2, USAGE));
    };
    let syntax = match syntax.as_str() {
        "ts" => Syntax::Ts,
        "tsx" => Syntax::Tsx,
        _ => return Ok(fail(2, USAGE)),
    };
    let Some(framework) = parse_framework(
        &mut ["--framework".into(), framework.into()].into_iter(),
    ) else {
        return Ok(fail(2, USAGE));
    };
    let environment = match mode.as_str() {
        "inspect" => None,
        "client" => Some(StartEnvironment::Client),
        "ssr" => Some(StartEnvironment::Ssr),
        "provider" => Some(StartEnvironment::Provider),
        _ => return Ok(fail(2, USAGE)),
    };
    let input = match read_source() {
        Ok(input) => input,
        Err(code) => return Ok(code),
    };
    let mut externals = HashMap::new();
    let mut ids = HashMap::new();
    let mut source = input.as_str();
    loop {
        let Some((line, rest)) = source.split_once('\n') else {
            return Ok(fail(2, "compile-v1 input requires a blank line before the source"));
        };
        source = rest;
        let fields: Vec<_> = line.split('\t').collect();
        match fields.as_slice() {
            [""] => break,
            ["ext", local, role, kind] => {
                let Some(kind) = StartKind::parse(kind) else {
                    return Ok(fail(2, "compile-v1 kind is unknown"));
                };
                let role = match *role {
                    "factory" => StartRole::Factory(kind),
                    "builder" => StartRole::Builder(kind),
                    _ => return Ok(fail(2, "compile-v1 role is unknown")),
                };
                externals.insert((*local).to_owned(), role);
            }
            ["id", export, id] => {
                ids.insert((*export).to_owned(), (*id).to_owned());
            }
            _ => return Ok(fail(2, "compile-v1 input line is invalid")),
        }
    }
    let module = StartModule {
        source,
        syntax,
        framework,
        externals: &externals,
    };
    let result = match environment {
        None => inspect_start_module(&module).map(|inspection| format_inspection(&inspection)),
        Some(environment) => transform_start_module(&module, environment, filename, &ids),
    };
    match result {
        Ok(output) => {
            let mut stdout = io::stdout().lock();
            stdout.write_all(b"FORGE_START_COMPILE 1\n")?;
            stdout.write_all(output.as_bytes())?;
            stdout.flush()?;
            Ok(ExitCode::SUCCESS)
        }
        Err(error) => {
            writeln!(
                io::stderr(),
                "{}:{}: {}",
                error.line,
                error.column,
                error.reason
            )?;
            Ok(ExitCode::from(7))
        }
    }
}

fn format_inspection(inspection: &StartInspection) -> String {
    let mut output = String::new();
    let mut row = |fields: &[&str]| {
        // Fields are identifiers or module specifiers; control characters cannot be framed.
        if fields.iter().all(|field| !field.chars().any(char::is_control)) {
            output.push_str(&fields.join("\t"));
            output.push('\n');
        }
    };
    for (local, imported, specifier) in &inspection.needs {
        row(&["need", local, imported, specifier]);
    }
    for (exported, role) in &inspection.kinds {
        let (role, kind) = match role {
            StartRole::Factory(kind) => ("factory", kind),
            StartRole::Builder(kind) => ("builder", kind),
        };
        row(&["kind", exported, role, kind.name()]);
    }
    for (exported, imported, specifier) in &inspection.from {
        row(&["from", exported, imported, specifier]);
    }
    for specifier in &inspection.stars {
        row(&["star", specifier]);
    }
    for function in &inspection.functions {
        row(&["fn", &function.variable, &function.export_name]);
    }
    output
}

fn parse_syntax(
    command: Option<&str>,
    args: &mut impl Iterator<Item = std::ffi::OsString>,
) -> Option<Syntax> {
    let syntax_arg;
    let syntax = match command {
        Some(
            "lower-v1"
            | "lower-many-v1"
            | "lower-imported-v1"
            | "lower-many-imported-v1"
            | "lower-graph-v1"
            | "middleware-v1"
            | "graph-v1"
            | "selector-v1"
            | "lower-selector-v1"
            | "route-v1"
            | "env-v1",
        ) => {
            syntax_arg = args.next();
            syntax_arg.as_deref().and_then(OsStr::to_str)
        }
        _ => command,
    };
    match syntax {
        Some("ts") => Some(Syntax::Ts),
        Some("tsx") => Some(Syntax::Tsx),
        _ => None,
    }
}

fn write_help_or_abi(abi: bool) -> io::Result<ExitCode> {
    let mut stdout = io::stdout().lock();
    if abi {
        stdout.write_all(ABI_HEADER)?;
    } else {
        writeln!(stdout, "{USAGE}\n{GRAPH_HELP}\n{SELECTOR_HELP}")?;
    }
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn parse_framework(args: &mut impl Iterator<Item = std::ffi::OsString>) -> Option<Framework> {
    match (args.next(), args.next(), args.next()) {
        (None, None, None) => Some(Framework::React),
        (Some(flag), Some(value), None) if flag == "--framework" => match value.to_str() {
            Some("react") => Some(Framework::React),
            Some("vue") => Some(Framework::Vue),
            Some("solid") => Some(Framework::Solid),
            _ => None,
        },
        _ => None,
    }
}

type ProjectionArguments = (Option<(String, String)>, Option<String>);

fn projection_arguments(
    command: Option<&str>,
    args: &mut impl Iterator<Item = std::ffi::OsString>,
) -> Result<ProjectionArguments, ExitCode> {
    if matches!(
        command,
        Some("lower-imported-v1" | "lower-many-imported-v1")
    ) {
        let (Some(filename), Some(projected)) = (args.next(), args.next()) else {
            return Err(fail(
                2,
                "lower-imported-v1 requires a filename and projected import",
            ));
        };
        let (Ok(filename), Ok(projected)) = (filename.into_string(), projected.into_string())
        else {
            return Err(fail(2, "lower-imported-v1 arguments must be UTF-8"));
        };
        Ok((Some((filename, projected)), None))
    } else if command == Some("middleware-v1") {
        let Some(name) = args.next().and_then(|name| name.into_string().ok()) else {
            return Err(fail(2, "middleware-v1 requires an exported name"));
        };
        Ok((None, Some(name)))
    } else {
        Ok((None, None))
    }
}

fn read_source() -> Result<String, ExitCode> {
    let mut input = Vec::new();
    if io::stdin()
        .lock()
        .take(MAX_SOURCE_BYTES + 1)
        .read_to_end(&mut input)
        .is_err()
    {
        return Err(fail(4, "could not read stdin"));
    }
    if input.len() as u64 > MAX_SOURCE_BYTES {
        let _ = writeln!(
            io::stderr().lock(),
            "stdin exceeds {MAX_SOURCE_BYTES} bytes"
        );
        return Err(ExitCode::from(3));
    }
    String::from_utf8(input).map_err(|_| fail(3, "stdin is not valid UTF-8"))
}

fn write_middleware(
    source: &str,
    syntax: Syntax,
    name: &str,
    framework: Framework,
) -> io::Result<ExitCode> {
    let Ok(code) = project_exported_middleware(source, syntax, name, framework) else {
        return Ok(fail(1, "unsupported exported middleware module"));
    };
    let mut stdout = io::stdout().lock();
    writeln!(stdout, "FORGE_START_MIDDLEWARE 1\n{}", code.len())?;
    stdout.write_all(code.as_bytes())?;
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

struct GraphInputModule<'input> {
    id: &'input str,
    source: &'input str,
    syntax: Syntax,
    resolutions: Vec<MiddlewareGraphResolution<'input>>,
}

struct GraphFrame<'input> {
    remaining: &'input str,
}

struct LoweringGraphInputModule<'input> {
    id: &'input str,
    source: &'input str,
    syntax: Syntax,
    resolutions: Vec<LoweringGraphResolution<'input>>,
}

fn write_graph_lowering(input: &str, syntax: Syntax, framework: Framework) -> io::Result<ExitCode> {
    let Some(input) = input.strip_prefix("FORGE_START_LOWER_GRAPH_INPUT 1\n") else {
        return Ok(fail(1, "invalid lowering graph frame"));
    };
    let Some((modules, entry)) = read_lowering_graph(input) else {
        return Ok(fail(1, "invalid lowering graph frame"));
    };
    let borrowed: Vec<_> = modules
        .iter()
        .map(|module| LoweringGraphModule {
            id: module.id,
            source: module.source,
            syntax: module.syntax,
            resolutions: &module.resolutions,
        })
        .collect();
    if let Err(error) = validate_lowering_graph(&borrowed, entry, framework) {
        return Ok(match error {
            forge_start_compiler::ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport => {
                lowering_failure(&error)
            }
            _ => fail(1, &format!("invalid lowering graph: {error}")),
        });
    }
    let Some(root) = modules
        .iter()
        .find(|module| module.id == entry && module.syntax == syntax)
    else {
        return Ok(fail(1, "invalid lowering graph entry"));
    };
    let result =
        lower_many_server_functions_for_file_for_framework(root.source, syntax, entry, framework);
    if result.is_err() {
        writeln!(
            io::stderr().lock(),
            "experimental graph validation succeeded; ordinary entry lowering failed for {entry} (target assignments are not used for emission; not graph-aware middleware support)"
        )?;
    }
    write_many_result(result)
}

fn read_lowering_graph(input: &str) -> Option<(Vec<LoweringGraphInputModule<'_>>, &str)> {
    let mut frame = GraphFrame { remaining: input };
    let header = frame.lengths(2)?;
    if header[0] == 0 || header[0] > 4096 || header[1] == 0 {
        return None;
    }
    let entry = frame.field(header[1])?;
    let mut modules = Vec::with_capacity(header[0]);
    let mut edge_count = 0_usize;
    for _ in 0..header[0] {
        let lengths = frame.lengths(4)?;
        if lengths[0] == 0 || lengths[1] > 4 * 1024 * 1024 {
            return None;
        }
        let syntax = match lengths[2] {
            0 => Syntax::Ts,
            1 => Syntax::Tsx,
            _ => return None,
        };
        edge_count = edge_count.checked_add(lengths[3])?;
        if edge_count > 16384 {
            return None;
        }
        let id = frame.field(lengths[0])?;
        let source = frame.field(lengths[1])?;
        let mut resolutions = Vec::with_capacity(lengths[3]);
        for _ in 0..lengths[3] {
            let lengths = frame.lengths(3)?;
            if lengths.contains(&0) {
                return None;
            }
            resolutions.push(LoweringGraphResolution {
                specifier: frame.field(lengths[0])?,
                browser: frame.field(lengths[1])?,
                server: frame.field(lengths[2])?,
            });
        }
        modules.push(LoweringGraphInputModule {
            id,
            source,
            syntax,
            resolutions,
        });
    }
    frame.remaining.is_empty().then_some((modules, entry))
}

impl<'input> GraphFrame<'input> {
    fn lengths(&mut self, count: usize) -> Option<Vec<usize>> {
        let (line, remaining) = self.remaining.split_once('\n')?;
        if line.len() > 100 {
            return None;
        }
        let values = line
            .split(' ')
            .map(|part| {
                if part.is_empty() || !part.bytes().all(|byte| byte.is_ascii_digit()) {
                    return None;
                }
                part.parse().ok()
            })
            .collect::<Option<Vec<_>>>()?;
        if values.len() != count {
            return None;
        }
        self.remaining = remaining;
        Some(values)
    }

    fn field(&mut self, length: usize) -> Option<&'input str> {
        let field = self.remaining.get(..length)?;
        self.remaining = self.remaining.get(length..)?;
        Some(field)
    }
}

fn write_selector_lowering(
    source: &str,
    syntax: Syntax,
    filename: &str,
    framework: Framework,
) -> io::Result<ExitCode> {
    let Some(input) = source.strip_prefix("FORGE_START_SELECTOR_LOWER_INPUT 1\n") else {
        return Ok(fail(1, "invalid selector lowering frame"));
    };
    let mut frame = GraphFrame { remaining: input };
    if let Some(lengths) = frame.lengths(3) {
        let (Some(entry), Some(browser), Some(server)) = (
            frame.field(lengths[0]),
            frame.field(lengths[1]),
            frame.field(lengths[2]),
        ) else {
            return Ok(fail(1, "invalid selector lowering frame"));
        };
        if !frame.remaining.is_empty() {
            return Ok(fail(1, "invalid selector lowering frame"));
        }
        return write_many_result(lower_many_mapped_middleware_selector(
            entry, browser, server, syntax, filename, framework,
        ))
    }

    let mut frame = GraphFrame { remaining: input };
    let Some(lengths) = frame.lengths(2) else {
        return Ok(fail(1, "invalid selector lowering frame"));
    };
    let (Some(entry), Some(browser)) = (
        frame.field(lengths[0]),
        frame.field(lengths[1]),
    ) else {
        return Ok(fail(1, "invalid selector lowering frame"));
    };
    if !frame.remaining.is_empty() {
        return Ok(fail(1, "invalid selector lowering frame"));
    }
    write_many_result(lower_many_mapped_middleware_selector(
        entry, browser, browser, syntax, filename, framework,
    ))
}

fn write_selector(input: &str, syntax: Syntax, framework: Framework) -> io::Result<ExitCode> {
    let Some(input) = input.strip_prefix("FORGE_START_SELECTOR_INPUT 1\n") else {
        return Ok(fail(1, "invalid selector frame"));
    };
    let mut frame = GraphFrame { remaining: input };
    let Some(lengths) = frame.lengths(1) else {
        return Ok(fail(1, "invalid selector frame"));
    };
    let Some(source) = frame.field(lengths[0]) else {
        return Ok(fail(1, "invalid selector frame"));
    };
    if !frame.remaining.is_empty() {
        return Ok(fail(1, "invalid selector frame"));
    }
    let Some(plan) = analyze_imported_middleware_selector(source, syntax, framework) else {
        return Ok(fail(1, "unsupported imported middleware selector"));
    };
    let mut stdout = io::stdout().lock();
    writeln!(
        stdout,
        "FORGE_START_SELECTOR 1\n{} {} {} {}",
        plan.import_specifier().len(),
        plan.imported_name().len(),
        plan.local_binding().len(),
        plan.selector_spans().len()
    )?;
    for span in [
        plan.import_span(),
        plan.module_span(),
        plan.imported_span(),
        plan.import_specifier_span(),
        plan.binding_span(),
    ]
    .iter()
    .chain(plan.selector_spans())
    {
        writeln!(stdout, "{} {}", span.start, span.end)?;
    }
    stdout.write_all(plan.import_specifier().as_bytes())?;
    stdout.write_all(plan.imported_name().as_bytes())?;
    stdout.write_all(plan.local_binding().as_bytes())?;
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn write_graph(input: &str, framework: Framework) -> io::Result<ExitCode> {
    let Some(input) = input.strip_prefix("FORGE_START_GRAPH_INPUT 1\n") else {
        return Ok(fail(1, "invalid middleware graph frame"));
    };
    let Some((modules, entry, name)) = read_graph(input) else {
        return Ok(fail(1, "invalid middleware graph frame"));
    };
    let borrowed: Vec<_> = modules
        .iter()
        .map(|module| MiddlewareGraphModule {
            id: module.id,
            source: module.source,
            syntax: module.syntax,
            resolutions: &module.resolutions,
        })
        .collect();
    let projections = match plan_middleware_graph(&borrowed, entry, name, framework) {
        Ok(projections) => projections,
        Err(error) => return Ok(fail(1, &error.to_string())),
    };
    let mut stdout = io::stdout().lock();
    writeln!(stdout, "FORGE_START_GRAPH 1\n{}", projections.len())?;
    for module in projections {
        writeln!(
            stdout,
            "{} {} {}",
            module.id.len(),
            module.projection.code.len(),
            module.targets.len()
        )?;
        stdout.write_all(module.id.as_bytes())?;
        stdout.write_all(module.projection.code.as_bytes())?;
        for (dependency, target) in module.projection.dependencies.iter().zip(module.targets) {
            writeln!(
                stdout,
                "{} {} {}",
                dependency.specifier_span.start,
                dependency.specifier_span.end,
                target.len()
            )?;
            stdout.write_all(target.as_bytes())?;
        }
    }
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn read_graph(input: &str) -> Option<(Vec<GraphInputModule<'_>>, &str, &str)> {
    let mut frame = GraphFrame { remaining: input };
    let header = frame.lengths(3)?;
    if header[0] == 0 || header[0] > 4096 || header[1] == 0 || header[2] == 0 {
        return None;
    }
    let entry = frame.field(header[1])?;
    let name = frame.field(header[2])?;
    let mut modules = Vec::with_capacity(header[0]);
    let mut edge_count = 0_usize;
    for _ in 0..header[0] {
        let lengths = frame.lengths(4)?;
        if lengths[0] == 0 || lengths[1] > 4 * 1024 * 1024 {
            return None;
        }
        let syntax = match lengths[2] {
            0 => Syntax::Ts,
            1 => Syntax::Tsx,
            _ => return None,
        };
        edge_count = edge_count.checked_add(lengths[3])?;
        if edge_count > 16384 {
            return None;
        }
        let id = frame.field(lengths[0])?;
        let source = frame.field(lengths[1])?;
        let mut resolutions = Vec::with_capacity(lengths[3]);
        for _ in 0..lengths[3] {
            let lengths = frame.lengths(2)?;
            if lengths[0] == 0 || lengths[1] == 0 {
                return None;
            }
            resolutions.push(MiddlewareGraphResolution {
                specifier: frame.field(lengths[0])?,
                target: frame.field(lengths[1])?,
            });
        }
        modules.push(GraphInputModule {
            id,
            source,
            syntax,
            resolutions,
        });
    }
    frame.remaining.is_empty().then_some((modules, entry, name))
}

fn write_analysis(source: &str, syntax: Syntax, framework: Framework) -> io::Result<ExitCode> {
    let analysis = analyze_server_functions_for_framework(source, syntax, framework);
    let mut stdout = io::stdout().lock();
    stdout.write_all(ABI_HEADER)?;
    let status = match analysis {
        Ok(analysis) => {
            writeln!(stdout, "OK {}", analysis.calls.len())?;
            for call in analysis.calls {
                writeln!(
                    stdout,
                    "{} {} {} {} {} {} {}\n{}",
                    call.import_span.start,
                    call.import_span.end,
                    call.callee_span.start,
                    call.callee_span.end,
                    call.call_span.start,
                    call.call_span.end,
                    call.local_name.len(),
                    call.local_name,
                )?;
            }
            ExitCode::SUCCESS
        }
        Err(error) => {
            writeln!(stdout, "ERR {}", error.diagnostics.len())?;
            for diagnostic in error.diagnostics {
                writeln!(
                    stdout,
                    "{} {}\n{}",
                    diagnostic.spans.len(),
                    diagnostic.message.len(),
                    diagnostic.message,
                )?;
                for span in diagnostic.spans {
                    writeln!(stdout, "{} {}", span.start, span.end)?;
                }
            }
            ExitCode::from(1)
        }
    };
    stdout.flush()?;
    Ok(status)
}

fn write_environment(
    source: &str,
    syntax: Syntax,
    framework: Framework,
    target: EnvironmentTarget,
) -> io::Result<ExitCode> {
    let code = match transform_environment_functions(source, syntax, framework, target) {
        Ok(code) => code,
        Err(error) => {
            return Ok(fail(
                1,
                &format!("could not project environment functions: {error}"),
            ));
        }
    };
    let mut stdout = io::stdout().lock();
    writeln!(stdout, "FORGE_START_ENV 1\n{}", code.len())?;
    stdout.write_all(code.as_bytes())?;
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn write_route(source: &str, syntax: Syntax, framework: Framework) -> io::Result<ExitCode> {
    let Ok((browser, guard)) = lower_route_handler_for_framework(source, syntax, framework) else {
        return Ok(fail(1, "unsupported file route handler module"));
    };
    let mut stdout = io::stdout().lock();
    writeln!(
        stdout,
        "FORGE_START_ROUTE 1\n{} {}",
        browser.len(),
        guard.len()
    )?;
    stdout.write_all(browser.as_bytes())?;
    stdout.write_all(guard.as_bytes())?;
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn write_lowering(
    source: &str,
    syntax: Syntax,
    id: String,
    filename: &str,
    framework: Framework,
) -> io::Result<ExitCode> {
    let result = lower_ssr_caller_for_framework(source, syntax, &id, framework).and_then(|ssr| {
        let provider =
            lower_server_provider_for_framework(source, syntax, &id, filename, framework)?;
        let browser = lower_browser_caller_for_framework(source, syntax, id, framework)?;
        Ok((browser, ssr, provider))
    });
    let (browser, ssr, provider) = match result {
        Ok(result) => result,
        Err(error) => return Ok(lowering_failure(&error)),
    };
    let mut stdout = io::stdout().lock();
    writeln!(
        stdout,
        "FORGE_START_LOWER 1\n{} {} {} {}",
        browser.len(),
        ssr.len(),
        provider.export_name.len(),
        provider.code.len()
    )?;
    for field in [browser, ssr, provider.export_name, provider.code] {
        stdout.write_all(field.as_bytes())?;
    }
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn write_many_lowering(
    source: &str,
    syntax: Syntax,
    filename: &str,
    framework: Framework,
) -> io::Result<ExitCode> {
    write_many_result(lower_many_server_functions_for_file_for_framework(
        source, syntax, filename, framework,
    ))
}

fn write_many_result(
    result: Result<
        forge_start_compiler::ServerFunctionModule,
        forge_start_compiler::ServerFunctionLoweringError,
    >,
) -> io::Result<ExitCode> {
    let result = match result {
        Ok(result) => result,
        Err(error) => return Ok(lowering_failure(&error)),
    };
    let mut stdout = io::stdout().lock();
    writeln!(
        stdout,
        "FORGE_START_LOWER_MANY 1\n{} {} {}",
        result.browser.len(),
        result.ssr.len(),
        result.providers.len()
    )?;
    stdout.write_all(result.browser.as_bytes())?;
    stdout.write_all(result.ssr.as_bytes())?;
    for entry in result.providers {
        writeln!(
            stdout,
            "{} {} {} {}",
            entry.binding.len(),
            entry.id.len(),
            entry.provider.export_name.len(),
            entry.provider.code.len()
        )?;
        for field in [
            entry.binding,
            entry.id,
            entry.provider.export_name,
            entry.provider.code,
        ] {
            stdout.write_all(field.as_bytes())?;
        }
    }
    stdout.flush()?;
    Ok(ExitCode::SUCCESS)
}

fn lowering_failure(error: &forge_start_compiler::ServerFunctionLoweringError) -> ExitCode {
    let code = match error {
        forge_start_compiler::ServerFunctionLoweringError::UnstableMiddlewarePredicate => 5,
        forge_start_compiler::ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport => {
            6
        }
        _ => 1,
    };
    fail(code, &error.to_string())
}

fn fail(code: u8, message: &str) -> ExitCode {
    let _ = writeln!(io::stderr().lock(), "{message}");
    ExitCode::from(code)
}
