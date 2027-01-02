# CSS Engine: Plan

Spike S3 in phase 0; core in phase 5; splitting in phase 6; route and SSR delivery in phases 7 and 9.

| ID    | Work                                  | Acceptance                                                                             |
| ----- | ------------------------------------- | -------------------------------------------------------------------------------------- |
| CSS-1 | Tokenizer, parser, printer            | Round-trips the corpus byte for byte; passes CSS parsing test cases; fuzzed            |
| CSS-2 | Graph edges for import, url, composes | Edits to nested imports update all entries                                             |
| CSS-3 | CSS backend, modules and types        | Qualified Lightning integration; identical class names across client and SSR           |
| CSS-4 | HMR                                   | State retained; error keeps last good sheet                                            |
| CSS-5 | PostCSS and Sass adapters             | Output matches the tools run directly; their dependencies are watched                  |
| CSS-6 | Tailwind peer adapter                 | Matches the official CLI on the corpus, including `@source`, `@apply`, `@reference`    |
| CSS-7 | Order analysis and splitting          | Computed styles identical between dev and build in browser tests                       |
| CSS-8 | Validation and consolidation          | Each rule has positive and negative tests; consolidation never changes computed styles |
| CSS-9 | Native Tailwind (post-1.0)            | Differential gate per feature                                                          |

## Phase 0 qualification (S3)

Evaluate pinned Lightning CSS `1.0.0-alpha.72` as the planned semantic backend, without adding it to Forge until separately approved. Record exact versions, feature sets, corpus, environment, commands, results and unresolved gaps; no performance, size, conformance or integration result is assumed here. Qualification must cover:

- WPT-derived and representative fixtures for nesting, modern syntax, targets and lowering; compare output and browser computed styles against untransformed or trusted reference output.
- Unknown and Forge-owned at-rules, custom declarations, invalid rules and recovery warnings: demonstrate preservation or a diagnostic, never silent loss. Exercise extensions and visitor needs.
- Repeated imports of the same URL with media, supports, named and anonymous layers; URL placeholders, import removal settings, unresolved assets and `composes`: reconcile every occurrence and compare cascade and graph invalidation.
- Map composition through Sass, PostCSS, framework and backend stages, including identity, unavailable, multi-source and generated locations; verify original positions and diagnostic behavior.
- CSS Modules names, exports, local/global scopes, composition and target settings across client, SSR and hydration, including path and configuration stability.
- Measure build/tool artifact size, compile and processing time on stated fixtures and platforms; inventory the resolved dependency tree and transitive licenses. Review MPL-2.0 distribution and modification obligations before adoption.
- Verify a build with default features disabled and minimal explicit features, initially considering `sourcemap` and, only if required, `visitor`; document whether each feature is actually needed and compatible. Do not assume the documented feature list proves the final configuration works.

Compare the default app-provided Dart Sass peer with pinned direct Sass fixtures, including imports, custom functions, importer dependencies and maps. `grass` `0.13.4` is only a possible separately consented optional subset, not a default: require its own documented scope, pinned Dart Sass differential corpus, importer/function and dependency tracking strategy, map behavior, license and artifact review before proposing it.

**Risks:** backend compatibility, size and license obligations remain unverified; request approval before adding dependencies. Report ordering uncertainty with both chains; never silently change cascade behavior. A failed or incomplete S3 blocks CSS-3 and the Phase 5 CSS exit until a reviewed backend decision is made; interim unsupported transforms must preserve input or diagnose, never silently substitute another backend.
**Phase 5 exit:** qualified S3/CSS-3, lossless/graph/module/peer fixtures and dev browser sheet recovery; compare client/server transform names without requiring a later rendering runtime. **Later engine qualification:** production splitting and computed-style equivalence at G06, then actual SSR/hydration delivery at G09. The full visual/computed-style gate remains required; it is not a circular prerequisite to Phase 5.
