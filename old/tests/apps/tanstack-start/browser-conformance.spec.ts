import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("projects React environment helpers for SSR and Chrome", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-environment-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/environment.server.ts"),
      `
      globalThis.__forgeReactEnvironment = "react-private-source-marker";
      export const serverValue = () => "server-only";
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      import * as start from "@tanstack/react-start";
      import { useEffect, useState } from "react";
      import { serverValue } from "../environment.server";
      const serverOnly = start.createServerOnlyFn(serverValue);
      const clientOnly = start.createClientOnlyFn(() => "client-only");
      const environment = start.createIsomorphicFn().client(() => "react-chrome").server(() => "react-ssr");
      function result(allowed: () => string, blocked: () => string) {
        try { blocked(); } catch { return environment() + ":" + allowed() + ":blocked"; }
        return "wrong target";
      }
      export const Route = createFileRoute("/")({ component: function Page() {
        const [target, setTarget] = useState(() => typeof window === "undefined" ? result(serverOnly, clientOnly) : document.querySelector("#environment")?.getAttribute("data-target"));
        useEffect(() => setTarget(result(clientOnly, serverOnly)), []);
        return <h1 id="environment" data-target={target}>Environment</h1>;
      } });
    `,
    );
    const dist = join(root, "dist");
    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
    );
    const { clientEntry, serverEntry } = await buildTanStackStart({
      root,
      outdir: dist,
      rustCompiler,
    });
    expect(await Bun.file(clientEntry).exists()).toBe(true);
    const serverSource = await Bun.file(serverEntry).text();
    expect(serverSource).toContain("react-private-source-marker");
    expect(serverSource).not.toContain("react-chrome");
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(dist, "public"),
      absolute: true,
    })) {
      const source = await Bun.file(asset).text();
      expect(source).not.toContain("react-private-source-marker");
      expect(source).not.toContain("react-ssr");
    }
    const { default: server } = await import(pathToFileURL(serverEntry).href);
    using listening = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: server.fetch });
    const response = await fetch(listening.url);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('data-target="react-ssr:server-only:blocked"');
    await using browser = new Bun.WebView({ backend: "chrome" });
    await browser.navigate(listening.url.href);
    const deadline = AbortSignal.timeout(5_000);
    let target: unknown;
    do {
      target = await browser.evaluate('document.querySelector("#environment")?.dataset.target');
      if (target === "react-chrome:client-only:blocked") break;
      await Bun.sleep(25);
    } while (!deadline.aborted);
    expect(target).toBe("react-chrome:client-only:blocked");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("Chrome hydrates the real Start document served by Forge", async () => {
  const cli = join(import.meta.dir, "../../../bin/forge.ts");
  const options = { cwd: import.meta.dir, stderr: "inherit" } as const;
  const build = Bun.spawn([process.execPath, "--no-install", cli, "build"], options);
  expect(await build.exited).toBe(0);

  const child = Bun.spawn([process.execPath, "--no-install", cli, "start"], {
    ...options,
    stdout: "pipe",
  });
  const reader = child.stdout.getReader();
  const deadline = AbortSignal.timeout(6000);
  const terminate = () => child.kill();
  deadline.addEventListener("abort", terminate, { once: true });
  try {
    const { value } = await reader.read();
    const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
    if (!url) throw new Error("Forge Start did not report a listening URL");
    const response = await fetch(url, { signal: deadline });
    expect(await response.text()).toContain('data-hydrated="false"');

    await using browser = new Bun.WebView({ backend: "chrome" });
    await browser.navigate(url);
    let hydrated: unknown;
    while (!deadline.aborted) {
      hydrated = await browser.evaluate('document.querySelector("h1")?.dataset.hydrated');
      if (hydrated === "true") break;
      await Bun.sleep(25);
    }
    expect(hydrated).toBe("true");
  } finally {
    deadline.removeEventListener("abort", terminate);
    child.kill();
    await reader.cancel();
    await child.exited;
  }
}, 10_000);

test("Chrome reloads after a successful Start dev rebuild", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "forge.config.ts"),
      `
      import { tanstackStartPlugin } from "../../../../src/plugins/tanstack-start.ts";
      export default { server: { port: 0 }, plugins: [tanstackStartPlugin] };
    `,
    );
    const cli = join(import.meta.dir, "../../../bin/forge.ts");
    const child = Bun.spawn([process.execPath, "--no-install", cli, "dev"], {
      cwd: root,
      stdout: "pipe",
      stderr: "inherit",
    });
    const reader = child.stdout.getReader();
    const deadline = AbortSignal.timeout(7000);
    const terminate = () => child.kill();
    deadline.addEventListener("abort", terminate, { once: true });
    try {
      const { value } = await reader.read();
      const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      if (!url) throw new Error("Forge Start did not report a listening URL");
      await using browser = new Bun.WebView({ backend: "chrome" });
      await browser.navigate(url);
      async function expectHydrated(heading: string) {
        let actual: unknown;
        do {
          actual = await browser.evaluate(
            '[document.querySelector("h1")?.textContent, document.querySelector("h1")?.dataset.hydrated]',
          );
          if (Bun.deepEquals(actual, [heading, "true"])) return;
          await Bun.sleep(25);
        } while (!deadline.aborted);
        expect(actual).toEqual([heading, "true"]);
      }
      await expectHydrated("TanStack Start + Forge");
      const route = Bun.file(join(root, "src/routes/index.tsx"));
      await Bun.write(
        route,
        (await route.text()).replace("TanStack Start + Forge", "Reloaded Start"),
      );
      await expectHydrated("Reloaded Start");
    } finally {
      deadline.removeEventListener("abort", terminate);
      child.kill();
      await reader.cancel();
      await child.exited;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10_000);
