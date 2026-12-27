# Execute Unbounded React Renderer Parity

Status: blocked behind opaque-middleware completion.

## Slice 1: Capability contract

- [ ] Define the stock/ordered renderer capability interface.
- [ ] Preserve stock renderer as the default.
- [ ] Verify capability before response headers.

## Slice 2: Ordered renderer implementation

- [ ] Obtain upstream API or maintained fork.
- [ ] Implement ordered boundary emission in React/Fizz ownership code.
- [ ] Preserve resources, ViewTransition, hydration, RSC/Flight, CSP, and form state.

## Slice 3: Runtime lifecycle

- [ ] Add abort, backpressure, response-size, time, and memory policies.
- [ ] Preserve one-time action/loader behavior across SSR retries and hydration.
- [ ] Finalize cache and middleware response semantics.

## Slice 4: Browser and production gates

- [ ] No-JavaScript visible content and forms.
- [ ] Nested and sibling Suspense.
- [ ] Remote images, CSS, ViewTransition, and strict CSP.
- [ ] Flight navigation/server actions.
- [ ] Linux/Windows packed browser gates.

## Completion gate

- [ ] Arbitrary React output streams in document order.
- [ ] No-JavaScript gate passes for actual content and native forms.
- [ ] Hydration and Flight match pinned upstream.
- [ ] Resource, CSP, cache, abort, and memory gates pass.
