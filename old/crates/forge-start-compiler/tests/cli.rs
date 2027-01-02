use std::{
    fmt::Write as _,
    io::Write as _,
    process::{Command, Output, Stdio},
};

use forge_start_compiler::{
    Syntax, analyze_server_functions, lower_browser_caller, lower_many_server_functions,
    lower_route_handler, lower_server_provider, lower_ssr_caller,
};

const MAX_SOURCE_BYTES: usize = 4 * 1024 * 1024;

fn command(args: &[&str]) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_forge-start-compiler"));
    command.args(args);
    command
}

fn run(args: &[&str], source: &[u8]) -> Output {
    let mut child = command(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(source).unwrap();
    child.wait_with_output().unwrap()
}

fn selector_frame(source: &str) -> String {
    format!("FORGE_START_SELECTOR_INPUT 1\n{}\n{source}", source.len())
}

fn selector_lower_frame(entry: &str, browser: &str) -> String {
    selector_lower_frame_with_server(entry, browser, browser)
}

fn selector_lower_frame_with_server(entry: &str, browser: &str, server: &str) -> String {
    format!(
        "FORGE_START_SELECTOR_LOWER_INPUT 1\n{} {} {}\n{entry}{browser}{server}",
        entry.len(),
        browser.len(),
        server.len()
    )
}

const SELECTOR_SOURCE: &str = "// café\nimport { createMiddleware, createServerFn } from '@tanstack/react-start';\nimport { enabled as choice } from './sélector';\nconst client = createMiddleware({ type: 'function' }).client(({ next }) => next());\nconst group = createMiddleware({ type: 'function' }).middleware(choice ? [client] : []);\nexport const first = createServerFn().middleware([group]).handler(() => 'private-first');\nexport const second = createServerFn().middleware([group]).handler(() => 'private-second');";

#[test]
fn dev_mapped_selector_reports_runtime_import_before_isolation() {
    let source = r#"import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()).server(({ next }) => next({ context: { value: "private-selector-before:" } })); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => (context.value ?? "") + "private-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => (context.value ?? "") + "private-second");"#;
    let proof = run(&["selector-v1", "ts"], selector_frame(source).as_bytes());
    assert_eq!(
        proof.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&proof.stderr)
    );
    assert!(proof.stdout.starts_with(b"FORGE_START_SELECTOR 1\n"));
    let mapped = run(
        &[
            "lower-selector-v1",
            "ts",
            "src/actions.ts",
            "--framework",
            "react",
        ],
        selector_lower_frame(source, "export const choose = true;").as_bytes(),
    );
    assert_eq!(
        mapped.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&mapped.stderr)
    );
    assert!(mapped.stdout.starts_with(b"FORGE_START_LOWER_MANY 1\n"));
    assert_eq!(
        forge_start_compiler::lower_many_server_functions_for_file(
            source,
            Syntax::Ts,
            "src/actions.ts"
        ),
        Err(
            forge_start_compiler::ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport
        ),
    );
    let ordinary = run(
        &["lower-many-v1", "ts", "src/actions.ts"],
        source.as_bytes(),
    );
    assert_eq!(
        ordinary.status.code(),
        Some(6),
        "{}",
        String::from_utf8_lossy(&ordinary.stderr)
    );
    assert_eq!(ordinary.stdout, b"");
    assert_eq!(
        lower_many_server_functions(
            source,
            Syntax::Ts,
            &[("first", "first_id"), ("other", "second_id")],
            "src/actions.ts",
        ),
        Err(forge_start_compiler::ServerFunctionLoweringError::UnsupportedModule),
    );
    for unsupported in [
        source.replace("const client =", "sideEffect(); const client ="),
        source.replace("choose ? [client]", "choose.value ? [client]"),
    ] {
        let output = run(
            &["lower-many-v1", "ts", "src/actions.ts"],
            unsupported.as_bytes(),
        );
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, b"");
    }
}

