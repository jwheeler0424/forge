use forge_start_compiler::{
    BrowserCallerError, Framework, ServerFunctionCall, ServerFunctionLoweringError,
    ServerFunctionMethod, SourceSpan, Syntax, UnsupportedServerFunction,
    analyze_imported_middleware_selector, analyze_server_functions,
    analyze_server_functions_for_framework, lower_browser_caller, lower_many_server_functions,
    lower_many_server_functions_for_file, lower_many_server_functions_for_file_for_framework,
    lower_many_server_functions_for_framework, lower_server_provider, lower_ssr_caller,
};

fn slice(source: &str, span: SourceSpan) -> &str {
    &source[span.start as usize..span.end as usize]
}

#[test]
fn lowering_graph_rejects_duplicate_exports() {
    use forge_start_compiler::{LoweringGraphModule, validate_lowering_graph};

    let graph = [LoweringGraphModule {
        id: "root",
        source: "const first = 1; const second = 2; export { first as value, second as value };",
        syntax: Syntax::Ts,
        resolutions: &[],
    }];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
}

#[test]
fn lowering_graph_rejects_export_of_missing_local() {
    use forge_start_compiler::{LoweringGraphModule, validate_lowering_graph};

    let graph = [LoweringGraphModule {
        id: "root",
        source: "export { missing };",
        syntax: Syntax::Ts,
        resolutions: &[],
    }];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
}

#[test]
fn lowering_graph_rejects_default_identifiers_without_runtime_values() {
    use forge_start_compiler::{LoweringGraphModule, validate_lowering_graph};

    let mut accepted = Vec::new();
    for source in [
        "interface Value {} export default Value;",
        "declare const value: number; export default value;",
        "export default missing;",
        "const enum Value { A } export default Value;",
        "function declared(): void; export default declared;",
        "interface Value {} export default (Value as Value);",
        "export default (missing);",
        "import type { createServerFn } from '@tanstack/react-start'; export default createServerFn;",
        "import { type createServerFn } from '@tanstack/react-start'; export default createServerFn;",
    ] {
        let graph = [LoweringGraphModule {
            id: "root",
            source,
            syntax: Syntax::Ts,
            resolutions: &[],
        }];
        if validate_lowering_graph(&graph, "root", Framework::React).is_ok() {
            accepted.push(source);
        }
    }
    assert!(
        accepted.is_empty(),
        "accepted invalid defaults: {accepted:?}"
    );
}

#[test]
fn lowering_graph_accepts_runtime_defaults_through_reexports_and_cycles() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let root_edges = [LoweringGraphResolution {
        specifier: "./barrel",
        browser: "barrel",
        server: "barrel",
    }];
    let barrel_edges = [LoweringGraphResolution {
        specifier: "./leaf",
        browser: "leaf",
        server: "leaf",
    }];
    let leaf_edges = [LoweringGraphResolution {
        specifier: "./root",
        browser: "root",
        server: "root",
    }];
    for leaf_source in [
        "import './root'; const café = 1; export default (café);",
        "import './root'; export default function value() {}",
        "import './root'; export default class Value {}",
        "import './root'; export default 1;",
    ] {
        let graph = [
            LoweringGraphModule {
                id: "root",
                source: "import value from './barrel'; export default value;",
                syntax: Syntax::Ts,
                resolutions: &root_edges,
            },
            LoweringGraphModule {
                id: "barrel",
                source: "export { default } from './leaf';",
                syntax: Syntax::Ts,
                resolutions: &barrel_edges,
            },
            LoweringGraphModule {
                id: "leaf",
                source: leaf_source,
                syntax: Syntax::Ts,
                resolutions: &leaf_edges,
            },
        ];
        assert!(
            validate_lowering_graph(&graph, "root", Framework::React).is_ok(),
            "{leaf_source}"
        );
    }
}

#[test]
fn lowering_graph_rejects_invalid_default_in_either_target() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let edges = [LoweringGraphResolution {
        specifier: "./leaf",
        browser: "browser",
        server: "server",
    }];
    for (browser, server) in [
        (
            "export default 1;",
            "interface Value {} export default Value;",
        ),
        ("export default missing;", "export default 1;"),
    ] {
        let graph = [
            LoweringGraphModule {
                id: "root",
                source: "export { default } from './leaf';",
                syntax: Syntax::Ts,
                resolutions: &edges,
            },
            LoweringGraphModule {
                id: "browser",
                source: browser,
                syntax: Syntax::Ts,
                resolutions: &[],
            },
            LoweringGraphModule {
                id: "server",
                source: server,
                syntax: Syntax::Ts,
                resolutions: &[],
            },
        ];
        assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
    }
}

#[test]
fn lowering_graph_syntax_diagnostic_spans_are_utf8_byte_offsets() {
    use forge_start_compiler::{LoweringGraphModule, validate_lowering_graph};

    let source = "const café = 1; break;";
    let graph = [LoweringGraphModule {
        id: "root",
        source,
        syntax: Syntax::Ts,
        resolutions: &[],
    }];
    let Err(ServerFunctionLoweringError::Syntax(error)) =
        validate_lowering_graph(&graph, "root", Framework::React)
    else {
        panic!("expected a syntax diagnostic");
    };
    assert!(
        error
            .diagnostics
            .iter()
            .flat_map(|item| &item.spans)
            .any(
                |span| source.get(span.start as usize..span.end as usize) == Some("break;")
                    || source.get(span.start as usize..span.end as usize) == Some("break")
            )
    );
}

#[test]
fn lowering_graph_rejects_missing_import_in_either_target() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let edges = [LoweringGraphResolution {
        specifier: "./value",
        browser: "browser",
        server: "server",
    }];
    let graph = [
        LoweringGraphModule {
            id: "root",
            source: "import { value } from './value'; export { value };",
            syntax: Syntax::Ts,
            resolutions: &edges,
        },
        LoweringGraphModule {
            id: "browser",
            source: "export const value = 1;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
        LoweringGraphModule {
            id: "server",
            source: "export const other = 1;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
    ];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
}

#[test]
fn lowering_graph_validates_reexports_and_cycles() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let root_edges = [LoweringGraphResolution {
        specifier: "./barrel",
        browser: "barrel",
        server: "barrel",
    }];
    let barrel_edges = [LoweringGraphResolution {
        specifier: "./root",
        browser: "root",
        server: "root",
    }];
    let graph = [
        LoweringGraphModule {
            id: "root",
            source: "import { alias } from './barrel'; export const value = 1; export { alias };",
            syntax: Syntax::Ts,
            resolutions: &root_edges,
        },
        LoweringGraphModule {
            id: "barrel",
            source: "export { value as alias } from './root';",
            syntax: Syntax::Ts,
            resolutions: &barrel_edges,
        },
    ];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_ok());
    let missing = [
        LoweringGraphModule { ..graph[0] },
        LoweringGraphModule {
            source: "export { absent as alias } from './root';",
            ..graph[1]
        },
    ];
    assert!(validate_lowering_graph(&missing, "root", Framework::React).is_err());
    let cycle = [
        LoweringGraphModule {
            source: "export { alias as value } from './barrel';",
            ..graph[0]
        },
        LoweringGraphModule { ..graph[1] },
    ];
    assert!(validate_lowering_graph(&cycle, "root", Framework::React).is_err());
}

#[test]
fn lowering_graph_rejects_unproven_star_exports() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let edges = [LoweringGraphResolution {
        specifier: "./leaf",
        browser: "leaf",
        server: "leaf",
    }];
    let graph = [
        LoweringGraphModule {
            id: "root",
            source: "export * from './leaf';",
            syntax: Syntax::Ts,
            resolutions: &edges,
        },
        LoweringGraphModule {
            id: "leaf",
            source: "export const value = 1;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
    ];
    let error = validate_lowering_graph(&graph, "root", Framework::React).unwrap_err();
    assert!(error.to_string().contains("star export"), "{error}");
}

#[test]
fn lowering_graph_checks_default_and_unused_named_reexports() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let edges = [LoweringGraphResolution {
        specifier: "./leaf",
        browser: "leaf",
        server: "leaf",
    }];
    let root = LoweringGraphModule {
        id: "root",
        source: "import value from './leaf'; export { value }; export { missing } from './leaf';",
        syntax: Syntax::Ts,
        resolutions: &edges,
    };
    let leaf = LoweringGraphModule {
        id: "leaf",
        source: "export default 1;",
        syntax: Syntax::Ts,
        resolutions: &[],
    };
    let graph = [
        LoweringGraphModule { ..root },
        LoweringGraphModule { ..leaf },
    ];
    assert!(
        validate_lowering_graph(&graph, "root", Framework::React)
            .unwrap_err()
            .to_string()
            .contains("missing export")
    );
    let graph = [
        LoweringGraphModule {
            source: "import value from './leaf'; export { value };",
            ..root
        },
        LoweringGraphModule { ..leaf },
    ];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_ok());
    let graph = [
        LoweringGraphModule { ..root },
        LoweringGraphModule {
            source: "export const value = 1;",
            ..leaf
        },
    ];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
}

#[test]
fn lowering_graph_rejects_type_only_and_ambient_runtime_exports() {
    use forge_start_compiler::{LoweringGraphModule, validate_lowering_graph};

    for source in [
        "interface Value {} export { Value };",
        "declare const value: number; export { value };",
        "export default interface Value {} export { missing };",
        "export default function declared(): void;",
        "function declared(): void; export { declared };",
        "const enum Value { A } export { Value };",
        "const value = 1; export = value;",
        "import value = require('external'); export { value };",
    ] {
        let graph = [LoweringGraphModule {
            id: "root",
            source,
            syntax: Syntax::Ts,
            resolutions: &[],
        }];
        assert!(
            validate_lowering_graph(&graph, "root", Framework::React).is_err(),
            "{source}"
        );
    }
}

#[test]
fn lowering_graph_rejects_unrecognized_framework_bindings() {
    use forge_start_compiler::{LoweringGraphModule, validate_lowering_graph};

    let graph = [LoweringGraphModule {
        id: "root",
        source: "import { nonexistent } from '@tanstack/react-start'; export { nonexistent };",
        syntax: Syntax::Ts,
        resolutions: &[],
    }];
    assert!(
        validate_lowering_graph(&graph, "root", Framework::React)
            .unwrap_err()
            .to_string()
            .contains("framework import")
    );
}

#[test]
fn lowering_graph_checks_source_edges_and_rejects_unproven_modules() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let edges = [LoweringGraphResolution {
        specifier: "./selector",
        browser: "selector.client.ts",
        server: "selector.server.ts",
    }];
    let graph = [
        LoweringGraphModule {
            id: "action.ts",
            source: "import { choose } from './selector'; export const choice = choose;",
            syntax: Syntax::Ts,
            resolutions: &edges,
        },
        LoweringGraphModule {
            id: "selector.client.ts",
            source: "export const choose = true;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
        LoweringGraphModule {
            id: "selector.server.ts",
            source: "export const choose = false;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
    ];
    assert!(validate_lowering_graph(&graph, "action.ts", Framework::React).is_ok());
    assert!(validate_lowering_graph(&graph, "missing.ts", Framework::React).is_err());
    assert!(validate_lowering_graph(&graph[..2], "action.ts", Framework::React).is_err());

    for source in [
        "import { choose } from './other'; export const choice = choose;",
        "import { choose } from './selector'; import './extra'; export const choice = choose;",
        "import { choose } from './selector'; export const choice = import('./private');",
        "import { choose } from './selector'; export const choice = ;",
    ] {
        let invalid = [
            LoweringGraphModule { source, ..graph[0] },
            LoweringGraphModule { ..graph[1] },
            LoweringGraphModule { ..graph[2] },
        ];
        assert!(
            validate_lowering_graph(&invalid, "action.ts", Framework::React).is_err(),
            "{source}"
        );
    }
    let duplicate_edges = [
        LoweringGraphResolution { ..edges[0] },
        LoweringGraphResolution { ..edges[0] },
    ];
    let duplicate = [
        LoweringGraphModule {
            resolutions: &duplicate_edges,
            ..graph[0]
        },
        LoweringGraphModule { ..graph[1] },
        LoweringGraphModule { ..graph[2] },
    ];
    assert!(validate_lowering_graph(&duplicate, "action.ts", Framework::React).is_err());
    let unreachable = [
        LoweringGraphModule {
            source: "export const choice = true;",
            resolutions: &[],
            ..graph[0]
        },
        LoweringGraphModule { ..graph[1] },
        LoweringGraphModule { ..graph[2] },
    ];
    assert!(validate_lowering_graph(&unreachable, "action.ts", Framework::React).is_err());
}

#[test]
fn lowering_graph_never_switches_target_while_traversing_edges() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let root_edges = [LoweringGraphResolution {
        specifier: "./next",
        browser: "browser",
        server: "server",
    }];
    let browser_edges = [LoweringGraphResolution {
        specifier: "./leaf",
        browser: "leaf",
        server: "wrong",
    }];
    let server_edges = [LoweringGraphResolution {
        specifier: "./leaf",
        browser: "wrong",
        server: "leaf",
    }];
    let graph = [
        LoweringGraphModule {
            id: "root",
            source: "import './next';",
            syntax: Syntax::Ts,
            resolutions: &root_edges,
        },
        LoweringGraphModule {
            id: "browser",
            source: "export * from './leaf';",
            syntax: Syntax::Ts,
            resolutions: &browser_edges,
        },
        LoweringGraphModule {
            id: "server",
            source: "import './leaf';",
            syntax: Syntax::Ts,
            resolutions: &server_edges,
        },
        LoweringGraphModule {
            id: "leaf",
            source: "export const value = true;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
        LoweringGraphModule {
            id: "wrong",
            source: "export const value = false;",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
    ];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
}

#[test]
fn lowering_graph_limits_include_resolution_strings() {
    use forge_start_compiler::{
        LoweringGraphModule, LoweringGraphResolution, validate_lowering_graph,
    };

    let oversized = "x".repeat(4 * 1024 * 1024);
    let edges = [LoweringGraphResolution {
        specifier: &oversized,
        browser: "root",
        server: "root",
    }];
    let graph = [LoweringGraphModule {
        id: "root",
        source: "",
        syntax: Syntax::Ts,
        resolutions: &edges,
    }];
    assert!(validate_lowering_graph(&graph, "root", Framework::React).is_err());
}

#[test]
fn projects_exported_middleware_without_server_callbacks() {
    let source = r"
        import { createMiddleware } from '@tanstack/react-start';
        export const guard = createMiddleware({ type: 'function' })
            .client(({ next }) => next({ context: 'public-client' }))
            .server(({ next }) => next({ context: 'private-server' }));
    ";
    let browser = forge_start_compiler::project_exported_middleware(
        source,
        Syntax::Ts,
        "guard",
        Framework::React,
    )
    .unwrap();
    assert!(browser.contains("public-client"));
    assert!(!browser.contains("private-server"));
    assert!(browser.contains("export"));
}

#[test]
fn plans_effectful_middleware_with_ordered_initialization() {
    let source = r"
        import { createMiddleware } from '@tanstack/react-start';
        globalThis.events.push('before');
        export const guard = createMiddleware({ type: 'function' })
            .client(({ next }) => next({ context: 'public-client' }))
            .server(({ next }) => next({ context: 'private-server' }));
        globalThis.events.push('after');
    ";
    let plan = forge_start_compiler::plan_middleware_projection(
        source,
        Syntax::Ts,
        "guard",
        Framework::React,
    )
    .unwrap();
    assert!(plan.code.contains("public-client"));
    assert!(!plan.code.contains("private-server"));
    assert!(plan.code.find("'before'") < plan.code.find("public-client"));
    assert!(plan.code.find("public-client") < plan.code.find("'after'"));
    assert_eq!(plan.dependencies, []);
}

#[test]
fn plans_effectful_reexport_with_binding_and_dependency_spans() {
    let source = r"
        import './initialize';
        globalThis.events.push('barrel-before');
        export { guard as layer } from './middleware';
        globalThis.events.push('barrel-after');
    ";
    let plan = forge_start_compiler::plan_middleware_projection(
        source,
        Syntax::Ts,
        "layer",
        Framework::React,
    )
    .unwrap();
    assert_eq!(plan.dependencies.len(), 2);
    assert_eq!(plan.dependencies[0].specifier, "./initialize");
    assert_eq!(plan.dependencies[0].imported_name, None);
    assert_eq!(plan.dependencies[1].specifier, "./middleware");
    assert_eq!(plan.dependencies[1].imported_name.as_deref(), Some("guard"));
    for dependency in &plan.dependencies {
        assert!(slice(&plan.code, dependency.specifier_span).contains(&dependency.specifier));
    }
    assert!(plan.code.find("barrel-before") < plan.code.find("export {"));
    assert!(plan.code.find("export {") < plan.code.find("barrel-after"));
}

#[test]
fn plans_canonical_middleware_graph_once_and_rejects_missing_edges() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};

    let modules = [
        MiddlewareGraphModule {
            id: "barrel",
            source: "import './init'; export { guard as layer } from './guard';",
            syntax: Syntax::Ts,
            resolutions: &[
                MiddlewareGraphResolution {
                    specifier: "./init",
                    target: "init",
                },
                MiddlewareGraphResolution {
                    specifier: "./guard",
                    target: "guard",
                },
            ],
        },
        MiddlewareGraphModule {
            id: "init",
            source: "import './shared'; globalThis.events.push('init');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./shared",
                target: "shared",
            }],
        },
        MiddlewareGraphModule {
            id: "guard",
            source: "import './shared'; import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 'public').server(() => 'private');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./shared",
                target: "shared",
            }],
        },
        MiddlewareGraphModule {
            id: "shared",
            source: "globalThis.events.push('shared');",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
    ];
    let plan =
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "layer", Framework::React)
            .unwrap();
    assert_eq!(plan.len(), 4);
    assert_eq!(
        plan.iter().filter(|module| module.id == "shared").count(),
        1
    );
    assert!(
        plan.iter()
            .all(|module| !module.projection.code.contains("private"))
    );
    assert!(
        forge_start_compiler::plan_middleware_graph(
            &modules[..3],
            "barrel",
            "layer",
            Framework::React
        )
        .is_err()
    );
}

#[test]
fn middleware_graph_rejects_untracked_runtime_imports_and_private_declarations() {
    let prefix = "import { createMiddleware } from '@tanstack/react-start';";
    let guard = "export const guard = createMiddleware({ type: 'function' }).client(() => 1).server(() => 'secret');";
    for source in [
        format!("{prefix} import('./private'); {guard}"),
        format!("{prefix} import.meta; {guard}"),
        format!("{prefix} (function () {{ return new.target; }})(); {guard}"),
        format!("{prefix} require('./private'); {guard}"),
        format!("{prefix} const secret = 'private'; {guard}"),
        format!("{prefix} eval('secret'); {guard}"),
    ] {
        assert!(
            forge_start_compiler::plan_middleware_projection(
                &source,
                Syntax::Ts,
                "guard",
                Framework::React
            )
            .is_err(),
            "{source}"
        );
    }
}

#[test]
fn middleware_graph_preserves_cyclic_side_effect_edges() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};

    let modules = [
        MiddlewareGraphModule {
            id: "barrel",
            source: "import './init'; export { guard as layer } from './guard'; globalThis.events.push('barrel');",
            syntax: Syntax::Ts,
            resolutions: &[
                MiddlewareGraphResolution {
                    specifier: "./init",
                    target: "init",
                },
                MiddlewareGraphResolution {
                    specifier: "./guard",
                    target: "guard",
                },
            ],
        },
        MiddlewareGraphModule {
            id: "init",
            source: "import './barrel'; globalThis.events.push('init');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./barrel",
                target: "barrel",
            }],
        },
        MiddlewareGraphModule {
            id: "guard",
            source: "import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 'public').server(() => 'private');",
            syntax: Syntax::Ts,
            resolutions: &[],
        },
    ];
    let plan =
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "layer", Framework::React)
            .unwrap();
    assert_eq!(plan.len(), 3);
    let init = plan.iter().find(|module| module.id == "init").unwrap();
    assert_eq!(init.targets, ["barrel"]);
    let barrel = plan.iter().find(|module| module.id == "barrel").unwrap();
    assert_eq!(barrel.targets, ["init", "guard"]);
    assert!(
        plan.iter()
            .all(|module| !module.projection.code.contains("private"))
    );
}

#[test]
fn middleware_graph_projects_a_side_effect_target_also_reexported() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};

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
            source: "import './barrel'; import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 'public').server(() => 'private');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./barrel",
                target: "barrel",
            }],
        },
    ];
    let plan =
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "layer", Framework::React)
            .unwrap();
    assert_eq!(plan.len(), 2);
    let barrel = plan.iter().find(|module| module.id == "barrel").unwrap();
    assert_eq!(barrel.targets, ["guard", "guard"]);
    assert!(
        plan.iter()
            .all(|module| !module.projection.code.contains("private"))
    );
}

