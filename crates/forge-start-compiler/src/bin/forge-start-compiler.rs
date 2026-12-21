use std::{
    env,
    ffi::OsStr,
    io::{self, Read, Write},
    process::ExitCode,
};

use forge_start_compiler::{
    Syntax, analyze_server_functions, lower_browser_caller, lower_many_server_functions_for_file,
    lower_route_handler, lower_server_provider, lower_ssr_caller,
};

const ABI_HEADER: &[u8] = b"FORGE_START_COMPILER 1\n";
const MAX_SOURCE_BYTES: u64 = 4 * 1024 * 1024;

fn main() -> ExitCode {
    run().unwrap_or_else(|_| fail(4, "could not write stdout"))
}

fn run() -> io::Result<ExitCode> {
    let mut args = env::args_os().skip(1);
    let first = args.next();
    let first = first.as_deref().and_then(OsStr::to_str);
    let second = args.next();
    let lower = first == Some("lower-v1");
    let lower_many = first == Some("lower-many-v1");
    let route = first == Some("route-v1");
    let syntax = match (first, second.as_deref().and_then(OsStr::to_str)) {
        (Some("--abi"), None) => {
            let mut stdout = io::stdout().lock();
            stdout.write_all(ABI_HEADER)?;
            stdout.flush()?;
            return Ok(ExitCode::SUCCESS);
        }
        (Some("ts"), None) | (Some("lower-v1" | "lower-many-v1" | "route-v1"), Some("ts")) => {
            Syntax::Ts
        }
        (Some("tsx"), None) | (Some("lower-v1" | "lower-many-v1" | "route-v1"), Some("tsx")) => {
            Syntax::Tsx
        }
        _ => {
            return Ok(fail(
                2,
                "usage: forge-start-compiler <ts|tsx> | --abi | lower-v1 <ts|tsx> <id> <filename> | lower-many-v1 <ts|tsx> <filename> | route-v1 <ts|tsx>",
            ));
        }
    };
    let lowering = if lower {
        let (Some(id), Some(filename), None) = (args.next(), args.next(), args.next()) else {
            return Ok(fail(2, "lower-v1 requires an ID and filename"));
        };
        let (Ok(id), Ok(filename)) = (id.into_string(), filename.into_string()) else {
            return Ok(fail(2, "lower-v1 arguments must be UTF-8"));
        };
        Some((id, filename))
    } else if lower_many {
        None
    } else {
        if args.next().is_some() {
            return Ok(fail(2, "unexpected argument"));
        }
        None
    };
    let many_arguments = if lower_many {
        let (Some(filename), None) = (args.next(), args.next()) else {
            return Ok(fail(2, "lower-many-v1 requires a filename"));
        };
        let Ok(filename) = filename.into_string() else {
            return Ok(fail(2, "lower-many-v1 filename must be UTF-8"));
        };
        Some(filename)
    } else {
        None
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

    if route {
        return write_route(source, syntax);
    }
    if let Some((id, filename)) = lowering {
        return write_lowering(source, syntax, id, &filename);
    }
    if let Some(filename) = many_arguments {
        return write_many_lowering(source, syntax, &filename);
    }
    write_analysis(source, syntax)
}

fn write_analysis(source: &str, syntax: Syntax) -> io::Result<ExitCode> {
    let analysis = analyze_server_functions(source, syntax);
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

fn write_route(source: &str, syntax: Syntax) -> io::Result<ExitCode> {
    let Ok((browser, guard)) = lower_route_handler(source, syntax) else {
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
) -> io::Result<ExitCode> {
    let result = lower_ssr_caller(source, syntax, &id).and_then(|ssr| {
        let provider = lower_server_provider(source, syntax, &id, filename)?;
        let browser = lower_browser_caller(source, syntax, id)?;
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

fn write_many_lowering(source: &str, syntax: Syntax, filename: &str) -> io::Result<ExitCode> {
    let Ok(result) = lower_many_server_functions_for_file(source, syntax, filename) else {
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