#[test]
fn aliased_create_require_shared_dynamic_lowering_exits_six() {
    let source = r#"import { createRequire as load } from "node:module"; import { createServerFn, createMiddleware } from "@tanstack/react-start"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()); const group = createMiddleware({ type: "function" }).middleware(globalThis.flip ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => load(import.meta.url)("./actions.ts").first); export const second = createServerFn().middleware([group]).handler(() => 2);"#;
    let output = run(
        &["lower-many-v1", "ts", "src/actions.ts"],
        source.as_bytes(),
    );
    assert_eq!(
        output.status.code(),
        Some(6),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(output.stdout, b"");
    assert!(
        String::from_utf8_lossy(&output.stderr)
            .contains("shared dynamic middleware cannot use runtime imports")
    );
}

#[test]
fn lower_selector_v1_uses_validated_utf8_frame_and_mapped_value() {
    for (framework, start, value) in [
        ("react", "react", "true"),
        ("vue", "vue", "false"),
        ("solid", "solid", "true"),
    ] {
        let entry =
            SELECTOR_SOURCE.replace("@tanstack/react-start", &format!("@tanstack/{start}-start"));
        let browser = format!("// café\nexport const enabled = {value};");
        let output = run(
            &[
                "lower-selector-v1",
                "tsx",
                "src/actions.ts",
                "--framework",
                framework,
            ],
            selector_lower_frame(&entry, &browser).as_bytes(),
        );
        assert_eq!(
            output.status.code(),
            Some(0),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        let selected = match framework {
            "react" => forge_start_compiler::Framework::React,
            "vue" => forge_start_compiler::Framework::Vue,
            _ => forge_start_compiler::Framework::Solid,
        };
        let lowered = forge_start_compiler::lower_many_mapped_middleware_selector(
            &entry,
            &browser,
            &browser,
            Syntax::Tsx,
            "src/actions.ts",
            selected,
        )
        .unwrap();
        let mut expected = format!(
            "FORGE_START_LOWER_MANY 1\n{} {} {}\n{}{}",
            lowered.browser.len(),
            lowered.ssr.len(),
            lowered.providers.len(),
            lowered.browser,
            lowered.ssr
        );
        for provider in lowered.providers {
            write!(
                expected,
                "{} {} {} {}\n{}{}{}{}",
                provider.binding.len(),
                provider.id.len(),
                provider.provider.export_name.len(),
                provider.provider.code.len(),
                provider.binding,
                provider.id,
                provider.provider.export_name,
                provider.provider.code
            )
            .unwrap();
        }
        assert_eq!(output.stdout, expected.as_bytes());
    }
}

#[test]
fn lower_selector_v1_rejects_bad_frames_and_browser_modules() {
    for frame in [
        "FORGE_START_SELECTOR_LOWER_INPUT 2\n0 0\n".to_owned(),
        "FORGE_START_SELECTOR_LOWER_INPUT 1\n1 0\né".to_owned(),
        "FORGE_START_SELECTOR_LOWER_INPUT 1\n0 0\nx".to_owned(),
        "FORGE_START_SELECTOR_LOWER_INPUT 1\n999999999999999999999999 0\n".to_owned(),
        "FORGE_START_SELECTOR_LOWER_INPUT 1\n0 1\né".to_owned(),
        "FORGE_START_SELECTOR_LOWER_INPUT 1\n 0 0\n".to_owned(),
        selector_lower_frame(SELECTOR_SOURCE, "export const different = true;"),
        selector_lower_frame(
            SELECTOR_SOURCE,
            "export const enabled = true; console.log('secret');",
        ),
    ] {
        let output = run(
            &[
                "lower-selector-v1",
                "ts",
                "src/actions.ts",
                "--framework",
                "react",
            ],
            frame.as_bytes(),
        );
        assert!(!output.status.success());
        assert_eq!(output.stdout, b"");
    }
    let oversized = vec![b'x'; MAX_SOURCE_BYTES + 1];
    for input in [oversized.as_slice(), &[0xff][..]] {
        let output = run(
            &[
                "lower-selector-v1",
                "ts",
                "src/actions.ts",
                "--framework",
                "react",
            ],
            input,
        );
        assert_eq!(output.status.code(), Some(3));
        assert_eq!(output.stdout, b"");
    }
    for args in [
        vec!["lower-selector-v1", "ts", "src/actions.ts"],
        vec![
            "lower-selector-v1",
            "ts",
            "src/actions.ts",
            "--framework",
            "unknown",
        ],
        vec![
            "lower-selector-v1",
            "ts",
            "src/actions.ts",
            "--framework",
            "react",
            "extra",
        ],
    ] {
        let output = run(
            &args,
            selector_lower_frame(SELECTOR_SOURCE, "export const enabled = true;").as_bytes(),
        );
        assert_eq!(output.status.code(), Some(2));
        assert_eq!(output.stdout, b"");
    }
}

#[test]
fn lower_selector_v1_accepts_the_maximum_framed_input() {
    let base = "export const enabled = true;";
    let mut low = base.len();
    let mut high = MAX_SOURCE_BYTES;
    let mut browser = base.to_owned();
    while low <= high {
        let mid = low + (high - low) / 2;
        browser = base.to_owned();
        browser.push_str(&" ".repeat(mid - base.len()));
        let frame_len = selector_lower_frame_with_server(SELECTOR_SOURCE, &browser, &browser).len();
        match frame_len.cmp(&MAX_SOURCE_BYTES) {
            std::cmp::Ordering::Less => low = mid + 1,
            std::cmp::Ordering::Greater => high = mid - 1,
            std::cmp::Ordering::Equal => break,
        }
    }
    for _ in 0..8 {
        let frame = selector_lower_frame_with_server(SELECTOR_SOURCE, &browser, &browser);
        if frame.len() == MAX_SOURCE_BYTES {
            break;
        }
        if frame.len() < MAX_SOURCE_BYTES {
            browser.push_str(&" ".repeat((MAX_SOURCE_BYTES - frame.len()).min(1024)));
        } else {
            let excess = frame.len() - MAX_SOURCE_BYTES;
            browser.truncate(browser.len().saturating_sub(excess));
        }
    }
    let frame = selector_lower_frame_with_server(SELECTOR_SOURCE, &browser, &browser);
    assert!(frame.len() <= MAX_SOURCE_BYTES);
    let output = run(
        &[
            "lower-selector-v1",
            "ts",
            "src/actions.ts",
            "--framework",
            "react",
        ],
        frame.as_bytes(),
    );
    assert_eq!(
        output.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(output.stdout.starts_with(b"FORGE_START_LOWER_MANY 1\n"));
}

#[test]
fn selector_v1_returns_versioned_owned_proof_with_byte_spans() {
    let output = run(
        &["selector-v1", "ts"],
        selector_frame(SELECTOR_SOURCE).as_bytes(),
    );
    assert_eq!(
        output.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let span = |text: &str| {
        let start = SELECTOR_SOURCE.find(text).unwrap();
        format!("{start} {}\n", start + text.len())
    };
    let expected = format!(
        "FORGE_START_SELECTOR 1\n{} {} {} 1\n{}{}{}{}{}{}{}{}{}",
        "./sélector".len(),
        "enabled".len(),
        "choice".len(),
        span("import { enabled as choice } from './sélector';"),
        span("'./sélector'"),
        span("enabled"),
        span("enabled as choice"),
        span("choice"),
        {
            let start = SELECTOR_SOURCE.find("middleware(choice ?").unwrap() + "middleware(".len();
            format!("{start} {}\n", start + "choice".len())
        },
        "./sélector",
        "enabled",
        "choice"
    );
    assert_eq!(output.stdout, expected.as_bytes());
    assert!(!String::from_utf8_lossy(&output.stdout).contains("private-"));
}

#[test]
fn selector_v1_rejects_unsafe_sources_without_private_diagnostics() {
    for source in [
        SELECTOR_SOURCE.replace("choice ?", "choice.value ?"),
        SELECTOR_SOURCE.replace("const client =", "choice = false; const client ="),
        SELECTOR_SOURCE.replace("const client =", "eval('private-secret'); const client ="),
        format!("{SELECTOR_SOURCE}\nconst broken = 'private-secret"),
    ] {
        let output = run(&["selector-v1", "ts"], selector_frame(&source).as_bytes());
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, b"");
        assert_eq!(output.stderr, b"unsupported imported middleware selector\n");
    }
}

#[test]
fn selector_v1_supports_frameworks_and_repeated_selectors() {
    let source = SELECTOR_SOURCE
        .replace("@tanstack/react-start", "@tanstack/vue-start")
        .replace(
            "choice ? [client] : []",
            "choice ? [choice ? client : client] : []",
        );
    let frame = selector_frame(&source);
    let output = run(
        &["selector-v1", "tsx", "--framework", "vue"],
        frame.as_bytes(),
    );
    assert_eq!(output.status.code(), Some(0));
    assert!(
        String::from_utf8(output.stdout)
            .unwrap()
            .starts_with("FORGE_START_SELECTOR 1\n11 7 6 2\n")
    );
    let output = run(&["selector-v1", "tsx"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(1));
    assert_eq!(output.stdout, b"");
    let output = run(&["selector-v1", "ts", "extra"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(2));
    assert_eq!(output.stdout, b"");
}

#[test]
fn selector_v1_rejects_invalid_frames_and_oversized_input() {
    for frame in [
        "FORGE_START_SELECTOR_INPUT 2\n0\n".to_owned(),
        "FORGE_START_SELECTOR_INPUT 1\n2\néx".to_owned(),
        "FORGE_START_SELECTOR_INPUT 1\n1\né".to_owned(),
        "FORGE_START_SELECTOR_INPUT 1\n999999999999999999999999999\n".to_owned(),
        "FORGE_START_SELECTOR_INPUT 1\n 0\n".to_owned(),
        "FORGE_START_SELECTOR_INPUT 1\n0 0\n".to_owned(),
        format!("FORGE_START_SELECTOR_INPUT 1\n{}\n", "0".repeat(101)),
    ] {
        let output = run(&["selector-v1", "ts"], frame.as_bytes());
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, b"");
    }
    let output = run(&["selector-v1", "ts"], &vec![b'x'; MAX_SOURCE_BYTES + 1]);
    assert_eq!(output.status.code(), Some(3));
    assert_eq!(output.stdout, b"");
    let output = run(&["selector-v1", "ts"], b"\xff");
    assert_eq!(output.status.code(), Some(3));
    assert_eq!(output.stdout, b"");
}

#[test]
fn selector_v1_accepts_the_maximum_framed_input() {
    let source_len = MAX_SOURCE_BYTES - "FORGE_START_SELECTOR_INPUT 1\n".len() - 8;
    let mut source = SELECTOR_SOURCE.to_owned();
    source.push_str(&" ".repeat(source_len - source.len()));
    let frame = selector_frame(&source);
    assert_eq!(frame.len(), MAX_SOURCE_BYTES);
    let output = run(&["selector-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(0));
    assert!(output.stdout.starts_with(b"FORGE_START_SELECTOR 1\n"));
}

#[test]
fn lower_many_imported_middleware_uses_many_frame() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as external } from './layers';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, external] : [client]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let output = run(
        &[
            "lower-many-imported-v1",
            "ts",
            "src/actions.ts",
            "forge-start:middleware:guard",
        ],
        source.as_bytes(),
    );
    assert_eq!(
        output.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        forge_start_compiler::Framework::React,
    )
    .unwrap();
    let mut expected = format!(
        "FORGE_START_LOWER_MANY 1\n{} {} {}\n{}{}",
        lowered.browser.len(),
        lowered.ssr.len(),
        lowered.providers.len(),
        lowered.browser,
        lowered.ssr
    );
    for provider in lowered.providers {
        write!(
            expected,
            "{} {} {} {}\n{}{}{}{}",
            provider.binding.len(),
            provider.id.len(),
            provider.provider.export_name.len(),
            provider.provider.code.len(),
            provider.binding,
            provider.id,
            provider.provider.export_name,
            provider.provider.code
        )
        .unwrap();
    }
    assert_eq!(output.stdout, expected.as_bytes());
    for args in [
        vec!["lower-many-imported-v1", "ts", "src/actions.ts"],
        vec![
            "lower-many-imported-v1",
            "ts",
            "src/actions.ts",
            "projection",
            "extra",
        ],
    ] {
        let output = run(&args, source.as_bytes());
        assert_eq!(output.status.code(), Some(2));
        assert_eq!(output.stdout, b"");
    }
    let invalid = source.replace("[client, external]", "[external, external]");
    let output = run(
        &[
            "lower-many-imported-v1",
            "ts",
            "src/actions.ts",
            "projection",
        ],
        invalid.as_bytes(),
    );
    assert!(!output.status.success());
    assert_eq!(output.stdout, b"");
}

#[test]
fn lowering_graph_unrelated_import_does_not_report_shared_dynamic_middleware() {
    let entry = "src/action.ts";
    let source = "import './unrelated'; import { createServerFn } from '@tanstack/react-start'; export const action = createServerFn().handler(notInline);";
    let dependency = "export const value = 1;";
    let id = "src/unrelated.ts";
    let specifier = "./unrelated";
    let frame = format!(
        "FORGE_START_LOWER_GRAPH_INPUT 1\n2 {}\n{entry}{} {} 0 1\n{entry}{source}{} {} {}\n{specifier}{id}{id}{} {} 0 0\n{id}{dependency}",
        entry.len(),
        entry.len(),
        source.len(),
        specifier.len(),
        id.len(),
        id.len(),
        id.len(),
        dependency.len()
    );
    let output = run(&["lower-graph-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(1));
    assert_eq!(output.stdout, b"");
    let diagnostic = String::from_utf8_lossy(&output.stderr);
    assert!(diagnostic.contains("Unsupported isolated server function module"));
    assert!(!diagnostic.contains("shared dynamic"), "{diagnostic}");
}

#[test]
fn lowering_graph_invalid_binding_fails_without_output() {
    let entry = "src/action.ts";
    let source = "const first = 1; const second = 2; export { first as value, second as value };";
    let frame = format!(
        "FORGE_START_LOWER_GRAPH_INPUT 1\n1 {}\n{entry}{} {} 0 0\n{entry}{source}",
        entry.len(),
        entry.len(),
        source.len()
    );
    let output = run(&["lower-graph-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(1));
    assert_eq!(output.stdout, b"");
    assert!(String::from_utf8_lossy(&output.stderr).contains("duplicate export"));
}

#[test]
fn lowering_graph_invalid_default_identifier_fails_without_output() {
    let entry = "src/action.ts";
    let source = "interface Value {} export default Value;";
    let frame = format!(
        "FORGE_START_LOWER_GRAPH_INPUT 1\n1 {}\n{entry}{} {} 0 0\n{entry}{source}",
        entry.len(),
        entry.len(),
        source.len()
    );
    let output = run(&["lower-graph-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(1));
    assert_eq!(output.stdout, b"");
    assert!(String::from_utf8_lossy(&output.stderr).contains("invalid lowering graph"));
}

#[test]
fn lowering_graph_help_describes_experimental_validation_and_entry_lowering() {
    let output = run(&["--help"], b"");
    assert_eq!(output.status.code(), Some(0));
    let help = String::from_utf8(output.stdout).unwrap();
    assert!(help.contains("lower-graph-v1"), "{help}");
    assert!(help.contains("experimental graph validation"), "{help}");
    assert!(help.contains("ordinary entry lowering"), "{help}");
    assert!(help.contains("not graph-aware middleware"), "{help}");
}

#[test]
fn lowering_graph_reports_unsupported_imports_with_entry() {
    let entry = "src/action.ts";
    let action = "import { createMiddleware, createServerFn } from '@tanstack/react-start'; import { choose } from './selector'; const client = createMiddleware({ type: 'function' }).client(({ next }) => next()); const group = createMiddleware({ type: 'function' }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => 'private-first'); export const second = createServerFn().middleware([group]).handler(() => 'private-second');";
    let browser = "export const choose = globalThis.browserChoice;";
    let server = "export const choose = globalThis.serverChoice; const secret = 'server-private';";
    let mut frame = format!(
        "FORGE_START_LOWER_GRAPH_INPUT 1\n3 {}\n{entry}",
        entry.len()
    );
    for (id, source, edges) in [
        (entry, action, 1),
        ("src/selector.client.ts", browser, 0),
        ("src/selector.server.ts", server, 0),
    ] {
        write!(
            frame,
            "{} {} 0 {edges}\n{id}{source}",
            id.len(),
            source.len()
        )
        .unwrap();
        if edges == 1 {
            let (specifier, browser_id, server_id) = (
                "./selector",
                "src/selector.client.ts",
                "src/selector.server.ts",
            );
            write!(
                frame,
                "{} {} {}\n{specifier}{browser_id}{server_id}",
                specifier.len(),
                browser_id.len(),
                server_id.len()
            )
            .unwrap();
        }
    }
    let output = run(&["lower-graph-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(6));
    assert_eq!(output.stdout, b"");
    let diagnostic = String::from_utf8_lossy(&output.stderr);
    assert!(diagnostic.contains(entry));
    assert!(diagnostic.contains("shared dynamic middleware cannot use runtime imports"));
    assert!(diagnostic.contains("experimental graph validation succeeded"));
    assert!(diagnostic.contains("ordinary entry lowering failed"));
    assert!(diagnostic.contains("target assignments are not used for emission"));
    assert!(diagnostic.contains("not graph-aware middleware support"));
    assert!(!diagnostic.contains("shared dynamic imported middleware"));
}

#[test]
fn shared_dynamic_lowering_graph_remains_fail_closed() {
    let action = "import { createMiddleware, createServerFn } from '@tanstack/react-start'; import { choose } from './selector'; const client = createMiddleware({ type: 'function' }).client(({ next }) => next()); const group = createMiddleware({ type: 'function' }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => 'private-first'); export const second = createServerFn().middleware([group]).handler(() => 'private-second');";
    let browser = "export const choose = globalThis.browserChoice;";
    let server = "export const choose = globalThis.serverChoice; const secret = 'server-private';";
    let mut frame = String::from("FORGE_START_LOWER_GRAPH_INPUT 1\n3 13\nsrc/action.ts");
    for (id, source, edges) in [
        ("src/action.ts", action, 1),
        ("src/selector.client.ts", browser, 0),
        ("src/selector.server.ts", server, 0),
    ] {
        write!(
            frame,
            "{} {} 0 {edges}\n{id}{source}",
            id.len(),
            source.len()
        )
        .unwrap();
        if edges != 0 {
            let (specifier, browser_id, server_id) = (
                "./selector",
                "src/selector.client.ts",
                "src/selector.server.ts",
            );
            write!(
                frame,
                "{} {} {}\n{specifier}{browser_id}{server_id}",
                specifier.len(),
                browser_id.len(),
                server_id.len()
            )
            .unwrap();
        }
    }
    let output = run(&["lower-graph-v1", "ts"], frame.as_bytes());
    assert_eq!(
        output.status.code(),
        Some(6),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(output.stdout, b"");
    assert!(
        String::from_utf8_lossy(&output.stderr)
            .contains("shared dynamic middleware cannot use runtime imports")
    );
    for invalid in [
        frame.replacen("INPUT 1", "INPUT 2", 1),
        frame.replacen("src/selector.client.ts", "src/selector.absent.ts", 1),
        format!("{frame}trailing"),
    ] {
        let output = run(&["lower-graph-v1", "ts"], invalid.as_bytes());
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, b"");
    }
}

#[test]
fn lowering_graph_frame_matches_existing_lowering_for_an_isolated_action() {
    let entry = "src/caf\u{e9}.ts";
    let source = "import { createServerFn } from '@tanstack/react-start'; export const action = createServerFn().handler(() => 'private');";
    let frame = format!(
        "FORGE_START_LOWER_GRAPH_INPUT 1\n1 {}\n{entry}{} {} 0 0\n{entry}{source}",
        entry.len(),
        entry.len(),
        source.len()
    );
    let graph = run(&["lower-graph-v1", "ts"], frame.as_bytes());
    let existing = run(&["lower-many-v1", "ts", entry], source.as_bytes());
    assert_eq!(
        graph.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&graph.stderr)
    );
    assert_eq!(graph.stdout, existing.stdout);
    let output = String::from_utf8(graph.stdout).unwrap();
    let (_, remaining) = output.split_once('\n').unwrap();
    let (lengths, body) = remaining.split_once('\n').unwrap();
    let browser_length: usize = lengths.split(' ').next().unwrap().parse().unwrap();
    assert!(!body[..browser_length].contains("private"));
    for invalid in [
        frame.replacen("1 12\n", "4097 12\n", 1),
        frame.replacen(" 0 0\n", " 2 0\n", 1),
        format!("{frame}extra"),
    ] {
        let output = run(&["lower-graph-v1", "ts"], invalid.as_bytes());
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, b"");
    }
    let wrong_syntax = run(&["lower-graph-v1", "tsx"], frame.as_bytes());
    assert_eq!(wrong_syntax.status.code(), Some(1));
    assert_eq!(wrong_syntax.stdout, b"");
}

#[test]
fn middleware_graph_frame_is_versioned_bounded_and_projects() {
    let source = "import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 'caf\u{e9}-public').server(() => 'private');";
    let frame = format!(
        "FORGE_START_GRAPH_INPUT 1\n1 5 5\nguardguard5 {} 0 0\nguard{source}",
        source.len()
    );
    let output = run(&["graph-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(0), "{:?}", output.stderr);
    let result = String::from_utf8(output.stdout).unwrap();
    assert!(result.starts_with("FORGE_START_GRAPH 1\n1\n"));
    assert!(result.contains("caf\u{e9}-public"));
    assert!(!result.contains("private"));
    for malformed in [
        frame.replacen("INPUT 1", "INPUT 2", 1),
        frame.replacen("1 5 5", "4097 5 5", 1),
        frame.replacen(
            &format!("5 {} 0 0\n", source.len()),
            &format!("5 {} 2 0\n", source.len()),
            1,
        ),
        format!("{frame}trailing"),
        "FORGE_START_GRAPH_INPUT 1\n1 1 1\n\u{e9}".to_owned(),
    ] {
        let output = run(&["graph-v1", "ts"], malformed.as_bytes());
        assert_eq!(output.status.code(), Some(1), "{malformed}");
        assert_eq!(output.stdout.as_slice(), b"");
    }
}

#[test]
fn middleware_graph_frame_preserves_cyclic_edges_and_utf8_spans() {
    use forge_start_compiler::{Framework, MiddlewareGraphModule, MiddlewareGraphResolution};

    let modules = [
        MiddlewareGraphModule {
            id: "barrel",
            source: "import './guard'; export { guard as layer } from './guard';",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./guard",
                target: "guard",
            }],
        },
        MiddlewareGraphModule {
            id: "guard",
            source: "import './init'; import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 'caf\u{e9}').server(() => 'private');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./init",
                target: "init",
            }],
        },
        MiddlewareGraphModule {
            id: "init",
            source: "export { layer as duplicate } from './barrel';",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./barrel",
                target: "barrel",
            }],
        },
    ];
    let mut frame = String::from("FORGE_START_GRAPH_INPUT 1\n3 6 5\nbarrellayer");
    for module in &modules {
        write!(
            frame,
            "{} {} 0 {}\n{}{}",
            module.id.len(),
            module.source.len(),
            module.resolutions.len(),
            module.id,
            module.source
        )
        .unwrap();
        for edge in module.resolutions {
            write!(
                frame,
                "{} {}\n{}{}",
                edge.specifier.len(),
                edge.target.len(),
                edge.specifier,
                edge.target
            )
            .unwrap();
        }
    }
    let projections =
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "layer", Framework::React)
            .unwrap();
    let mut expected = format!("FORGE_START_GRAPH 1\n{}\n", projections.len());
    for module in &projections {
        write!(
            expected,
            "{} {} {}\n{}{}",
            module.id.len(),
            module.projection.code.len(),
            module.targets.len(),
            module.id,
            module.projection.code
        )
        .unwrap();
        for (edge, target) in module.projection.dependencies.iter().zip(&module.targets) {
            let literal = &module.projection.code
                [edge.specifier_span.start as usize..edge.specifier_span.end as usize];
            assert_eq!(literal, format!("'{}'", edge.specifier));
            write!(
                expected,
                "{} {} {}\n{}",
                edge.specifier_span.start,
                edge.specifier_span.end,
                target.len(),
                target
            )
            .unwrap();
        }
    }
    assert!(!expected.contains("private"));
    let output = run(&["graph-v1", "ts"], frame.as_bytes());
    assert_eq!(output.status.code(), Some(0), "{:?}", output.stderr);
    assert_eq!(output.stdout, expected.as_bytes());
}

#[test]
fn environment_targets_strip_opposite_implementations() {
    let source = br"
        import { createServerOnlyFn as serverOnly, createClientOnlyFn, createIsomorphicFn, useServerFn } from '@tanstack/vue-start';
        import { secret } from './secret.server';
        import { browser } from './browser.client';
        import './shared';
        export const server = serverOnly(() => secret('server-private'));
        export const client = createClientOnlyFn(() => browser('browser-private'));
        export const both = createIsomorphicFn().server(() => secret(1)).client(() => browser(2));
        export const shared = useServerFn;
        export function shadow(serverOnly: Function) { return serverOnly(() => 'shadow'); }
    ";
    for (target, keep, remove) in [
        ("browser", "browser-private", "server-private"),
        ("server", "server-private", "browser-private"),
    ] {
        let output = run(&["env-v1", "ts", target, "--framework", "vue"], source);
        assert_eq!(output.status.code(), Some(0), "{:?}", output.stderr);
        let text = String::from_utf8(output.stdout).unwrap();
        let (header, code) = text.split_once('\n').unwrap();
        assert_eq!(header, "FORGE_START_ENV 1");
        let (size, code) = code.split_once('\n').unwrap();
        assert_eq!(size.parse::<usize>().unwrap(), code.len());
        assert!(code.contains(keep));
        assert!(!code.contains(remove));
        assert!(!code.contains(if target == "browser" {
            "./secret.server"
        } else {
            "./browser.client"
        }));
        assert!(code.contains("import './shared'"));
        assert!(code.contains("shared = useServerFn"));
        assert!(code.contains("serverOnly(() => 'shadow')"));
    }
}

#[test]
fn environment_projection_rejects_unproven_private_code() {
    for body in [
        "const builder = iso(); export const leak = builder.server(() => 'secret');",
        "const half = iso().client(() => 1); export const leak = half.server(() => 'secret');",
        "const holder = { builder: iso() }; export const leak = holder.builder.server(() => 'secret');",
        "export const secret = () => 'secret'; export const stub = only(secret); export const other = secret();",
        "const privateValue = readSecret(); export const stub = only(() => privateValue);",
        "export const stub = only(() => 1); export * from './private.server';",
        "export const stub = only(() => 1); export const leak = () => import('./private.server');",
        "const alias = only; export const leak = alias(() => 'secret');",
        "export const leak = iso()?.server(() => 'secret');",
    ] {
        let source = format!(
            "import {{ createIsomorphicFn as iso, createServerOnlyFn as only }} from '@tanstack/react-start'; {body}"
        );
        let output = run(&["env-v1", "ts", "browser"], source.as_bytes());
        assert_eq!(output.status.code(), Some(1), "{body}");
        assert!(output.stdout.is_empty(), "{body}");
    }
}

#[test]
fn environment_projection_handles_namespace_mixed_imports_and_nested_expressions() {
    let source = "import * as Start from '@tanstack/solid-start';
        import { createServerOnlyFn } from '@tanstack/react-start';
        import fallback, { type Value, secret, publicValue } from './values';
        const hidden = () => secret('caf\u{e9}-private');
        export const one = Start.createIsomorphicFn().server(hidden);
        export const api = {
            both: Start.createIsomorphicFn().client(() => Start.createClientOnlyFn(() => publicValue)).server(hidden),
            publicValue: fallback, alien: createServerOnlyFn(() => 1), runtime: Start.useServerFn };
        const shared = () => 'shared';
        export const same = Start.createIsomorphicFn().client(shared).server(shared);
        export const typed = Start.createClientOnlyFn((arg: Value) => <div>{arg}</div>);
        before()
        Start.createClientOnlyFn(() => publicValue)()
        if (condition) Start.createClientOnlyFn(() => publicValue)()";
    let output = run(
        &["env-v1", "tsx", "browser", "--framework", "solid"],
        source.as_bytes(),
    );
    assert_eq!(output.status.code(), Some(0), "{:?}", output.stderr);
    let text = String::from_utf8(output.stdout).unwrap();
    for expected in [
        "one = (() => {})",
        "<div>{arg}</div>",
        "type Value, publicValue",
        "alien: createServerOnlyFn",
        "runtime: Start.useServerFn",
        "same = (shared)",
        "before()\n        ;(",
        "if (condition) (() => publicValue)()",
    ] {
        assert!(text.contains(expected), "{expected} missing from {text}");
    }
    for removed in [
        "hidden",
        "secret",
        "private",
        "Start.createIsomorphicFn",
        "Start.createClientOnlyFn",
    ] {
        assert!(!text.contains(removed), "{removed} leaked in {text}");
    }
}

#[test]
fn reports_abi_without_reading_stdin() {
    let mut child = command(&["--abi"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let stdin = child.stdin.take().unwrap();
    let output = child.wait_with_output().unwrap();
    drop(stdin);
    assert_eq!(output.status.code(), Some(0));
    assert_eq!(output.stdout, b"FORGE_START_COMPILER 1\n");
    assert_eq!(output.stderr, b"");
}

#[test]
fn lower_many_frames_utf8_fields_and_providers_in_source_order() {
    let source = "import { createServerFn } from '@tanstack/react-start';\n\
        export const first = createServerFn().handler(() => 'café');\n\
        export const second = createServerFn().handler(() => 2);";
    let lowered = lower_many_server_functions(
        source,
        Syntax::Ts,
        &[
            ("second", "c3JjL2NhZsOpLnRzAHNlY29uZA"),
            ("first", "c3JjL2NhZsOpLnRzAGZpcnN0"),
        ],
        "src/café.ts",
    )
    .unwrap();
    let output = run(&["lower-many-v1", "ts", "src/café.ts"], source.as_bytes());
    let mut expected = format!(
        "FORGE_START_LOWER_MANY 1\n{} {} {}\n{}{}",
        lowered.browser.len(),
        lowered.ssr.len(),
        lowered.providers.len(),
        lowered.browser,
        lowered.ssr
    );
    for entry in lowered.providers {
        write!(
            expected,
            "{} {} {} {}\n{}{}{}{}",
            entry.binding.len(),
            entry.id.len(),
            entry.provider.export_name.len(),
            entry.provider.code.len(),
            entry.binding,
            entry.id,
            entry.provider.export_name,
            entry.provider.code
        )
        .unwrap();
    }
    assert_eq!(output.status.code(), Some(0));
    assert_eq!(output.stdout, expected.as_bytes());
    assert_eq!(output.stderr, b"");
}

#[test]
fn lower_many_fails_without_partial_stdout() {
    let source = b"import { createServerFn } from '@tanstack/react-start'; export const first = createServerFn().handler(() => 1); export const second = createServerFn().handler(() => first());";
    for (args, code) in [
        (vec!["lower-many-v1", "ts"], 2),
        (vec!["lower-many-v1", "ts", "src/a.ts", "first"], 2),
        (vec!["lower-many-v1", "ts", "src/a.ts"], 1),
    ] {
        let output = run(&args, source);
        assert_eq!(output.status.code(), Some(code));
        assert_eq!(output.stdout, b"");
        assert_ne!(output.stderr, b"");
    }
}

#[test]
fn legacy_lower_and_route_frames_remain_unchanged() {
    let source = "import { createServerFn } from '@tanstack/react-start'; export const one = createServerFn().handler(() => 'café');";
    let browser = lower_browser_caller(source, Syntax::Ts, "path_id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "path_id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "path_id", "src/a.ts").unwrap();
    let expected = format!(
        "FORGE_START_LOWER 1\n{} {} {} {}\n{}{}{}{}",
        browser.len(),
        ssr.len(),
        provider.export_name.len(),
        provider.code.len(),
        browser,
        ssr,
        provider.export_name,
        provider.code
    );
    let output = run(
        &["lower-v1", "ts", "path_id", "src/a.ts"],
        source.as_bytes(),
    );
    assert_eq!(output.status.code(), Some(0));
    assert_eq!(output.stdout, expected.as_bytes());

    let source = "import { createFileRoute } from '@tanstack/react-router'; export const Route = createFileRoute('/api')({ server: { handlers: { GET: () => 'private' } } });";
    let (browser, guard) = lower_route_handler(source, Syntax::Ts).unwrap();
    let expected = format!(
        "FORGE_START_ROUTE 1\n{} {}\n{}{}",
        browser.len(),
        guard.len(),
        browser,
        guard
    );
    let output = run(&["route-v1", "ts"], source.as_bytes());
    assert_eq!(output.status.code(), Some(0));
    assert_eq!(output.stdout, expected.as_bytes());
}

#[test]
fn frames_calls_in_source_order_with_utf8_byte_lengths_and_offsets() {
    let name = "caf\u{e9}";
    let specifier = format!("createServerFn as {name}");
    let first_call = format!("{name}()");
    let second_call = format!("{name}(1)");
    let source = format!(
        "import {{ {specifier} }} from '@tanstack/react-start'; const view = <div>{{{first_call}}}</div>; {second_call};"
    );
    let output = run(&["tsx"], source.as_bytes());
    let mut expected = String::from("FORGE_START_COMPILER 1\nOK 2\n");
    let import_start = source.find(&specifier).unwrap();
    for call in [&first_call, &second_call] {
        let call_start = source.find(call).unwrap();
        write!(
            expected,
            "{} {} {} {} {} {} {}\n{name}\n",
            import_start,
            import_start + specifier.len(),
            call_start,
            call_start + name.len(),
            call_start,
            call_start + call.len(),
            name.len(),
        )
        .unwrap();
    }
    assert_eq!(output.status.code(), Some(0));
    assert_eq!(output.stdout, expected.as_bytes());
    assert_eq!(output.stderr, b"");
    assert_eq!(run(&["ts"], source.as_bytes()).status.code(), Some(1));
}

#[test]
fn frames_syntax_diagnostics_without_partial_calls() {
    let prefix = "import { createServerFn } from '@tanstack/react-start'; createServerFn();";
    for suffix in [" const broken = ;", " break;"] {
        let source = format!("{prefix}{suffix}");
        let error = analyze_server_functions(&source, Syntax::Ts).unwrap_err();
        let mut expected = format!("FORGE_START_COMPILER 1\nERR {}\n", error.diagnostics.len());
        for diagnostic in error.diagnostics {
            write!(
                expected,
                "{} {}\n{}\n",
                diagnostic.spans.len(),
                diagnostic.message.len(),
                diagnostic.message,
            )
            .unwrap();
            for span in diagnostic.spans {
                writeln!(expected, "{} {}", span.start, span.end).unwrap();
            }
        }
        let output = run(&["ts"], source.as_bytes());
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, expected.as_bytes());
        assert_eq!(output.stderr, b"");
    }
}

#[test]
fn selects_framework_with_trailing_cli_option() {
    let action = b"import { createServerFn as action } from '@tanstack/vue-start'; export const greet = action().handler(() => 'private');";
    let analysis = run(&["ts", "--framework", "vue"], action);
    assert_eq!(analysis.status.code(), Some(0));
    assert!(
        analysis
            .stdout
            .starts_with(b"FORGE_START_COMPILER 1\nOK 1\n")
    );
    assert_eq!(
        run(&["ts"], action).stdout,
        b"FORGE_START_COMPILER 1\nOK 0\n"
    );
    for args in [
        ["lower-v1", "ts", "path_id", "src/a.ts"].as_slice(),
        ["lower-many-v1", "ts", "src/a.ts"].as_slice(),
    ] {
        let output = run(&[args, &["--framework", "vue"]].concat(), action);
        assert_eq!(output.status.code(), Some(0));
        let payload = String::from_utf8(output.stdout).unwrap();
        for rpc in ["client-rpc", "ssr-rpc", "server-rpc"] {
            assert!(payload.contains(&format!("@tanstack/vue-start/{rpc}")));
        }
        let output = run(&[args, &["--framework", "solid"]].concat(), action);
        assert_eq!(output.status.code(), Some(1));
        assert_eq!(output.stdout, b"");
    }
}

#[test]
fn strips_only_routes_bound_to_the_selected_router() {
    for (selected, other) in [("react", "solid"), ("vue", "react"), ("solid", "vue")] {
        let route = format!(
            "import {{ createFileRoute as route }} from '@tanstack/{selected}-router';
             import {{ createFileRoute as wrongRoute }} from '@tanstack/{other}-router';
             import {{ secret }} from './secret.server';
             const handlers = {{ GET: () => secret('private') }};
             const options = {{ server: {{ handlers }}, component: View }};
             export const Route = route('/api')(options);"
        );
        let output = run(
            &["route-v1", "ts", "--framework", selected],
            route.as_bytes(),
        );
        assert_eq!(output.status.code(), Some(0));
        let frame = String::from_utf8(output.stdout).unwrap();
        let mut fields = frame.splitn(3, '\n');
        assert_eq!(fields.next(), Some("FORGE_START_ROUTE 1"));
        let (browser, guard) = fields.next().unwrap().split_once(' ').unwrap();
        let (browser_source, guard_source) =
            fields.next().unwrap().split_at(browser.parse().unwrap());
        assert_eq!(guard_source.len(), guard.parse::<usize>().unwrap());
        assert!(browser_source.contains("component: View"));
        assert!(!browser_source.contains("private"));
        assert!(!browser_source.contains("./secret.server"));
        assert!(guard_source.contains("__forge_route_handler__"));
        assert!(guard_source.contains("private"));
        let wrong = run(&["route-v1", "ts", "--framework", other], route.as_bytes());
        assert_eq!(wrong.status.code(), Some(1));
        assert_eq!(wrong.stdout, b"");
    }
}

#[test]
fn rejects_invalid_arguments_without_stdout() {
    for args in [
        [].as_slice(),
        ["js"].as_slice(),
        ["ts", "extra"].as_slice(),
        ["--abi", "ts"].as_slice(),
        ["--abi", "--framework", "react"].as_slice(),
        ["ts", "--framework"].as_slice(),
        ["ts", "--framework", "svelte"].as_slice(),
        ["ts", "--framework", "Vue"].as_slice(),
        ["--framework", "vue", "ts"].as_slice(),
        ["ts", "--framework", "react", "--framework", "vue"].as_slice(),
    ] {
        let output = run(args, b"");
        assert_eq!(output.status.code(), Some(2));
        assert_eq!(output.stdout, b"");
        assert!(output.stderr.starts_with(b"usage:"));
    }
}

#[test]
fn rejects_invalid_utf8_without_stdout() {
    let output = run(&["ts"], b"// \xff");
    assert_eq!(output.status.code(), Some(3));
    assert_eq!(output.stdout, b"");
    assert!(output.stderr.ends_with(b"stdin is not valid UTF-8\n"));
}

#[test]
fn accepts_the_exact_limit_and_rejects_one_more_byte() {
    let source = vec![b' '; MAX_SOURCE_BYTES + 1];
    let output = run(&["ts"], &source[..MAX_SOURCE_BYTES]);
    assert_eq!(output.status.code(), Some(0));
    assert_eq!(output.stdout, b"FORGE_START_COMPILER 1\nOK 0\n");
    assert_eq!(output.stderr, b"");

    let output = run(&["ts"], &source);
    assert_eq!(output.status.code(), Some(3));
    assert_eq!(output.stdout, b"");
    assert!(output.stderr.ends_with(b"stdin exceeds 4194304 bytes\n"));
}

#[test]
fn reports_a_closed_stdout_pipe_as_an_io_error() {
    let mut child = command(&["ts"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    drop(child.stdout.take().unwrap());
    let output = child.wait_with_output().unwrap();
    assert_eq!(output.status.code(), Some(4));
    assert_eq!(output.stderr, b"could not write stdout\n");
}
