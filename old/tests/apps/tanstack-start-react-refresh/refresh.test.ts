import { expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const counter = (label: string, extraHook = false) => `
import { useState } from "react";
export function Counter() {
  const [count, setCount] = useState(0);
  ${extraHook ? 'const [suffix] = useState("!");' : ""}
  return <button id="counter" onClick={() => setCount(count + 1)}>${label}: {count}${extraHook ? "{suffix}" : ""}</button>;
}`;

test("ordinary Start refreshes a loaded React leaf in place and reloads for a hook change", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".refresh-"));
  const bin = join(import.meta.dir, "../../../bin/forge.ts");
  const plugin = pathToFileURL(join(import.meta.dir, "../../../src/plugins/tanstack-start.ts"));
  const leaf = join(root, "src/Counter.tsx");
  const stylesheet = join(root, "src/app.css");
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
  try {
    await Promise.all([
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      Bun.write(
        join(root, "package.json"),
        '{"type":"module","devDependencies":{"react-refresh":"0.18.0"}}',
      ),
      Bun.write(
        join(root, "forge.config.ts"),
        `
        import { tanstackStartPlugin } from ${JSON.stringify(plugin.href)};
        export default { plugins: [tanstackStartPlugin], server: { port: 0 } };`,
      ),
      Bun.write(
        join(root, "src/router.tsx"),
        `
        import { createRouter } from "@tanstack/react-router";
        import { routeTree } from "virtual:tanstack-route-tree";
        export function getRouter() { return createRouter({ routeTree }); }`,
      ),
      Bun.write(
        join(root, "src/routes/__root.tsx"),
        `
        import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
        import "../app.css";
        export const Route = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Outlet /><Scripts /></body></html> });`,
      ),
      Bun.write(
        join(root, "src/routes/index.tsx"),
        `
        import { createFileRoute } from "@tanstack/react-router";
        import { Counter } from "../Counter";
        export const Route = createFileRoute("/")({ component: Counter });`,
      ),
      Bun.write(leaf, counter("Before")),
      Bun.write(stylesheet, "#counter { color: red; }"),
    ]);
    child = Bun.spawn([process.execPath, "--no-install", bin, "dev"], {
      cwd: root,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "inherit",
    });
    const reader = child.stdout.getReader();
    let url: string | undefined;
    let output = "";
    try {
      while (!url) {
        const { value, done } = await reader.read();
        if (done) throw new Error(`Start dev exited before listening: ${output}`);
        output += Buffer.from(value).toString();
        url = /Forge dev server listening at (http:\/\/\S+)\s/.exec(output)?.[1];
      }
    } finally {
      reader.releaseLock();
    }
    await using view = new Bun.WebView({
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
    const hmr = new WebSocket(new URL("/_hmr", url.replace(/^http:/, "ws:")));
    const events: unknown[] = [];
    hmr.addEventListener("message", (event) => events.push(JSON.parse(event.data)));
    const nextEvent = () =>
      new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(() => {
          hmr.removeEventListener("message", onMessage);
          reject(
            new Error(
              `Start HMR event timed out; child exit: ${child?.exitCode}; events: ${JSON.stringify(events)}; output: ${output}`,
            ),
          );
        }, 5_000);
        const onMessage = (event: MessageEvent) => {
          clearTimeout(timer);
          resolve(JSON.parse(event.data));
        };
        hmr.addEventListener("message", onMessage, { once: true });
      });
    try {
      await expect.poll(() => hmr.readyState).toBe(WebSocket.OPEN);
      await view.navigate(url);
      const text = () => view.evaluate('document.querySelector("#counter")?.textContent');
      const navigation = () => view.evaluate("performance.timeOrigin");
      const sameNode = () =>
        view.evaluate('globalThis.initialCounter === document.querySelector("#counter")');
      const color = () =>
        view.evaluate('getComputedStyle(document.querySelector("#counter")).color');
      await expect.poll(text).toBe("Before: 0");
      await expect
        .poll(async () => {
          if ((await text()) === "Before: 0") await view.click("#counter");
          return text();
        })
        .toBe("Before: 1");
      expect(
        await view.evaluate(
          'Boolean(globalThis.initialCounter = document.querySelector("#counter"))',
        ),
      ).toBe(true);
      const initialNavigation = await navigation();

      const [cssEvent] = await Promise.all([
        nextEvent(),
        Bun.write(stylesheet, "#counter { color: blue; }"),
      ]);
      expect(cssEvent).toMatchObject({ type: "update", stylesheet: { to: expect.any(String) } });
      await expect.poll(color).toBe("rgb(0, 0, 255)");
      expect(await text()).toBe("Before: 1");
      expect(await sameNode()).toBe(true);

      const [refreshEvent] = await Promise.all([nextEvent(), Bun.write(leaf, counter("After"))]);
      expect(refreshEvent).toMatchObject({
        type: "update",
        reactRefresh: { id: expect.any(String), url: expect.any(String) },
      });
      await expect.poll(text).toBe("After: 1");
      expect(await navigation()).toBe(initialNavigation);
      expect(await sameNode()).toBe(true);
      expect(await (await fetch(url)).text()).toContain("After:");
      await view.click("#counter");
      await expect.poll(text).toBe("After: 2");

      const [errorEvent] = await Promise.all([
        nextEvent(),
        Bun.write(leaf, "export function Counter( {"),
      ]);
      expect(errorEvent).toMatchObject({ type: "error" });
      expect(await navigation()).toBe(initialNavigation);
      expect(await sameNode()).toBe(true);
      expect(await text()).toBe("After: 2");

      const [reloadEvent] = await Promise.all([
        nextEvent(),
        Bun.write(leaf, counter("Incompatible", true)),
      ]);
      expect(reloadEvent).toEqual({ type: "update", paths: ["src/Counter.tsx"] });
      await expect.poll(navigation).not.toBe(initialNavigation);
      expect(events.at(-1)).toEqual({ type: "update", paths: ["src/Counter.tsx"] });
      await expect.poll(text).toBe("Incompatible: 0!");
      expect(await sameNode()).toBe(false);
    } finally {
      hmr.close();
    }
  } finally {
    child?.kill("SIGKILL");
    await child?.exited;
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 40_000);
