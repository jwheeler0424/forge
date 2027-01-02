# CSS Engine: Plan

Spike S3 in phase 0; core in phase 5; splitting in phase 6; route and SSR delivery in phases 7 and 9.

| ID    | Work                                     | Acceptance                                                                             |
| ----- | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| CSS-1 | Tokenizer, parser, printer               | Round-trips the corpus byte for byte; passes CSS parsing test cases; fuzzed            |
| CSS-2 | Graph edges for import, url, composes    | Edits to nested imports update all entries                                             |
| CSS-3 | `CssProcessor` on Bun; modules and types | Identical class names across client and SSR                                            |
| CSS-4 | HMR                                      | State retained; error keeps last good sheet                                            |
| CSS-5 | PostCSS and Sass adapters                | Output matches the tools run directly; their dependencies are watched                  |
| CSS-6 | Tailwind peer adapter                    | Matches the official CLI on the corpus, including `@source`, `@apply`, `@reference`    |
| CSS-7 | Order analysis and splitting             | Computed styles identical between dev and build in browser tests                       |
| CSS-8 | Validation and consolidation             | Each rule has positive and negative tests; consolidation never changes computed styles |
| CSS-9 | Native Tailwind (post-1.0)               | Differential gate per feature                                                          |

**Risks:** Bun CSS output changes across versions (pin tests, fallback D-016); ordering false positives (report with both chains, allow explicit override).
**Exit gate:** visual and computed-style suite identical in dev, SSR, and production.
