import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("runs an isolated Rust-compiled action during SSR and in Chrome", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-rpc-"));
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `
      import { createRouter } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
    `,
    );
    await Bun.write(
      join(root, "src/actions/greet.ts"),
      `
      import { createServerFn } from "@tanstack/react-start";
      import { saveGreeting } from "./greeting.server";
      function normalizeGreeting(input: unknown) {
        if (typeof input !== "string" || !input.trim()) throw new Error("forge-private-validator");
        return input.trim().toLowerCase();
      }
      export const greet = createServerFn({ method: "POST" }).validator(normalizeGreeting).handler(({ data }) => {
        return saveGreeting(data);
      });
    `,
    );
    await Bun.write(
      join(root, "src/actions/greeting.server.ts"),
      `
      export function saveGreeting(value: string) {
        globalThis.forgeStartFixtureGreeting = value;
        return value;
      }
    `,
    );
    await Bun.write(
      join(root, "src/greeting.ts"),
      `
      import { createServerFn } from "@tanstack/react-start";
      export const readGreeting = createServerFn().handler(() => globalThis.forgeStartFixtureGreeting ?? "hello");
    `,
    );
    await Bun.write(
      join(root, "src/guarded.ts"),
      `
      import { createMiddleware as middleware, createServerFn } from "@tanstack/react-start";
      const browserContext = middleware({ type: "function" }).client(async ({ data, next }) => {
        if (data === "client-blocked") throw new Error("forge-browser-middleware-denial");
        return next({ sendContext: { browserPrefix: typeof window === "undefined" ? "ssr:" : "chrome:" } });
      }).server(async ({ context, next }) => {
        return next({ context: { prefix: (context.browserPrefix ?? "") + "first:" }, privateValue: "forge-private-nested-middleware" });
      });
      const enrich = middleware({ type: "function" }).server(async ({ context, next }) => {
        return next({ context: { prefix: context.prefix + "second:" }, privateValue: "forge-private-second-middleware" });
      });
      const guard = middleware({ type: "function" }).middleware([browserContext]).server(async ({ data, context, next }) => {
        if (data === "blocked") throw new Error("forge-private-middleware-denial");
        return next({ context: { prefix: context.prefix + "guard:" } });
      });
      function normalize(input: unknown) {
        if (typeof input !== "string" || !input.trim()) throw new Error("forge-private-guard-validator");
        return input.trim().toLowerCase();
      }
      export const guarded = createServerFn({ method: "POST" }).middleware([guard, enrich]).validator(normalize).handler(({ data, context }) => {
        globalThis.forgeStartGuardedResult = context.prefix + data;
        return globalThis.forgeStartGuardedResult;
      });
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { greet } from "../actions/greet";
      import { readGreeting } from "../greeting";
      import { guarded } from "../guarded";
      export const Route = createFileRoute("/")({ loader: async () => ({ greeting: await readGreeting(), guarded: await guarded({ data: "ssr" }) }), component: Page });
      function Page() {
        const [result, setResult] = useState("waiting");
        const call = async (data: string) => {
          try { setResult(await greet({ data })); }
          catch { setResult("rejected"); }
        };
        const callGuarded = async (data: string) => {
          try { setResult(await guarded({ data })); }
          catch { setResult("guard rejected: " + data); }
        };
        return <><h1>{Route.useLoaderData().greeting}</h1><p>{Route.useLoaderData().guarded}</p><button id="invalid" onClick={() => call(" ")}>Invalid greeting</button><button id="valid" onClick={() => call(" BONJOUR ")}>Call action</button><button id="client-blocked" onClick={() => callGuarded("client-blocked")}>Blocked in Chrome</button><button id="blocked" onClick={() => callGuarded("blocked")}>Blocked</button><button id="guard-invalid" onClick={() => callGuarded(" ")}>Invalid guarded action</button><button id="allowed" onClick={() => callGuarded(" ALLOWED ")}>Allowed</button><output>{result}</output></>;
      }
    `,
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions/greet.ts", "src/greeting.ts", "src/guarded.ts"],
    });
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      onlyFiles: true,
    })) {
      const source = await Bun.file(join(root, "dist/public", asset)).text();
      expect(source).not.toContain("forgeStartFixtureGreeting");
      expect(source).not.toContain("forge-private-validator");
      expect(source).not.toContain("forge-private-middleware-denial");
      expect(source).not.toContain("forge-private-nested-middleware");
      expect(source).not.toContain("forge-private-second-middleware");
      expect(source).not.toContain("forge-private-guard-validator");
      expect(source).not.toContain("forgeStartGuardedResult");
    }
    const serverSource = await Bun.file(result.serverEntry).text();
    expect(serverSource).toContain("forge-private-nested-middleware");
    expect(serverSource).toContain("forge-browser-middleware-denial");
    expect(serverSource).toContain("forge-private-second-middleware");
    expect(serverSource).toContain("forge-private-guard-validator");
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const methods: string[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        if (new URL(request.url).pathname.startsWith("/_serverFn/")) methods.push(request.method);
        return handler.fetch(request);
      },
    });
    try {
      const initialHtml = await (await fetch(server.url)).text();
      expect(initialHtml).toContain("<h1>hello</h1>");
      expect(initialHtml).toContain("<p>ssr:first:guard:second:ssr</p>");
      expect(methods).toEqual([]);
      await using browser = new Bun.WebView({ backend: "chrome" });
      await browser.navigate(server.url.href);
      async function expectAction(selector: string, value: string) {
        let actual: unknown;
        for (let attempt = 0; attempt < 30; attempt++) {
          await browser.click(selector);
          actual = await browser.evaluate('document.querySelector("output").textContent');
          if (actual === value) break;
          await Bun.sleep(50);
        }
        expect(actual).toBe(value);
      }
      await expectAction("#invalid", "rejected");
      expect(await (await fetch(server.url)).text()).toContain("<h1>hello</h1>");
      await expectAction("#valid", "bonjour");
      expect(methods).toContain("POST");
      expect(await (await fetch(server.url)).text()).toContain("<h1>bonjour</h1>");
      const beforeClientDenial = methods.length;
      await expectAction("#client-blocked", "guard rejected: client-blocked");
      expect(methods).toHaveLength(beforeClientDenial);
      expect(Reflect.get(globalThis, "forgeStartGuardedResult")).toBe("ssr:first:guard:second:ssr");
      await expectAction("#allowed", "chrome:first:guard:second:allowed");
      expect(Reflect.get(globalThis, "forgeStartGuardedResult")).toBe(
        "chrome:first:guard:second:allowed",
      );
      const beforeServerDenial = methods.length;
      await expectAction("#blocked", "guard rejected: blocked");
      expect(methods.length).toBeGreaterThan(beforeServerDenial);
      expect(Reflect.get(globalThis, "forgeStartGuardedResult")).toBe(
        "chrome:first:guard:second:allowed",
      );
      await expectAction("#guard-invalid", "guard rejected:  ");
      expect(Reflect.get(globalThis, "forgeStartGuardedResult")).toBe(
        "chrome:first:guard:second:allowed",
      );
    } finally {
      await server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);
