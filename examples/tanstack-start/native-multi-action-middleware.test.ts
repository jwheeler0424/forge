import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("runs shared nested middleware in each Rust-compiled action's order during React SSR", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-multi-middleware-"));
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
    const actions = "src/actions.ts";
    await Bun.write(
      join(root, actions),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const leaf = middleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { prefix: "forge-multi-client:" } }))
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "leaf:" } }));
      const branch = middleware({ type: "function" }).middleware([leaf])
        .server(({ context, next }) => next({ context: { trace: context.trace + "private-branch:" } }));
      const tail = middleware({ type: "function" })
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "private-tail:" } }));
      export const first = action().middleware([branch, tail]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware([tail, branch]).handler(({ context }) => context.trace + "private-second");
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({
        loader: async () => ({ first: await first(), second: await second() }),
        component: Page,
      });
      function Page() {
        const { first, second } = Route.useLoaderData();
        return <><p>{first}</p><p>{second}</p></>;
      }
    `,
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const rustCompiler = join(
      import.meta.dir,
      `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: [actions],
    });
    let hasClientMiddleware = false;
    for await (const asset of new Bun.Glob("**/*.js").scan({
      cwd: join(root, "dist/public"),
    })) {
      const source = await Bun.file(join(root, "dist/public", asset)).text();
      hasClientMiddleware ||= source.includes("forge-multi-client:");
      expect(source).not.toMatch(/private-(branch|tail|first|second)/);
    }
    expect(hasClientMiddleware).toBe(true);
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(
      "<p>forge-multi-client:leaf:private-branch:private-tail:private-first</p>",
    );
    expect(html).toContain(
      "<p>forge-multi-client:private-tail:leaf:private-branch:private-second</p>",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("rejects getter-based mixed middleware predicates before executing application code", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-unstable-middleware-"));
  const names = ["__forgeUnstablePredicate", "__forgeUnstableExecuted"] as const;
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const reads: string[] = [];
  try {
    for (const name of names) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          reads.push(name);
          return true;
        },
      });
    }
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
      import { createRootRoute, Outlet } from "@tanstack/react-router";
      globalThis.__forgeUnstableExecuted;
      export const Route = createRootRoute({ component: () => <Outlet/> });
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      export const Route = createFileRoute("/")({ component: () => null });
    `,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const client = middleware({ type: "function" }).client(({ next }) => { globalThis.__forgeUnstableExecuted; return next(); });
      const server = middleware({ type: "function" }).server(({ next }) => { globalThis.__forgeUnstableExecuted; return next(); });
      const choice = globalThis.__forgeUnstablePredicate && true;
      export const first = action().middleware(choice ? [client, server] : [server]).handler(() => { globalThis.__forgeUnstableExecuted; return "private-first"; });
    `,
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const rustCompiler = join(
      import.meta.dir,
      `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      }),
    ).rejects.toThrow(
      "Forge Rust compiler could not lower src/actions.ts (exit 5): Unstable middleware predicate would be evaluated more than once; use a predicate built from boolean constants or move the decision into middleware callbacks",
    );
    expect(reads).toEqual([]);
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("preserves logical predicate short-circuiting across SSR and browser callers", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-logical-middleware-"));
  const names = [
    "__forgeLogicalFalse",
    "__forgeLogicalNull",
    "__forgeLogicalTrue",
    "__forgeLogicalSkipped",
    "__forgeLogicalSlot",
  ] as const;
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const reads: string[] = [];
  const values = [false, null, true, true, false];
  const setup = `
    globalThis.__forgeLogicalReads = [];
    for (const [name, value] of ${JSON.stringify(names.map((name, index) => [name, values[index]]))}) {
      Object.defineProperty(globalThis, name, { configurable: true, get() { globalThis.__forgeLogicalReads.push(name); return value; } });
    }
  `;
  try {
    names.forEach((name, index) =>
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          reads.push(name);
          return values[index];
        },
      }),
    );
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
      export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: ${JSON.stringify(setup)} }}/></head><body><Outlet/><Scripts/></body></html> });
    `,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const client = middleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "logical-client:" } }));
      const alternate = middleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "alternate-client:" } }));
      const server = middleware({ type: "function" }).server(({ context, next }) => next({ context: { trace: context.prefix + "private-logical:" } }));
      const flag = globalThis.__forgeLogicalFalse;
      const choice = (flag && globalThis.__forgeLogicalSkipped) || (globalThis.__forgeLogicalNull ?? globalThis.__forgeLogicalTrue);
      export const first = action().middleware(choice ? [globalThis.__forgeLogicalSlot ? client : alternate, server] : [server]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware(((globalThis.__forgeLogicalTrue || globalThis.__forgeLogicalSkipped) && !(false ?? globalThis.__forgeLogicalSkipped)) ? [client, server] : [server]).handler(({ context }) => context.trace + "private-second");
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => ({ first: await first(), second: await second() }), component: Page });
      function Page() {
        const data = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p>{data.first}</p><p>{data.second}</p><button id="run-first" onClick={async () => setResult(await first())}>First</button><button id="run" onClick={async () => setResult(await second())}>Second</button><output>{result}</output></>;
      }
    `,
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const rustCompiler = join(
      import.meta.dir,
      `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    const actionsPath = join(root, "src/actions.ts");
    const unstableActions = await Bun.file(actionsPath).text();
    let stableActions = unstableActions;
    for (const [index, name] of names.entries()) {
      if (name === "__forgeLogicalSkipped") continue;
      stableActions = stableActions.replaceAll(`globalThis.${name}`, JSON.stringify(values[index]));
    }
    stableActions = stableActions.replace("null ?? true", "true ?? false");
    await Bun.write(actionsPath, stableActions);
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    let publicCode = "";
    for await (const asset of new Bun.Glob("**/*.js").scan({
      cwd: join(root, "dist/public"),
    })) {
      publicCode += await Bun.file(join(root, "dist/public", asset)).text();
    }
    expect(publicCode).toContain("logical-client:");
    expect(publicCode).toContain("alternate-client:");
    expect(publicCode).not.toMatch(/private-(logical|first|second)/);
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("alternate-client:private-logical:private-first");
    expect(html).toContain("logical-client:private-logical:private-second");
    expect(reads).toEqual([]);
    expect(reads).not.toContain(names[3]);
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: handler.fetch,
    });
    try {
      await using browser = new Bun.WebView({
        backend: { type: "chrome", url: false },
      });
      await browser.navigate(server.url.href);
      await browser.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.body.dataset.ready === 'true') return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser did not hydrate')); requestAnimationFrame(check); }
        check();
      })`);
      expect(await browser.evaluate("globalThis.__forgeLogicalReads")).toEqual([]);
      await browser.click("#run-first");
      await browser.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.querySelector('output').textContent !== 'waiting') return resolve(true); if (performance.now() > deadline) return reject(new Error('First browser action did not finish')); requestAnimationFrame(check); }
        check();
      })`);
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "alternate-client:private-logical:private-first",
      );
      await browser.click("#run");
      await browser.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.querySelector('output').textContent === 'logical-client:private-logical:private-second') return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser action did not finish')); requestAnimationFrame(check); }
        check();
      })`);
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "logical-client:private-logical:private-second",
      );
      expect(await browser.evaluate("globalThis.__forgeLogicalReads")).toEqual([]);
    } finally {
      await server.stop(true);
    }
    await Bun.write(
      actionsPath,
      unstableActions.replace(
        "((globalThis.__forgeLogicalTrue || globalThis.__forgeLogicalSkipped) && !(false ?? globalThis.__forgeLogicalSkipped)) ? [client, server] : [server]",
        "choice ? [client, server] : [server]",
      ),
    );
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist-rejected",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      }),
    ).rejects.toThrow("Forge Rust compiler could not lower src/actions.ts");
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