#[test]
fn middleware_graph_accepts_side_effect_module_reexporting_into_cycle() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};

    let modules = [
        MiddlewareGraphModule {
            id: "barrel",
            source: "export { guard as layer } from './guard';",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./guard",
                target: "guard",
            }],
        },
        MiddlewareGraphModule {
            id: "guard",
            source: "import './init'; import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 'public').server(() => 'private');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./init",
                target: "init",
            }],
        },
        MiddlewareGraphModule {
            id: "init",
            source: "export { layer as duplicate } from './barrel'; globalThis.events.push('init');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./barrel",
                target: "barrel",
            }],
        },
    ];
    let plan =
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "layer", Framework::React)
            .unwrap();
    assert_eq!(plan.len(), 3);
    assert_eq!(
        plan.iter()
            .find(|module| module.id == "init")
            .unwrap()
            .targets,
        ["barrel"]
    );
    assert!(
        plan.iter()
            .all(|module| !module.projection.code.contains("private"))
    );
}

#[test]
fn middleware_graph_preserves_native_esm_order_and_identity() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};
    use std::{fs, process::Command, time::SystemTime};

    let modules = [
        MiddlewareGraphModule {
            id: "barrel",
            source: "import './guard.mjs'; export { guard as layer } from './guard.mjs'; globalThis.events.push('barrel');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./guard.mjs",
                target: "guard",
            }],
        },
        MiddlewareGraphModule {
            id: "guard",
            source: "import './init.mjs'; import { createMiddleware } from '@tanstack/react-start'; globalThis.events.push('before'); export const guard = createMiddleware({ type: 'function' }).client(() => 'public').server(() => 'private-server'); globalThis.events.push('after');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./init.mjs",
                target: "init",
            }],
        },
        MiddlewareGraphModule {
            id: "init",
            source: "export { layer as duplicate } from './barrel.mjs'; globalThis.events.push('init');",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./barrel.mjs",
                target: "barrel",
            }],
        },
    ];
    let plan =
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "layer", Framework::React)
            .unwrap();
    let unique = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root =
        std::env::temp_dir().join(format!("forge-middleware-{}-{unique}", std::process::id()));
    for target in ["browser", "server"] {
        let directory = root.join(target);
        fs::create_dir_all(&directory).unwrap();
        fs::write(directory.join("runtime.mjs"), "export function createMiddleware() { globalThis.events.push('factory'); return { client(callback) { this.clientHandler = callback; return this; }, server(callback) { this.serverHandler = callback; return this; } }; }").unwrap();
        for module in &modules {
            let source = if target == "browser" {
                &plan
                    .iter()
                    .find(|projection| projection.id == module.id)
                    .unwrap()
                    .projection
                    .code
            } else {
                module.source
            };
            if target == "browser" {
                assert!(!source.contains("private-server"));
            }
            fs::write(
                directory.join(format!("{}.mjs", module.id)),
                source.replace("@tanstack/react-start", "./runtime.mjs"),
            )
            .unwrap();
        }
        let output = Command::new("node")
            .current_dir(&directory)
            .args(["--input-type=module", "--eval", r"
                import assert from 'node:assert/strict';
                globalThis.events = [];
                const barrel = await import('./barrel.mjs');
                const guard = await import('./guard.mjs');
                const init = await import('./init.mjs');
                assert.deepEqual(globalThis.events, ['init', 'before', 'factory', 'after', 'barrel']);
                assert.strictEqual(barrel.layer, guard.guard);
                assert.strictEqual(init.duplicate, guard.guard);
                assert.equal(guard.guard.clientHandler(), 'public');
                assert.equal(guard.guard.serverHandler?.(), process.argv[1] === 'server' ? 'private-server' : undefined);
            ", target])
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{target}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn middleware_graph_rejects_cycles_and_conflicting_resolutions() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};

    let modules = [
        MiddlewareGraphModule {
            id: "barrel",
            source: "export { guard } from './guard';",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./guard",
                target: "guard",
            }],
        },
        MiddlewareGraphModule {
            id: "guard",
            source: "export { guard } from './barrel';",
            syntax: Syntax::Ts,
            resolutions: &[MiddlewareGraphResolution {
                specifier: "./barrel",
                target: "barrel",
            }],
        },
    ];
    assert!(
        forge_start_compiler::plan_middleware_graph(&modules, "barrel", "guard", Framework::React)
            .is_err()
    );
    let ambiguous = [MiddlewareGraphModule {
        id: "barrel",
        source: "export { guard } from './guard';",
        syntax: Syntax::Ts,
        resolutions: &[
            MiddlewareGraphResolution {
                specifier: "./guard",
                target: "barrel",
            },
            MiddlewareGraphResolution {
                specifier: "./guard",
                target: "barrel",
            },
        ],
    }];
    assert!(
        forge_start_compiler::plan_middleware_graph(
            &ambiguous,
            "barrel",
            "guard",
            Framework::React
        )
        .is_err()
    );
}

#[test]
fn middleware_graph_rejects_remaining_opaque_cases_with_diagnostics() {
    use forge_start_compiler::{
        MiddlewareGraphModule, MiddlewareGraphResolution, ServerFunctionLoweringError,
    };

    let cases = [
        (
            "unresolved cyclic reexports",
            vec![
                MiddlewareGraphModule {
                    id: "barrel",
                    source: "export { guard } from './guard';",
                    syntax: Syntax::Ts,
                    resolutions: &[MiddlewareGraphResolution {
                        specifier: "./guard",
                        target: "guard",
                    }],
                },
                MiddlewareGraphModule {
                    id: "guard",
                    source: "export { barrel } from './barrel';",
                    syntax: Syntax::Ts,
                    resolutions: &[MiddlewareGraphResolution {
                        specifier: "./barrel",
                        target: "barrel",
                    }],
                },
            ],
            "barrel",
            "guard",
        ),
        (
            "mutable middleware",
            vec![MiddlewareGraphModule {
                id: "barrel",
                source: "import { createMiddleware } from '@tanstack/react-start'; export let guard = createMiddleware({ type: 'function' }).client(() => 1);",
                syntax: Syntax::Ts,
                resolutions: &[],
            }],
            "barrel",
            "guard",
        ),
        (
            "opaque factory",
            vec![MiddlewareGraphModule {
                id: "barrel",
                source: "export const guard = unknownMiddleware();",
                syntax: Syntax::Ts,
                resolutions: &[],
            }],
            "barrel",
            "guard",
        ),
        (
            "reentrant graph",
            vec![MiddlewareGraphModule {
                id: "barrel",
                source: "export { guard } from './barrel';",
                syntax: Syntax::Ts,
                resolutions: &[MiddlewareGraphResolution {
                    specifier: "./barrel",
                    target: "barrel",
                }],
            }],
            "barrel",
            "guard",
        ),
        (
            "server-only private import",
            vec![MiddlewareGraphModule {
                id: "barrel",
                source: "import secret from './secret.server'; import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret } }));",
                syntax: Syntax::Ts,
                resolutions: &[MiddlewareGraphResolution {
                    specifier: "./secret.server",
                    target: "secret",
                }],
            }, MiddlewareGraphModule {
                id: "secret",
                source: "export default 'private';",
                syntax: Syntax::Ts,
                resolutions: &[],
            }],
            "barrel",
            "guard",
        ),
        (
            "dynamic ambiguous barrel",
            vec![MiddlewareGraphModule {
                id: "barrel",
                source: "export * from './guard';",
                syntax: Syntax::Ts,
                resolutions: &[MiddlewareGraphResolution {
                    specifier: "./guard",
                    target: "guard",
                }],
            }, MiddlewareGraphModule {
                id: "guard",
                source: "export const guard = globalThis.choice ? import('./a') : import('./b');",
                syntax: Syntax::Ts,
                resolutions: &[],
            }],
            "barrel",
            "guard",
        ),
    ];

    for (name, modules, entry, export_name) in cases {
        let error = forge_start_compiler::plan_middleware_graph(
            &modules,
            entry,
            export_name,
            Framework::React,
        )
        .unwrap_err();
        match error {
            ServerFunctionLoweringError::UnsupportedGraphBinding(detail) => {
                assert!(!detail.is_empty(), "{name}: missing graph diagnostic");
            }
            other => panic!("{name}: expected graph diagnostic, got {other:?}"),
        }
    }
}

#[test]
fn middleware_graph_rejects_excessive_depth() {
    use forge_start_compiler::{MiddlewareGraphModule, MiddlewareGraphResolution};

    let ids: Vec<_> = (0..129).map(|index| format!("module-{index}")).collect();
    let sources: Vec<_> = (0..129)
        .map(|index| {
            if index == 128 {
                "import { createMiddleware } from '@tanstack/react-start'; export const guard = createMiddleware({ type: 'function' }).client(() => 1);".to_owned()
            } else {
                "export { guard } from './next';".to_owned()
            }
        })
        .collect();
    let resolutions: Vec<_> = (0..129)
        .map(|index| {
            ids.get(index + 1).map_or_else(Vec::new, |target| {
                vec![MiddlewareGraphResolution {
                    specifier: "./next",
                    target,
                }]
            })
        })
        .collect();
    let modules: Vec<_> = (0..129)
        .map(|index| MiddlewareGraphModule {
            id: &ids[index],
            source: &sources[index],
            syntax: Syntax::Ts,
            resolutions: &resolutions[index],
        })
        .collect();
    assert!(
        forge_start_compiler::plan_middleware_graph(&modules, &ids[0], "guard", Framework::React)
            .is_err()
    );
}

#[test]
fn exported_middleware_projection_rejects_opaque_and_cyclic_modules() {
    let import = "import { createMiddleware } from '@tanstack/react-start';";
    for source in [
        format!("{import} export const guard = unknownMiddleware();"),
        format!(
            "{import} export const guard = createMiddleware({{ type: 'function' }}).middleware([guard]);"
        ),
        format!(
            "{import} sideEffect(); export const guard = createMiddleware({{ type: 'function' }}).client(() => 1);"
        ),
    ] {
        assert_eq!(
            forge_start_compiler::project_exported_middleware(
                &source,
                Syntax::Ts,
                "guard",
                Framework::React,
            ),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
    }
}

#[test]
fn shared_dynamic_imported_middleware_uses_projected_browser_and_shared_providers() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as external } from './layers';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, external] : [client]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert!(lowered.browser.contains("forge-start:middleware:guard"));
    assert!(!lowered.browser.contains("'./layers'"));
    assert!(!lowered.browser.contains("private-"));
    assert!(lowered.ssr.contains("'./layers'"));
    assert!(!lowered.ssr.contains("forge-start:middleware:guard"));
    assert_eq!(lowered.providers.len(), 2);
    assert_eq!(lowered.providers[0].binding, "first");
    assert_eq!(lowered.providers[1].binding, "second");
    assert!(lowered.providers[0].provider.code.contains("'./layers'"));
    assert!(
        !lowered.providers[0]
            .provider
            .code
            .contains("forge-start:middleware:guard")
    );
    assert!(
        lowered.providers[1]
            .provider
            .code
            .contains(&format!("forge-start:provider:{}", lowered.providers[0].id))
    );
    assert_ne!(lowered.providers[0].id, lowered.providers[1].id);
}

#[test]
fn shared_dynamic_imported_middleware_accepts_opaque_external_graph() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as external } from './opaque-layers';
        const choices = [[external], [{ get guard() { return external; } }]];
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(
            choice ? choices[0] : choices[1]
        );
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    );
    assert_eq!(lowered, Err(ServerFunctionLoweringError::UnsupportedModule));

    let bounded = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as external } from './opaque-layers';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [external, client] : [client]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
        bounded,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert!(lowered.browser.contains("forge-start:middleware:guard"));
    assert!(!lowered.browser.contains("'./opaque-layers'"));
    assert!(lowered.ssr.contains("'./opaque-layers'"));
    assert!(lowered.providers[0].provider.code.contains("'./opaque-layers'"));

}

#[test]
fn shared_dynamic_imported_middleware_preserves_import_and_declaration_order() {
    let source = r"
        import { guard as external } from './layers';
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [external, client] : [client]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    for (code, import) in [
        (&lowered.browser, "forge-start:middleware:guard"),
        (&lowered.ssr, "'./layers'"),
        (&lowered.providers[0].provider.code, "'./layers'"),
    ] {
        assert!(
            code.find(import).unwrap() < code.find("@tanstack/react-start").unwrap(),
            "{code}"
        );
        assert!(
            code.find("const client").unwrap() < code.find("const choice").unwrap(),
            "{code}"
        );
        assert!(
            code.find("const choice").unwrap() < code.find("const group").unwrap(),
            "{code}"
        );
    }
}

#[test]
fn shared_dynamic_imported_middleware_allows_import_after_nested_declaration() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [external, client] : [client]);
        import { guard as external } from './layers';
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    for code in [&lowered.ssr, &lowered.providers[0].provider.code] {
        assert!(
            code.find("const group").unwrap() < code.find("'./layers'").unwrap(),
            "{code}"
        );
    }
    assert!(lowered.browser.contains("forge-start:middleware:guard"));
}

#[test]
fn shared_dynamic_imported_middleware_preserves_target_specific_behavior() {
    let template = r"
        import { createMiddleware as middleware, createServerFn } from 'START_MODULE';
        import { guard as external } from './layers';
        const client = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-marker' } }));
        const server = middleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const choice = globalThis.choice;
        const group = middleware({ type: 'function' }).middleware(choice ? [external, client, server] : [client, server]);
        export const first = createServerFn().middleware([group]).validator((value) => 'private-validator:' + value).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
        export const third = createServerFn().middleware([group]).handler(() => 'private-third');
    ";
    for (framework, start_module) in [
        (Framework::React, "@tanstack/react-start"),
        (Framework::Vue, "@tanstack/vue-start"),
        (Framework::Solid, "@tanstack/solid-start"),
    ] {
        let source = template.replace("START_MODULE", start_module);
        let lowered = forge_start_compiler::lower_many_imported_middleware_actions(
            &source,
            Syntax::Ts,
            "src/actions.ts",
            "forge-start:middleware:guard",
            framework,
        )
        .unwrap();
        assert!(lowered.browser.contains("client-marker"));
        assert!(!lowered.browser.contains("private-"));
        assert!(lowered.ssr.contains("private-middleware"));
        assert!(lowered.ssr.contains("private-validator"));
        assert!(!lowered.ssr.contains("private-first"));
        assert_eq!(lowered.browser.matches("globalThis.choice").count(), 1);
        assert_eq!(lowered.ssr.matches("globalThis.choice").count(), 1);
        let canonical = &lowered.providers[0];
        assert_eq!(canonical.id, "c3JjL2FjdGlvbnMudHMAZmlyc3Q");
        assert_eq!(
            canonical.provider.code.matches("globalThis.choice").count(),
            1
        );
        for provider in lowered.providers.iter().skip(1) {
            assert_eq!(
                provider.provider.code,
                format!(
                    "export {{ {} }} from \"forge-start:provider:{}\";\n",
                    provider.provider.export_name, canonical.id,
                )
            );
        }
    }
}

#[test]
fn static_imported_middleware_reexport_lowers_single_and_many_frames() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as layer } from './layers';
        const group = createMiddleware({ type: 'function' }).middleware([layer]);
        export const action = createServerFn({ method: 'POST' })
            .middleware([group])
            .handler(({ context }) => context.trace + 'private-action');
    ";

    let single = forge_start_compiler::lower_imported_middleware_action(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert_eq!(single.providers.len(), 1);
    assert!(single.browser.contains("forge-start:middleware:guard"));
    assert!(!single.browser.contains("./layers"));
    assert!(single.ssr.contains("./layers"));

    let shared = forge_start_compiler::lower_many_imported_middleware_actions(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert_eq!(shared.providers.len(), 1);
}

#[test]
fn shared_dynamic_imported_middleware_preserves_reexport_alias_targets() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as layer } from 'middleware-condition-fixture/guard';
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [layer] : []);
        export const action = createServerFn({ method: 'POST' })
            .middleware([group])
            .handler(({ context }) => context.trace + 'private-action');
    ";
    let lowered = forge_start_compiler::lower_imported_middleware_action(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();

    assert!(lowered.browser.contains("forge-start:middleware:guard"));
    assert!(lowered.browser.contains("guard as layer"));
    assert!(!lowered.browser.contains("middleware-condition-fixture/guard"));
    assert!(lowered.ssr.contains("middleware-condition-fixture/guard"));
    assert!(lowered.providers[0].provider.code.contains("middleware-condition-fixture/guard"));
    assert!(!lowered.providers[0].provider.code.contains("forge-start:middleware:guard"));
}

#[test]
fn shared_dynamic_imported_middleware_rejects_unbounded_uses() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { guard as external } from './layers';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, external] : [client]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    for invalid in [
        source.replace(
            "const choice = globalThis.choice;",
            "const choice = external;",
        ),
        source.replace("[client, external]", "[client, external, external]"),
        source.replace("'private-first'", "external"),
        source.replace(
            "const choice = globalThis.choice;",
            "external = client; const choice = globalThis.choice;",
        ),
        source.replace(
            "const choice = globalThis.choice;",
            "import { other } from './other'; const choice = globalThis.choice;",
        ),
        source.replace("'private-first'", "import('./private')"),
        source.replace("'private-first'", "require('./private')"),
        source.replace("'private-first'", "globalThis['require']('./private')"),
        source.replace(
            "const choice = globalThis.choice;",
            "const choice = unknownSelector();",
        ),
        source.replace("const client =", "const stolen = external; const client ="),
        source.replace("next())", "next({ context: external }))"),
        source.replace("'./layers'", "'./layers?unsafe'"),
        source
            .replace("[client, external]", "[client, external, external]")
            .replace("const choice = globalThis.choice;", "const choice = true;"),
        source.replace("guard as external", "guard as \\u0065xternal"),
    ] {
        assert!(
            forge_start_compiler::lower_many_imported_middleware_actions(
                &invalid,
                Syntax::Ts,
                "src/actions.ts",
                "forge-start:middleware:guard",
                Framework::React,
            )
            .is_err(),
            "{invalid}"
        );
    }
}

#[test]
fn imported_middleware_action_uses_projected_caller_and_original_provider() {
    let source = r"
        import { createServerFn } from '@tanstack/react-start';
        import { layer } from './layers';
        export const action = createServerFn({ method: 'POST' }).middleware([layer])
            .handler(({ context }) => context.trace + 'private-action');
    ";
    let lowered = forge_start_compiler::lower_imported_middleware_action(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert!(lowered.browser.contains("forge-start:middleware:guard"));
    assert!(lowered.ssr.contains("import { layer } from './layers';"));
    assert!(!lowered.browser.contains("private-action"));
    assert!(lowered.providers[0].provider.code.contains("'./layers'"));
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-action")
    );
}

