# Unbounded React Renderer Parity Plan

## Objective

Provide arbitrary React Start responses with transparent, document-ordered SSR streaming, including Suspense, resources, ViewTransition, forms, hydration, RSC/Flight boundaries, CSP, cancellation, and action-safe behavior.

## Definition of complete

- Resolved HTML is emitted in document order.
- An unresolved earlier boundary prevents later out-of-order HTML, rather than being replaced by client reveal scripts.
- Script-disabled forms and ordinary visible content remain usable as HTML.
- Hydration, form state, RSC, Flight, resources, and stylesheets work after hydration and navigation.
- Loaders/actions execute once per request/dispatch and do not replay during SSR retries or hydration.
- Memory, time, chunk, response-size, cancellation, and backpressure limits are defined and enforced.

## Architecture decisions

- Forge does not rewrite Fizz byte markers or infer boundary ownership from HTML text.
- The renderer participates inside React at boundary ownership and segment emission boundaries.
- TanStack Start consumes a capability-advertising renderer adapter, not private HTML heuristics.
- Stock Fizz remains a supported fallback until the ordered capability is proven.
- Runtime and renderer peer versions are pinned and verified together.

## Phase 1: Capability contract

### Task 1.1: Define renderer capability API

Acceptance:
- Explicit capabilities: ordered segment output, hydration, form state, resources, Flight, CSP nonce, abort, backpressure, and first-byte mode.
- Capability is fixed before response headers are sent.
- Unsupported combinations fail before publication or fall back explicitly.

### Task 1.2: Add renderer adapter boundary

Acceptance:
- Generated server entry accepts stock and ordered renderer implementations behind one interface.
- Adapter reports readiness, stream, abort, resource cleanup, and response status.
- Default remains stock-compatible/conservative.

## Phase 2: Upstream/fork investigation and implementation

### Task 2.1: Choose implementation source

Acceptance:
- Either a maintained React/Fizz fork or upstream React API with tested support is selected.
- The exact React, React DOM, Parcel, Start, and Router versions are pinned.
- No undeclared runtime dependency is introduced.

### Task 2.2: Implement ordered segment emission

Acceptance:
- React renderer owns boundary resolution and emits segments in document order.
- Fallbacks are not sent ahead of an unresolved earlier boundary if ordered mode is active.
- Authored HTML/comments/scripts/marker-like strings remain application content.

### Task 2.3: Preserve resource and ViewTransition semantics

Acceptance:
- Stylesheets, preload hints, images, ViewTransition, and hoisted resources retain upstream ordering.
- CSS activation and nonce behavior match hydration/navigation fixtures.

## Phase 3: Hydration and forms

### Task 3.1: Preserve hydration contracts

Acceptance:
- Hydration markers and IDs match final HTML.
- Nested boundaries hydrate independently with the same state.
- Navigation, HMR, refresh, and revision updates remain compatible.

### Task 3.2: Preserve server functions and form state

Acceptance:
- Native GET/POST forms are visible and submit correctly without JavaScript.
- `useActionState` restores root and nested state through SSR/hydration.
- Enhanced submissions use the verified codec contract.
- Each dispatch invokes an action exactly once within the request.

### Task 3.3: Preserve Flight/RSC

Acceptance:
- RSC boundaries and streamed Flight remain ordered and hydrated.
- Client boundaries are discovered exactly once.
- Inline and registered server actions retain the existing authorization/validation contract.

## Phase 4: Runtime limits and recovery

### Task 4.1: Define resource budgets

Acceptance:
- Pending HTML segment, response bytes, elapsed time, request count, redirect count, and memory policy are configurable and bounded.
- Before committed headers, an over-budget or stalled render produces an explicit error response.
- After committed bytes, abort cleanup is deterministic and no action reexecution occurs.

### Task 4.2: Implement abort and backpressure

Acceptance:
- Request abort cancels renderer work and TanStack stream transforms.
- Slow clients receive backpressure rather than unbounded buffers.
- Cleanup runs for loaders, resources, Fizz, Flight, and server references.

### Task 4.3: Errors and fallbacks

Acceptance:
- Renderer errors emit the intended status/headers and recovery markup.
- Middleware replacements are final-response aware.
- Downgrades to stock mode require an explicit capability flag and do not silently alter response semantics.

## Phase 5: Browser, CSP, and cache gates

### Task 5.1: CSP and nonce

Acceptance:
- Ordered and hydration scripts carry the configured nonce.
- Strict nonce CSP permits required scripts only through the existing router nonce contract.
- HMR/dev injection uses request-scoped nonce state.

### Task 5.2: User-agent and cache behavior

Acceptance:
- Ordered, buffered, and crawler representations have explicit cache policies and `Vary` behavior.
- Shared caches cannot mix renderer representations.
- Prerender requests preserve application-facing request headers and use an internal buffering signal.

## Phase 6: Verification

Required suites:
- Nested Suspense and sibling boundaries.
- External ViewTransition and remote images.
- Resource hoisting and CSS order.
- Script-disabled and enhanced native forms.
- Flight boundaries, navigation, and server actions.
- CSP nonce-only policy.
- Abort, timeout, backpressure, and memory pressure.
- 304, middleware replacement, and cache/provenance fixtures.
- Upstream pinned comparison for stock and ordered modes.
- Linux/Windows packed browser gates.

## Completion gate

Unbounded React renderer parity is complete only when arbitrary mixed content is emitted in document order, no-JavaScript form/content behavior is verified, hydration and Flight match upstream, resource and CSP semantics pass, and bounded cancellation/backpressure are enforced in real browser and production fixtures.

## Execution assignment

- Agent A: Renderer capability and adapter contract in `src/plugins/tanstack-start-build.ts` and the generated server entry.
- Agent B: React/Fizz source or maintained-fork implementation if an upstream ordered API is available.
- Agent C: Browser fixtures for Suspense, ViewTransition, resources, native forms, CSP, and Flight.
- Agent D: Independent lifecycle, cancellation, backpressure, cache, and upstream-compatibility review.

## Execution checkpoints

1. Middleware completion gate is green.
2. Stock renderer capability contract passes.
3. Ordered emitter implementation or upstream/fork capability is proven.
4. Nested/sibling/resource/ViewTransition browser fixtures pass.
5. Script-disabled content/forms and hydration pass.
6. Flight/RSC navigation and action fixtures pass.
7. Abort, backpressure, memory, CSP, cache, Linux, and Windows gates pass.
