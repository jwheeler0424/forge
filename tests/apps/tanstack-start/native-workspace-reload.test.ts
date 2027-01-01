import { expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rename, rm, symlink } from "node:fs/promises";
import { join } from "node:path";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("Start dev reloads exact linked workspace inputs and retains the last good generation", async () => {
  const workspace = await mkdtemp(join(import.meta.dir, ".native-workspace-reload-"));
  const root = join(workspace, "apps/web");
  const member = join(workspace, "packages/actions");
  const action = join(member, "src/greet.functions.ts");
  const label = join(member, "src/label.ts");
  const greeting = join(member, "src/first/greeting.server.ts");
  const replacement = join(member, "src/second/greeting.server.ts");
  const rustCompiler = join(
    import.meta.dir,
    "../../../crates/forge-start-compiler/target/debug",
    `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
  );
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll(
    "\\",
    "/",
  );
  const actionSource = (directory: string) => `
    import { createServerFn } from "@tanstack/react-start";
    import { greeting } from "./${directory}/greeting.server";
    export const greet = createServerFn().handler(() => greeting);
  `;
  const value = (text: string) => `export const greeting = ${JSON.stringify(text)};`;
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
  let view: Bun.WebView | undefined;
  let socket: WebSocket | undefined;
  try {
    await Promise.all(
      Object.entries({
        [join(workspace, "package.json")]: '{"workspaces":["apps/*","packages/*"]}',
        [join(root, "package.json")]: '{"name":"reload-web","type":"module"}',
        [join(root, "forge.config.ts")]: `
        import { tanstackStartPlugin } from ${JSON.stringify(plugin)};
        export default { plugins: [tanstackStartPlugin], server: { port: 0 }, tanstackStart: { rustCompiler: ${JSON.stringify(rustCompiler)} } };
      `,
        [join(root, "src/router.ts")]: `
        import { createRouter } from "@tanstack/react-router";
        import { routeTree } from "virtual:tanstack-route-tree";
        export const getRouter = () => createRouter({ routeTree });
      `,
        [join(root, "src/routes/__root.tsx")]: `
        import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
        export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
      `,
        [join(root, "src/routes/index.tsx")]: `
        import { useEffect, useState } from "react";
        import { createFileRoute } from "@tanstack/react-router";
        import { greet } from "forge-reload-actions/greet";
        import { label } from "forge-reload-actions/label";
        export const Route = createFileRoute("/")({ component: Page });
        function Page() {
          const [ready, setReady] = useState(false);
          const [result, setResult] = useState("");
          useEffect(() => setReady(true), []);
          return <><button disabled={!ready} onClick={async () => setResult(await greet())}>{label}</button><output>{result}</output></>;
        }
      `,
        [join(member, "package.json")]:
          '{"name":"forge-reload-actions","type":"module","exports":{"./greet":"./src/greet.functions.ts","./label":"./src/label.ts"}}',
        [action]: actionSource("first"),
        [label]: 'export const label = "Call";',
        [greeting]: value("first"),
        [replacement]: value("second"),
      }).map(([file, source]) => Bun.write(file, source)),
    );
    await mkdir(join(root, "node_modules"), { recursive: true });
    await symlink(member, join(root, "node_modules/forge-reload-actions"), "junction");

    const build = await buildTanStackStart({ root, outdir: "dist", rustCompiler });
    expect(build.workspaceWatchFiles).toEqual(
      (
        await Promise.all(
          [join(root, "package.json"), join(member, "package.json"), action, label, greeting].map(
            (file) => realpath(file),
          ),
        )
      ).sort(),
    );

    child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const reader = child.stdout.getReader();
    const deadline = AbortSignal.timeout(25_000);
    const terminate = () => child?.kill();
    deadline.addEventListener("abort", terminate, { once: true });
    let url: string;
    try {
      let output = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) throw new Error(`Start dev exited before listening: ${output}`);
        output += new TextDecoder().decode(value);
        const match = output.match(/http:\/\/\S+/);
        if (match?.[0]) {
          url = match[0];
          break;
        }
      }
    } finally {
      reader.releaseLock();
    }
    const endpoint = new URL("/_hmr", url);
    endpoint.protocol = "ws:";
    const connection = (socket = new WebSocket(endpoint));
    const next = (type: "open" | "message") =>
      new Promise<Event>((resolve, reject) => {
        if (deadline.aborted) {
          reject(deadline.reason);
          return;
        }
        connection.addEventListener(type, resolve, { once: true, signal: deadline });
        deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
      });
    await next("open");
    const change = async (edit: () => Promise<unknown>, type: "update" | "error") => {
      const event = next("message");
      await edit();
      expect(JSON.parse(((await event) as MessageEvent).data).type).toBe(type);
    };
    view = new Bun.WebView({
      backend:
        process.platform === "linux"
          ? {
              type: "chrome",
              path: "/usr/bin/chromium",
              argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
              url: false,
            }
          : { type: "chrome", url: false },
    });
    await view.navigate(url);
    const browser = view;
    const waitFor = (expression: string) =>
      browser.evaluate(`new Promise((resolve, reject) => {
      const check = () => { if (${expression}) { observer.disconnect(); clearTimeout(timeout); resolve(true); } };
      const observer = new MutationObserver(check);
      const timeout = setTimeout(() => { observer.disconnect(); reject(new Error("Browser condition timed out")); }, 5000);
      observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      check();
    })`);
    const call = async (expected: string) => {
      await waitFor('document.querySelector("button:enabled")');
      await browser.click("button");
      await waitFor(
        `document.querySelector("output")?.textContent === ${JSON.stringify(expected)}`,
      );
    };
    await call("first");
    const reloadScript = () =>
      browser.evaluate(
        'document.querySelector(\'script[src*="browser-reload"]\')?.getAttribute("src")',
      );
    let version = await reloadScript();
    expect(version).toBeTruthy();
    const reloaded = async () => {
      const timeout = AbortSignal.timeout(5000);
      while (!timeout.aborted) {
        const nextVersion = await reloadScript().catch((error: unknown) => {
          if (!String(error).includes("Inspected target navigated or closed")) throw error;
        });
        if (nextVersion && nextVersion !== version) {
          version = nextVersion;
          return;
        }
        await Bun.sleep(25);
      }
      throw new Error("Chrome did not reload to a new Start generation");
    };

    await change(() => Bun.write(greeting, "export const greeting = ;"), "error");
    expect(await reloadScript()).toBe(version);
    await browser.navigate(url);
    expect(await reloadScript()).toBe(version);
    await call("first");

    const save = `${greeting}.tmp`;
    await Bun.write(save, value("recovered"));
    await change(() => rename(save, greeting), "update");
    await reloaded();
    await call("recovered");

    await change(() => Bun.write(action, actionSource("second")), "update");
    await reloaded();
    await call("second");
    await change(() => Bun.write(replacement, value("new parent")), "update");
    await reloaded();
    await call("new parent");

    const unexpected = new Promise<boolean>((resolve) => {
      connection.addEventListener("message", () => resolve(true), { once: true, signal: deadline });
    });
    await Promise.all([
      Bun.write(greeting, value("no longer imported")),
      Bun.write(join(member, "src/second/sibling.ts"), "export {};"),
    ]);
    expect(await Promise.race([unexpected, Bun.sleep(1000).then(() => false)])).toBe(false);
    expect(await reloadScript()).toBe(version);
    deadline.removeEventListener("abort", terminate);
  } finally {
    socket?.close();
    view?.close();
    child?.kill();
    await child?.exited;
    await rm(workspace, { recursive: true, force: true });
  }
}, 35_000);