#[test]
fn imported_middleware_ssr_uses_original_module_identity() {
    let source = r"
        import { createServerFn } from '@tanstack/react-start';
        import { layer } from './layers';
        export const action = createServerFn().middleware([layer]).handler(() => 'private');
    ";
    let lowered = forge_start_compiler::lower_imported_middleware_action(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert!(lowered.browser.contains("forge-start:middleware:guard"));
    assert!(lowered.ssr.contains("import { layer } from './layers';"));
    assert!(!lowered.ssr.contains("forge-start:middleware:guard"));
}

#[test]
fn imported_package_middleware_preserves_original_server_import() {
    let source = r"
        import { createServerFn } from '@tanstack/react-start';
        import { guard as layer } from '@fixture/middleware/guard';
        export const action = createServerFn().middleware([layer]).handler(() => 'private');
    ";
    let lowered = forge_start_compiler::lower_imported_middleware_action(
        source,
        Syntax::Ts,
        "src/actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert!(lowered.browser.contains("forge-start:middleware:guard"));
    assert!(lowered.ssr.contains("'@fixture/middleware/guard'"));
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("'@fixture/middleware/guard'")
    );
}

#[test]
fn framework_selection_matches_resolved_import_origins() {
    let source = r"
        import { createServerFn as react } from '@tanstack/react-start';
        import { createServerFn as vue } from '@tanstack/vue-start';
        import * as solid from '@tanstack/solid-start';
        import { type createServerFn as typeOnly } from '@tanstack/vue-start';
        import { createServerFn as other } from 'local';
        react(); vue(); solid['createServerFn'](); typeOnly(); other();
        function shadow(vue: () => void, solid: any) { vue(); solid.createServerFn(); }
    ";
    for (framework, binding) in [
        (Framework::React, "react"),
        (Framework::Vue, "vue"),
        (Framework::Solid, "solid"),
    ] {
        let analysis =
            analyze_server_functions_for_framework(source, Syntax::Ts, framework).unwrap();
        assert_eq!(analysis.calls.len(), 1);
        assert_eq!(analysis.calls[0].local_name, binding);
    }
}

#[test]
fn multi_action_lowering_uses_only_the_selected_package() {
    let filename = "src/actions.ts";
    let ids = [("first", "path_first"), ("second", "path_second")];
    for (framework, name) in [(Framework::Vue, "vue"), (Framework::Solid, "solid")] {
        let start = format!("@tanstack/{name}-start");
        let source = format!(
            "import {{ createServerFn as make }} from '{start}';
             export const first = make().handler(() => 'private');
             export const second = make().handler(() => 2);"
        );
        let lowered = lower_many_server_functions_for_framework(
            &source,
            Syntax::Ts,
            &ids,
            filename,
            framework,
        )
        .unwrap();
        assert!(lowered.browser.contains(&format!("{start}/client-rpc")));
        assert!(lowered.ssr.contains(&format!("{start}/ssr-rpc")));
        assert!(!lowered.browser.contains("private"));
        assert!(!lowered.ssr.contains("private"));
        assert_eq!(lowered.providers.len(), 2);
        for (entry, (binding, id)) in lowered.providers.iter().zip(ids) {
            assert_eq!(entry.binding, binding);
            assert_eq!(entry.id, id);
            assert!(entry.provider.code.contains(&format!("{start}/server-rpc")));
        }
        let derived = lower_many_server_functions_for_file_for_framework(
            &source,
            Syntax::Ts,
            filename,
            framework,
        )
        .unwrap();
        assert_ne!(derived.providers[0].id, derived.providers[1].id);
        let mixed = source.replace("export const second = make()", "import { createServerFn as wrong } from '@tanstack/react-start'; export const second = wrong()");
        assert_eq!(
            lower_many_server_functions_for_framework(
                &mixed,
                Syntax::Ts,
                &ids,
                filename,
                framework
            ),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
    }
}

#[test]
fn lowers_multiple_actions_in_source_order_with_isolated_providers() {
    let source = r"
        import { createServerFn as make } from '@tanstack/react-start';
        import { firstSecret } from './first.server';
        import { secondSecret } from './second.server';
        export const first = make().handler(() => firstSecret('café'));
        export const second = make({ method: 'POST' }).handler(() => secondSecret());
    ";
    let lowered = lower_many_server_functions(
        source,
        Syntax::Ts,
        &[("second", "path_second"), ("first", "path_first")],
        "src/actions.ts",
    )
    .unwrap();
    assert!(lowered.browser.find("first").unwrap() < lowered.browser.find("second").unwrap());
    assert!(lowered.ssr.find("first").unwrap() < lowered.ssr.find("second").unwrap());
    assert!(!lowered.browser.contains("Secret"));
    assert!(!lowered.ssr.contains("Secret"));
    assert_eq!(lowered.providers.len(), 2);
    assert_eq!(lowered.providers[0].binding, "first");
    assert_eq!(lowered.providers[1].binding, "second");
    assert!(lowered.providers[0].provider.code.contains("firstSecret"));
    assert!(!lowered.providers[0].provider.code.contains("secondSecret"));
    assert!(lowered.providers[1].provider.code.contains("secondSecret"));
    assert!(!lowered.providers[1].provider.code.contains("firstSecret"));
    assert!(lowered.browser.contains("path_first"));
    assert!(lowered.browser.contains("path_second"));
    analyze_server_functions(&lowered.browser, Syntax::Ts).unwrap();
    analyze_server_functions(&lowered.ssr, Syntax::Ts).unwrap();
}

#[test]
fn lower_many_file_ids_preserve_path_only_ids_for_single_actions() {
    let source = "import { createServerFn } from '@tanstack/react-start'; export const one = createServerFn().handler(() => 1);";
    for (filename, id) in [
        ("f", "Zg"),
        ("fo", "Zm8"),
        ("foo", "Zm9v"),
        ("foobar", "Zm9vYmFy"),
        ("src/café.ts", "c3JjL2NhZsOpLnRz"),
    ] {
        let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, filename).unwrap();
        assert_eq!(lowered.providers[0].id, id);
        assert_eq!(
            lowered.browser,
            lower_browser_caller(source, Syntax::Ts, id.into()).unwrap()
        );
    }
    assert_eq!(
        lower_many_server_functions_for_file(source, Syntax::Ts, "bad\0path"),
        Err(ServerFunctionLoweringError::UnsupportedModule)
    );
}

#[test]
fn lower_many_preserves_single_action_outputs_and_supplied_id() {
    let source = "import { createServerFn } from '@tanstack/react-start'; export const one = createServerFn().handler(() => 1);";
    let lowered =
        lower_many_server_functions(source, Syntax::Ts, &[("one", "path_id")], "src/one.ts")
            .unwrap();
    assert_eq!(
        lowered.browser,
        lower_browser_caller(source, Syntax::Ts, "path_id".into()).unwrap()
    );
    assert_eq!(
        lowered.ssr,
        lower_ssr_caller(source, Syntax::Ts, "path_id").unwrap()
    );
    assert_eq!(lowered.providers[0].id, "path_id");
    assert_eq!(
        lowered.providers[0].provider,
        lower_server_provider(source, Syntax::Ts, "path_id", "src/one.ts").unwrap()
    );
}

#[test]
fn lower_many_rejects_unproven_modules_and_mappings() {
    let prefix = "import { createServerFn as make } from '@tanstack/react-start';";
    let first = "export const first = make().handler(() => 1);";
    let second = "export const second = make().handler(() => 2);";
    let ids = [("first", "first_id"), ("second", "second_id")];
    for source in [
        format!("{prefix} {first} export const second = make().handler(() => first());"),
        format!(
            "{prefix} {first} export const second = make().validator(() => first()).handler(() => 2);"
        ),
        format!("{prefix} {first} {second} const extra = 1;"),
        format!(
            "{prefix} export const first = make().handler(() => 1), second = make().handler(() => 2);"
        ),
        format!("{prefix} import {{ secret }} from './secret.server'; {first} {second}"),
        format!(
            "{prefix} import {{ secret }} from './secret.server'; export const first = make().validator(() => secret()).handler(() => 1); {second}"
        ),
        format!(
            "{prefix} import {{ secret }} from './secret.server'; export const first = make().handler(() => secret()); export const second = make().handler(() => eval('1'));"
        ),
        format!("{prefix} {first} export const second = make().handler(() => make());"),
        format!(
            "{prefix} {first} export const second = make().inputValidator((value) => value).handler(() => 2);"
        ),
        format!("{prefix} {first} {second} export {{ first as other }};"),
    ] {
        assert_eq!(
            lower_many_server_functions(&source, Syntax::Ts, &ids, "src/actions.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
    }
    let source = format!("{prefix} {first} {second}");
    for bad in [
        vec![("first", "id")],
        vec![("first", "id"), ("first", "other")],
        vec![("first", "id"), ("second", "id")],
        vec![("first", "id"), ("missing", "other")],
    ] {
        assert_eq!(
            lower_many_server_functions(&source, Syntax::Ts, &bad, "src/actions.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
    }
    assert_eq!(
        lower_many_server_functions(
            &source,
            Syntax::Ts,
            &[("first", "bad/id"), ("second", "ok")],
            "src/actions.ts"
        ),
        Err(ServerFunctionLoweringError::InvalidFunctionId)
    );
}

#[test]
fn lower_many_preserves_import_order_and_shared_handler_imports() {
    let source = "import { createServerFn as make } from '@tanstack/react-start';\n\
        import { secret } from './secret.server';\n\
        import type { Payload } from './types';\n\
        export const first = make().validator((value: Payload) => value).handler(() => secret());\n\
        export const second = make().handler(() => secret());";
    let lowered = lower_many_server_functions(
        source,
        Syntax::Ts,
        &[("first", "first_id"), ("second", "second_id")],
        "src/actions.ts",
    )
    .unwrap();
    for entry in &lowered.providers {
        let code = &entry.provider.code;
        assert!(
            code.find("@tanstack/react-start';").unwrap() < code.find("./secret.server").unwrap()
        );
        assert!(code.find("./secret.server").unwrap() < code.find("./types").unwrap());
        analyze_server_functions(code, Syntax::Ts).unwrap();
    }
    assert!(!lowered.browser.contains("secret"));
    assert!(!lowered.ssr.contains("secret"));
}

#[test]
fn server_targets_compose_server_middleware_with_validators() {
    let import = "import { createServerFn as make, createMiddleware as middleware } from '@tanstack/react-start';";
    let guard = "const guard = middleware({ type: 'function' }).server(async ({ next }) => next({ context: { marker: 'private-middleware' } }));";
    let validator = "function normalize(value) { return 'private-validator:' + value.trim(); }";
    for (declaration, chain) in [
        (
            "",
            ".middleware([guard]).validator((value) => 'private-validator:' + value.trim())",
        ),
        (
            "",
            ".validator((value) => 'private-validator:' + value.trim()).middleware([guard])",
        ),
        (validator, ".middleware([guard]).validator(normalize)"),
        (validator, ".validator(normalize).middleware([guard])"),
    ] {
        let source = format!(
            "{import}\n{guard}\n{declaration}\nexport const lookup = make(){chain}.handler(({{ data, context }}) => context.marker + data);"
        );
        let browser = lower_browser_caller(&source, Syntax::Ts, "lookup".into()).unwrap();
        let ssr = lower_ssr_caller(&source, Syntax::Ts, "lookup").unwrap();
        let provider =
            lower_server_provider(&source, Syntax::Ts, "lookup", "src/lookup.ts").unwrap();
        for caller in [browser, ssr] {
            assert!(!caller.contains("private-middleware"));
            assert!(!caller.contains("private-validator"));
        }
        assert!(provider.code.contains(guard));
        assert!(provider.code.contains("private-validator"));
        assert!(provider.code.contains(chain));
        analyze_server_functions(&provider.code, Syntax::Ts).unwrap();
    }
    let source = format!(
        "{import}\n{guard}\n{validator}\nexport const lookup = make().middleware([guard]).validator(normalize).handler(({{ data }}) => data);"
    );
    for rejected in [
        source.replace(".validator(normalize)", ".validator(other)"),
        source.replace(".validator(normalize)", ".validator(...normalize)"),
        source.replace(".validator(normalize)", ".inputValidator(normalize)"),
        source.replace(
            ".validator(normalize)",
            ".validator(normalize).validator(normalize)",
        ),
        source.replace("}).server", "}).client(normalize).server"),
        source.replace(".middleware([guard])", ".middleware([other])"),
    ] {
        assert_eq!(
            lower_browser_caller(&rejected, Syntax::Ts, "lookup".into()),
            Err(BrowserCallerError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_ssr_caller(&rejected, Syntax::Ts, "lookup"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_server_provider(&rejected, Syntax::Ts, "lookup", "src/lookup.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
    }
}

#[test]
fn server_targets_compose_ordered_server_only_middleware() {
    let import = "import { createServerFn as make, createMiddleware as middleware } from '@tanstack/react-start';";
    let first = "const first = middleware({ type: 'function' }).server(async ({ next }) => next({ context: { marker: 'private-first' } }));";
    let second = "const second = middleware({ type: 'function' }).server(async ({ context, next }) => next({ context: { marker: context.marker + 'private-second' } }));";
    let source = format!(
        "{import}\n{first}\n{second}\nexport const lookup = make().middleware([second, first]).validator((value) => value).handler(({{ data, context }}) => context.marker + data);"
    );
    let browser = lower_browser_caller(&source, Syntax::Ts, "lookup".into()).unwrap();
    let ssr = lower_ssr_caller(&source, Syntax::Ts, "lookup").unwrap();
    let provider = lower_server_provider(&source, Syntax::Ts, "lookup", "src/lookup.ts").unwrap();
    for caller in [browser, ssr] {
        assert!(!caller.contains("private-first"));
        assert!(!caller.contains("private-second"));
    }
    assert!(provider.code.contains(first));
    assert!(provider.code.contains(second));
    assert!(
        provider
            .code
            .contains(".middleware([second, first]).validator(")
    );
    for rejected in [
        source.replace("[second, first]", "[first, first]"),
        source.replace("[second, first]", "[first]"),
        source.replace("[second, first]", "[first, other]"),
        source.replace("[second, first]", "[first, ...second]"),
        source.replace(
            ".middleware([second, first])",
            ".middleware([second]).middleware([first])",
        ),
        source.replace(
            "}).server(async ({ context, next })",
            "}).middleware([second]).server(async ({ context, next })",
        ),
        source.replace(
            "}).server(async ({ context, next })",
            "}).client(() => {}).client(() => {}).server(async ({ context, next })",
        ),
    ] {
        assert_eq!(
            lower_browser_caller(&rejected, Syntax::Ts, "lookup".into()),
            Err(BrowserCallerError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_ssr_caller(&rejected, Syntax::Ts, "lookup"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_server_provider(&rejected, Syntax::Ts, "lookup", "src/lookup.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
    }
}

#[test]
fn server_targets_accept_only_binding_checked_function_middleware() {
    let import = "import { createServerFn as make, createMiddleware as middleware } from '@tanstack/react-start';";
    let declaration = "const guard = middleware({ type: 'function' }).server(async ({ next }) => next({ context: { marker: 'private-middleware' } }));";
    let action = "export const lookup = make().middleware([guard]).handler(({ context }) => context.marker);";
    let source = format!("{import}\n{declaration}\n{action}");
    let browser = lower_browser_caller(&source, Syntax::Ts, "lookup".into()).unwrap();
    let ssr = lower_ssr_caller(&source, Syntax::Ts, "lookup").unwrap();
    let provider = lower_server_provider(&source, Syntax::Ts, "lookup", "src/lookup.ts").unwrap();
    assert!(!browser.contains("private-middleware"));
    assert!(!ssr.contains("private-middleware"));
    assert!(provider.code.contains(declaration));
    assert!(
        provider
            .code
            .contains(".middleware([guard]).handler(__forgeExtractedRpc,")
    );
    analyze_server_functions(&provider.code, Syntax::Ts).unwrap();

    for rejected in [
        source.replace("}).server", "}).middleware([]).server"),
        source.replace(".middleware([guard])", ".middleware([other])"),
        source.replace(".middleware([guard])", ".middleware([...guard])"),
        source.replace(".middleware([guard])", ".middleware([guard, guard])"),
        source.replace("const guard = middleware(", "const guard = other("),
        source.replace("{ type: 'function' }", "{ type: 'request' }"),
        source.replace("{ type: 'function' }", "{ ...options, type: 'function' }"),
        source.replace(
            "createMiddleware as middleware",
            "type createMiddleware as middleware",
        ),
        source.replace("const guard =", "let guard ="),
        source.replace("const guard =", "export const guard ="),
    ] {
        assert_eq!(
            lower_browser_caller(&rejected, Syntax::Ts, "lookup".into()),
            Err(BrowserCallerError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_ssr_caller(&rejected, Syntax::Ts, "lookup"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_server_provider(&rejected, Syntax::Ts, "lookup", "src/lookup.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
    }
}

#[test]
fn multi_action_projects_shared_static_middleware() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const leaf = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-marker' } }));
        const branch = middleware({ type: 'function' }).middleware([leaf]).server(({ next }) => next({ context: { secret: 'private-branch' } }));
        const serverOnly = middleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-only' } }));
        export const first = make().middleware([branch, leaf]).handler(() => 'private-first');
        export const plain = make({ method: 'POST' }).handler(() => 'private-plain');
        export const second = make().middleware([leaf, branch]).handler(() => 'private-second');
        export const last = make().middleware([serverOnly]).handler(() => 'private-last');
    ";
    let ids = [
        ("last", "id_last"),
        ("second", "id_second"),
        ("plain", "id_plain"),
        ("first", "id_first"),
    ];
    let lowered = lower_many_server_functions(source, Syntax::Ts, &ids, "src/actions.ts").unwrap();
    for caller in [&lowered.browser, &lowered.ssr] {
        assert_eq!(caller.matches("const leaf =").count(), 1);
        assert_eq!(caller.matches("const branch =").count(), 1);
        assert!(caller.contains(".middleware([branch, leaf]).handler("));
        assert!(caller.contains(".middleware([leaf, branch]).handler("));
        assert!(!caller.contains("private-"));
        assert!(!caller.contains("serverOnly"));
        let offsets =
            ["id_first", "id_plain", "id_second", "id_last"].map(|id| caller.find(id).unwrap());
        assert!(offsets.is_sorted());
        analyze_server_functions(caller, Syntax::Ts).unwrap();
    }
    assert_eq!(
        lowered
            .providers
            .iter()
            .map(|provider| provider.id.as_str())
            .collect::<Vec<_>>(),
        ["id_first", "id_plain", "id_second", "id_last"]
    );
    for (provider, binding) in lowered
        .providers
        .iter()
        .zip(["first", "plain", "second", "last"])
    {
        let code = &provider.provider.code;
        assert!(code.contains(&format!("private-{binding}")));
        assert_eq!(
            code.contains("private-branch"),
            matches!(binding, "first" | "second")
        );
        assert_eq!(code.contains("private-only"), binding == "last");
        for sibling in ["first", "plain", "second", "last"]
            .into_iter()
            .filter(|name| *name != binding)
        {
            assert!(!code.contains(&format!("private-{sibling}")));
        }
    }

    let file = "src/actions.ts";
    let plain = r"
        import { createServerFn as make } from '@tanstack/react-start';
        export const first = make().handler(() => 1);
        export const plain = make({ method: 'POST' }).handler(() => 2);
        export const second = make().handler(() => 3);
        export const last = make().handler(() => 4);
    ";
    let baseline = lower_many_server_functions_for_file(plain, Syntax::Ts, file).unwrap();
    for (framework, name) in [
        (Framework::React, "react"),
        (Framework::Vue, "vue"),
        (Framework::Solid, "solid"),
    ] {
        let package = format!("@tanstack/{name}-start");
        let targeted = source.replace("@tanstack/react-start", &package);
        let lowered = lower_many_server_functions_for_file_for_framework(
            &targeted,
            Syntax::Ts,
            file,
            framework,
        )
        .unwrap();
        assert!(lowered.browser.contains(&format!("{package}/client-rpc")));
        assert!(lowered.ssr.contains(&format!("{package}/ssr-rpc")));
        for (provider, baseline) in lowered.providers.iter().zip(&baseline.providers) {
            assert_eq!(provider.id, baseline.id);
            assert!(
                provider
                    .provider
                    .code
                    .contains(&format!("{package}/server-rpc"))
            );
        }
        if framework != Framework::React {
            assert_eq!(
                lower_many_server_functions_for_file(&targeted, Syntax::Ts, file),
                Err(ServerFunctionLoweringError::UnsupportedModule)
            );
        }
    }
}

#[test]
fn multi_action_rejects_opaque_middleware_graphs() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        import { privateValue } from './value.server';
        const leaf = middleware({ type: 'function' }).client(({ next }) => next());
        const branch = middleware({ type: 'function' }).middleware([leaf]);
        export const first = make().middleware([branch]).handler(() => privateValue());
        export const second = make().middleware([leaf]).handler(() => 2);
        export const plain = make().handler(() => 3);
    ";
    assert!(lower_many_server_functions_for_file(source, Syntax::Ts, "src/actions.ts").is_ok());
    for rejected in [
        source.replace("[branch]", "[...branch]"),
        source.replace("[branch]", "[branch, branch]"),
        source.replace("[branch]", "[leaf]"),
        source.replace("[branch]", "[opaque()]"),
        source.replace("middleware([leaf]);", "middleware([branch]);"),
        source.replace("next()", "next({ sendContext: { privateValue } })"),
        source.replace("next()", "next({ sendContext: { first } })"),
        source.replace("next()", "next({ sendContext: { leaf } })"),
        source.replace("next()", "eval('leaf')"),
        source.replace("() => 2", "() => leaf"),
        source.replace("() => 3", "() => middleware"),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&rejected, Syntax::Ts, "src/actions.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
    }
}

#[test]
fn server_targets_project_proven_runtime_middleware_choices() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const before = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { before: true } }));
        const left = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { left: true } }));
        const right = middleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-right' } }));
        const group = middleware({ type: 'function' }).middleware([before, true ? left : right]);
        export const lookup = make().middleware([false ? group : left]).handler(() => 'private-handler');
    ";
    let browser = lower_browser_caller(source, Syntax::Ts, "lookup-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "lookup-id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "lookup-id", "action.ts").unwrap();
    for code in [&browser, &ssr, &provider.code] {
        assert!(code.contains(".middleware([before, true ? left : right])"));
        assert!(code.contains(".middleware([false ? group : left]).handler("));
    }
    for caller in [&browser, &ssr] {
        assert!(caller.contains("left: true"));
        assert!(!caller.contains("private-"));
    }
    assert!(provider.code.contains("private-right"));

    for unsupported in [
        source.replace("left : right", "left : unknown()"),
        source.replace("true ? left", "choose(left) ? left"),
        source.replace("true ? left", "choose() ? left"),
        source.replace("before, true ? left : right", "left, true ? left : right"),
    ] {
        assert!(lower_browser_caller(&unsupported, Syntax::Ts, "lookup-id".into()).is_err());
    }
}

#[test]
fn multi_action_projects_proven_runtime_middleware_choices() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const before = middleware({ type: 'function' }).client(({ next }) => next());
        const left = middleware({ type: 'function' }).client(({ next }) => next());
        const right = middleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-right' } }));
        const group = middleware({ type: 'function' }).middleware([before, true ? left : right]);
        export const first = make().middleware([false ? group : left, right]).handler(() => 'private-first');
        export const second = make().middleware([right, left]).handler(() => 'private-second');
    ";
    let file = "action.ts";
    let baseline = lower_many_server_functions_for_file(
        &source
            .replace("true ? left : right", "left")
            .replace("false ? group : left", "group"),
        Syntax::Ts,
        file,
    )
    .unwrap();
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, file).unwrap();
    assert_eq!(lowered.providers.len(), baseline.providers.len());
    for (provider, baseline) in lowered.providers.iter().zip(&baseline.providers) {
        assert_eq!(provider.binding, baseline.binding);
        assert_eq!(provider.id, baseline.id);
        assert!(provider.provider.code.contains("private-right"));
        assert!(
            provider
                .provider
                .code
                .contains(&format!("private-{}", provider.binding))
        );
    }
    for caller in [&lowered.browser, &lowered.ssr] {
        assert_eq!(caller.matches("const group =").count(), 1);
        assert!(caller.contains(".middleware([before, true ? left : right])"));
        for (binding, middleware, provider) in [
            (
                "first",
                "false ? group : left, right",
                &lowered.providers[0],
            ),
            ("second", "right, left", &lowered.providers[1]),
        ] {
            assert!(caller.contains(&format!(
                "export const {binding} = make().middleware([{middleware}]).handler(__forgeCallerRpc(\"{}\"));",
                provider.id
            )));
        }
        assert!(!caller.contains("private-"));
    }
    for unsupported in [
        source.replace("left : right", "left : unknown()"),
        source.replace("true ? left", "choose(left) ? left"),
        source.replace("[before, true", "[left, true"),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&unsupported, Syntax::Ts, file),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
}

#[test]
fn projects_statically_proven_conditional_middleware_arrays() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const client = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = middleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const group = middleware({ type: 'function' }).middleware((true) ? [client, server] : [client]);
        export const first = make().middleware(false ? [] : [group]).handler(() => 'private-first');
    ";
    let nested = ".middleware((true) ? [client, server] : [client])";
    let roots = ".middleware(false ? [] : [group]).handler(";
    let browser = lower_browser_caller(source, Syntax::Ts, "first-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "first-id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "first-id", "action.ts").unwrap();
    let multi = format!(
        "{source}\nexport const second = make().middleware([group]).handler(() => 'private-second');"
    );
    let lowered = lower_many_server_functions_for_file(&multi, Syntax::Ts, "action.ts").unwrap();
    for caller in [&browser, &ssr, &lowered.browser, &lowered.ssr] {
        assert!(caller.contains(nested));
        assert!(caller.contains(roots));
        assert_eq!(caller.matches("client-effect").count(), 1);
        assert!(!caller.contains("private-"));
    }
    assert!(provider.code.contains(nested));
    assert!(provider.code.contains(roots));
    assert!(provider.code.contains("private-middleware"));
    assert!(provider.code.contains("private-first"));
    assert_eq!(lowered.providers.len(), 2);
    assert!(lowered.providers[0].provider.code.contains(roots));
    assert!(lowered.providers[1].provider.code.contains(nested));
    assert!(
        lowered.providers[1]
            .provider
            .code
            .contains("private-second")
    );

    let nested_choice = source.replace(": [client]", ": [false ? client : server]");
    assert!(lower_browser_caller(&nested_choice, Syntax::Ts, "first-id".into()).is_ok());

    for rejected in [
        source.replace("(true)", "choose()"),
        source.replace(": [client]", ": makeArray()"),
        source.replace(": [client]", ": [client, client]"),
    ] {
        assert_eq!(
            lower_browser_caller(&rejected, Syntax::Ts, "first-id".into()),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
}

#[test]
fn projects_environment_helpers_inside_server_function_handlers() {
    let source = r"
        import { createServerFn, createIsomorphicFn } from '@tanstack/react-start';
        export const first = createServerFn().handler(() => createIsomorphicFn().client(() => 'client-branch').server(() => 'server-branch')());
    ";
    let lowered =
        lower_many_server_functions_for_file(source, Syntax::Ts, "src/action.ts").unwrap();
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(!caller.contains("client-branch"));
        assert!(!caller.contains("server-branch"));
    }
    let provider = &lowered.providers[0].provider.code;
    assert!(provider.contains("server-branch"));
    assert!(!provider.contains("client-branch"));
    assert!(!provider.contains("createIsomorphicFn"));
}

#[test]
fn projects_same_module_environment_helper_captured_by_handler() {
    let source = r"
        import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
        const value = createServerOnlyFn(() => 'private-environment-value');
        export const action = createServerFn().handler(() => value());
    ";
    let lowered =
        lower_many_server_functions_for_file(source, Syntax::Ts, "src/actions.ts").unwrap();
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(!caller.contains("private-environment-value"));
        assert!(!caller.contains("const value"));
    }
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-environment-value")
    );
    assert!(lowered.providers[0].provider.code.contains("const value"));

    let isomorphic = source
        .replace("createServerOnlyFn", "createIsomorphicFn")
        .replace(
            "createIsomorphicFn(() => 'private-environment-value')",
            "createIsomorphicFn().client(() => 'client-private').server(() => 'private-environment-value')",
        );
    let lowered =
        lower_many_server_functions_for_file(&isomorphic, Syntax::Ts, "src/actions.ts").unwrap();
    for output in [
        &lowered.browser,
        &lowered.ssr,
        &lowered.providers[0].provider.code,
    ] {
        assert!(!output.contains("client-private"));
    }
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-environment-value")
    );

    for rejected in [
        source.replace("const value =", "export const value ="),
        source.replace("const value =", "let value ="),
        source.replace(
            "() => value()",
            "() => { value = () => 'changed'; return value(); }",
        ),
        source.replace(
            "export const action",
            "const escaped = value;\n        export const action",
        ),
        source.replace(
            ".handler(() => value())",
            ".validator(value).handler(() => value())",
        ),
        source.replace(
            "const value = createServerOnlyFn(() => 'private-environment-value');",
            "const value = arbitrary('private-environment-value');",
        ),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&rejected, Syntax::Ts, "src/actions.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
}

#[test]
fn handler_environment_projection_preserves_mixed_graphs_and_rejects_opaque_uses() {
    let source = r"
        import { createMiddleware, createServerFn, createIsomorphicFn as iso } from '@tanstack/vue-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-effect' } }));
        export const first = createServerFn().middleware([client, server]).handler(() => iso().client(() => 'client-branch').server(() => 'server-branch')());
    ";
    let lower = |text| {
        lower_many_server_functions_for_file_for_framework(
            text,
            Syntax::Ts,
            "src/action.ts",
            Framework::Vue,
        )
    };
    let lowered = lower(source).unwrap();
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains("client-effect"));
        assert!(!caller.contains("private-effect"));
        assert!(!caller.contains("server-branch"));
    }
    assert!(lowered.providers[0].provider.code.contains("server-branch"));
    assert!(!lowered.providers[0].provider.code.contains("client-branch"));
    let multi = format!(
        "{source}\nexport const second = createServerFn().middleware([client]).handler(() => iso().client(() => 'second-client').server(() => 'second-server')());"
    );
    let lowered = lower(&multi).unwrap();
    assert_eq!(lowered.providers.len(), 2);
    assert!(lowered.providers[0].provider.code.contains("server-branch"));
    assert!(!lowered.providers[0].provider.code.contains("second-server"));
    assert!(lowered.providers[1].provider.code.contains("second-server"));
    assert!(!lowered.providers[1].provider.code.contains("server-branch"));
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains("client-effect"));
        assert!(!caller.contains("client-branch"));
        assert!(!caller.contains("server-branch"));
        assert!(!caller.contains("second-client"));
        assert!(!caller.contains("second-server"));
    }
    let opaque = source.replace(
        "next({ sendContext: { marker: 'client-effect' } })",
        "iso().client(() => next()).server(() => next())()",
    );
    assert_eq!(
        lower(&opaque),
        Err(ServerFunctionLoweringError::UnsupportedModule)
    );

    let namespace = source
        .replace(
            "import { createMiddleware, createServerFn, createIsomorphicFn as iso }",
            "import * as start from '@tanstack/vue-start';\n        import { createMiddleware, createServerFn, createIsomorphicFn as iso }",
        )
        .replace(
            "next({ sendContext: { marker: 'client-effect' } })",
            "start.createIsomorphicFn().client(() => next()).server(() => next({ context: { secret: 'namespace-private' } }))()",
        );
    assert!(
        forge_start_compiler::transform_environment_functions(
            &namespace,
            Syntax::Ts,
            Framework::Vue,
            forge_start_compiler::EnvironmentTarget::Server,
        )
        .is_ok()
    );
    assert_eq!(
        lower(&namespace),
        Err(ServerFunctionLoweringError::UnsupportedModule)
    );
}

