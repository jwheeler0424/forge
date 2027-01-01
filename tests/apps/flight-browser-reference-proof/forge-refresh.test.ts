import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dependencies = join(import.meta.dir, "../tanstack-flight-proof/node_modules");
const plugin = pathToFileURL(join(import.meta.dir, "../../../src/plugins/tanstack-start.ts"));
const counter = (label: string) => `"use client";
import { useState } from "react";
export function Counter({ request }) {
  const [count, setCount] = useState(0);
  return <button id="counter" data-request={request} onClick={() => setCount(count + 1)}>${label}: {count}</button>;
}`;

test("Chrome preserves Flight state through CSS, sequential React patches, and pinned invalidation", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-refresh-"));
  const leaf = join(root, "src/Counter.tsx");
  const stylesheet = join(root, "src/counter.css");
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "pipe">> | undefined;
  let diagnostics: Promise<string> | undefined;
  let hmr: WebSocket | undefined;
  const events: unknown[] = [];
  try {
    const modules = join(root, "node_modules");
    await mkdir(modules);
    await Promise.all([
      ...(await readdir(dependencies, { withFileTypes: true }))
        .filter((entry) => !entry.name.startsWith(".") && entry.name !== "react-refresh")
        .map(({ name }) => symlink(join(dependencies, name), join(modules, name), "junction")),
      symlink(
        join(import.meta.dir, "../tanstack-start-react-refresh/node_modules/react-refresh"),
        join(modules, "react-refresh"),
        "junction",
      ),
      Bun.write(
        join(root, "package.json"),
        JSON.stringify({
          type: "module",
          dependencies: {
            "@tanstack/react-start": "1.170.1",
            react: "19.3.1",
            "react-dom": "19.3.1",
            "react-server-dom-parcel": "19.3.1",
          },
          devDependencies: { "react-refresh": "0.18.0" },
        }),
      ),
      Bun.write(
        join(root, "forge.config.ts"),
        `
        import { tanstackStartPlugin } from ${JSON.stringify(plugin.href)};
        export default { plugins: [tanstackStartPlugin], server: { port: 0 },
          tanstackStart: { flight: { entry: "src/provider.tsx",
            nativeForms: { "/form": "src/native-form.ts#increment" } } } };`,
      ),
      Bun.write(
        join(root, "src/router.tsx"),
        `
        import { createRootRoute, createRoute, createRouter, HeadContent, Outlet, Scripts, useRouter } from "@tanstack/react-router";
        import { Suspense, useActionState } from "react";
        import { loadFlight } from "forge-start:flight";
        import { delegateNativeForm, nativeFormAction, nativeFormRouteOptions } from "forge-start:native-forms";
        import "./counter.css";
        const root = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Outlet /><Scripts /></body></html> });
        const index = createRoute({ getParentRoute: () => root, path: "/", staleTime: Infinity,
          loader: ({ abortController }) => loadFlight(abortController.signal),
          component: function Page() {
            const router = useRouter();
            return <><button id="invalidate" onClick={() => router.invalidate()}>Invalidate</button>
              <Suspense fallback={null}>{index.useLoaderData()}</Suspense></>;
          } });
        const form = createRoute({ getParentRoute: () => root, path: "/form",
          ...nativeFormRouteOptions({ POST: ({ request, next }) => delegateNativeForm(request, next) }),
          component: function Form() {
            const [state, submit] = useActionState(nativeFormAction("/form"), 0, "/form");
            return <form action={submit}><input type="hidden" name="intent" value="increment" />
              <output id="form-state">{state}</output><button id="submit">Increment</button></form>;
          } });
        export function getRouter() { return createRouter({ routeTree: root.addChildren([index, form]) }); }`,
      ),
      Bun.write(
        join(root, "src/native-form.ts"),
        Bun.file(join(dependencies, "../src/native-form-action.ts")),
      ),
      Bun.write(
        join(root, "src/provider.tsx"),
        `
        import { Counter } from "./Counter";
        let requests = 0;
        export default function Provider() { return <Counter request={++requests} />; }`,
      ),
      Bun.write(leaf, counter("Before")),
      Bun.write(stylesheet, "#counter { color: red; }"),
    ]);
    child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    diagnostics = new Response(child.stderr).text();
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
    hmr = new WebSocket(new URL("/_hmr", url.replace(/^http:/, "ws:")));
    hmr.addEventListener("message", (event) => events.push(JSON.parse(event.data)));
    const socket = hmr;
    const nextEvent = () =>
      new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.removeEventListener("message", onMessage);
          reject(
            new Error(
              `Flight HMR event timed out; child exit: ${child?.exitCode}; events: ${JSON.stringify(events)}; output: ${output}`,
            ),
          );
        }, 5_000);
        const onMessage = (event: MessageEvent) => {
          clearTimeout(timer);
          resolve(JSON.parse(event.data));
        };
        socket.addEventListener("message", onMessage, { once: true });
      });
    await expect.poll(() => hmr?.readyState).toBe(WebSocket.OPEN);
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
    await view.navigate(url);
    const text = () => view.evaluate('document.querySelector("#counter")?.textContent');
    const request = () => view.evaluate('document.querySelector("#counter")?.dataset.request');
    const navigation = () => view.evaluate("performance.timeOrigin");
    const sameNode = () =>
      view.evaluate('globalThis.initialNode === document.querySelector("#counter")');
    await expect.poll(text).toBe("Before: 0");
    await expect
      .poll(async () => {
        if ((await text()) === "Before: 0") await view.click("#counter");
        return text();
      })
      .toBe("Before: 1");
    await view.evaluate('void (globalThis.initialNode = document.querySelector("#counter"))');
    const initialNavigation = await navigation();
    const initialRequest = await request();
    const color = () => view.evaluate('getComputedStyle(document.querySelector("#counter")).color');
    await expect.poll(color).toBe("rgb(255, 0, 0)");
    const staleForm =
      (await view.evaluate(`fetch("/form").then(response => response.text()).then(html => {
      const form = new DOMParser().parseFromString(html, "text/html").querySelector("form");
      return [...new FormData(form).entries()];
    })`)) as [string, string][];
    expect(staleForm.some(([name]) => name.startsWith("$ACTION_REF_"))).toBe(true);

    const [cssEvent] = await Promise.all([
      nextEvent(),
      Bun.write(stylesheet, "#counter { color: blue; }"),
    ]);
    expect(cssEvent).toMatchObject({
      type: "update",
      stylesheet: expect.any(Object),
    });
    await expect.poll(color).toBe("rgb(0, 0, 255)");
    expect(await text()).toBe("Before: 1");
    expect(await sameNode()).toBe(true);
    expect(await navigation()).toBe(initialNavigation);

    const [refreshEvent] = await Promise.all([nextEvent(), Bun.write(leaf, counter("After"))]);
    expect(refreshEvent).toMatchObject({
      type: "update",
      reactRefresh: { flightToken: expect.any(String), url: expect.any(String) },
    });
    await expect.poll(text).toBe("After: 1");
    expect(await sameNode()).toBe(true);
    await view.click("#invalidate");
    await expect.poll(request).not.toBe(initialRequest);
    expect(await text()).toBe("After: 1");
    expect(await sameNode()).toBe(true);
    expect(await navigation()).toBe(initialNavigation);
    expect(await color()).toBe("rgb(0, 0, 255)");
    const resources = () =>
      view.evaluate(`performance.getEntriesByType("resource")
      .map(({ name }) => new URL(name)).filter(({ pathname }) => pathname.startsWith("/_forge/start/dev-") && !pathname.endsWith(".css"))
      .map(({ pathname, search }) => [pathname, search])`) as Promise<[string, string][]>;
    const firstResources = await resources();
    const pinned = firstResources
      .find(([path]) => /\/forge-flight-client\.js$/.test(path))?.[0]
      .replace(/forge-flight-client\.js$/, "");
    expect(pinned).toBeDefined();
    const pinnedRequest: [string, string] = [pinned + "flight", ""];
    const refreshQuery = `?${new URLSearchParams({ "forge-refresh-from": pinned! })}`;
    const patchResource: [string, string] = [
      expect.stringMatching(/\/flight-[a-f0-9]{24}\.js$/),
      refreshQuery,
    ];
    expect(firstResources.filter(([path]) => path.endsWith("/flight"))).toEqual([pinnedRequest]);
    expect(firstResources.filter(([path]) => !path.startsWith(pinned!))).toEqual([patchResource]);
    await view.click("#counter");
    await expect.poll(text).toBe("After: 2");

    const [errorEvent] = await Promise.all([
      nextEvent(),
      Bun.write(leaf, "export function Counter( {"),
    ]);
    expect(errorEvent).toMatchObject({ type: "error" });
    expect(await text()).toBe("After: 2");
    expect(await sameNode()).toBe(true);
    expect(await navigation()).toBe(initialNavigation);
    expect(await (await fetch(url)).text()).toContain("After:");

    const [secondRefreshEvent] = await Promise.all([
      nextEvent(),
      Bun.write(leaf, counter("Second")),
    ]);
    expect(secondRefreshEvent).toMatchObject({
      type: "update",
      reactRefresh: { flightToken: expect.any(String), url: expect.any(String) },
    });
    await expect.poll(text).toBe("Second: 2");
    const secondRequest = await request();
    await view.click("#invalidate");
    await expect.poll(request).not.toBe(secondRequest);
    expect(await text()).toBe("Second: 2");
    expect(await sameNode()).toBe(true);
    expect(await navigation()).toBe(initialNavigation);
    const secondResources = await resources();
    expect(secondResources.filter(([path]) => path.endsWith("/flight"))).toEqual([
      pinnedRequest,
      pinnedRequest,
    ]);
    expect(secondResources.filter(([path]) => !path.startsWith(pinned!))).toEqual([
      patchResource,
      patchResource,
    ]);

    const [reloadEvent] = await Promise.all([
      nextEvent(),
      Bun.write(
        leaf,
        counter("Incompatible")
          .replace(
            "const [count, setCount] = useState(0);",
            "const [count, setCount] = useState(0); const [offset] = useState(1);",
          )
          .replace("{count}</button>", "{count + offset}</button>"),
      ),
    ]);
    expect(reloadEvent).not.toHaveProperty("reactRefresh");
    expect(reloadEvent).toMatchObject({ type: "update" });
    await expect.poll(navigation).not.toBe(initialNavigation);
    await expect.poll(text).toBe("Incompatible: 1");

    const staleBody = new FormData();
    for (const [name, value] of staleForm) staleBody.append(name, value);
    const staleResponse = await fetch(new URL("/form", url), {
      method: "POST",
      headers: { origin: new URL(url).origin },
      body: staleBody,
    });
    expect(staleResponse.status).toBe(400);

    await view.navigate(new URL("/form", url).href);
    const formState = () => view.evaluate('document.querySelector("#form-state")?.textContent');
    await expect.poll(formState).toBe("0");
    await view.click("#submit");
    await expect.poll(formState).toBe("1");
  } catch (error) {
    child?.kill("SIGKILL");
    console.error("Forge Flight Refresh events:", JSON.stringify(events), await diagnostics);
    throw error;
  } finally {
    hmr?.close();
    child?.kill("SIGKILL");
    await child?.exited;
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 40_000);
