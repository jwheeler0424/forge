use std::{
    env,
    ffi::OsStr,
    io::{self, Read, Write},
    process::ExitCode,
};

use forge_start_compiler::{
    EnvironmentTarget, Framework, Syntax, analyze_server_functions_for_framework,
    lower_browser_caller_for_framework, lower_many_server_functions_for_file_for_framework,
    lower_route_handler_for_framework, lower_server_provider_for_framework,
    lower_ssr_caller_for_framework, transform_environment_functions,
};

const ABI_HEADER: &[u8] = b"FORGE_START_COMPILER 1\n";
const MAX_SOURCE_BYTES: u64 = 4 * 1024 * 1024;
const USAGE: &str = "usage: forge-start-compiler --abi | (<ts|tsx> | lower-v1 <ts|tsx> <id> <filename> | lower-many-v1 <ts|tsx> <filename> | route-v1 <ts|tsx> | env-v1 <ts|tsx> <browser|server>) [--framework react|vue|solid]";

fn main() -> ExitCode {
    run().unwrap_or_else(|_| fail(4, "could not write stdout"))
}

fn run() -> io::Result<ExitCode> {
    let mut args = env::args_os().skip(1);
    let first = args.next();
    let first = first.as_deref().and_then(OsStr::to_str);
    if first == Some("--abi") {
        if args.next().is_some() {
            return Ok(fail(2, USAGE));
        }
        let mut stdout = io::stdout().lock();
        stdout.write_all(ABI_HEADER)?;
        stdout.flush()?;
        return Ok(ExitCode::SUCCESS);
    }
    let syntax_arg;
    let syntax = match first {
        Some("lower-v1" | "lower-many-v1" | "route-v1" | "env-v1") => {
            syntax_arg = args.next();
            syntax_arg.as_deref().and_then(OsStr::to_str)
        }
        _ => first,
    };
    let syntax = match syntax {
        Some("ts") => Syntax::Ts,
        Some("tsx") => Syntax::Tsx,
        _ => return Ok(fail(2, USAGE)),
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
    let many_arguments = if first == Some("lower-many-v1") {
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
    let framework = match (args.next(), args.next(), args.next()) {
        (None, None, None) => Framework::React,
        (Some(flag), Some(value), None) if flag == "--framework" => match value.to_str() {
            Some("react") => Framework::React,
            Some("vue") => Framework::Vue,
            Some("solid") => Framework::Solid,
            _ => return Ok(fail(2, USAGE)),
        },
        _ => return Ok(fail(2, USAGE)),
    };

    let mut input = Vec::new();
    if io::stdin()
        .lock()
        .take(MAX_SOURCE_BYTES + 1)
        .read_to_end(&mut input)
        .is_err()
    {
        return Ok(fail(4, "could not read stdin"));
    }
    if input.len() as u64 > MAX_SOURCE_BYTES {
        let _ = writeln!(
            io::stderr().lock(),
            "stdin exceeds {MAX_SOURCE_BYTES} bytes"
        );
        return Ok(ExitCode::from(3));
    }
    let Ok(source) = std::str::from_utf8(&input) else {
        return Ok(fail(3, "stdin is not valid UTF-8"));
    };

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
    write_analysis(source, syntax, framework)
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
    let Ok((browser, ssr, provider)) = result else {
        return Ok(fail(1, "unsupported isolated server function module"));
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
    let Ok(result) =
        lower_many_server_functions_for_file_for_framework(source, syntax, filename, framework)
    else {
        return Ok(fail(1, "unsupported isolated server function module"));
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

fn fail(code: u8, message: &str) -> ExitCode {
    let _ = writeln!(io::stderr().lock(), "{message}");
    ExitCode::from(code)
}
