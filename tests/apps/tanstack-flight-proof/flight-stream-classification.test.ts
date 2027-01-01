import { expect, test } from "bun:test";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";
import config from "./forge.config";

test.each([
  {
    name: "unparenthesized direct loader",
    loader: "loadFlight(abortController.signal)",
    buffered: false,
    late: false,
  },
  {
    name: "parenthesized direct loader",
    loader: "(loadFlight(abortController.signal))",
    buffered: true,
    late: false,
  },
  {
    name: "nested parenthesized direct loader",
    loader: "(((loadFlight(abortController.signal))))",
    buffered: true,
    late: false,
  },
  {
    name: "parenthesized comma expression",
    loader: "(loadFlight(abortController.signal), null)",
    buffered: true,
    late: false,
  },
  {
    name: "parenthesized type assertion",
    loader: "(loadFlight(abortController.signal) as unknown)",
    buffered: true,
    late: false,
  },
  {
    name: "parenthesized callee",
    loader: "(loadFlight)(abortController.signal)",
    buffered: true,
    late: false,
  },
  {
    name: "parenthesized loader invoked after shell",
    loader: "((loadFlight(abortController.signal)))",
    buffered: true,
    late: true,
  },
  {
    name: "external beforeLoad captures parent for delayed sibling loader",
    loader: "(loadFlight(abortController.signal))",
    buffered: true,
    late: true,
    externalBeforeLoad: true,
  },
  {
    name: "external beforeLoad captures parent with direct loader",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    externalBeforeLoad: true,
  },
  {
    name: "spread external beforeLoad captures parent with direct loader",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    externalBeforeLoad: true,
    spreadBeforeLoad: true,
  },
  {
    name: "executable path option",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routePath: '(() => "/stream")()',
  },
  {
    name: "child option getter without receiver",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routeOption: "get meta() { return {}; },",
  },
  {
    name: "executable router context",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: "context: (() => ({}))(),",
  },
  {
    name: "nested executable router context",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: "context: { value: (() => 1)() },",
  },
  {
    name: "external root beforeLoad",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    rootOption: "beforeLoad: captureParent,",
    importCaptureParent: true,
  },
  {
    name: "component factory",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    componentFactory: true,
  },
  {
    name: "captured parent getter with unparenthesized root",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    capturedParent: true,
    parent: "rootRoute",
  },
  {
    name: "captured parent getter with parenthesized root",
    loader: "(loadFlight(abortController.signal))",
    buffered: true,
    late: true,
    capturedParent: true,
    parent: "((rootRoute))",
  },
  {
    name: "super captured parent getter with unparenthesized root",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    capturedParent: true,
    superParent: true,
    parent: "rootRoute",
  },
  {
    name: "super captured parent getter with parenthesized root",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    capturedParent: true,
    superParent: true,
    parent: "((rootRoute))",
  },
  {
    name: "inherited prototype getter captures parent",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    inheritedParent: true,
  },
  {
    name: "quoted prototype getter captures parent",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    inheritedParent: true,
    quotedPrototype: true,
  },
  {
    name: "setPrototypeOf getter captures parent",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    inheritedParent: true,
    setPrototype: true,
  },
  {
    name: "captured parent getter before router import",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    capturedParent: true,
    parent: "rootRoute",
    importLast: true,
  },
  {
    name: "opaque captured parent getter",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    capturedParent: true,
    parent: "rootRoute",
    opaque: true,
  },
  {
    name: "router options getter captures loader",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: true,
    routerGetter: true,
  },
  {
    name: "router options getter without receiver",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: "get context() { return {}; },",
  },
  {
    name: "computed router option",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: '["context"]: {},',
  },
  {
    name: "spread router option",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: "...{ context: {} },",
  },
  {
    name: "prototype router option",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: "__proto__: {},",
  },
  {
    name: "quoted prototype router option",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: '"__proto__": {},',
  },
  {
    name: "setPrototypeOf router options",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerSetPrototype: true,
  },
  {
    name: "eval named property",
    loader: "loadFlight(abortController.signal)",
    buffered: false,
    late: false,
    routerOption: "eval: true,",
  },
  {
    name: "eval shorthand reference",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    routerOption: "context: { eval },",
  },
  {
    name: "unrelated nested receiver",
    loader: "loadFlight(abortController.signal)",
    buffered: true,
    late: false,
    nestedReceiver: true,
  },
] as const)(
  "Flight stream classification: $name",
  async (scenario) => {
    const { loader, buffered, late } = scenario;
    const capturedParent = "capturedParent" in scenario && scenario.capturedParent;
    const parent = "parent" in scenario ? scenario.parent : "rootRoute";
    const importLast = "importLast" in scenario && scenario.importLast;
    const opaque = "opaque" in scenario && scenario.opaque;
    const superParent = "superParent" in scenario && scenario.superParent;
    const inheritedParent = "inheritedParent" in scenario && scenario.inheritedParent;
    const quotedPrototype = "quotedPrototype" in scenario && scenario.quotedPrototype;
    const setPrototype = "setPrototype" in scenario && scenario.setPrototype;
    const routerGetter = "routerGetter" in scenario && scenario.routerGetter;
    const routerOption = "routerOption" in scenario ? scenario.routerOption : "";
    const routerSetPrototype = "routerSetPrototype" in scenario && scenario.routerSetPrototype;
    const nestedReceiver = "nestedReceiver" in scenario && scenario.nestedReceiver;
    const externalBeforeLoad = "externalBeforeLoad" in scenario && scenario.externalBeforeLoad;
    const spreadBeforeLoad = "spreadBeforeLoad" in scenario && scenario.spreadBeforeLoad;
    const routePath = "routePath" in scenario ? scenario.routePath : '"/stream"';
    const routeOption = "routeOption" in scenario ? scenario.routeOption : "";
    const rootOption = "rootOption" in scenario ? scenario.rootOption : "";
    const importCaptureParent = "importCaptureParent" in scenario && scenario.importCaptureParent;
    const componentFactory = "componentFactory" in scenario && scenario.componentFactory;
    const root = await mkdtemp(join(tmpdir(), "forge-flight-classification-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let url: string | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), {
            recursive: true,
          }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const routerPath = join(root, "src/router.tsx");
      const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
      const routerImport = router.match(
        /import \{[\s\S]*?\} from "@tanstack\/react-router";\n/,
      )![0];
      const flightImport = router.match(/import \{[^\n]*\} from "forge-start:flight";\n/)![0];
      await Promise.all([
        Bun.write(
          routerPath,
          (externalBeforeLoad || importCaptureParent
            ? 'import { captureParent } from "./capture-parent";\n'
            : "") +
            router
              .replace(routerImport, importLast ? "" : routerImport)
              .replace(flightImport, importLast ? "" : flightImport)
              .replace("import { Suspense,", "import { use, Suspense,")
              .replace(
                "const rootRoute = createRootRoute({",
                `const rootRoute = createRootRoute({ ${rootOption}`,
              )
              .replace(
                "loader: ({ abortController }) => loadFlight(abortController.signal),",
                `loader: ({ abortController }) => ${loader},`,
              )
              .replace(
                "const plainRoute = createRoute({",
                `
            function DeferredStream({ getParent }) {
              globalThis.__flightStarted.resolve();
              use(globalThis.__flightGate.promise);
              ${late ? `return use(globalThis.__lateFlight ??= ${routerGetter ? "globalThis.__capturedLoader" : `${externalBeforeLoad ? "globalThis.__capturedParent().children[0]" : capturedParent || inheritedParent ? "getParent().children[0]" : "indexRoute"}.options.loader`}({ abortController: new AbortController() }));` : "return <p>stream resolved</p>;"}
            }
            ${superParent ? "const routeOptionsPrototype = { getParent() { return this.getParentRoute; } };" : ""}
            ${inheritedParent ? "const routeOptionsPrototype = { get component() { const getParent = this.getParentRoute; return () => <Suspense fallback={<p>stream pending</p>}><DeferredStream getParent={getParent} /></Suspense>; } };" : ""}
            const streamRoute = createRoute(${setPrototype ? "Object.setPrototypeOf({" : "{"}
              ${(superParent || inheritedParent) && !setPrototype ? `${quotedPrototype ? '"__proto__"' : "__proto__"}: routeOptionsPrototype,` : ""}
              getParentRoute: () => ${parent},
              path: ${routePath},
              ${externalBeforeLoad ? (spreadBeforeLoad ? "...{ beforeLoad: captureParent }," : "beforeLoad: captureParent,") : ""}
              ${routeOption}
              ${nestedReceiver ? "meta: { method() { return this.value; } }," : ""}
              ${inheritedParent ? "" : capturedParent ? `get component() { const getParent = ${superParent ? "super.getParent()" : opaque ? 'eval("this.getParentRoute")' : "this.getParentRoute"}; return () => <Suspense fallback={<p>stream pending</p>}><DeferredStream getParent={getParent} /></Suspense>; }` : componentFactory ? "component: (() => () => <Suspense fallback={<p>stream pending</p>}><DeferredStream /></Suspense>)()," : "component: () => <Suspense fallback={<p>stream pending</p>}><DeferredStream /></Suspense>,"}
            }${setPrototype ? ", routeOptionsPrototype)" : ""});
            const plainRoute = createRoute({`,
              )
              .replace("      plainRoute,", "      plainRoute,\n      streamRoute,")
              .replace(
                "return createRouter({",
                routerSetPrototype
                  ? "return createRouter(Object.setPrototypeOf({"
                  : "return createRouter({",
              )
              .replace(
                "    ]),\n  });",
                `    ]),\n    ${routerGetter ? "get context() { globalThis.__capturedLoader = this.routeTree.children[0].options.loader; return {}; }," : routerOption}\n  }${routerSetPrototype ? ", {})" : ""});`,
              ) +
            (importLast ? `\n${routerImport}${flightImport}` : ""),
        ),
        Bun.write(
          join(root, "src/capture-parent.ts"),
          "export function captureParent() { globalThis.__capturedParent = this.getParentRoute; }",
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `
        import { renderServerComponent } from "@tanstack/react-start/rsc";
        import { increment } from "./native-form-action";
        import { Form } from "../counter";
        export const renderFlight = () => renderServerComponent(<Form action={increment} />);
      `,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
        export function Form({ action }) { return <form action={action}><button>Submit</button></form>; }
      `,
        ),
      ]);
      const {
        nativeForms: _nativeForms,
        clientBoundary: _clientBoundary,
        ...flight
      } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight,
      });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
      import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
      globalThis.__flightGate = Promise.withResolvers();
      globalThis.__flightStarted = Promise.withResolvers();
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/started") return globalThis.__flightStarted.promise.then(() => new Response("started"));
        if (path === "/release") { globalThis.__flightGate.resolve(); return new Response("released"); }
        if (path === "/shutdown") { setTimeout(() => { server.stop(true); process.exit(0); }, 10); return new Response("stopping"); }
        return handler.fetch(request);
      } });
      console.log(server.url.href);
    `,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      url = new TextDecoder().decode((await serverProcess.stdout.getReader().read()).value).trim();
      const response = fetch(new URL("/stream", url));
      await fetch(new URL("/started", url), {
        signal: AbortSignal.timeout(5_000),
      });
      expect(
        await Promise.race([
          response.then(() => "responded"),
          Bun.sleep(300).then(() => "waiting"),
        ]),
      ).toBe(buffered ? "waiting" : "responded");
      if (!buffered) {
        const reader = (await response).body!.getReader();
        expect(new TextDecoder().decode((await reader.read()).value)).toContain("stream pending");
        await fetch(new URL("/release", url));
        const rest = await new Response(
          new ReadableStream({
            async pull(controller) {
              const chunk = await reader.read();
              if (chunk.done) controller.close();
              else controller.enqueue(chunk.value);
            },
          }),
        ).text();
        expect(rest).toContain("stream resolved");
      } else {
        await fetch(new URL("/release", url));
        expect(await (await response).text()).toContain(late ? "<form" : "stream resolved");
      }
    } finally {
      if (url && child) {
        await fetch(new URL("/release", url)).catch(() => undefined);
        await fetch(new URL("/shutdown", url)).catch(() => undefined);
      } else {
        child?.kill();
      }
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);