#[test]
fn projects_negated_alias_in_mixed_middleware_graph() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-effect' } }));
        const flag = true;
        export const first = createServerFn().middleware(!flag ? [client] : [server]).handler(() => 'private-handler');
    ";
    let lowered =
        lower_many_server_functions_for_file(source, Syntax::Ts, "src/action.ts").unwrap();
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains("!flag ? [client] : [server]"));
        assert!(caller.contains("client-effect"));
        assert!(!caller.contains("private-"));
    }
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-effect")
    );
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-handler")
    );
}

#[test]
fn rejects_unstable_mixed_middleware_predicates_for_both_callers() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next());
        const choice = globalThis.flip && true;
        export const first = createServerFn().middleware(choice ? [client, server] : [server]).handler(() => 1);
    ";
    for dynamic in [
        source.to_owned(),
        source
            .replace("const choice = globalThis.flip && true;", "")
            .replace("choice ? [client, server]", "globalThis.flip ? [client, server]"),
        source.replace(
            "export const first = createServerFn().middleware(choice ? [client, server] : [server])",
            "const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, server] : [server]);\n        export const first = createServerFn().middleware([group])",
        ),
    ] {
        assert_eq!(
            lower_browser_caller(&dynamic, Syntax::Ts, "first-id".into()),
            Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
        );
        assert_eq!(
            lower_ssr_caller(&dynamic, Syntax::Ts, "first-id"),
            Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
        );
        assert_eq!(
            lower_many_server_functions_for_file(&dynamic, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
        );
    }

    let stable = source.replace("globalThis.flip", "true || false");
    assert!(lower_browser_caller(&stable, Syntax::Ts, "first-id".into()).is_ok());
    assert!(lower_ssr_caller(&stable, Syntax::Ts, "first-id").is_ok());
    assert!(lower_many_server_functions_for_file(&stable, Syntax::Ts, "action.ts").is_ok());
}

#[test]
fn projects_logical_combinations_of_proven_mixed_middleware_predicates() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-effect' } }));
        const flag = true;
        const choice = (flag && false) || (true ?? false);
        export const first = createServerFn().middleware(choice ? [client, server] : [server, client]).handler(() => 'private-handler');
        export const second = createServerFn().middleware((!false && true) ? [client] : [server]).handler(() => 'private-second');
    ";
    let lowered =
        lower_many_server_functions_for_file(source, Syntax::Ts, "src/action.ts").unwrap();
    for code in [
        &lowered.browser,
        &lowered.ssr,
        &lowered.providers[0].provider.code,
    ] {
        let flag = code.find("const flag = true;").unwrap();
        let choice = code
            .find("const choice = (flag && false) || (true ?? false);")
            .unwrap();
        let selector = code
            .find("choice ? [client, server] : [server, client]")
            .unwrap();
        assert!(flag < choice && choice < selector);
    }
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains("!false && true"));
        assert!(caller.contains("client-effect"));
        assert!(!caller.contains("private-"));
    }
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-effect")
    );
    assert!(!lowered.providers[1].provider.code.contains("const choice"));

    let single = source.split_once("export const second").unwrap().0;
    let browser = lower_browser_caller(single, Syntax::Ts, "first-id".into()).unwrap();
    let ssr = lower_ssr_caller(single, Syntax::Ts, "first-id").unwrap();
    let provider = lower_server_provider(single, Syntax::Ts, "first-id", "src/action.ts").unwrap();
    for code in [&browser, &ssr, &provider.code] {
        assert!(code.contains("(flag && false) || (true ?? false)"));
    }
    for caller in [&browser, &ssr] {
        assert!(!caller.contains("private-"));
    }

    for unsupported in [
        source.replace("flag && false", "flag && choose()"),
        source.replace("flag && false", "flag && privateValue"),
        source.replace("!false && true", "!false && choose()"),
        source.replace("!false && true", "!false && privateValue"),
        source.replace("const flag =", "let flag ="),
        source.replace("const flag =", "const globalThis = {}; const flag ="),
        source.replace("flag && false", "flag && globalThis[privateValue]"),
        source.replace("flag && false", "flag && (globalThis.second = true)"),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&unsupported, Syntax::Ts, "src/action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
}

#[test]
fn boolean_comparison_selectors_project_proven_operands() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-effect' } }));
        const flag = true;
        const choice = (flag === (!false)) !== (false || false);
        export const first = createServerFn().middleware(choice ? [client, server] : [server]).handler(() => 'private-handler');
        export const second = createServerFn().middleware((false !== true) === true ? [client] : [server]).handler(() => 'private-second');
    ";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    for code in [
        &lowered.browser,
        &lowered.ssr,
        &lowered.providers[0].provider.code,
    ] {
        let flag = code.find("const flag = true;").unwrap();
        let choice = code
            .find("const choice = (flag === (!false)) !== (false || false);")
            .unwrap();
        let selector = code.find("choice ? [client, server] : [server]").unwrap();
        assert!(flag < choice && choice < selector);
    }
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains("(false !== true) === true"));
        assert!(!caller.contains("private-"));
    }
    let single = source.split_once("export const second").unwrap().0;
    for code in [
        lower_browser_caller(single, Syntax::Ts, "first-id".into()).unwrap(),
        lower_ssr_caller(single, Syntax::Ts, "first-id").unwrap(),
        lower_server_provider(single, Syntax::Ts, "first-id", "action.ts")
            .unwrap()
            .code,
    ] {
        assert!(code.contains("(flag === (!false)) !== (false || false)"));
    }
    for expression in [
        "((flag === true) || globalThis.mustNotRun) === true",
        "((flag === false) && globalThis.mustNotRun) === false",
        "((flag !== false) || globalThis.mustNotRun) !== false",
        "((flag !== true) && globalThis.mustNotRun) !== true",
    ] {
        let variant = single.replace("(flag === (!false)) !== (false || false)", expression);
        let browser = lower_browser_caller(&variant, Syntax::Ts, "first-id".into()).unwrap();
        let ssr = lower_ssr_caller(&variant, Syntax::Ts, "first-id").unwrap();
        for code in [&browser, &ssr] {
            assert!(code.contains(expression));
            assert!(!code.contains("private-"));
        }
    }
}

#[test]
fn boolean_comparison_selectors_reject_unsafe_operands_and_eager_aliases() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const flag = true;
        const choice = (true || flag) === true;
        export const first = createServerFn().middleware(choice ? [client] : []).handler(() => 1);
    ";
    for expression in [
        "true === globalThis.getter",
        "globalThis.getter !== true",
        "true !== (false || globalThis.getter)",
        "false === choose()",
        "choose() !== false",
        "(true || choose()) === true",
        "true === (false && choose())",
        "true == true",
        "true != true",
        "true === 1",
    ] {
        let unsupported = source.replace(
            "(true || flag) === true",
            &format!("flag && ({expression})"),
        );
        assert_eq!(
            lower_many_server_functions_for_file(&unsupported, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{unsupported}"
        );
    }
    let eager = source.replace("const flag = true;", "const flag = globalThis.getter;");
    for result in [
        lower_browser_caller(&eager, Syntax::Ts, "first-id".into()).map(|_| ()),
        lower_ssr_caller(&eager, Syntax::Ts, "first-id").map(|_| ()),
        lower_many_server_functions_for_file(&eager, Syntax::Ts, "action.ts").map(|_| ()),
    ] {
        assert_eq!(
            result,
            Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate)
        );
    }
}

#[test]
fn projects_shared_short_circuited_dynamic_predicates() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const choice = true || globalThis.mustNotRun;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, server] : [server]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware(false && globalThis.mustNotRun ? [server] : [group]).handler(() => 'private-second');
    ";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    for code in [&lowered.browser, &lowered.ssr] {
        assert!(code.contains("true || globalThis.mustNotRun"));
        assert!(code.contains("false && globalThis.mustNotRun"));
        assert!(!code.contains("private-"));
    }
    for provider in &lowered.providers {
        assert!(
            provider
                .provider
                .code
                .contains("true || globalThis.mustNotRun")
        );
    }
    for unsafe_source in [
        source.replace(
            "true || globalThis.mustNotRun",
            "false || globalThis.mustNotRun",
        ),
        source.replace(
            "false && globalThis.mustNotRun",
            "true && globalThis.mustNotRun",
        ),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&unsafe_source, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
        );
    }
}

#[test]
fn rejects_eager_dynamic_aliases_in_short_circuited_predicates() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const flag = globalThis.getter;
        const choice = true || flag;
        export const first = createServerFn().middleware(choice ? [client] : []).handler(() => 1);
    ";
    assert_eq!(
        lower_browser_caller(source, Syntax::Ts, "first-id".into()),
        Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
    );
    assert_eq!(
        lower_ssr_caller(source, Syntax::Ts, "first-id"),
        Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
    );
    assert_eq!(
        lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
    );
}

#[test]
fn shares_dynamic_predicate_aliases_only_for_matching_client_middleware_graphs() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const flag = globalThis.flip;
        const choice = flag && true;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 1);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    for dynamic in [
        source.to_owned(),
        source
            .replace("const flag = globalThis.flip;", "")
            .replace("flag && true", "globalThis.flip && true"),
        source.replace("flag && true", "!flag || false"),
        source.replace("flag && true", "flag ?? false"),
        source.replace(
            ".client(({ next }) => next())",
            ".server(({ next }) => next())",
        ),
    ] {
        let unshared = dynamic.replace(
            "export const second = createServerFn().middleware([group])",
            "export const second = createServerFn().middleware([client])",
        );
        if dynamic.contains(".client(") {
            assert_eq!(
                lower_many_server_functions_for_file(&unshared, Syntax::Ts, "action.ts"),
                Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
            );
            assert!(
                lower_many_server_functions_for_file(&dynamic, Syntax::Ts, "action.ts").is_ok()
            );
            continue;
        }
        assert!(lower_many_server_functions_for_file(&unshared, Syntax::Ts, "action.ts").is_ok());
        assert_eq!(
            lower_many_server_functions_for_file(&dynamic, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
    for initializer in [
        "true",
        "!false",
        "true && false",
        "false || true",
        "true ?? false",
    ] {
        let stable = source.replace("globalThis.flip", initializer);
        assert!(lower_many_server_functions_for_file(&stable, Syntax::Ts, "action.ts").is_ok());
    }
}

#[test]
fn shared_dynamic_ssr_retains_middleware_and_validator_without_browser_leaks() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const choice = globalThis.choice;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, server] : [server]);
        export const first = createServerFn().middleware([group]).validator((value) => 'private-validator:' + value).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    assert!(!lowered.browser.contains("private-"));
    assert!(lowered.ssr.contains("private-middleware"));
    assert!(lowered.ssr.contains("private-validator"));
    assert!(!lowered.ssr.contains("private-first"));
    assert!(!lowered.ssr.contains("private-second"));
    let imported = source
        .replace(
            "const client =",
            "import { secret } from './private.server';\n        const client =",
        )
        .replace("'private-middleware'", "secret");
    assert_eq!(
        lower_many_server_functions_for_file(&imported, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport),
    );
}

