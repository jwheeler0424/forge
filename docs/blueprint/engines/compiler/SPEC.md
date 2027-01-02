# Compiler Engine Specification, Draft V1

## Objective and boundary

Parse and transform JavaScript-family source using Oxc; return owned bytes, maps and semantic facts. It is not a type checker or a linker. Framework behavior is expressed through versioned passes or adapter transforms; unsupported pruning fails closed.

## Interface

```ts
import type {
  ModuleKey, OperationContext, Outcome, SourceId, SourceMap, Span,
} from "@forge/contracts";

interface TransformDescriptor {
  name: string;
  major: number;
  options: Readonly<Record<string, string | number | boolean>>;
}
interface CompileReference {
  token: string;
  startByte: number;
  endByte: number;
}
type CompileReferenceRelocation =
  | { kind: "removed"; inputToken: string }
  | { kind: "retained"; inputToken: string; outputs: readonly { startByte: number; endByte: number }[] };
interface CompileRequest {
  key: ModuleKey;
  sourceId: SourceId;
  source: Uint8Array;
  syntax: "js" | "jsx" | "ts" | "tsx";
  target: string;
  transforms: readonly TransformDescriptor[];
  inputMap: SourceMap;
  references: readonly CompileReference[];
}
interface ImportFact {
  kind: "static" | "dynamic" | "re-export" | "require";
  typeOnly: boolean;
  specifier: string | null;
  span: Span;
  attributes: Readonly<Record<string, string>>;
}
interface ExportFact { name: string; typeOnly: boolean; span: Span; }
interface CompileProduct {
  code: Uint8Array;
  map: SourceMap;
  imports: readonly ImportFact[];
  exports: readonly ExportFact[];
  directives: readonly string[];
  watchInputs: readonly SourceId[];
  referenceRelocations: readonly CompileReferenceRelocation[];
}
interface CompilerService {
  compile(requests: readonly CompileRequest[], context: OperationContext): Promise<readonly Outcome<CompileProduct>[]>;
}
```

The import is an illustrative ownership boundary, not a claim that a package exists. Compiler owns `TransformDescriptor`, `CompileRequest`, `ImportFact`, `ExportFact`, `CompileProduct` and `CompilerService`; shared types come from System. The key identifies the request's environment and module; `sourceId` identifies `source`, its immutable UTF-8 snapshot; `syntax` controls parsing, `target` selects an explicitly supported output target, and ordered transforms identify supported versioned passes and their options. Unsupported targets, passes, majors or options produce diagnostics rather than being ignored. The concrete supported targets and pass schemas remain to be specified.

For a normally resolved batch the result array has exactly the request count and preserves index order, including individual errors or cancellations; an empty request yields an empty array. A request failure does not shift or suppress other results. On cancellation, unfinished requests yield `cancelled`; already completed outcomes may be returned but cannot be committed for a cancelled or superseded generation. A rejected batch promise indicates a host defect or transport failure and is converted at the service boundary, not interpreted as an indexed result array.

Facts distinguish static, dynamic, type-only, re-export and CommonJS require edges and retain source spans and attributes; `specifier: null` represents a non-literal dynamic import or computed require. Emit a require fact only when lexical binding resolution identifies the applicable CommonJS loader, including the supported module wrapper semantics; a parameter, local declaration or imported binding that shadows `require` is an ordinary call, not a module edge. If the binding or call behavior cannot be established, preserve or diagnose it conservatively and mark dependency evidence unknown; never infer a complete dependency set from its spelling. Resolve literal loader calls through the graph's require conditions. A computed loader call with an unknown target must be diagnosed unless explicitly preserved as a runtime external by a supported linker policy and runtime. Such preservation alone does not prove complete cache inputs.

Spans refer to `sourceId`, supplied by the owning resolver or source store; the binding between that snapshot, its bytes and the key must be validated. The input map relates request source to an earlier source; the product map relates output code to that earlier source after composition. A pass that rewrites source must provide a map or establish positional identity; unavailable mappings propagate under the shared convention. Target-specific pruning uses lexical binding and side-effect facts; unknown dynamic behavior is preserved or diagnosed, never assumed pure.

## Acceptance

The plugin host converts its opaque JS artifact occurrences into serializable invocation-scoped `CompileReference` tokens and exact full-string-literal ranges in the captured input. Compiler returns one relocation result for every input token, including proven removal; retained output ranges are nonempty and name complete literals in `code`, with multiple ranges explicitly representing duplication. Validate unknown/duplicate tokens, omissions, overlaps and invalid ranges. Host validates provenance and reissues output occurrence handles; neither Rust nor source maps mint plugin artifact identities. If a pass cannot track an occurrence safely, diagnose rather than scan strings or silently drop it. This carrier is a draft wire contract and must pass actual Oxc transform/codegen fixtures before consumers freeze it.

Exercise reference relocation through JSX/TS lowering, minification, literal escaping, duplication and proven dead-code removal, including cancellation, unavailable maps and stale input tokens. Verify output placements and source registration through the real host/compiler boundary, not only a typecheck.

Differential execution against Bun and pinned upstream fixtures covers aliases, shadowing, import attributes, top-level await, cycles, live bindings, dynamic imports, directives, non-ASCII map locations and failures. Contract tests cover unsupported requests, map states and composition, empty and mixed-result batches, index preservation and cancellation. Fuzz parse/transform/print, enforce bounded input sizes, and test that browser products and maps exclude server-private sources. Full compiler compatibility remains unverified until the corpus passes.

Test literal and computed CommonJS loader calls, nested lexical shadowing and local calls named `require`, uncertain bindings, spans and require-specific conditions. Verify unknown targets produce a diagnostic or an explicitly supported external, never an omitted dependency or a complete cache report.