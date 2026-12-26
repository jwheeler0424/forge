# Forge Integration Rollout

See the [native integration plan and upstream sources](plan.md). Split each matrix row and compiler/version variant into its own change; no framework is qualified by completing the core build bridge.

## 1. Establish the Forge Engine

- [x] **Build plugin composition.** Prove that `forge build` imports configured factories, resolves and loads a virtual module, applies ordered transforms, and emits executable output via Bun. Run `bun test ./tests/cli.test.ts -t 'composes imported plugins'`.
- [x] **Native browser baseline.** Serve Bun-bundled HTML and assets through Forge; apply configured transforms, emit production output, and verify update/error events with successful build recovery. Only output artifacts are served. Browser HMR and multi-environment graphs remain separate gates.
- [ ] **Browser graph.** Serve a browser fixture from Forge using typed plugin results and explicit entries. Verify public assets, CSS, sourcemaps, virtual modules, environment-specific resolution and server-only diagnostics. Use Lit or plain TS as the low-compiler probe.
- [ ] **Forge HMR.** Verify edit-to-browser refresh, deletion/rename, failure recovery and reconnect. Add accepted CSS/module updates before requiring state-preserving React Refresh; keep the engine's full-reload fallback explicit.
- [ ] **Backend spike.** Run the same browser build and dev transform fixtures on Bun and direct Rolldown/Oxc. Measure correctness, binding support, install size, cold/warm performance and memory on Windows and Linux. Record a backend choice before changing the default or adding required peers.
- [ ] **Paired artifacts.** Build a minimal Fetch SSR app with a real client asset manifest, start from that manifest, and test that concurrent requests do not mix asset/handler generations. Verify transitive reload, in-flight streaming and cleanup.

## 2. Qualify TanStack Start and Workspace Integration

- [ ] **React Start route and runtime contract.** Pin the fixture/runtime version; produce generated routes, client/SSR entries and the runtime asset manifest in an importable Forge plugin. Prove SSR, hydration and lazy navigation without wrapper scripts, Vite or Rsbuild.
- [ ] **React Start server functions.** Add binding-aware lowering and the matching resolver; prove browser-to-server round trips in dev and production, route edits, client output isolation and actionable errors. Test the packed plugin and its peer isolation on Windows and Linux.
- [ ] **Workspace execution.** Run two different native apps with a shared library and a scriptless intermediate package. Wire plugin-contributed tasks; verify filtering, edges, artifact hashes, cache restores/invalidation, readiness, cancellation and teardown with no second scheduler.
- [ ] **Topology and microfrontends.** Build from the same workspace graph: one monolith deployment, independently runnable microservices, and independently built frontends with explicit mounts and asset ownership. Test actual routing, independent deployment, shared runtime/version policy, and cache invalidation; a frontend bundle alone is not microfrontend composition.

### Current React Start Parity Blockers

Work may already be in progress. Complete the forms and target-graph gates before the combined renderer qualification; no new runtime dependencies without approval, and no weakened CSRF, authorization, validation or isolation. These items do not mark parity complete.

- [ ] **Bounded native forms:** Specify supported and rejected action shapes; compare pinned upstream hydrated and no-JavaScript POSTs with pre-bound arguments, multiple submit-button overrides, argument ordering, form data, validation, returned state and malformed requests.
- [ ] **Target-separated dynamic middleware:** Verify browser, SSR and provider graphs, shared dependencies and middleware order; test dynamic imports, rebuild invalidation and fail-closed unsupported edges. Assert private code is absent from browser JS, chunks, source maps and served dev modules.
- [ ] **Ordered renderer output:** Obtain an upstream fix or maintained fork, or prove an explicit renderer capability; compare mixed ordered output, suspended/streamed boundaries, errors and hydration with the pinned upstream renderer. Transparent rendering is not presently guaranteed; report the limitation until proven.

## 3. Expand Framework Coverage

- [ ] **Start variants:** Vue Start on the Forge engine, plus separate RSC qualification where applicable. Keep independent peer sets and full Start fixture coverage.
- [ ] **Compiler-plugin variants:** TanStack Router, React Router Framework Mode, Vue, Svelte, SvelteKit, Solid, SolidStart, Remix v2, Qwik, Qwik City, Preact, and Lit optional SSR. Qualify each using the focused proof and package gate in the matrix.
- [ ] **Runtime-heavy plugins:** Waku, Next.js, Nuxt, Astro and Angular. Produce the artifacts their runtimes consume, using compatible compiler libraries where possible, then verify production output and browser behavior. Report unsupported features explicitly instead of delegating the lifecycle.
- [ ] **Vite compatibility:** Adapt a named hook subset to the native engine. Compare behavior with reference Vite fixtures; diagnose unsupported environment and server hooks without silently launching Vite.

## 4. Expand Tool and Service Coverage

- [ ] **Developer tools:** Qualify Tailwind/PostCSS, TypeScript, lint/format, Vitest, Playwright and Storybook independently. Prove tool-specific dev/build/test output alongside the app's workflow.
- [ ] **Deployment and companion services:** Verify Docker/standalone, then Cloudflare, Vercel and Netlify variants; exercise explicit service readiness and lifecycle; qualify transport runtimes individually.
- [ ] **Cache and CI:** Verify authenticated remote cache, packaging isolation, offline behavior, release CI, and migration from existing task graphs. Record supported capabilities on every release and keep benchmark claims tied to reproducible fixtures.