#[test]
fn shared_dynamic_middleware_allows_literal_numeric_indices() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client((args) => typeof args.middleware[0].options.middleware[1].options.server);
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.choice ? [client, server] : [server]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let string_indices = source.replace("[0]", "['0']").replace("[1]", "['1']");
    assert!(lower_many_server_functions_for_file(&string_indices, Syntax::Ts, "action.ts").is_ok());
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    assert!(!lowered.browser.contains("private-"));
    assert!(lowered.ssr.contains("private-middleware"));
    assert!(!lowered.ssr.contains("private-first"));
    assert!(!lowered.ssr.contains("private-second"));
    for expression in [
        "process.getBuiltinModule('module')[0]",
        "args.middleware[globalThis.index]",
    ] {
        let unsafe_source = source.replace(
            "args.middleware[0].options.middleware[1].options.server",
            expression,
        );
        assert_eq!(
            lower_many_server_functions_for_file(&unsafe_source, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport),
        );
    }
}

#[test]
fn rejects_shared_dynamic_predicates_in_distinct_action_guards() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const flag = globalThis.flip;
        const choice = !flag || false;
        export const first = createServerFn().middleware(choice ? [client] : []).handler(() => 1);
        export const second = createServerFn().middleware(choice ? [] : [client]).handler(() => 2);
    ";
    assert_eq!(
        lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
    );

    let independent = source.replace(
        "middleware(choice ? [] : [client])",
        "middleware(globalThis.other ? [] : [client])",
    );
    assert_eq!(
        lower_many_server_functions_for_file(&independent, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
    );

    let stable = source.replace("globalThis.flip", "true && !false");
    assert!(lower_many_server_functions_for_file(&stable, Syntax::Ts, "action.ts").is_ok());
}

#[test]
fn shares_dynamic_middleware_provider_across_actions() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-value' } }));
        const choice = globalThis.flip && true;
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, server] : [server]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    assert_eq!(lowered.providers.len(), 2);
    assert!(!lowered.browser.contains("private-"));
    assert!(lowered.ssr.contains("private-value"));
    assert!(!lowered.ssr.contains("private-first"));
    assert!(!lowered.ssr.contains("private-second"));
    for caller in [&lowered.browser, &lowered.ssr] {
        assert_eq!(caller.matches("globalThis.flip").count(), 1);
    }
    let canonical = &lowered.providers[0];
    assert_eq!(
        canonical.provider.code.matches("globalThis.flip").count(),
        1
    );
    assert!(
        canonical
            .provider
            .code
            .contains("first_createServerFn_handler")
    );
    assert!(
        canonical
            .provider
            .code
            .contains("second_createServerFn_handler")
    );
    assert!(
        lowered.providers[1]
            .provider
            .code
            .contains(&format!("forge-start:provider:{}", canonical.id))
    );
}

#[test]
fn shared_dynamic_providers_reject_escaped_process_capabilities() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let mut missed = Vec::new();
    for expression in [
        "((process) => process.mainModule.require('./action'))(process.getBuiltinModule('node:process'))",
        "((global) => global.process.mainModule.require('./action'))(process.getBuiltinModule('node:process').getBuiltinModule('node:vm').runInThisContext('globalThis'))",
        "process.getBuiltinModule('node:vm').runInThisContext('1')",
        "process.getBuiltinModule('vm')['runInNewContext']('1')",
        "(() => { const builtin = process.getBuiltinModule('node:vm'); return builtin.compileFunction('return 1'); })()",
        "process.getBuiltinModule(globalThis.builtinName).runInThisContext('1')",
    ] {
        if lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        ) != Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport)
        {
            missed.push(expression);
        }
    }
    assert!(missed.is_empty(), "missed escaped capabilities: {missed:?}");
}

#[test]
fn shared_dynamic_providers_reject_dynamic_function_alias_access() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let mut missed = Vec::new();
    for expression in [
        "(() => { const fn = () => 1; return fn[globalThis.key]('return 1')(); })()",
        "(() => { const fn = () => 1; const alias = fn; return alias['con' + 'structor']('return 1')(); })()",
        "((fn) => fn[globalThis.key]('return 1')())(() => 1)",
        "(() => { let fn; fn = () => 1; return fn[globalThis.key]('return 1')(); })()",
        "(true ? (() => 1) : (() => 2))[globalThis.key]('return 1')()",
        "(() => ({ fn: () => 1 }))().fn[globalThis.key]('return 1')()",
        "(() => { const object = { fn: () => 1 }; return object.fn[globalThis.key]('return 1')(); })()",
        "((process) => process.fn[globalThis.key]('return 1')())({ fn: () => 1 })",
        "(() => { const object = { Module: () => 1 }; return object.Module[globalThis.key]('return 1')(); })()",
        "(() => { const object = { nested: {} }; object.nested = () => 1; return object.nested[globalThis.key]('return 1')(); })()",
        "(() => { const object = { nested: {} }; const alias = object; alias.nested = () => 1; return object.nested[globalThis.key]('return 1')(); })()",
        "(() => { const object = { nested: {} }; const alias = object.nested; alias.fn = () => 1; object.nested = alias.fn; return object.nested[globalThis.key]('return 1')(); })()",
        "(() => { const object = { nested: {}, fn: () => 1 }; const alias = object.nested; alias.__proto__ = object.fn; return object.nested[globalThis.key]('return 1')(); })()",
        "(() => { const object = { nested: {}, change() { this.nested = () => 1; } }; object.change(); return object.nested[globalThis.key]('return 1')(); })()",
    ] {
        if lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        ) != Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport)
        {
            missed.push(expression);
        }
    }
    assert!(
        missed.is_empty(),
        "missed dynamic function access: {missed:?}"
    );
}

#[test]
fn shared_dynamic_providers_preserve_safe_shadowing_and_reads() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    for expression in [
        "((process) => process.mainModule.require(1))({ mainModule: { require: (value: number) => value } })",
        "((global) => global.process[global.key])({ key: 'value', process: { value: 1 } })",
        "(() => { const object = { value: 1 }; return object[globalThis.key]; })()",
        "process.env[globalThis.key]",
        "process.getBuiltinModule('node:path').basename('/tmp/action')",
    ] {
        lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        )
        .unwrap_or_else(|error| panic!("{expression}: {error:?}"));
    }
}

#[test]
fn shared_dynamic_providers_reject_server_only_node_path_imports() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { join as serverJoin } from 'node:path';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => serverJoin('private-first', 'value'));
        export const second = createServerFn().middleware([group]).handler(() => serverJoin('private-second', 'value'));
    ";
    assert!(lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").is_err());
}

#[test]
fn shared_dynamic_providers_reject_nested_runtime_module_loads() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(async () => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    for expression in [
        "(await import('./action')).first === first",
        "(await import(globalThis.path)).first === first",
        "require('./action').first === first",
        "require(globalThis.path).first === first",
        "module.require('./action').first === first",
        "globalThis['require'](globalThis.path).first === first",
        "((loader) => loader('./action'))(require)",
        "(({ require: loader }) => loader('./action'))(module)",
        "({ nested: () => import('./other') })",
        "(() => ({ nested: () => require(globalThis.path) }))()",
    ] {
        let input = source.replace("HANDLER", expression);
        assert_eq!(
            lower_many_server_functions_for_file(&input, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport),
            "{expression}",
        );
    }
    let second_handler = source
        .replace("HANDLER", "1")
        .replace("handler(() => 2)", "handler(() => require('./action'))");
    assert_eq!(
        lower_many_server_functions_for_file(&second_handler, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport),
    );
    assert!(
        lower_many_server_functions_for_file(
            &source.replace("HANDLER", "1"),
            Syntax::Ts,
            "action.ts",
        )
        .is_ok()
    );
    assert!(
        lower_many_server_functions_for_file(
            &source.replace("HANDLER", "((module) => module.value)({ value: 1 })"),
            Syntax::Ts,
            "action.ts",
        )
        .is_ok()
    );
}

#[test]
fn shared_dynamic_providers_allow_own_primitive_constructor_properties() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let mut rejected = Vec::new();
    for expression in [
        "({ constructor: 42 }).constructor",
        "({ constructor: 42 })['constructor']",
        "({ constructor: 'value' }).constructor",
        "({ constructor: true }).constructor",
        "({ constructor: null }).constructor",
        "({ constructor: 42n }).constructor",
        "({ other: 'safe', 'constructor': 42 }).constructor",
    ] {
        let result = lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        );
        if result.is_err() {
            rejected.push((expression, result));
        }
    }
    assert!(rejected.is_empty(), "rejected own primitives: {rejected:?}");
}

#[test]
fn shared_dynamic_providers_reject_unproven_constructor_properties() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    for expression in [
        "({ constructor: () => 1 }).constructor",
        "({ constructor: {} }).constructor",
        "((value) => ({ constructor: value }).constructor)(42)",
        "({ constructor: globalThis.value }).constructor",
        "({ constructor: globalThis.value })['constructor']",
        "({ ['constructor']: 42 }).constructor",
        "({ ['constructor']: 42 })['constructor']",
        "({ constructor: 42, ['other']: 1 }).constructor",
        "({ constructor: 42, ...{} }).constructor",
        "({ constructor: 42, ...{} })['constructor']",
        "({ constructor: 42, get value() { return 1 } }).constructor",
        "({ constructor: 42, set value(value) {} }).constructor",
        "({ constructor: 42, method() {} }).constructor",
        "((value) => ({ constructor: 42, value }).constructor)(1)",
        "({ constructor: 42, constructor: () => 1 }).constructor",
        "({ constructor: () => 1, constructor: 42 }).constructor",
        "({ constructor: 1, constructor: 42 }).constructor",
        "({ constructor: 1, constructor: 42 })['constructor']",
        "({ __proto__: null, constructor: 42 }).constructor",
        "({ __proto__: null, constructor: 42 })['constructor']",
        "({ '__proto__': null, constructor: 42 }).constructor",
        "({ constructor: 42 }).constructor.constructor",
        "(() => { const value = ({ constructor: 42 }).constructor; return value.constructor; })()",
        "(() => { const value = { constructor: 42 }; return value.constructor; })()",
        "(() => { const ctor = (() => {}).constructor; return ctor; })()",
        "(() => {}).constructor('return require(\"./action\")')()",
        "(() => {})[globalThis.key]('return require(\"./action\")')()",
        "((loader) => loader('./action'))(require)",
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(
                &source.replace("HANDLER", expression),
                Syntax::Ts,
                "action.ts",
            ),
            Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport),
            "{expression}",
        );
    }
}

#[test]
fn shared_dynamic_providers_guard_process_main_module_capabilities() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let mut missed = Vec::new();
    for expression in [
        "(process).mainModule['requ' + 'ire']('./actions.ts')",
        "((process).mainModule).require('./actions.ts')",
        "(globalThis).process.mainModule['requ' + 'ire']('./actions.ts')",
        "(globalThis.process).mainModule.require('./actions.ts')",
        "(global.process)['mainModule'][globalThis.key]('./actions.ts')",
        "(globalThis.global).process.mainModule.children[0]['requ' + 'ire']('./actions.ts')",
        "globalThis.global.process[globalThis.key][globalThis.key]('./actions.ts')",
        "globalThis[globalThis.key][globalThis.key][globalThis.key]('./actions.ts')",
        "process['main' + 'Module']['requ' + 'ire']('./actions.ts')",
        "(() => { const runtime = (globalThis.process); return runtime.mainModule.require('./actions.ts'); })()",
        "(() => { const root = globalThis.global; const runtime = root.process; return runtime.mainModule.require('./actions.ts'); })()",
        "(() => { const entry = process.mainModule; return entry.require('./actions.ts'); })()",
        "(() => { const { mainModule: entry } = process; return entry.require('./actions.ts'); })()",
        "(() => { let entry; entry = (process).mainModule; return entry[globalThis.key]('./actions.ts'); })()",
        "((entry) => entry[globalThis.key]('./actions.ts'))((process).mainModule)",
        "(() => { const getter = (process).getBuiltinModule; return getter('module')[globalThis.key]('./actions.ts'); })()",
        "(process).getBuiltinModule('module').Module.Module[globalThis.key]('./actions.ts')",
        "(() => { const runtime = process[globalThis.key]; return runtime[globalThis.key]('./actions.ts'); })()",
        "process[(() => { throw new Error('must not execute'); })()][globalThis.key]('./actions.ts')",
    ] {
        if lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        ) != Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport)
        {
            missed.push(expression);
        }
    }
    assert!(missed.is_empty(), "missed process capabilities: {missed:?}");
    for expression in [
        "(process).env[globalThis.key]",
        "(globalThis.process).env.PATH",
        "(global.process).version",
        "((process) => process.mainModule['require'](1))({ mainModule: { require: (value: number) => value } })",
        "((process) => process.mainModule.require(1))({ mainModule: { require: (value: number) => value } })",
        "((process) => process.getBuiltinModule('module').require(1))({ getBuiltinModule: () => ({ require: (value: number) => value }) })",
        "((global) => global.process.mainModule.require(1))({ process: { mainModule: { require: (value: number) => value } } })",
        "((globalThis) => globalThis.process[globalThis.key])({ key: 'value', process: { value: 1 } })",
    ] {
        lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        )
        .unwrap_or_else(|error| panic!("{expression}: {error:?}"));
    }
}

#[test]
fn shared_dynamic_providers_guard_direct_runtime_loader_capabilities() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let mut missed = Vec::new();
    for expression in [
        "(() => { const { require: loader } = globalThis; return loader('./action'); })()",
        "(() => { let loader; ({ require: loader } = globalThis); return loader('./action'); })()",
        "process.getBuiltinModule('module')._load('./action')",
        "process.getBuiltinModule('module')['_load']('./action')",
        "globalThis.process.getBuiltinModule('node:module')._load('./action')",
        "(() => { const { createRequire: load } = process.getBuiltinModule('module'); return load(import.meta.url)('./actions.ts').first === first; })()",
        "(() => { const { ['createRequire']: load } = process.getBuiltinModule('module'); return load(import.meta.url)('./actions.ts'); })()",
        "process.getBuiltinModule('module')['create' + 'Require'](import.meta.url)('node:path')",
        "process.getBuiltinModule('node:module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('node:module').Module[`createRequire`](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module')['Module'][`create${'Require'}`](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module').Module.Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('node:module').Module.Module.Module[`createRequire`](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module')['Module'].Module[`create${'Require'}`](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module').Module.Module[globalThis.loaderName](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module').Module.Module._load('./actions.ts')",
        "process.getBuiltinModule('module').Module.Module._cache",
        "process.getBuiltinModule('module').Module.Module.prototype",
        "process.getBuiltinModule('module').Module.Module['default']",
        "(process.getBuiltinModule('module').Module).Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module')?.Module?.Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "(() => { const loader = process.getBuiltinModule('module').Module.Module; return loader[globalThis.loaderName](import.meta.url)('./actions.ts'); })()",
        "(() => { const { [globalThis.loaderName]: load } = process.getBuiltinModule('module').Module.Module; return load(import.meta.url)('./actions.ts'); })()",
        "((loader) => loader[globalThis.loaderName](import.meta.url)('./actions.ts'))(process.getBuiltinModule('module').Module.Module)",
        "(() => { let loader; loader = process.getBuiltinModule('module').Module.Module; return loader[globalThis.loaderName](import.meta.url)('./actions.ts'); })()",
        "process.getBuiltinModule('module').Module.Module[(() => { throw new Error('must not execute'); })()]",
        "import('node:module')",
        "process.getBuiltinModule('module').Module._load('./actions.ts')",
        "process.getBuiltinModule('node:module').Module[globalThis.loaderName](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('node:module').Module[(() => { throw new Error('must not execute'); })()](import.meta.url)('./actions.ts')",
        "process.getBuiltinModule('module')['Mod' + 'ule']['create' + 'Require'](import.meta.url)('./actions.ts')",
        "(() => { const { [globalThis.loaderName]: load } = process.getBuiltinModule('module').Module; return load(import.meta.url)('./actions.ts'); })()",
        "(() => { const loader = process.getBuiltinModule('module').Module; return loader[globalThis.loaderName](import.meta.url)('./actions.ts'); })()",
        "(() => { const loader = process.getBuiltinModule('module')['Module']; return loader[globalThis.loaderName](import.meta.url)('./actions.ts'); })()",
        "(() => { const builtin = process.getBuiltinModule('module'); const load = builtin['_lo' + 'ad']; return load('./action'); })()",
        "(() => { const builtin = process.getBuiltinModule('node:module'); const load = builtin['create' + 'Require']; return load(import.meta.url)('./action'); })()",
        "(() => { const builtin = process['getBuiltinModule']('module'); return builtin['_lo' + 'ad']('./action'); })()",
        "(() => { let builtin; builtin = process.getBuiltinModule('module'); return builtin['_lo' + 'ad']('./action'); })()",
        "((builtin) => builtin['_lo' + 'ad']('./action'))(process.getBuiltinModule('module'))",
        "(() => { const get = process.getBuiltinModule; return get('module')['_lo' + 'ad']('./action'); })()",
        "(() => { const get = process['getBuiltinModule']; return get('node:module')['create' + 'Require'](import.meta.url)('./action'); })()",
        "(() => { const { getBuiltinModule: get } = process; return get('module')['_lo' + 'ad']('./action'); })()",
        "(() => { const runtime = process; return runtime.getBuiltinModule('module')['_lo' + 'ad']('./action'); })()",
        "(() => { const runtime = globalThis.process; return runtime.getBuiltinModule('module')['_lo' + 'ad']('./action'); })()",
        "(() => { const runtime = globalThis['process']; return runtime.getBuiltinModule('module')['_lo' + 'ad']('./action'); })()",
        "process.getBuiltinModule('module')[globalThis.loaderName](import.meta.url)('node:path')",
        "globalThis['process'].getBuiltinModule('module')[globalThis.loaderName](import.meta.url)('node:path')",
        "(() => { const { ['create' + 'Require']: load } = process.getBuiltinModule('module'); return load(import.meta.url)('node:path'); })()",
        "(() => { const { [globalThis.loaderName]: load } = process.getBuiltinModule('module'); return load(import.meta.url)('node:path'); })()",
        "(() => { let load; ({ [globalThis.loaderName]: load } = process.getBuiltinModule('module')); return load(import.meta.url)('node:path'); })()",
        "(({ [globalThis.loaderName]: load }) => load(import.meta.url)('node:path'))(process.getBuiltinModule('module'))",
        "((ignored, { [globalThis.loaderName]: load }) => load(import.meta.url)('node:path'))(...[0], process.getBuiltinModule('module'))",
        "(({ createRequire: load }) => load(import.meta.url)('./actions.ts'))(process.getBuiltinModule('module'))",
        "((ignored, { createRequire: load }) => load(import.meta.url)('./actions.ts'))(...[0, process.getBuiltinModule('module')], { createRequire: (value) => value })",
        "(() => { let load; ({ createRequire: load } = process.getBuiltinModule('module')); return load(import.meta.url)('./actions.ts'); })()",
        "(() => { let createRequire; ({ createRequire } = process.getBuiltinModule('module')); return createRequire(import.meta.url)('./actions.ts'); })()",
        "((source) => { const { createRequire: load } = source; return load(import.meta.url)('./actions.ts'); })(process.getBuiltinModule('module'))",
        "globalThis.module.createRequire('/tmp/action')('./action')",
        "globalThis.eval(\"require('./action')\")",
        "globalThis['Function'](\"return require('./action')\")()",
        "(0, eval)(\"require('./action')\")",
        "Function(\"return require('./action')\")()",
        "new Function(\"return require('./action')\")()",
        "(() => {}).constructor(\"return require('./action')\")()",
        "({}).constructor.constructor(\"return import('./action')\")()",
        "(() => {})['constructor'](\"return require('./action')\")()",
        "(() => {})[globalThis.constructorName](\"return require('./action')\")()",
        "globalThis[globalThis.loaderName]('./action')",
    ] {
        let result = lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        );
        if result != Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport) {
            missed.push(expression);
        }
    }
    assert!(
        missed.is_empty(),
        "missed direct runtime loaders: {missed:?}"
    );
    let direct_eval = source.replace("HANDLER", "eval(\"require('./action')\")");
    assert!(lower_many_server_functions_for_file(&direct_eval, Syntax::Ts, "action.ts").is_err());
}

