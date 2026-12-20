---
name: tailwind-gpui-mapping
description: Governs Phase 4 Tailwind CSS v4 (@theme tokens, utilities, and state variants) parsing in packages/style-engine and deterministic lowering into GPUI Styled builder chains and Taffy layout properties in crates/aetheria-codegen-rust. Use whenever modifying CSS parsing, design token extraction, style IR, or GPUI style emission.
---

# Tailwind CSS v4 to GPUI `Styled` & Taffy Lowering

## 1. `@theme` Token Extraction (`packages/style-engine`)

1. **CSS-First Entry:** Parse `@import "tailwindcss";` and `@theme { ... }` blocks to extract custom properties (`--color-*`, `--spacing-*`, `--radius-*`, `--font-*`, `--text-*`) into a strongly typed `ThemeIr` object—never rely on legacy `tailwind.config.js` files.
2. **Rust Token Codegen:** Emit extracted tokens into a deterministic Rust `ThemeTokens` struct (using `gpui::Hsla` / `gpui::Rgba` color representations, `Pixels` / `Rems` units, and `SharedString` font families) inside the generated theme module.
3. **Token Resolution:** Resolve theme references at compile time so generated UI code references typed `ThemeTokens` fields rather than raw magic numbers or unvalidated strings.

## 2. Deterministic Utility Lowering Matrix

Lower supported Tailwind v4 utilities into chained `Styled` builder methods (via `aetheria-runtime` adapter traits) and Taffy layout properties:

- **Layout & Flexbox:**
  - `flex`, `flex-row`, `flex-col`, `flex-wrap`, `flex-1`, `flex-none` -> `.flex()`, `.flex_row()`, `.flex_col()`, `.flex_wrap()`, `.flex_1()`, `.flex_none()`
  - `items-*` (`start`, `center`, `end`, `stretch`) -> `.items_start()`, `.items_center()`, `.items_end()`, `.items_stretch()`
  - `justify-*` (`start`, `center`, `end`, `between`, `around`) -> `.justify_start()`, `.justify_center()`, `.justify_end()`, `.justify_between()`, `.justify_around()`
  - `gap-*`, `gap-x-*`, `gap-y-*` -> `.gap(...)`, `.gap_x(...)`, `.gap_y(...)`
- **Sizing & Box Model:**
  - `w-*`, `h-*`, `size-*`, `min-w-*`, `max-w-*`, `min-h-*`, `max-h-*` -> `.w(...)`, `.h(...)`, `.size(...)`, `.min_w(...)`, `.max_w(...)`, `.min_h(...)`, `.max_h(...)` (map `full` -> `relative(1.0)`, `screen` -> viewport bounds, numeric scale -> `--spacing-*` multiplier)
  - `p-*`, `px-*`, `py-*`, `pt-*`, `pb-*`, `pl-*`, `pr-*` -> `.p(...)`, `.px(...)`, `.py(...)`, etc.
  - `m-*`, `mx-*`, `my-*`, `mt-*`, `mb-*`, `ml-*`, `mr-*` -> `.m(...)`, `.mx(...)`, `.my(...)`, etc.
- **Visuals, Borders & Typography:**
  - `bg-*` -> `.bg(theme.colors.<token>)`
  - `text-<color>` -> `.text_color(theme.colors.<token>)`
  - `text-<size>` -> `.text_size(theme.text.<token>)`
  - `font-<weight>` -> `.font_weight(...)`
  - `border`, `border-*` (width & color) -> `.border_1()`, `.border_color(...)`
  - `rounded-*` -> `.rounded(theme.radius.<token>)`
  - `shadow-*` -> `.shadow_sm()` / `.shadow_md()` / `.shadow_lg()`
  - `overflow-hidden`, `overflow-scroll` -> `.overflow_hidden()`, `.overflow_y_scroll()`

## 3. State Variants (`hover:`, `active:`, `focus:`)

- Group variant-prefixed utilities by trigger state and emit GPUI state modifier closures:
  - `hover:<utility>` -> `.hover(|style| style.<lowered_utility>())`
  - `active:<utility>` -> `.active(|style| style.<lowered_utility>())`
  - `focus:<utility>` -> `.focus(|style| style.<lowered_utility>())`
- Ensure base styles are emitted _before_ state modifier closures so cascade precedence matches CSS specificity.

## 4. Compile-Time Honesty & Unsupported CSS Guardrails

- **Strict Rejection:** Do **not** silently drop unsupported utilities or arbitrary CSS rules (e.g., `float-*`, `grid-template-areas`, `backdrop-filter`, `clip-path`, complex pseudo-elements `::before`/`::after`, or CSS animations/keyframes not supported by GPUI).
- **Diagnostic Output:** Emit a structured compile-time diagnostic containing `file`, `line`, `column`, `reason`, and a `suggested_fix` (e.g., suggesting Flexbox equivalents for unsupported CSS Grid features).
- **Boundary Compliance:** Never emit raw `gpui::*` style types directly in `crates/aetheria-codegen-rust`; target the re-exported style traits and token wrappers in `crates/aetheria-runtime`.

## 5. Phase 4 Verification Checklist

- [ ] Unit-test `@theme` parsing in `packages/style-engine` with custom `--color-*`, `--spacing-*`, and `--radius-*` variables.
- [ ] Verify snapshot tests in `crates/aetheria-codegen-rust` confirm deterministic `Styled` builder output and proper `hover:`/`active:`/`focus:` ordering.
- [ ] Include negative tests verifying that unsupported CSS properties fail compilation with accurate `file:line:column` spans.
