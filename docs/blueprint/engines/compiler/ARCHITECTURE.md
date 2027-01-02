# Compiler Engine: Architecture

Crate `forge-compile` on `oxc`.

## Boundary

```ts
kernel.compile(batch: CompileRequest[]): Promise<CompileResult[]>

interface CompileRequest {
  key: ModuleKey;
  source: Uint8Array;
  lang: "js" | "jsx" | "ts" | "tsx";
  options: TransformOptions;   // from environment and UI adapter
  passes: readonly PassSpec[]; // declarative, see below
}

interface CompileResult {
  code: Uint8Array;
  map: Uint8Array;
  facts: ModuleFacts;
  diagnostics: Diagnostic[];
}

interface ModuleFacts {
  imports: { spec: string; kind: "static" | "dynamic" | "type" | "glob"; names: string[]; span: Span }[];
  exports: { name: string; kind: string }[];
  directives: string[];
  hmr: { selfAccepts: boolean; deps: string[]; exports: string[] };
  envReads: string[];
  sideEffects: "none" | "possible";
}
```

## Passes
Framework-specific transforms (server functions, route module splitting) are expressed as **declarative pass specs** interpreted by Rust, so adapters get precise rewrites without shipping native code or moving ASTs to JavaScript:

| Pass                  | Parameters                                                          |
| --------------------- | ------------------------------------------------------------------- |
| `remove-exports`      | export names; prunes newly dead bindings                            |
| `keep-exports`        | export names                                                        |
| `split-export`        | export names → lazy virtual modules                                 |
| `replace-call`        | imported binding, chain shape, replacement with generated reference |
| `register-references` | directive, runtime import, ID scheme                                |

A new framework need adds a general pass, never a framework-named one.

## Pipeline order
Parse → semantic → passes → TypeScript → decorators → Refresh → JSX → lowering → define → analyze → codegen. The React Compiler runs first on original source when enabled.

## Source maps
Each plugin stage map is composed in Rust. Positions are UTF-8 byte offsets internally and converted to UTF-16 columns only at map emission. Maps for browser environments omit content of server-only sources.

## Safety
`unsafe_code = "forbid"`, input size and AST depth limits, panic capture. Fuzzed parse-and-print round trips.

## Performance
Parallel over files, one arena per file. No shared mutable state between requests.