#[test]
fn shared_dynamic_providers_guard_global_object_loader_capabilities() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => HANDLER);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let mut missed = Vec::new();
    for expression in [
        "global.process.getBuiltinModule('module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "globalThis.global.process.getBuiltinModule('module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "globalThis['global']['process'].getBuiltinModule('node:module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "global.globalThis.global.globalThis.process.getBuiltinModule('module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "(globalThis.global).global['globalThis'].process.getBuiltinModule('module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
        "(() => { const runtime = global.process; return runtime.getBuiltinModule('module')['create' + 'Require'](import.meta.url)('./actions.ts'); })()",
        "(() => { const root = globalThis.global; return root.process.getBuiltinModule('module')['create' + 'Require'](import.meta.url)('./actions.ts'); })()",
        "(() => { const root = global; return root.process.getBuiltinModule('module')['create' + 'Require'](import.meta.url)('./actions.ts'); })()",
        "(() => { const root = (globalThis.global.globalThis); return root.process.getBuiltinModule('module')['create' + 'Require'](import.meta.url)('./actions.ts'); })()",
        "(() => { const { process: runtime } = global.globalThis; return runtime.getBuiltinModule('module')['create' + 'Require'](import.meta.url)('./actions.ts'); })()",
        "globalThis.global['glob' + 'al'].process.getBuiltinModule('module').Module['create' + 'Require'](import.meta.url)('./actions.ts')",
    ] {
        let result = lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        );
        if result != Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport) {
            missed.push(expression);
        }
    }
    assert!(
        missed.is_empty(),
        "missed global runtime loaders: {missed:?}"
    );
}

#[test]
fn shared_dynamic_providers_reject_aliased_create_require_imports() {
    let source = r"
        import { createRequire as load } from 'node:module';
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => load(import.meta.url)('./actions.ts').first);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    assert_eq!(
        lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::SharedDynamicMiddlewareRuntimeImport),
    );
}

#[test]
fn shared_dynamic_providers_allow_safe_local_loader_names_and_types() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => { type Require = typeof require; type GlobalRequire = typeof globalThis.require; type ModuleLoader = (typeof process)['getBuiltinModule']; type Local = ({ createRequire }: { createRequire: (value: number) => number }) => number; return HANDLER; });
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    for expression in [
        "((require) => require(1))((value: number) => value)",
        "((module) => module.value)({ value: 1 })",
        "((Function) => Function(1))((value: number) => value)",
        "((globalThis) => globalThis[globalThis.key])({ key: 'value', value: 1 })",
        "((global) => global.process.getBuiltinModule('module').Module[global.key])({ key: 'answer', process: { getBuiltinModule: () => ({ Module: { answer: 42 } }) } })",
        "((globalThis) => globalThis.global.process.getBuiltinModule('module').Module[globalThis.key])({ key: 'answer', global: { process: { getBuiltinModule: () => ({ Module: { answer: 42 } }) } } })",
        "global.unrelated.value",
        "globalThis.global.unrelated.value",
        "(global).unrelated.value",
        "(globalThis.global).unrelated.value",
        "(globalThis.global.process).env[globalThis.key]",
        "global.globalThis.global.unrelated[globalThis.key]",
        "global.process.env[globalThis.key]",
        "globalThis.global.process.getBuiltinModule('node:path').Module[globalThis.key]",
        "(({ key, value }) => value[key])({ key: 'answer', value: { answer: 42 } })",
        "(() => { const { [globalThis.key]: value } = { answer: 42 }; return value; })()",
        "process.env[globalThis.key]",
        "({ Module: { answer: 42 } }).Module['ans' + 'wer']",
        "((process) => process.getBuiltinModule('module').Module[process.key])({ key: 'answer', getBuiltinModule: () => ({ Module: { answer: 42 } }) })",
        "process.getBuiltinModule('node:path').sep",
        "process.getBuiltinModule('node:path')['basename']('/tmp/action')",
        "process.getBuiltinModule('node:path').Module[globalThis.key]",
        "process.getBuiltinModule('node:module').Module['builtinModules']",
        "process.getBuiltinModule('node:module').Module.builtinModules",
        "process.getBuiltinModule('node:module').Module.Module.builtinModules",
        "process.getBuiltinModule('node:module').Module.Module['builtinModules']",
        "process.getBuiltinModule('node:path').Module.Module[globalThis.key]",
        "({ Module: { Module: { answer: 42 } } }).Module.Module[globalThis.key]",
        "((process) => process.getBuiltinModule('module').Module.Module[process.key])({ key: 'answer', getBuiltinModule: () => ({ Module: { Module: { answer: 42 } } }) })",
        "(() => { const builtin = process.getBuiltinModule('node:path'); return builtin.basename('/tmp/action'); })()",
        "(() => { const builtin = process['getBuiltinModule']('path'); return builtin.basename('/tmp/action'); })()",
        "process.getBuiltinModule('module').builtinModules",
        "((process) => process.getBuiltinModule('module')[process.key])({ key: 'answer', getBuiltinModule: () => ({ answer: 42 }) })",
        "((process) => process.getBuiltinModule('module')._load(42))({ getBuiltinModule: () => ({ _load: (value: number) => value }) })",
        "((process) => process.getBuiltinModule('module')['_load'](42))({ getBuiltinModule: () => ({ _load: (value: number) => value }) })",
        "(() => { const { require: loader } = { require: (value: number) => value }; return loader(1); })()",
        "(() => { const { createRequire: load } = { createRequire: (value: number) => value }; return load(1); })()",
        "(({ createRequire: load }) => load(1))({ createRequire: (value: number) => value })",
    ] {
        let result = lower_many_server_functions_for_file(
            &source.replace("HANDLER", expression),
            Syntax::Ts,
            "action.ts",
        );
        let lowered = result.unwrap_or_else(|error| panic!("{expression}: {error:?}"));
        assert!(!lowered.browser.contains("private-second"), "{expression}");
        assert!(!lowered.ssr.contains("private-second"), "{expression}");
    }
}

#[test]
fn shared_dynamic_providers_allow_inline_types_in_start_import() {
    let source = r"
        import { type createServerFn as ServerFactory, createMiddleware, createServerFn as make, type Payload as Data } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = make().middleware([group]).handler(() => 'private-first');
        export const second = make().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    assert_eq!(lowered.providers.len(), 2);
    for caller in [&lowered.browser, &lowered.ssr] {
        assert_eq!(caller.matches("globalThis.flip").count(), 1);
        assert!(!caller.contains("private-"));
        assert!(caller.contains("make"));
    }
    assert_eq!(
        lowered.providers[0]
            .provider
            .code
            .matches("globalThis.flip")
            .count(),
        1
    );

    for unsupported in [
        source.replace("type Payload as Data", "type Payload as Data, extraRuntime"),
        source.replace(
            "import { type createServerFn",
            "import defaultExport, { type createServerFn",
        ),
        source.replace("createServerFn as make", "type createServerFn as make"),
    ] {
        assert!(
            lower_many_server_functions_for_file(&unsupported, Syntax::Ts, "action.ts").is_err(),
            "accepted unsupported import: {unsupported}"
        );
    }
}

#[test]
fn shared_dynamic_providers_reject_runtime_imports_without_affecting_isolated_modules() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.flip ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 1);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let runtime = source
        .replace(
            "const client =",
            "import { value } from './benign.server';\nconst client =",
        )
        .replace("handler(() => 1)", "handler(() => value())");
    let error = lower_many_server_functions_for_file(&runtime, Syntax::Ts, "action.ts")
        .expect_err("shared provider with runtime import must be rejected");
    assert!(
        error
            .to_string()
            .contains("shared dynamic middleware cannot use runtime imports")
    );

    for declaration in [
        "import * as runtimeModule from 'node:module';",
        "import { createRequire } from 'module';",
        "import 'node:module';",
    ] {
        let direct_import =
            source.replace("const client =", &format!("{declaration}\nconst client ="));
        assert!(
            lower_many_server_functions_for_file(&direct_import, Syntax::Ts, "action.ts").is_err(),
            "accepted {declaration}",
        );
    }

    let inline_type = source.replace(
        "const client =",
        "import { type Payload } from './types';\nconst client =",
    );
    let error = lower_many_server_functions_for_file(&inline_type, Syntax::Ts, "action.ts")
        .expect_err("inline type import is conservatively treated as a runtime import");
    assert!(
        error
            .to_string()
            .contains("shared dynamic middleware cannot use runtime imports")
    );

    let type_only = source.replace(
        "const client =",
        "import type { Payload } from './types';\nconst client =",
    );
    assert!(lower_many_server_functions_for_file(&type_only, Syntax::Ts, "action.ts").is_ok());
    let nonshared = r"
        import { createServerFn } from '@tanstack/react-start';
        import { value } from './benign.server';
        export const first = createServerFn().handler(() => value());
        export const second = createServerFn().handler(() => value());
    ";
    let nonshared_result = lower_many_server_functions_for_file(nonshared, Syntax::Ts, "action.ts");
    assert!(nonshared_result.is_ok(), "{nonshared_result:?}");
    let isolated = "import { createServerFn } from '@tanstack/react-start'; import { value } from './benign.server'; export const first = createServerFn().handler(() => value());";
    assert!(lower_many_server_functions_for_file(isolated, Syntax::Ts, "action.ts").is_ok());
}

fn assert_mapped_selector_preserves_shared_provider(source: &str) {
    for value in ["true", "false"] {
        let browser_source = format!("export const enabled = {value};");
        let synthetic = source.replace(
            "import { enabled as choice } from './selector';",
            "const choice = globalThis.__forgeSelector;",
        );
        let baseline =
            lower_many_server_functions_for_file(&synthetic, Syntax::Ts, "src/actions.ts").unwrap();
        let result = forge_start_compiler::lower_many_mapped_middleware_selector(
            source,
            &browser_source,
            &browser_source,
            Syntax::Ts,
            "src/actions.ts",
            Framework::React,
        )
        .unwrap();
        assert_eq!(result.providers.len(), 2);
        assert_eq!(
            result
                .providers
                .iter()
                .map(|provider| &provider.id)
                .collect::<Vec<_>>(),
            baseline
                .providers
                .iter()
                .map(|provider| &provider.id)
                .collect::<Vec<_>>()
        );
        assert!(result.browser.contains(&format!("const choice = {value}")));
        assert!(
            result.browser.find("const choice").unwrap()
                < result.browser.find("const client").unwrap()
        );
        assert!(!result.browser.contains("./selector"));
        assert!(!result.browser.contains("private-"));
        assert!(!result.browser.contains("__forgeSelector"));
        assert!(!result.ssr.contains("private-"));
        assert!(result.ssr.contains(&format!("const choice = {value};")));
        assert!(result.providers[0].provider.code.contains(&format!("const choice = {value};")));
        assert!(!result.ssr.contains("./selector"));
        assert!(!result.providers[0].provider.code.contains("./selector"));
        assert!(
            result.providers[0]
                .provider
                .code
                .find(&format!("const choice = {value};"))
                .unwrap()
                < result.providers[0]
                    .provider
                    .code
                    .find("const client")
                    .unwrap()
        );
        assert!(
            result.providers[1]
                .provider
                .code
                .contains(&result.providers[0].id)
        );
    }
}

#[test]
fn mapped_selector_lowering_preserves_distinct_browser_and_server_values() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { choose } from './selector';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(choose ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let browser = "export const choose = true;";
    let server = "export const choose = false;";
    let lowered = forge_start_compiler::lower_many_mapped_middleware_selector(
        source,
        browser,
        server,
        Syntax::Ts,
        "src/actions.ts",
        Framework::React,
    )
    .unwrap();
    assert!(lowered.browser.contains("const choose = true;"));
    assert!(lowered.ssr.contains("const choose = false;"));
}

#[test]
fn mapped_selector_lowering_validates_sources_and_preserves_shared_provider() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { enabled as choice } from './selector';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    assert_mapped_selector_preserves_shared_provider(source);
    for browser in [
        "export const other = true;",
        "export let enabled = true;",
        "export const enabled = true; sideEffect();",
        "export const enabled = !false;",
        "export const enabled = true, other = false;",
        "const enabled = true; export { enabled };",
        "export default true;",
        "export const enabled = true; import './side-effect';",
        "export const enabled = true; enabled = false;",
    ] {
        assert!(
            forge_start_compiler::lower_many_mapped_middleware_selector(
                source,
                browser,
                browser,
                Syntax::Ts,
                "src/actions.ts",
                Framework::React
            )
            .is_err(),
            "{browser}"
        );
    }
    for escaped in [
        source.replace("const client =", "console.log(choice); const client ="),
        source.replace("'private-first'", "choice"),
        source.replace("choice ? [client]", "choice.value ? [client]"),
    ] {
        assert!(
            forge_start_compiler::lower_many_mapped_middleware_selector(
                &escaped,
                "export const enabled = true;",
                "export const enabled = true;",
                Syntax::Ts,
                "src/actions.ts",
                Framework::React
            )
            .is_err()
        );
    }
    let import_first = source.replace("import { createMiddleware, createServerFn } from '@tanstack/react-start';\n        import { enabled as choice } from './selector';", "import { enabled as choice } from './selector';\n        import { createMiddleware, createServerFn } from '@tanstack/react-start';");
    assert!(
        forge_start_compiler::lower_many_mapped_middleware_selector(
            &import_first,
            "export const enabled = false;",
            "export const enabled = false;",
            Syntax::Ts,
            "src/actions.ts",
            Framework::React
        )
        .is_ok()
    );
}

#[test]
fn mapped_selector_keeps_server_secrets_out_of_browser_output() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { enabled as choice } from './selector';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client, server] : [server]);
        export const first = createServerFn().middleware([group]).validator((value) => 'private-validator:' + value).handler(() => 'private-first');
        export const second = createServerFn().middleware([group]).handler(() => 'private-second');
    ";
    let lowered = forge_start_compiler::lower_many_mapped_middleware_selector(
        source,
        "export const enabled = false;",
        "export const enabled = false;",
        Syntax::Ts,
        "action.ts",
        Framework::React,
    )
    .unwrap();
    assert!(!lowered.browser.contains("private-"));
    assert!(lowered.ssr.contains("private-middleware"));
    assert!(lowered.ssr.contains("private-validator"));
    assert!(!lowered.ssr.contains("private-first"));
    assert!(lowered.providers[0].provider.code.contains("private-first"));
}

#[test]
fn imported_selector_proof_does_not_enable_lowering() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { enabled as choice } from './selector';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(choice ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 1);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let plan = {
        let owned_source = source.to_owned();
        analyze_imported_middleware_selector(&owned_source, Syntax::Ts, Framework::React).unwrap()
    };
    assert_eq!(plan.import_specifier(), "./selector");
    assert_eq!(plan.imported_name(), "enabled");
    assert_eq!(plan.local_binding(), "choice");
    assert_eq!(
        slice(source, plan.import_span()),
        "import { enabled as choice } from './selector';"
    );
    assert_eq!(slice(source, plan.module_span()), "'./selector'");
    assert_eq!(slice(source, plan.imported_span()), "enabled");
    assert_eq!(
        slice(source, plan.import_specifier_span()),
        "enabled as choice"
    );
    assert_eq!(slice(source, plan.binding_span()), "choice");
    assert_eq!(plan.selector_spans().len(), 1);
    assert_eq!(slice(source, plan.selector_spans()[0]), "choice");
    assert!(lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").is_err());
}

#[test]
fn shares_dynamic_selectors_in_matching_middleware_graphs() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware((globalThis.flip && true) ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(() => 1);
        export const second = createServerFn().middleware([group]).handler(() => 2);
    ";
    let unshared = source.replace(
        "export const second = createServerFn().middleware([group])",
        "export const second = createServerFn().middleware([client])",
    );
    assert_eq!(
        lower_many_server_functions_for_file(&unshared, Syntax::Ts, "action.ts"),
        Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
    );
    assert!(lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").is_ok());
    let stable = source.replace("globalThis.flip", "true");
    assert!(lower_many_server_functions_for_file(&stable, Syntax::Ts, "action.ts").is_ok());
}

#[test]
fn projects_slot_choices_inside_whole_array_choices() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-effect' } }));
        const tail = createMiddleware({ type: 'function' }).server(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(true ? [false ? client : server, tail] : [server, tail]);
        export const first = createServerFn().middleware([group]).handler(() => 'private-first');
        export const second = createServerFn().handler(() => 'private-second');
    ";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, "action.ts").unwrap();
    let expression = "true ? [false ? client : server, tail] : [server, tail]";
    for code in [
        &lowered.browser,
        &lowered.ssr,
        &lowered.providers[0].provider.code,
    ] {
        assert!(code.contains(expression));
        assert_eq!(code.matches("const client =").count(), 1);
    }
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains("client-effect"));
        assert!(!caller.contains("private-"));
    }
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("private-effect")
    );
    assert!(!lowered.providers[1].provider.code.contains(expression));

    for dynamic in [
        source.replace("true ? [false ?", "globalThis.outer ? [false ?"),
        source.replace("[false ?", "[globalThis.inner ?"),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&dynamic, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnstableMiddlewarePredicate),
        );
        let shared = dynamic.replace(
            "export const second = createServerFn().handler(",
            "export const second = createServerFn().middleware([group]).handler(",
        );
        assert!(lower_many_server_functions_for_file(&shared, Syntax::Ts, "action.ts").is_ok());
    }
    for rejected in [
        source.replace("client : server, tail", "client : tail, tail"),
        source.replace("[false ?", "[choose() ?"),
        source.replace("[false ?", "[globalThis[secret] ?"),
    ] {
        assert_eq!(
            lower_many_server_functions_for_file(&rejected, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
}

#[test]
fn projects_runtime_whole_array_middleware_choices() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const client = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = middleware({ type: 'function' }).server(({ next }) => next({ context: { secret: 'private-middleware' } }));
        const group = middleware({ type: 'function' }).middleware((true /* keep */) ? [client, server] : [server, client]);
        export const first = make().middleware(false ? [group] : []).handler(() => 'private-first');
    ";
    let nested = ".middleware((true /* keep */) ? [client, server] : [server, client])";
    let roots = ".middleware(false ? [group] : []).handler(";
    let browser = lower_browser_caller(source, Syntax::Ts, "first-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "first-id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "first-id", "action.ts").unwrap();
    let multi =
        format!("{source}\nexport const second = make().middleware([client]).handler(() => 2);");
    let lowered = lower_many_server_functions_for_file(&multi, Syntax::Ts, "action.ts").unwrap();
    for caller in [&browser, &ssr, &lowered.browser, &lowered.ssr] {
        assert!(caller.contains(nested));
        assert!(caller.contains(roots));
        assert_eq!(caller.matches("client-effect").count(), 1);
        assert!(!caller.contains("private-"));
    }
    assert!(provider.code.contains(nested));
    assert!(provider.code.contains(roots));
    assert!(lowered.providers[0].provider.code.contains(roots));
    assert!(!lowered.providers[1].provider.code.contains(nested));
}

#[test]
fn projects_proven_whole_array_predicate_aliases_in_source_order() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const client = middleware({ type: 'function' }).client(({ next }) => next());
        const flag = (true /* snapshot */);
        const group = middleware({ type: 'function' }).middleware(flag ? [client] : []);
        const pick = (flag);
        export const first = make().middleware(pick ? [group] : [client]).handler(() => 'private-first');
    ";
    let file = "action.ts";
    let browser = lower_browser_caller(source, Syntax::Ts, "first-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "first-id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "first-id", file).unwrap();
    let multi =
        format!("{source}\nexport const second = make().middleware([client]).handler(() => 2);");
    let lowered = lower_many_server_functions_for_file(&multi, Syntax::Ts, file).unwrap();
    for code in [
        &browser,
        &ssr,
        &lowered.browser,
        &lowered.ssr,
        &provider.code,
        &lowered.providers[0].provider.code,
    ] {
        let client = code.find("const client =").unwrap();
        let flag = code.find("const flag = (true /* snapshot */);").unwrap();
        let group = code.find(".middleware(flag ? [client] : [])").unwrap();
        let pick = code.find("const pick = (flag);").unwrap();
        let action = code.find(".middleware(pick ? [group] : [client])").unwrap();
        assert!(client < flag && flag < group && group < pick && pick < action);
        assert_eq!(code.matches("const flag =").count(), 1);
    }
    let second = &lowered.providers[1].provider.code;
    assert!(!second.contains("const flag ="));
    assert!(!second.contains("const pick ="));

    for unsupported in [
        source.replace("const flag", "let flag"),
        source.replace("true /* snapshot */", "choose() /* snapshot */"),
        source.replace("true /* snapshot */", "pick /* snapshot */"),
        source.replace("const flag", "const globalThis = true; const flag"),
        source.replace("const flag", "const unused = globalThis.other; const flag"),
        source.replace("const flag", "const flag: boolean"),
    ] {
        assert_eq!(
            lower_browser_caller(&unsupported, Syntax::Ts, "first-id".into()),
            Err(ServerFunctionLoweringError::UnsupportedModule),
        );
    }
}

#[test]
fn keeps_opaque_whole_array_choices_only_in_server_only_providers() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        import { choose } from './choice.server';
        const left = middleware({ type: 'function' }).server(({ next }) => next());
        const right = middleware({ type: 'function' }).server(({ next }) => next());
        const group = middleware({ type: 'function' }).middleware(choose() ? [left] : [right]);
        export const first = make().middleware(choose() ? [group] : []).handler(() => 1);
    ";
    let file = "action.ts";
    let browser = lower_browser_caller(source, Syntax::Ts, "first-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "first-id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "first-id", file).unwrap();
    let multi = format!(
        "{}\nexport const second = make().middleware([client]).handler(() => 2);",
        source.replace("export const first", "const client = middleware({ type: 'function' }).client(({ next }) => next());\nexport const first")
    );
    let lowered = lower_many_server_functions_for_file(&multi, Syntax::Ts, file).unwrap();
    for caller in [
        &browser,
        &ssr,
        &lowered.browser,
        &lowered.ssr,
        &lowered.providers[1].provider.code,
    ] {
        assert!(!caller.contains("choose"));
        assert!(!caller.contains("choice.server"));
    }
    for code in [&provider.code, &lowered.providers[0].provider.code] {
        assert!(code.contains("from './choice.server'"));
        assert!(code.contains(".middleware(choose() ? [left] : [right])"));
        assert!(code.contains(".middleware(choose() ? [group] : [])"));
    }
    assert_eq!(
        lower_many_server_functions_for_file(
            &multi.replace("middleware([client])", "middleware([client, group])"),
            Syntax::Ts,
            file,
        ),
        Err(ServerFunctionLoweringError::UnsupportedModule),
    );
}

#[test]
fn multi_action_keeps_opaque_predicates_only_in_providers() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        import { choose } from './choice.server';
        const left = middleware({ type: 'function' }).server(({ next }) => next());
        const right = middleware({ type: 'function' }).server(({ next }) => next());
        const client = middleware({ type: 'function' }).client(({ next }) => next());
        const group = middleware({ type: 'function' }).middleware([choose() ? left : right]);
        export const first = make().middleware([group]).handler(() => 1);
        export const second = make().middleware([client]).handler(() => 2);
    ";
    let file = "action.ts";
    let lowered = lower_many_server_functions_for_file(source, Syntax::Ts, file).unwrap();
    for caller in [&lowered.browser, &lowered.ssr] {
        assert!(caller.contains(".middleware([client]).handler("));
        assert!(!caller.contains("choose"));
        assert!(!caller.contains("choice.server"));
        assert!(!caller.contains("group"));
    }
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("from './choice.server'")
    );
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("[choose() ? left : right]")
    );
    assert!(!lowered.providers[1].provider.code.contains("choose"));
    assert_eq!(
        lower_many_server_functions_for_file(
            &source.replace("middleware([client])", "middleware([client, group])"),
            Syntax::Ts,
            file,
        ),
        Err(ServerFunctionLoweringError::UnsupportedModule)
    );
}

#[test]
fn server_targets_keep_opaque_predicates_only_for_server_only_graphs() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        import { choose } from './choice.server';
        const left = middleware({ type: 'function' }).server(({ next }) => next());
        const right = middleware({ type: 'function' }).server(({ next }) => next());
        export const lookup = make().middleware([choose() ? left : right]).handler(() => 1);
    ";
    let browser = lower_browser_caller(source, Syntax::Ts, "lookup-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "lookup-id").unwrap();
    for caller in [&browser, &ssr] {
        assert!(!caller.contains(".middleware("));
        assert!(!caller.contains("choice.server"));
    }
    let provider = lower_server_provider(source, Syntax::Ts, "lookup-id", "action.ts").unwrap();
    assert!(provider.code.contains("from './choice.server'"));
    assert!(
        provider
            .code
            .contains(".middleware([choose() ? left : right])")
    );

    for unsupported in [
        source.replacen(".server(", ".client(", 1),
        source.replace("choose()", "choose(left)"),
        source.replace("left : right", "left : choose()"),
    ] {
        assert_eq!(
            lower_server_provider(&unsupported, Syntax::Ts, "lookup-id", "action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
    }
}

#[test]
fn mixed_middleware_keeps_server_callback_imports_private_and_ordered() {
    let source = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        import { readSecret } from './secret.server';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-effect' } }));
        const server = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { secret: readSecret() } }));
        const group = createMiddleware({ type: 'function' }).middleware([server, client]);
        export const first = createServerFn().middleware([client, group]).handler(() => 'private-handler');
    ";
    let multi = format!(
        "{source}\nexport const second = createServerFn().middleware([group, client]).handler(() => 2);"
    );
    let browser = lower_browser_caller(source, Syntax::Ts, "first-id".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "first-id").unwrap();
    let provider = lower_server_provider(source, Syntax::Ts, "first-id", "action.ts").unwrap();
    let lowered = lower_many_server_functions_for_file(&multi, Syntax::Ts, "action.ts").unwrap();
    for caller in [&browser, &ssr, &lowered.browser, &lowered.ssr] {
        assert!(caller.contains("client-effect"));
        assert!(caller.contains(".middleware([server, client])"));
        assert!(caller.contains(".middleware([client, group]).handler("));
        assert!(!caller.contains("readSecret"));
        assert!(!caller.contains("secret.server"));
    }
    assert!(
        lowered
            .browser
            .contains(".middleware([group, client]).handler(")
    );
    for code in [
        &provider.code,
        &lowered.providers[0].provider.code,
        &lowered.providers[1].provider.code,
    ] {
        assert!(code.contains("from './secret.server'"));
        assert!(code.contains("secret: readSecret()"));
        assert!(code.contains(".middleware([server, client])"));
    }

    for rejected in [
        source.replace("marker: 'client-effect'", "marker: readSecret()"),
        source.replace("[server, client]", "[readSecret() ? server : client]"),
        source.replace("[client, group]", "[readSecret(), group]"),
        source.replace("[client, group]", "[readSecret, group]"),
        source.replace("'./secret.server'", "'./secret'"),
    ] {
        assert_eq!(
            lower_browser_caller(&rejected, Syntax::Ts, "first-id".into()),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
        assert_eq!(
            lower_ssr_caller(&rejected, Syntax::Ts, "first-id"),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
        assert_eq!(
            lower_server_provider(&rejected, Syntax::Ts, "first-id", "action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
        let rejected_multi = format!(
            "{rejected}\nexport const second = createServerFn().middleware([group, client]).handler(() => 2);"
        );
        assert_eq!(
            lower_many_server_functions_for_file(&rejected_multi, Syntax::Ts, "action.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule)
        );
    }
}

#[test]
fn server_targets_project_nested_client_middleware_without_private_captures() {
    let source = r"
        import { createMiddleware as middleware, createServerFn as make } from '@tanstack/react-start';
        const leaf = middleware({ type: 'function' }).client(({ next }) => next({ sendContext: { marker: 'client-marker' } }));
        const branch = middleware({ type: 'function' }).middleware([leaf]).server(({ next }) => next({ context: { secret: 'private-marker' } }));
        const group = middleware({ type: 'function' }).middleware([branch, leaf]);
        function validate(data: unknown) { return data ?? 'private-validator'; }
        export const lookup = make().validator(validate).middleware([group]).handler(({ data }) => data);
    ";
    let browser = lower_browser_caller(source, Syntax::Ts, "lookup".into()).unwrap();
    let ssr = lower_ssr_caller(source, Syntax::Ts, "lookup").unwrap();
    for (caller, rpc) in [(browser, "createClientRpc"), (ssr, "createSsrRpc")] {
        assert!(caller.contains("client-marker"));
        assert!(caller.contains(".middleware([leaf])"));
        assert!(caller.contains(".middleware([branch, leaf])"));
        assert!(caller.contains(&format!(".middleware([group]).handler({rpc}(")));
        assert!(!caller.contains("private-marker"));
        assert!(!caller.contains("private-validator"));
        analyze_server_functions(&caller, Syntax::Ts).unwrap();
    }
    let provider = lower_server_provider(source, Syntax::Ts, "lookup", "src/lookup.ts").unwrap();
    assert!(provider.code.contains("private-marker"));
    assert!(
        provider
            .code
            .contains(".validator(validate).middleware([group])")
    );

    for (framework, name) in [(Framework::Vue, "vue"), (Framework::Solid, "solid")] {
        let start = format!("@tanstack/{name}-start");
        let targeted = source.replace("@tanstack/react-start", &start);
        let lowered = lower_many_server_functions_for_file_for_framework(
            &targeted,
            Syntax::Ts,
            "src/lookup.ts",
            framework,
        )
        .unwrap();
        for (caller, rpc) in [(&lowered.browser, "client-rpc"), (&lowered.ssr, "ssr-rpc")] {
            assert!(caller.contains(&format!("{start}/{rpc}")));
            assert!(caller.contains("client-marker"));
            assert!(caller.contains(".middleware([branch, leaf])"));
            assert!(!caller.contains("private-marker"));
            assert!(!caller.contains("private-validator"));
        }
        assert!(
            lowered.providers[0]
                .provider
                .code
                .contains(&format!("{start}/server-rpc"))
        );
        assert!(
            lowered.providers[0]
                .provider
                .code
                .contains("private-marker")
        );
    }

    for rejected in [
        source.replace("[leaf]", "[group]"),
        source.replace("[branch, leaf]", "[unknown]"),
        source.replace("[branch, leaf]", "[branch, branch]"),
        source.replace("[branch, leaf]", "[...branch]"),
        source.replace("[group]", "[branch]"),
        source.replace("'client-marker'", "validate('client-marker')"),
        source.replace("'client-marker'", "eval('validate')"),
        source.replace(".client(({ next })", ".client(({ next }: any)"),
    ] {
        assert_eq!(
            lower_browser_caller(&rejected, Syntax::Ts, "lookup".into()),
            Err(BrowserCallerError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_ssr_caller(&rejected, Syntax::Ts, "lookup"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
        assert_eq!(
            lower_server_provider(&rejected, Syntax::Ts, "lookup", "src/lookup.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{rejected}"
        );
    }
}

#[test]
fn server_targets_split_the_implementation_and_use_the_official_rpcs() {
    for (options, method) in [("", "GET"), ("{ method: 'POST' }", "POST")] {
        let handler = "async ({ data }: { data: string }) => /* keep */ <div>caf\u{e9}{data}</div>";
        let source = format!(
            "import {{ createServerFn as make }} from '@tanstack/react-start';\n\
             export const lookup = make({options}).handler({handler});"
        );
        let id = "lookup-v1_A";
        let provider = lower_server_provider(&source, Syntax::Tsx, id, "src/lookup.tsx").unwrap();
        let ssr = lower_ssr_caller(&source, Syntax::Tsx, id).unwrap();
        let browser = lower_browser_caller(&source, Syntax::Tsx, id.into()).unwrap();

        assert_eq!(
            ssr,
            browser
                .replace("client-rpc", "ssr-rpc")
                .replace("createClientRpc", "createSsrRpc")
        );
        assert!(ssr.contains(&format!("method: \"{method}\"")));
        assert!(!ssr.contains(handler));
        assert!(!browser.contains(handler));
        assert_eq!(provider.export_name, "lookup_createServerFn_handler");
        assert!(provider.code.contains("@tanstack/react-start/server-rpc"));
        assert!(provider.code.contains("createServerRpc"));
        assert!(
            provider.code.contains(
                "{ id: \"lookup-v1_A\", name: \"lookup\", filename: \"src/lookup.tsx\" }"
            )
        );
        assert!(provider.code.contains("lookup.__executeServer("));
        assert!(provider.code.contains(&format!("make({options}).handler(")));
        assert!(
            provider
                .code
                .contains(&format!(".handler(__forgeExtractedRpc, {handler})"))
        );
        assert_eq!(provider.code.matches(handler).count(), 1);
        assert!(!provider.code.contains("export const lookup"));
        assert!(
            provider
                .code
                .contains(&format!(" as {} }};", provider.export_name))
        );
        analyze_server_functions(&provider.code, Syntax::Tsx).unwrap();
    }
}

#[test]
fn server_targets_keep_inline_validators_only_in_the_provider() {
    let prefix = "import { createServerFn as make } from '@tanstack/react-start';
                  export const lookup = make({ method: 'POST' })";
    let handler = "({ data }: { data: string }) => 'handler-only:' + data";
    let caller_source = format!("{prefix}.handler(() => 0);");
    let id = "lookup-v1_A";
    let browser = lower_browser_caller(&caller_source, Syntax::Ts, id.into()).unwrap();
    let ssr = lower_ssr_caller(&caller_source, Syntax::Ts, id).unwrap();

    for validator in [
        "async (value: string) => 'validator-only:' + value.trim()",
        "function normalize(value: string) { return 'validator-only:' + value.trim(); }",
    ] {
        let source = format!("{prefix}.validator({validator}).handler({handler});");
        assert_eq!(
            lower_browser_caller(&source, Syntax::Ts, id.into()).unwrap(),
            browser
        );
        assert_eq!(lower_ssr_caller(&source, Syntax::Ts, id).unwrap(), ssr);

        let provider = lower_server_provider(&source, Syntax::Ts, id, "src/lookup.ts").unwrap();
        assert_eq!(provider.export_name, "lookup_createServerFn_handler");
        assert!(provider.code.contains("lookup.__executeServer(options)"));
        assert!(provider.code.contains(&format!(
            "make({{ method: 'POST' }}).validator({validator}).handler(__forgeExtractedRpc, {handler})"
        )));
        assert_eq!(provider.code.matches(validator).count(), 1);
        assert_eq!(provider.code.matches(handler).count(), 1);
        analyze_server_functions(&provider.code, Syntax::Ts).unwrap();
    }
}

#[test]
fn server_targets_keep_named_validators_only_in_the_provider() {
    let import = "import { createServerFn as make } from '@tanstack/react-start';";
    let baseline = format!("{import} export const lookup = make().handler(() => 0);");
    let id = "lookup";
    let browser = lower_browser_caller(&baseline, Syntax::Ts, id.into()).unwrap();
    let ssr = lower_ssr_caller(&baseline, Syntax::Ts, id).unwrap();
    let chain = "make().validator(normalize).handler(({ data }) => data);";

    for validator in [
        "function normalize(input: string) { return input.trim(); }",
        "const normalize = async (input: string) => input.trim();",
        "const normalize = function (input: string) { return input.trim(); };",
    ] {
        let source = format!("{import}\n{validator}\nexport const lookup = {chain}");
        assert_eq!(
            lower_browser_caller(&source, Syntax::Ts, id.into()).unwrap(),
            browser
        );
        assert_eq!(lower_ssr_caller(&source, Syntax::Ts, id).unwrap(), ssr);

        let provider = lower_server_provider(&source, Syntax::Ts, id, "src/lookup.ts").unwrap();
        assert_eq!(provider.export_name, "lookup_createServerFn_handler");
        assert_eq!(provider.code.matches(validator).count(), 1);
        let declaration = provider.code.find(validator).unwrap();
        let action = provider.code.find("const lookup = make()").unwrap();
        assert!(declaration < action);
        assert!(provider.code.contains("lookup.__executeServer(options)"));
        assert!(
            provider
                .code
                .contains(".validator(normalize).handler(__forgeExtractedRpc, ({ data }) => data)")
        );
        analyze_server_functions(&provider.code, Syntax::Ts).unwrap();
    }
}

#[test]
fn server_targets_provider_avoids_name_capture_and_quotes_metadata() {
    let source = r"
        import { createServerFn as __forgeServerRpc } from '@tanstack/react-start';
        export const lookup = __forgeServerRpc().handler(function () {
            return [__forgeServerRpc, \u005f_forgeExtractedRpc, lookup];
        });
    ";
    let provider =
        lower_server_provider(source, Syntax::Ts, "lookup", "dir\\quote\"\n\u{2028}.ts").unwrap();
    assert!(
        provider
            .code
            .contains("createServerRpc as __forgeServerRpc_")
    );
    assert!(
        provider
            .code
            .contains("const __forgeExtractedRpc_ = __forgeServerRpc_(")
    );
    assert!(
        provider
            .code
            .contains(r#"filename: "dir\\quote\"\u{a}\u{2028}.ts""#)
    );
    assert!(
        provider
            .code
            .contains(r"return [__forgeServerRpc, \u005f_forgeExtractedRpc, lookup];")
    );
    analyze_server_functions(&provider.code, Syntax::Ts).unwrap();
}

#[test]
fn provider_callback_options_avoids_bindings_and_user_references() {
    let isolated = r"
        import { createServerFn as options_ } from '@tanstack/react-start';
        export const options = options_().handler(() => options__);
    ";
    let provider = lower_server_provider(isolated, Syntax::Ts, "id", "actions.ts").unwrap();
    assert!(
        provider
            .code
            .contains("(options___) => options.__executeServer(options___)")
    );

    let imported = r"
        import { createServerFn } from '@tanstack/react-start';
        import { layer as options_ } from './layers';
        export const options = createServerFn().middleware([options_]).handler(() => options__);
    ";
    let lowered = forge_start_compiler::lower_imported_middleware_action(
        imported,
        Syntax::Ts,
        "actions.ts",
        "forge-start:middleware:guard",
        Framework::React,
    )
    .unwrap();
    assert!(
        lowered.providers[0]
            .provider
            .code
            .contains("(options___) => options.__executeServer(options___)")
    );

    let shared = r"
        import { createMiddleware, createServerFn } from '@tanstack/react-start';
        const client = createMiddleware({ type: 'function' }).client(({ next }) => next());
        const group = createMiddleware({ type: 'function' }).middleware(globalThis.choice ? [client] : []);
        export const options = createServerFn().middleware([group]).handler(() => options__);
        export const options_ = createServerFn().middleware([group]).handler(() => 2);
    ";
    let lowered = lower_many_server_functions_for_file(shared, Syntax::Ts, "actions.ts").unwrap();
    let provider = &lowered.providers[0].provider.code;
    assert!(provider.contains("(options___) => options.__executeServer(options___)"));
    assert!(provider.contains("(options___) => options_.__executeServer(options___)"));
}

#[test]
fn server_targets_provider_rejects_direct_eval() {
    let source = "import { createServerFn } from '@tanstack/react-start';
                  export const lookup = createServerFn().handler(() => eval('1'));";
    assert_eq!(
        lower_server_provider(source, Syntax::Ts, "lookup", "src/lookup.ts"),
        Err(ServerFunctionLoweringError::UnsupportedModule)
    );
}

#[test]
fn browser_caller_synthesizes_the_pinned_runtime_wrapper() {
    for (options, method) in [("", "GET"), ("{ method: 'POST' }", "POST")] {
        let source = format!(
            "import {{ createServerFn as make }} from '@tanstack/react-start';\n\
             export const lookup = make({options}).handler(() => 'server-only marker');"
        );
        let original = source.clone();
        let output = lower_browser_caller(&source, Syntax::Ts, "lookup-v1_A".into()).unwrap();
        assert_eq!(source, original);
        assert_eq!(
            output,
            format!(
                "import {{ createServerFn }} from \"@tanstack/react-start\";\n\
                 import {{ createClientRpc }} from \"@tanstack/react-start/client-rpc\";\n\
                 const caller = createServerFn({{ method: \"{method}\" }}).handler(createClientRpc(\"lookup-v1_A\"));\n\
                 export {{ caller as lookup }};\n"
            )
        );
    }
}

#[test]
fn server_targets_allow_isolated_modules_with_type_only_imports() {
    let factory = "import { createServerFn as make } from '@tanstack/react-start';";
    let declaration =
        "export const lookup = make().handler(({ data }: { data: Payload }) => data);";
    let baseline = format!("{factory}\n{declaration}");
    let source = format!(
        "import type {{ Payload }} from './private-types';\n\
         {factory}\n\
         import type * as Models from './private-models';\n\
         {declaration}\n\
         import type DefaultModel from './private-default';"
    );
    let id = "lookup";
    assert_eq!(
        lower_browser_caller(&source, Syntax::Ts, id.into()).unwrap(),
        lower_browser_caller(&baseline, Syntax::Ts, id.into()).unwrap()
    );
    assert_eq!(
        lower_ssr_caller(&source, Syntax::Ts, id).unwrap(),
        lower_ssr_caller(&baseline, Syntax::Ts, id).unwrap()
    );

    let provider = lower_server_provider(&source, Syntax::Ts, id, "src/lookup.ts").unwrap();
    for import in [
        "import type { Payload } from './private-types';",
        "import type * as Models from './private-models';",
        "import type DefaultModel from './private-default';",
        factory,
    ] {
        assert_eq!(provider.code.matches(import).count(), 1);
    }
    assert!(
        provider
            .code
            .contains("({ data }: { data: Payload }) => data")
    );
    analyze_server_functions(&provider.code, Syntax::Ts).unwrap();
}

#[test]
fn server_targets_keep_handler_only_server_imports_in_the_provider() {
    let factory = "import { createServerFn as make } from '@tanstack/react-start';";
    let baseline = format!("{factory}\nexport const lookup = make().handler(() => 0);");
    let id = "lookup";
    let browser = lower_browser_caller(&baseline, Syntax::Ts, id.into()).unwrap();
    let ssr = lower_ssr_caller(&baseline, Syntax::Ts, id).unwrap();

    for (specifier, before_factory) in [
        ("./query.server", false),
        ("../data/query.server.ts", true),
        ("./query.server.tsx", false),
        ("./query.server.js", false),
    ] {
        let server_import = format!("import {{ query /* keep */ as read }} from '{specifier}';");
        let imports = if before_factory {
            format!("{server_import}\n{factory}")
        } else {
            format!("{factory}\n{server_import}")
        };
        let handler = "async () => [await read(), await read()]";
        let source = format!(
            "{imports}\nexport const lookup = make().validator((read) => read).handler({handler});"
        );

        assert_eq!(
            lower_browser_caller(&source, Syntax::Ts, id.into()),
            Ok(browser.clone())
        );
        assert_eq!(lower_ssr_caller(&source, Syntax::Ts, id), Ok(ssr.clone()));
        let provider = lower_server_provider(&source, Syntax::Ts, id, "src/lookup.ts").unwrap();
        assert_eq!(provider.export_name, "lookup_createServerFn_handler");
        assert!(provider.code.contains(&imports));
        assert_eq!(provider.code.matches(&server_import).count(), 1);
        assert!(
            provider
                .code
                .contains(&format!(".handler(__forgeExtractedRpc, {handler})"))
        );
        analyze_server_functions(&provider.code, Syntax::Ts).unwrap();
    }
}

#[test]
fn server_targets_reject_unproven_server_imports() {
    let factory = "import { createServerFn as make } from '@tanstack/react-start';";
    let server_import = "import { read } from './query.server';";
    let direct = "export const lookup = make().handler(() => read());";
    for source in [
        format!("{server_import} export const lookup = make().handler(() => 0);"),
        format!("{server_import} export const lookup = make().handler((read) => read());"),
        format!(
            "{server_import} export const lookup = make().handler((): typeof read => () => 0);"
        ),
        format!(
            "{server_import} export const lookup = make().validator(() => read()).handler(() => read());"
        ),
        format!(
            "{server_import} const validate = () => read(); export const lookup = make().validator(validate).handler(() => read());"
        ),
        format!("import './query.server'; {direct}"),
        format!("import {{}} from './query.server'; {direct}"),
        format!("import {{ type Payload, read }} from './query.server'; {direct}"),
        format!("import read from './query.server'; {direct}"),
        format!("import * as read from './query.server'; {direct}"),
        format!("import {{ read }} from 'query.server'; {direct}"),
        format!("import {{ read }} from './query.server.json'; {direct}"),
        format!("import {{ read }} from './query.server.ts?raw'; {direct}"),
        format!("import {{ read }} from './query.server/helpers'; {direct}"),
        format!("import {{ read }} from './query.server' with {{ type: 'json' }}; {direct}"),
        format!(
            "{server_import} import {{ other }} from './other.server'; export const lookup = make().handler(() => [read(), other()]);"
        ),
        "import { read, other } from './query.server'; export const lookup = make().handler(() => [read(), other()]);".to_owned(),
    ] {
        let source = format!("{factory}\n{source}");
        let id = "lookup";
        assert_eq!(
            lower_browser_caller(&source, Syntax::Ts, id.into()),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
        assert_eq!(
            lower_ssr_caller(&source, Syntax::Ts, id),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
        assert_eq!(
            lower_server_provider(&source, Syntax::Ts, id, "src/lookup.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
    }
}

#[test]
fn server_targets_reject_nonisolated_or_unsupported_modules() {
    let import = "import { createServerFn as make } from '@tanstack/react-start';";
    let direct = "export const lookup = make().handler(() => 1);";
    for source in [
        format!("{import} import './other'; {direct}"),
        format!("{import} import {{}} from './other'; {direct}"),
        format!("{import} import {{ type Payload }} from './other'; {direct}"),
        format!("{import} const extra = 1; {direct}"),
        format!("'use server'; {import} {direct}"),
        format!("{import} {direct} export {{ lookup as alternate }};"),
        format!("{import} {direct} export const extra = make().handler(() => 2);"),
        format!("{import} export const lookup = make().handler(() => 1), extra = 2;"),
        format!("{import} export const lookup = make().middleware([]).handler(() => 1);"),
        format!(
            "{import} export const lookup = make().validator(getValidator()).handler(() => 1);"
        ),
        format!("{import} export const lookup = make().validator(validate).handler(() => 1);"),
        format!("{import} function validate(input: string) {{ return input; }} {direct}"),
        format!(
            "{import} const validate = (input: string) => input; export const lookup = make().validator(other).handler(() => 1);"
        ),
        format!(
            "{import} const validate = getValidator(); export const lookup = make().validator(validate).handler(() => 1);"
        ),
        format!(
            "{import} let validate = (input: string) => input; export const lookup = make().validator(validate).handler(() => 1);"
        ),
        format!(
            "{import} declare function validate(input: string): string; export const lookup = make().validator(validate).handler(() => 1);"
        ),
        format!(
            "{import} export function validate(input: string) {{ return input; }} export const lookup = make().validator(validate).handler(() => 1);"
        ),
        format!(
            "{import} export const lookup = make().validator(validate).handler(() => 1); const validate = (input: string) => input;"
        ),
        format!("{import} export const lookup = make().validator().handler(() => 1);"),
        format!("{import} export const lookup = make().validator(...validators).handler(() => 1);"),
        format!(
            "{import} export const lookup = make().validator((input) => input, () => 0).handler(() => 1);"
        ),
        format!(
            "{import} export const lookup = make().validator<string>((input) => input).handler(() => 1);"
        ),
        format!(
            "{import} export const lookup = make().validator((input) => input).validator((input) => input).handler(() => 1);"
        ),
        format!(
            "{import} export const lookup = make().inputValidator((input) => input).handler(() => 1);"
        ),
        format!("{import} export const lookup = make().handler(() => make());"),
        format!("{import} export const lookup = make<string>().handler(() => 1);"),
        direct.into(),
        format!(
            "import {{ createServerFn as make, extra }} from '@tanstack/react-start'; {direct}"
        ),
    ] {
        assert!(
            matches!(
                lower_browser_caller(&source, Syntax::Ts, "lookup".into()),
                Err(BrowserCallerError::UnsupportedModule)
            ),
            "{source}"
        );
        assert_eq!(
            lower_ssr_caller(&source, Syntax::Ts, "lookup"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
        assert_eq!(
            lower_server_provider(&source, Syntax::Ts, "lookup", "src/lookup.ts"),
            Err(ServerFunctionLoweringError::UnsupportedModule),
            "{source}"
        );
    }
}

#[test]
fn server_targets_require_a_url_safe_id_and_valid_source() {
    let source = "import { createServerFn } from '@tanstack/react-start';\n\
                  export const caller = createServerFn().handler(() => 1);";
    for id in [
        "",
        "has space",
        "path/part",
        "query?key",
        "quoted\"id",
        "..",
    ] {
        assert!(matches!(
            lower_browser_caller(source, Syntax::Ts, id.into()),
            Err(BrowserCallerError::InvalidFunctionId)
        ));
        assert_eq!(
            lower_ssr_caller(source, Syntax::Ts, id),
            Err(ServerFunctionLoweringError::InvalidFunctionId)
        );
        assert_eq!(
            lower_server_provider(source, Syntax::Ts, id, "src/caller.ts"),
            Err(ServerFunctionLoweringError::InvalidFunctionId)
        );
    }
    assert!(matches!(
        lower_browser_caller("export const =", Syntax::Ts, "caller".into()),
        Err(BrowserCallerError::Syntax(_))
    ));
    assert!(matches!(
        lower_ssr_caller("export const =", Syntax::Ts, "caller"),
        Err(ServerFunctionLoweringError::Syntax(_))
    ));
    assert!(matches!(
        lower_server_provider("export const =", Syntax::Ts, "caller", "src/caller.ts"),
        Err(ServerFunctionLoweringError::Syntax(_))
    ));
}

#[test]
fn plans_direct_exported_const_chains_with_owned_names_and_ast_spans() {
    let source = r"
        import { createServerFn as make } from '@tanstack/react-start';
        import * as start from '@tanstack/react-start';
        const label = 'caf\u{e9}';
        export const first = make().handler(async () => label),
            second = start['createServerFn']({ 'method': 'POST' })
                .inputValidator((input: string) => input.trim())
                .handler(function ({ data }) { return data; });
        export const third = make({ method: 'GET' }).validator(validate).handler(() => 3);
    "
    .replace("\\u{e9}", "\u{e9}");
    let analysis = analyze_server_functions(&source, Syntax::Ts).unwrap();
    assert_eq!(analysis.calls.len(), 3);
    assert_eq!(analysis.inspections.len(), 3);
    for (inspection, call) in analysis.inspections.iter().zip(&analysis.calls) {
        assert_eq!(inspection.factory_span, call.call_span);
    }
    let first = analysis.inspections[0].outcome.as_ref().unwrap();
    let second = analysis.inspections[1].outcome.as_ref().unwrap();
    let third = analysis.inspections[2].outcome.as_ref().unwrap();
    assert_eq!(first.method, ServerFunctionMethod::Get);
    assert_eq!(second.method, ServerFunctionMethod::Post);
    assert_eq!(third.method, ServerFunctionMethod::Get);
    assert_eq!(first.validator_span, None);
    assert_eq!(slice(&source, first.handler_span), "async () => label");
    assert_eq!(slice(&source, second.binding_span), "second");
    assert_eq!(
        slice(&source, second.initializer_span),
        "start['createServerFn']({ 'method': 'POST' })\n                .inputValidator((input: string) => input.trim())\n                .handler(function ({ data }) { return data; })"
    );
    assert_eq!(
        slice(&source, second.validator_span.unwrap()),
        "(input: string) => input.trim()"
    );
    assert_eq!(
        slice(&source, second.handler_span),
        "function ({ data }) { return data; }"
    );
    assert_eq!(slice(&source, third.validator_span.unwrap()), "validate");
    drop(source);
    assert_eq!(first.export_name, "first");
    assert_eq!(second.export_name, "second");
    assert_eq!(third.export_name, "third");
}

#[test]
fn classifies_unsupported_factory_options() {
    use UnsupportedServerFunction as Unsupported;

    assert_unsupported(&[
        (
            "export const fn = make(opts).handler(() => 0);",
            Unsupported::UnsupportedOptions,
        ),
        (
            "export const fn = make({ ...opts, method: 'GET' }).handler(() => 0);",
            Unsupported::UnsupportedOptions,
        ),
        (
            "export const fn = make({ ['method']: 'GET' }).handler(() => 0);",
            Unsupported::UnsupportedOptions,
        ),
        (
            "export const fn = make({ get method() { return 'GET' } }).handler(() => 0);",
            Unsupported::UnsupportedOptions,
        ),
        (
            "export const fn = make({ method: 'GET', ...opts }).handler(() => 0);",
            Unsupported::UnsupportedOptions,
        ),
        (
            "export const fn = make({ method: verb }).handler(() => 0);",
            Unsupported::UnsupportedMethod,
        ),
        (
            "export const fn = make({ method: 'PUT' }).handler(() => 0);",
            Unsupported::UnsupportedMethod,
        ),
    ]);
}

#[test]
fn classifies_unsupported_fluent_chains() {
    use UnsupportedServerFunction as Unsupported;

    assert_unsupported(&[
        (
            "export const fn = make().middleware([]).handler(() => 0);",
            Unsupported::UnsupportedChain,
        ),
        (
            "export const fn = make()['handler'](() => 0);",
            Unsupported::UnsupportedChain,
        ),
        (
            "export const fn = make()?.handler(() => 0);",
            Unsupported::UnsupportedChain,
        ),
        (
            "export const fn = make?.().handler(() => 0);",
            Unsupported::UnsupportedChain,
        ),
        (
            "export const fn = make().validator(v).inputValidator(v).handler(() => 0);",
            Unsupported::UnsupportedChain,
        ),
        (
            "export const fn = make().handler(() => 0).validator(v);",
            Unsupported::UnsupportedChain,
        ),
        (
            "export const fn = make().inputValidator(v);",
            Unsupported::MissingHandler,
        ),
        (
            "export const fn = make().handler(callback);",
            Unsupported::UnsupportedHandler,
        ),
        (
            "export const fn = make().handler(...callbacks);",
            Unsupported::UnsupportedHandler,
        ),
        (
            "export const fn = make().validator().handler(() => 0);",
            Unsupported::UnsupportedValidator,
        ),
        (
            "export const fn = make().validator(...args).handler(() => 0);",
            Unsupported::UnsupportedValidator,
        ),
    ]);
}

#[test]
fn classifies_unsupported_bindings() {
    use UnsupportedServerFunction as Unsupported;

    assert_unsupported(&[
        (
            "const fn = make().handler(() => 0); export { fn };",
            Unsupported::UnsupportedBinding,
        ),
        (
            "export default make().handler(() => 0);",
            Unsupported::UnsupportedBinding,
        ),
        (
            "export let fn = make().handler(() => 0);",
            Unsupported::UnsupportedBinding,
        ),
        (
            "export const { fn } = make().handler(() => 0);",
            Unsupported::UnsupportedBinding,
        ),
        (
            "export const fn = wrap(make().handler(() => 0));",
            Unsupported::UnsupportedBinding,
        ),
        (
            "export const fn = wrap[make()](() => 0);",
            Unsupported::UnsupportedBinding,
        ),
    ]);
}

fn assert_unsupported(cases: &[(&str, UnsupportedServerFunction)]) {
    for &(declaration, expected) in cases {
        let source = format!(
            "import {{ createServerFn as make }} from '@tanstack/react-start'; {declaration}"
        );
        let analysis = analyze_server_functions(&source, Syntax::Ts).unwrap();
        assert_eq!(analysis.calls.len(), 1, "{declaration}");
        assert_eq!(analysis.inspections.len(), 1, "{declaration}");
        assert_eq!(
            analysis.inspections[0].outcome,
            Err(expected),
            "{declaration}"
        );
    }
}

#[test]
fn only_the_resolved_factory_on_the_initializer_chain_gets_a_plan() {
    let source = r"
        import { createServerFn as make } from '@tanstack/react-start';
        import * as start from '@tanstack/react-start';
        import { createServerFn as fake } from 'elsewhere';
        import type { createServerFn as typeOnly } from '@tanstack/react-start';
        export const first = make({}).handler(() => {
            const nested = start.createServerFn().handler(() => 1);
            function shadowed(make: any, start: any) {
                return [make().handler(() => 2), start.createServerFn().handler(() => 3)];
            }
            return <div>{nested}</div>;
        });
        export const second = fake().handler(() => 4);
        export const third = typeOnly().handler(() => 5);
    ";
    let analysis = analyze_server_functions(source, Syntax::Tsx).unwrap();
    assert_eq!(analysis.calls.len(), 2);
    assert_eq!(analysis.inspections.len(), 2);
    assert_eq!(
        analysis.inspections[0]
            .outcome
            .as_ref()
            .unwrap()
            .export_name,
        "first"
    );
    assert_eq!(
        analysis.inspections[0].outcome.as_ref().unwrap().method,
        ServerFunctionMethod::Get
    );
    assert_eq!(
        analysis.inspections[1].outcome,
        Err(UnsupportedServerFunction::UnsupportedBinding)
    );
}

#[test]
fn resolves_named_imports_and_only_their_lexically_bound_calls() {
    let source = r"
        import { createServerFn, createServerFn as make } from '@tanstack/react-start';
        import { other as fake } from '@tanstack/react-start';
        import { createServerFn as wrong } from '@tanstack/react-start/server';
        import defaultFactory from '@tanstack/react-start';
        const label = '\u{1f680}';
        export const first = createServerFn({ method: 'GET' }).handler(() => label);
        export const second = make<number>();
        const value = make;
        const indirect = value();
        function shadowed(make: () => void) { make(); }
        { createServerFn(); const createServerFn = () => {}; }
        function inherited() { return make('nested'); }
        fake(); wrong(); defaultFactory(); unrelated.createServerFn();
    "
    .replace("\\u{1f680}", "\u{1f680}");

    let analysis = analyze_server_functions(&source, Syntax::Ts).unwrap();
    let summary: Vec<_> = analysis
        .calls
        .iter()
        .map(|call| {
            (
                call.local_name.as_str(),
                slice(&source, call.import_span),
                slice(&source, call.callee_span),
                slice(&source, call.call_span),
            )
        })
        .collect();
    assert_eq!(
        summary,
        [
            (
                "createServerFn",
                "createServerFn",
                "createServerFn",
                "createServerFn({ method: 'GET' })",
            ),
            ("make", "createServerFn as make", "make", "make<number>()"),
            ("make", "createServerFn as make", "make", "make('nested')"),
        ]
    );
}

#[test]
fn ignores_declaration_and_specifier_type_only_imports() {
    let source = r"
        import type { createServerFn as declarationType } from '@tanstack/react-start';
        import { type createServerFn as specifierType } from '@tanstack/react-start';
        import type * as typeNamespace from '@tanstack/react-start';
        declarationType(); specifierType(); typeNamespace.createServerFn();
    ";
    let analysis = analyze_server_functions(source, Syntax::Ts).unwrap();
    assert_eq!(analysis.calls, [] as [ServerFunctionCall; 0]);
}

#[test]
fn resolves_static_namespace_calls_in_tsx_and_returns_owned_data() {
    let analysis = {
        let source = String::from(
            r"
            import * as start from '@tanstack/react-start';
            import * as wrong from 'elsewhere';
            const property = 'createServerFn';
            const view = <div>{start.createServerFn()}</div>;
            start['createServerFn'](); start[property](); start.other();
            function shadowed(start: any) { start.createServerFn(); }
            wrong.createServerFn();
        ",
        );
        let analysis = analyze_server_functions(&source, Syntax::Tsx).unwrap();
        let calls: Vec<_> = analysis
            .calls
            .iter()
            .map(|call| {
                (
                    slice(&source, call.callee_span),
                    slice(&source, call.import_span),
                )
            })
            .collect();
        assert_eq!(
            calls,
            [
                ("start.createServerFn", "* as start"),
                ("start['createServerFn']", "* as start")
            ]
        );
        analysis
    };
    assert!(analysis.calls.iter().all(|call| call.local_name == "start"));
}

#[test]
fn returns_owned_parse_errors_instead_of_partial_results() {
    let source = "import { createServerFn } from '@tanstack/react-start'; createServerFn(); const broken = ;";
    let error = analyze_server_functions(source, Syntax::Ts).unwrap_err();
    assert!(
        error
            .diagnostics
            .iter()
            .all(|diagnostic| !diagnostic.message.is_empty())
    );
    assert!(
        error
            .diagnostics
            .iter()
            .flat_map(|diagnostic| &diagnostic.spans)
            .any(|span| {
                span.start as usize >= source.find("broken").unwrap()
                    && span.start <= span.end
                    && span.end as usize <= source.len()
            })
    );
}

#[test]
fn rejects_syntax_errors_reported_by_semantic_analysis() {
    let source = "import { createServerFn } from '@tanstack/react-start'; createServerFn(); break;";
    let allocator = oxc_allocator::Allocator::default();
    let parsed = oxc_parser::Parser::new(&allocator, source, oxc_span::SourceType::ts()).parse();
    assert!(parsed.diagnostics.is_empty());

    let error = analyze_server_functions(source, Syntax::Ts).unwrap_err();
    assert!(
        error
            .diagnostics
            .iter()
            .flat_map(|diagnostic| &diagnostic.spans)
            .any(|span| { slice(source, *span).starts_with("break") })
    );
}
