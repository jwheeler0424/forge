import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { validateForgeConfig } from "../../../src/config/schema";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";
import { createUpstreamOrderedRenderer } from "../../../src/renderer/upstream-ordered";
import config from "./forge.config";

const flight = config.tanstackStart.flight;
const streamingUserAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

test("pinned React allReady and infinite chunks render an unread suspended stream visibly", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const { createElement, Suspense, version } = await import(reactModule);
  const { renderToReadableStream } = await import(serverModule);
  expect(version).toBe("19.3.1");
  const gate = Promise.withResolvers<void>();
  async function Deferred() {
    await gate.promise;
    return createElement("p", null, "deferred content");
  }
  const stream = await renderToReadableStream(
    createElement(
      Suspense,
      { fallback: createElement("p", null, "pending") },
      createElement(Deferred),
    ),
    { progressiveChunkSize: Infinity },
  );
  try {
    let ready = false;
    void stream.allReady.then(() => {
      ready = true;
    });
    await Promise.resolve();
    expect(ready).toBe(false);
    gate.resolve();
    await stream.allReady;
    const markup = await new Response(stream).text();
    expect(markup).toContain("deferred content");
    expect(markup).not.toContain("<div hidden");
    expect(markup).not.toContain("<script>");
  } finally {
    gate.resolve();
  }
});

test.each([false, true])(
  "pinned React ViewTransition image form visibility after early shell: %s",
  async (consumeShell) => {
    const reactModule: string = "react";
    const serverModule: string = "react-dom/server";
    const { createElement, Suspense, ViewTransition } = await import(reactModule);
    const { renderToReadableStream } = await import(serverModule);
    const gate = Promise.withResolvers<void>();
    async function Deferred() {
      await gate.promise;
      return createElement(
        ViewTransition,
        null,
        createElement(
          "form",
          { action: "/" },
          createElement("img", {
            alt: "sample",
            src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
          }),
          createElement("button", null, "Submit"),
        ),
      );
    }
    const stream = await renderToReadableStream(
      createElement(
        "html",
        null,
        createElement("head"),
        createElement(
          "body",
          null,
          createElement(
            Suspense,
            { fallback: createElement("p", null, "pending") },
            createElement(Deferred),
          ),
        ),
      ),
      { progressiveChunkSize: Infinity, nonce: "test-nonce" },
    );
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let markup = "";
      if (consumeShell) {
        const shell = await reader.read();
        expect(shell.done).toBe(false);
        markup += decoder.decode(shell.value, { stream: true });
        expect(markup).toContain("pending");
      }
      let ready = false;
      void stream.allReady.then(() => {
        ready = true;
      });
      await Promise.resolve();
      expect(ready).toBe(false);
      gate.resolve();
      await stream.allReady;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        markup += decoder.decode(value, { stream: true });
      }
      markup += decoder.decode();
      expect(markup).toContain('alt="sample"');
      expect(markup.includes("<div hidden")).toBe(consumeShell);
      expect(markup.includes('<script nonce="test-nonce">')).toBe(consumeShell);

      browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
      for (const javaScriptEnabled of [false, true]) {
        const page = await browser.newPage({ javaScriptEnabled });
        await page.setContent(markup);
        const form = page.locator("form");
        expect(await form.count()).toBe(1);
        if (consumeShell && javaScriptEnabled) await form.waitFor({ state: "visible" });
        expect(await form.isVisible()).toBe(!consumeShell || javaScriptEnabled);
        expect(await page.getByRole("img", { name: "sample" }).isVisible()).toBe(
          !consumeShell || javaScriptEnabled,
        );
        await page.close();
      }
    } finally {
      gate.resolve();
      await browser?.close();
    }
  },
  20_000,
);

test("ordered nested and sibling Suspense waits for document order", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const { createElement, Suspense } = await import(reactModule);
  const { renderToReadableStream } = await import(serverModule);
  const outerGate = Promise.withResolvers<void>();
  const siblingGate = Promise.withResolvers<void>();
  async function Deferred({ gate, label }: { gate: Promise<void>; label: string }) {
    await gate;
    return createElement("p", null, label);
  }
  const stream = await renderToReadableStream(
    createElement(
      "main",
      null,
      createElement(
        Suspense,
        { fallback: "outer pending" },
        createElement(
          Suspense,
          { fallback: "nested pending" },
          createElement(Deferred, { gate: outerGate.promise, label: "outer complete" }),
        ),
      ),
      createElement(
        Suspense,
        { fallback: "sibling pending" },
        createElement(Deferred, { gate: siblingGate.promise, label: "sibling complete" }),
      ),
    ),
    { progressiveChunkSize: Infinity },
  );
  outerGate.resolve();
  siblingGate.resolve();
  await stream.allReady;
  const reader = stream.getReader();
  let markup = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    markup += new TextDecoder().decode(value, { stream: true });
  }
  expect(markup.indexOf("outer complete")).toBeGreaterThan(-1);
  expect(markup.indexOf("sibling complete")).toBeGreaterThan(markup.indexOf("outer complete"));
  expect(markup).not.toContain("outer pending");
  expect(markup).not.toContain("nested pending");
  expect(markup).not.toContain("sibling pending");
});

test("public upstream ordered renderer emits arbitrary sibling segments in document order", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const staticModule: string = "react-dom/static";
  const { createElement, Suspense } = await import(reactModule);
  const { renderToReadableStream } = await import(serverModule);
  const { prerender, resumeAndPrerender } = await import(staticModule);
  const earlierGate = Promise.withResolvers<void>();
  const laterGate = Promise.withResolvers<void>();

  async function Deferred({ gate, label }: { gate: { promise: Promise<void> }; label: string }) {
    await gate.promise;
    return createElement("p", null, label);
  }

  laterGate.resolve();
  earlierGate.resolve();
  const renderer = await createUpstreamOrderedRenderer(
    createElement(
      "main",
      null,
      createElement(
        Suspense,
        { fallback: "earlier pending" },
        createElement(Deferred, { gate: earlierGate, label: "earlier complete" }),
      ),
      createElement(
        Suspense,
        { fallback: "later pending" },
        createElement(Deferred, { gate: laterGate, label: "later complete" }),
      ),
    ),
    {
      renderToReadableStream,
      prerender,
      resumeAndPrerender,
      waitUntil: Promise.all([earlierGate.promise, laterGate.promise]),
      progressiveChunkSize: Infinity,
      timeoutMs: 15_000,
      maxResponseBytes: 1024 * 1024,
    },
  );

  await renderer.ready;
  const segments: Uint8Array[] = [];
  for await (const segment of renderer.segments()) {
    if (!segment.final) segments.push(segment.bytes);
  }
  const markup = new TextDecoder().decode(
    await new Blob(segments.map((segment) => Uint8Array.from(segment))).arrayBuffer(),
  );

  expect(markup.indexOf("earlier complete")).toBeGreaterThan(-1);
  expect(markup.indexOf("later complete")).toBeGreaterThan(markup.indexOf("earlier complete"));
  expect(markup).not.toContain("earlier pending");
  expect(markup).not.toContain("later pending");
  expect(renderer.capabilities).toEqual({
    orderedSegments: true,
    documentOrder: true,
    hydration: true,
    resources: true,
    flight: true,
    abort: true,
    backpressure: true,
  });
}, 20_000);

test("pinned React allReady waits for every pending chunk with infinite chunk size", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const { createElement, Suspense } = await import(reactModule);
  const { renderToReadableStream } = await import(serverModule);
  const firstGate = Promise.withResolvers<void>();
  const lastGate = Promise.withResolvers<void>();
  async function Deferred({ gate, label }: { gate: Promise<void>; label: string }) {
    await gate;
    return createElement("p", null, label);
  }
  const stream = await renderToReadableStream(
    createElement(
      "main",
      null,
      createElement(
        Suspense,
        { fallback: "first pending" },
        createElement(Deferred, { gate: firstGate.promise, label: "first complete" }),
      ),
      createElement(
        Suspense,
        { fallback: "last pending" },
        createElement(Deferred, { gate: lastGate.promise, label: "last complete" }),
      ),
    ),
    { progressiveChunkSize: Infinity },
  );
  const reader = stream.getReader();
  try {
    const decoder = new TextDecoder();
    let markup = decoder.decode((await reader.read()).value, { stream: true });
    expect(markup).toContain("first pending");
    expect(markup).toContain("last pending");
    let ready = false;
    void stream.allReady.then(() => {
      ready = true;
    });
    firstGate.resolve();
    while (!markup.includes("first complete")) {
      const { done, value } = await reader.read();
      if (done) throw new Error("Stream ended before the first deferred chunk");
      markup += decoder.decode(value, { stream: true });
    }
    expect(ready).toBe(false);
    expect(markup).not.toContain("last complete");
    lastGate.resolve();
    await stream.allReady;
    expect(ready).toBe(true);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      markup += decoder.decode(value, { stream: true });
    }
    expect(markup + decoder.decode()).toContain("last complete");
  } finally {
    firstGate.resolve();
    lastGate.resolve();
  }
});

test("pinned React prerender and resume do not restore native formState", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const staticModule: string = "react-dom/static";
  const clientModule: string = "react-server-dom-parcel/client.node";
  const { createElement, Suspense, useActionState } = await import(reactModule);
  const { renderToReadableStream, resume } = await import(serverModule);
  const { prerender } = await import(staticModule);
  const { createServerReference } = await import(clientModule);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", {
    value: Object.assign(() => ({}), { meta: {} }),
    configurable: true,
    writable: true,
  });
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  try {
    const action = createServerReference("forge:action", "submit");
    const formState = ["posted", "p/form", "forge:action#submit", 0];
    function Form() {
      const [state, submit] = useActionState(action, "initial", "/form");
      return createElement("form", { action: submit }, createElement("output", null, state));
    }
    async function Deferred() {
      started.resolve();
      await gate.promise;
      return createElement(Form);
    }
    const direct = await renderToReadableStream(createElement(Form), { formState });
    expect(await new Response(direct).text()).toContain("<output>posted</output>");

    const staticResult = await prerender(createElement(Form), { formState });
    expect(staticResult.postponed).toBeNull();
    expect(await new Response(staticResult.prelude).text()).toContain("<output>initial</output>");

    const tree = createElement(
      Suspense,
      { fallback: createElement("p", null, "pending") },
      createElement(Deferred),
    );
    const controller = new AbortController();
    const pending = prerender(tree, { signal: controller.signal, formState, onError: () => {} });
    await started.promise;
    controller.abort();
    const postponed = await pending;
    expect(postponed.postponed).not.toBeNull();
    await new Response(postponed.prelude).text();
    gate.resolve();
    const resumed = await resume(tree, postponed.postponed, { formState, onError: () => {} });
    await resumed.allReady;
    expect(await new Response(resumed).text()).toContain("<output>initial</output>");
  } finally {
    gate.resolve();
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("Flight native form fallback preserves handler next options", async () => {
  const { wrapNativeFormHandler } = await import("../../../src/plugins/tanstack-flight-native-next");
  const state = [1, "p/native-form", "forge:file#action", 0] as const;
  const form = new FormData();
  form.set("field", "value");
  const request = new Request("https://example.test/native-form", {
    method: "POST",
    body: form,
  });
  let received: unknown;
  const wrapped = wrapNativeFormHandler(
    "/native-form",
    ({ next }) => next({ context: { existing: "kept" }, marker: "kept" }),
    async (_request, next) => next({ context: { __forgeNativeFormState: state } }),
  );
  const result = await wrapped({
    request,
    context: { prior: "kept" },
    next: async (options) => {
      received = options;
      return { response: new Response("rendered") };
    },
  });
  if (result instanceof Response) throw new Error("Expected middleware result");
  expect(received).toEqual({
    context: { existing: "kept", __forgeNativeFormState: state },
    marker: "kept",
  });
  expect(await result.response.text()).toBe("rendered");
});

test("Flight native form fallback forwards unrelated requests and never retries", async () => {
  const { wrapNativeFormHandler } = await import("../../../src/plugins/tanstack-flight-native-next");
  let delegated = 0;
  let forwarded = 0;
  const downstream = async (options?: { context?: Record<string, unknown> }) => {
    forwarded++;
    return { response: new Response("downstream"), options };
  };
  const delegate = async () => {
    delegated++;
    return new Response("rejected", { status: 403 });
  };
  const options = { context: { supplied: "value" }, marker: "value" };
  const wrapped = wrapNativeFormHandler("/native-form", ({ next }) => next(options), delegate);
  const ordinary = new Request("https://example.test/native-form", {
    method: "POST",
    body: "plain",
  });
  const ordinaryResult = await wrapped({
    request: ordinary,
    context: { prior: "value" },
    next: downstream,
  });
  if (ordinaryResult instanceof Response) throw new Error("Expected middleware result");
  expect(ordinaryResult.options).toBe(options);
  expect(await ordinary.text()).toBe("plain");
  expect({ delegated, forwarded }).toEqual({ delegated: 0, forwarded: 1 });

  const form = new FormData();
  form.set("field", "value");
  const request = new Request("https://example.test/native-form", {
    method: "POST",
    body: form,
  });
  const rejected = await wrapped({
    request,
    context: JSON.parse(
      '{"prior":"value","constructor":"blocked","__proto__":"blocked","prototype":"blocked"}',
    ),
    next: downstream,
  });
  if (rejected instanceof Response) throw new Error("Expected middleware result");
  expect(rejected.response.status).toBe(403);
  expect(rejected.context).toEqual({ prior: "value", supplied: "value" });
  expect(Object.getPrototypeOf(rejected.context)).toBeNull();
  expect(rejected.marker).toBe("value");
  expect({ delegated, forwarded }).toEqual({ delegated: 1, forwarded: 1 });

  const replacement = new Request("https://example.test/native-form", {
    method: "POST",
    body: form,
  });
  const original = new Request("https://example.test/native-form", {
    method: "POST",
    body: form,
  });
  const replaced = wrapNativeFormHandler(
    "/native-form",
    ({ next }) => next({ request: replacement }),
    delegate,
  );
  const replacementResult = await replaced({
    request: original,
    next: downstream,
  });
  if (replacementResult instanceof Response) throw new Error("Expected middleware result");
  expect(replacementResult.options).toEqual({ request: replacement });
  expect(replacement.bodyUsed).toBe(false);
  expect({ delegated, forwarded }).toEqual({ delegated: 1, forwarded: 2 });

  const locked = new Request("https://example.test/native-form", {
    method: "POST",
    body: form,
  });
  const reader = locked.body!.getReader();
  const lockedResult = await wrapped({ request: locked, next: downstream });
  if (lockedResult instanceof Response) throw new Error("Expected middleware result");
  expect(lockedResult.response.status).toBe(400);
  reader.releaseLock();
  expect({ delegated, forwarded }).toEqual({ delegated: 1, forwarded: 2 });

  const twice = wrapNativeFormHandler(
    "/native-form",
    async ({ next }) => {
      const first = await next();
      await expect(next()).rejects.toThrow("next() called more than once");
      return first;
    },
    delegate,
  );
  const repeated = new Request("https://example.test/native-form", {
    method: "POST",
    body: form,
  });
  const repeatedResult = await twice({ request: repeated, next: downstream });
  if (repeatedResult instanceof Response) throw new Error("Expected middleware result");
  expect(repeatedResult.response.status).toBe(403);
  expect({ delegated, forwarded }).toEqual({ delegated: 2, forwarded: 2 });
});

test.each([false, true, "structured"] as const)(
  "Flight SSR hydrates and calls an inline action in Chrome (captures: %s)",
  async (captured) => {
    const structured = captured === "structured";
    const root = await mkdtemp(join(tmpdir(), "forge-flight-inline-action-"));
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), {
            recursive: true,
          }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const providerPath = join(root, "src/flight-provider.tsx");
      const providerSource = `
      import { renderServerComponent } from "@tanstack/react-start/rsc";
      import { Counter } from "../counter";
      import { offset } from "./inline-state.server";
      function FlightPage(${structured ? "{ initial, config, increments }: { initial: number; config: { bonus: number; label: string }; increments: number[] }" : captured ? "{ initial, bonus }: { initial: number; bonus: number }" : ""}) {
        ${captured ? "const local = initial * 2;" : ""}
        async function add(value: number) {
          "use server";
          if (typeof value !== "number") throw new Error("inline action requires a number");
          ${structured ? 'if (typeof config.bonus !== "number" || typeof config.label !== "string" || !Array.isArray(increments) || typeof increments[0] !== "number" || typeof local !== "number") throw new Error("inline captures require structured data");' : captured ? 'if (typeof bonus !== "number" || typeof local !== "number") throw new Error("inline captures require numbers");' : ""}
          return value + offset${structured ? " + config.bonus + increments[0] + local" : captured ? " + bonus + local" : ""};
        }
        return <Counter initial={${captured ? "initial" : "7"}} add={add} />;
      }
      export const renderFlight = () => renderServerComponent(${
        structured
          ? '<><FlightPage initial={7} config={{ bonus: 2, label: "visible-capture" }} increments={[3, 9]} /><FlightPage initial={11} config={{ bonus: 5, label: "second-capture" }} increments={[4, 8]} /></>'
          : captured
            ? "<><FlightPage initial={7} bonus={2} /><FlightPage initial={11} bonus={5} /></>"
            : "<FlightPage />"
      });
    `;
      await Promise.all([
        Bun.write(providerPath, providerSource),
        Bun.write(
          join(root, "src/inline-state.server.ts"),
          'export const offset = Number("0000082");',
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `
        "use client";
        import { useState } from "react";
        export function Counter({ initial, add }: { initial: number; add: (value: number) => Promise<number> }) {
          const [count, setCount] = useState(initial);
          return <button id={"inline-action-" + initial} onClick={async () => setCount(await add(count))}>Inline: {count}</button>;
        }
      `,
        ),
      ]);
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight,
      });
      const id = createHash("sha256")
        .update(JSON.stringify(["src/flight-provider.tsx", "inline:FlightPage:add"]))
        .digest("hex")
        .slice(0, 24);
      const server = await serveBuiltStart(serverEntry);
      try {
        const document = await fetch(server.url);
        expect(document.status).toBe(200);
        const html = await document.text();
        expect(html).toContain('id="inline-action-7">Inline: <!-- -->7');
        if (captured) expect(html).toContain('id="inline-action-11">Inline: <!-- -->11');
        expect(html).toContain(`forge:file#${id}`);
        if (structured) expect(html).toContain("visible-capture");
        expect(html).not.toContain("inline action requires a number");
        expect(html).not.toContain("0000082");
        const browser = await chromium.launch({
          ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
          timeout: 10_000,
        });
        try {
          const page = await browser.newPage();
          page.setDefaultTimeout(8_000);
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          await page.goto(server.url.href);
          const cases = structured
            ? [
                {
                  initial: 7,
                  result: 108,
                  args: [{ bonus: 2, label: "visible-capture" }, [3, 9], 14, 7],
                },
                {
                  initial: 11,
                  result: 124,
                  args: [{ bonus: 5, label: "second-capture" }, [4, 8], 22, 11],
                },
              ]
            : captured
              ? [
                  { initial: 7, result: 105, args: [2, 14, 7] },
                  { initial: 11, result: 120, args: [5, 22, 11] },
                ]
              : [{ initial: 7, result: 89, args: [7] }];
          for (const { initial, result, args } of cases) {
            const posted = page.waitForResponse(
              (response) => response.request().method() === "POST",
            );
            await page.getByRole("button", { name: `Inline: ${initial}`, exact: true }).click();
            const response = await posted;
            expect(response.status()).toBe(200);
            expect(response.request().headers()["x-forge-flight-action"]).toBe(`forge:file#${id}`);
            expect(response.request().postDataJSON()).toEqual(args);
            await page.getByRole("button", { name: `Inline: ${result}`, exact: true }).waitFor();
          }
          if (structured) {
            await page.route(
              "**/_forge/start-flight-action",
              async (route) => {
                const args = route.request().postDataJSON();
                args[0].bonus = 100;
                await route.continue({ postData: JSON.stringify(args) });
              },
              { times: 1 },
            );
            const posted = page.waitForResponse(
              (response) => response.request().method() === "POST",
            );
            await page.getByRole("button", { name: "Inline: 108", exact: true }).click();
            expect((await posted).status()).toBe(200);
            await page.getByRole("button", { name: "Inline: 307", exact: true }).waitFor();
          }
          expect(errors).toEqual([]);
        } finally {
          await browser.close();
        }
      } finally {
        await server.stop();
      }
      const outdir = dirname(serverEntry);
      const marker = "inline action requires a number";
      const dependency = "0000082";
      const provider = await Bun.file(join(outdir, "flight-provider.mjs")).text();
      expect(provider).toContain(marker);
      expect(provider).toContain(dependency);
      if (structured) expect(provider).toContain("inline captures require structured data");
      else if (captured) expect(provider).toContain("inline captures require numbers");
      for await (const file of new Bun.Glob("**/*.{js,mjs}").scan(outdir)) {
        if (file === "flight-provider.mjs") continue;
        const source = await Bun.file(join(outdir, file)).text();
        expect(source).not.toContain(marker);
        expect(source).not.toContain(dependency);
        expect(source).not.toContain("inline captures require numbers");
        expect(source).not.toContain("inline captures require structured data");
      }

      const counter = join(root, "counter.tsx");
      await Promise.all([
        Bun.write(providerPath, providerSource),
        Bun.write(join(root, "src/inline-leak.tsx"), providerSource),
        Bun.write(
          counter,
          `${await Bun.file(counter).text()}
        export { renderFlight } from "./src/inline-leak";
      `,
        ),
      ]);
      await expect(buildTanStackStart({ root, outdir: "consumer", flight })).rejects.toThrow(
        "inline Flight actions are provider-only: src/inline-leak.tsx",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("Flight SSR hydrates a direct action import and dispatches its defining ID", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-direct-action-"));
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    await Promise.all([
      Bun.write(
        join(root, "src/direct-state.ts"),
        `
        if (globalThis.__directActionLoaded) throw new Error("direct action evaluated outside provider");
        globalThis.__directActionLoaded = true;
        export const offset = Number("73");
      `,
      ),
      Bun.write(
        join(root, "src/direct-action.ts"),
        `
        "use server";
        import { offset } from "./direct-state";
        export async function add(value: number) {
          if (typeof value !== "number") throw new Error("direct action requires a number");
          return value + offset;
        }
        export { add as alias };
      `,
      ),
      Bun.write(
        join(root, "src/direct-forward.ts"),
        `
        "use server";
        export { alias as default } from "./direct-action.ts";
      `,
      ),
      Bun.write(
        join(root, "src/direct-helper.ts"),
        `export { default as call } from "./direct-forward";`,
      ),
      Bun.write(
        join(root, "counter.tsx"),
        `
        "use client";
        import { useState } from "react";
        import { call } from "./src/direct-helper";
        import "./counter.css";
        export function Counter({ initial }: { initial: number }) {
          const [count, setCount] = useState(initial);
          return <button id="direct-action" onClick={async () => setCount(await call(count))}>Direct: {count}</button>;
        }
        export default function Caption() { return null; }
      `,
      ),
    ]);
    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      flight,
    });
    const server = await serveBuiltStart(serverEntry);
    try {
      const document = await fetch(server.url);
      expect(document.status).toBe(200);
      expect(await document.text()).toContain('id="direct-action">Direct: <!-- -->7');
      const id = createHash("sha256")
        .update(JSON.stringify(["src/direct-action.ts", "add"]))
        .digest("hex")
        .slice(0, 24);
      const browser = await chromium.launch({
        ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
        timeout: 10_000,
      });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(8_000);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(server.url.href);
        const posted = page.waitForResponse((response) => response.request().method() === "POST");
        await page.getByRole("button", { name: "Direct: 7", exact: true }).click();
        const response = await posted;
        expect(response.status()).toBe(200);
        expect(response.request().headers()["x-forge-flight-action"]).toBe(`forge:file#${id}`);
        await page.getByRole("button", { name: "Direct: 80", exact: true }).waitFor();
        expect(errors).toEqual([]);
      } finally {
        await browser.close();
      }
      const outdir = dirname(serverEntry);
      const provider = await Bun.file(join(outdir, "flight-provider.mjs")).text();
      expect(provider).toContain("direct action requires a number");
      expect(provider).toContain("__directActionLoaded");
      let browserHasReference = false;
      for await (const file of new Bun.Glob("**/*.{js,mjs}").scan(outdir)) {
        if (file === "flight-provider.mjs") continue;
        const source = await Bun.file(join(outdir, file)).text();
        expect(source).not.toContain("direct action requires a number");
        expect(source).not.toContain("__directActionLoaded");
        if (file.replaceAll("\\", "/").startsWith("public/") && source.includes(id)) {
          browserHasReference = true;
        }
      }
      expect(browserHasReference).toBe(true);
    } finally {
      await server.stop();
    }
    const action = join(root, "src/direct-action.ts");
    await Promise.all([
      Bun.write(join(root, "src/late-client.ts"), '"use client"; export function LateClient() {}'),
      Bun.write(action, `${await Bun.file(action).text()}\nimport "./late-client";`),
    ]);
    await expect(buildTanStackStart({ root, outdir: "late-boundary", flight })).rejects.toThrow(
      "consumer-reachable Flight action introduces a new use client boundary: src/late-client.ts",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test.each(["POST", "ANY"] as const)(
  "Flight native forms dispatch before the loader and render action state (%s)",
  async (method) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-native-forms-"));
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), {
            recursive: true,
          }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const formConfig = {
        ...flight,
        nativeForms: { "/native-form": "src/native-form-forward.ts#submit" },
      };
      const routerPath = join(root, "src/router.tsx");
      const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
      const packagePath = join(root, "package.json");
      const packageJson = await Bun.file(packagePath).json();
      await Promise.all([
        cp(
          join(import.meta.dir, "../../../src/plugins/tanstack-flight-native-next.ts"),
          join(root, "src/native-next.ts"),
        ),
        Bun.write(
          packagePath,
          JSON.stringify({
            ...packageJson,
            imports: {
              "#native-form-handlers": {
                browser: "./src/native-handler.browser.ts",
                default: "./src/native-handler.server.ts",
              },
            },
          }),
        ),
        Bun.write(join(root, "src/native-handler.browser.ts"), "export const handlers = {};"),
        Bun.write(
          join(root, "src/native-handler.server.ts"),
          `import { delegateNativeForm } from "forge-start:native-forms";
import { wrapNativeFormHandler } from "./native-next";
export const handlers = {
  ${method}: wrapNativeFormHandler("/native-form", async ({ request, next }) => {
    if (request.headers.get("content-type")?.split(";", 1)[0] === "text/plain")
      return new Response("ordinary POST");
    if (request.headers.has("x-own")) return new Response("handler owns response", { status: 202 });
    if (request.headers.has("x-consume")) await request.text();
    const result = await next({ context: { marker: request.headers.get("x-marker") ?? "browser" } });
    if (request.headers.has("x-replace")) return new Response("handler replaced response", { status: 203 });
    result.response.headers.set("x-handler-after-next", "yes");
    return result;
  }, delegateNativeForm),
  ${method === "POST" ? 'ANY: ({ request, next }) => request.method === "POST" ? new Response("wrong ANY handler", { status: 209 }) : next(),' : ""}
};`,
        ),
        Bun.write(
          routerPath,
          `import { handlers as projectedHandlers } from "#native-form-handlers";\n${router}`
            .replace(
              `...nativeFormRouteOptions({
    POST: ({ request, next }) => {
      if (request.headers.get("content-type")?.split(";", 1)[0] === "text/plain")
        return new Response("ordinary POST");
      return delegateNativeForm(request, next);
    },
  }),`,
              "...nativeFormRouteOptions(projectedHandlers),",
            )
            .replace(
              "loader: ({ serverContext }) => serverContext?.__forgeNativeFormState?.[0] ?? 0,",
              'loader: ({ serverContext }) => ({ state: serverContext?.__forgeNativeFormState?.[0] ?? 0, marker: serverContext?.marker ?? "absent" }),',
            )
            .replace(
              "{nativeFormRoute.useLoaderData()}</output>",
              '{nativeFormRoute.useLoaderData().state}</output><output id="native-form-marker">{nativeFormRoute.useLoaderData().marker}</output>',
            ),
        ),
      ]);
      const forwarding = join(root, "src/native-form-forward.ts");
      await Bun.write(
        forwarding,
        `"use server"; export { absent as submit } from "./native-form-action.ts";`,
      );
      await expect(
        buildTanStackStart({ root, outdir: "dist", flight: formConfig }),
      ).rejects.toThrow("Flight forwarding target must be a use server action export");
      await Bun.write(join(root, "src/not-an-action.ts"), `export async function increment() {}`);
      await Bun.write(
        forwarding,
        `"use server"; export { increment as submit } from "./not-an-action.ts";`,
      );
      await expect(
        buildTanStackStart({ root, outdir: "dist", flight: formConfig }),
      ).rejects.toThrow("Flight forwarding target must be a use server action export");
      await Bun.write(
        forwarding,
        `"use server"; export { submit } from "./native-form-forward.ts";`,
      );
      await expect(
        buildTanStackStart({ root, outdir: "dist", flight: formConfig }),
      ).rejects.toThrow("cyclic Flight use server forwarding");
      const definition = join(root, "src/native-form-action.ts");
      await Bun.write(
        definition,
        `${await Bun.file(definition).text()}\nexport { increment as aliased };`,
      );
      await Bun.write(
        forwarding,
        `"use server"; export { aliased as submit } from "./native-form-action.ts";`,
      );
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: formConfig,
      });
      for await (const file of new Bun.Glob("**/*.{js,mjs}").scan(join(root, "dist/public"))) {
        const source = await Bun.file(join(root, "dist/public", file)).text();
        expect(source.includes("handler owns response")).toBe(false);
        expect(source.includes("route handler next() called more than once")).toBe(false);
      }
      const server = await serveBuiltStart(serverEntry);
      try {
        const url = new URL("/native-form", server.url);
        const response = await fetch(url);
        expect(response.status).toBe(200);
        const html = await response.text();
        expect(html).toContain('id="native-form-state">0</output>');
        expect(html).toContain("$ACTION_REF_");
        const definingId = createHash("sha256")
          .update(JSON.stringify(["src/native-form-action.ts", "increment"]))
          .digest("hex")
          .slice(0, 24);
        expect(html).toContain(`forge:file#${definingId}`);
        const multipart = new FormData();
        multipart.set("intent", "increment");
        const rejected = async (body: FormData, origin: string) =>
          fetch(url, {
            method: "POST",
            body,
            headers: { origin },
          });
        expect((await rejected(multipart, "https://example.invalid")).status).toBe(403);
        expect((await rejected(multipart, url.origin)).status).toBe(400);
        const oversized = new FormData();
        oversized.set("intent", "x".repeat(65_536));
        expect((await rejected(oversized, url.origin)).status).toBe(413);
        const browser = await chromium.launch({
          ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
          timeout: 10_000,
        });
        try {
          const page = await browser.newPage();
          page.setDefaultTimeout(8_000);
          const errors: string[] = [];
          const posts: string[] = [];
          page.on("request", (request) => {
            if (request.method() === "POST") posts.push(new URL(request.url()).pathname);
          });
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });
          await page.goto(url.href);
          const fields: [string, string][] = [];
          for (const input of await page.locator("form input").all()) {
            const name = await input.getAttribute("name");
            if (name) fields.push([name, (await input.getAttribute("value")) ?? ""]);
          }
          const makeForm = () => {
            const data = new FormData();
            for (const [name, value] of fields) data.append(name, value);
            return data;
          };
          const owned = await fetch(url, {
            method: "POST",
            body: makeForm(),
            headers: { origin: url.origin, "x-own": "yes" },
          });
          expect(owned.status).toBe(202);
          expect(await owned.text()).toBe("handler owns response");
          const consumed = await fetch(url, {
            method: "POST",
            body: makeForm(),
            headers: { origin: url.origin, "x-consume": "yes" },
          });
          expect(consumed.status).toBe(400);
          expect(consumed.headers.get("x-handler-after-next")).toBe("yes");
          const devtools = await page.context().newCDPSession(page);
          await devtools.send("Emulation.setScriptExecutionDisabled", {
            value: true,
          });
          await page.goto(url.href);
          const button = page.getByRole("button", { name: "Increment" });
          const { root } = await devtools.send("DOM.getDocument");
          const { nodeId } = await devtools.send("DOM.querySelector", {
            nodeId: root.nodeId,
            selector: "form button",
          });
          const { attributes } = await devtools.send("DOM.getAttributes", {
            nodeId,
          });
          expect(attributes).toEqual(["data-hydrated", "false"]);
          const { model } = await devtools.send("DOM.getBoxModel", { nodeId });
          const click = {
            x: (model.content[0]! + model.content[4]!) / 2,
            y: (model.content[1]! + model.content[5]!) / 2,
            button: "left" as const,
            clickCount: 1,
          };
          await page.route(url.href, async (route) => {
            if (route.request().method() === "POST" && route.request().isNavigationRequest()) {
              await devtools.send("Emulation.setScriptExecutionDisabled", {
                value: false,
              });
            }
            await route.continue();
          });
          const posted = page.waitForResponse((response) => response.request().method() === "POST");
          await devtools.send("Input.dispatchMouseEvent", {
            ...click,
            type: "mousePressed",
          });
          await devtools.send("Input.dispatchMouseEvent", {
            ...click,
            type: "mouseReleased",
          });
          const document = await posted;
          expect(document.request().isNavigationRequest()).toBe(true);
          expect(document.status()).toBe(200);
          expect(document.headers()["cache-control"]).toBe("no-store");
          expect(document.headers()["x-handler-after-next"]).toBe("yes");
          const postedHtml = await document.text();
          expect(postedHtml).toContain('id="native-form-state">1</output>');
          expect(postedHtml).toContain('id="native-form-loader">1</output>');
          expect(postedHtml).toContain('id="native-form-marker">browser</output>');
          await page.locator('button[data-hydrated="true"]').waitFor();
          expect(await page.locator("#native-form-state").textContent()).toBe("1");
          expect(await page.locator("#native-form-loader").textContent()).toBe("1");
          expect(posts).toEqual(["/native-form"]);
          expect(errors).toEqual([]);
          const enhanced = page.waitForResponse(
            (response) => response.request().method() === "POST",
          );
          await button.click();
          const action = await enhanced;
          expect(action.request().isNavigationRequest()).toBe(false);
          expect(action.status()).toBe(200);
          expect(action.headers()["content-type"]).toBe("text/x-component");
          expect(action.headers()["x-forge-flight-form-state"]).toBe("1");
          await page.locator("#native-form-state").filter({ hasText: /^2$/ }).waitFor();
          expect(posts).toEqual(["/native-form", "/native-form"]);
          expect(errors).toEqual([]);
          const concurrent = await Promise.all(
            ["first", "second"].map(async (marker) => {
              const response = await fetch(url, {
                method: "POST",
                body: makeForm(),
                headers: { origin: url.origin, "x-marker": marker },
              });
              const result = await response.text();
              expect(response.status).toBe(200);
              expect(result).toContain(`id="native-form-marker">${marker}</output>`);
              return Number(/id="native-form-state">(\d+)<\/output>/.exec(result)?.[1]);
            }),
          );
          expect(concurrent.sort()).toEqual([3, 4]);
          const replaced = await fetch(url, {
            method: "POST",
            body: makeForm(),
            headers: { origin: url.origin, "x-replace": "yes" },
          });
          expect(replaced.status).toBe(203);
          expect(await replaced.text()).toBe("handler replaced response");
          const afterReplacement = await fetch(url, {
            method: "POST",
            body: makeForm(),
            headers: { origin: url.origin, accept: "application/json" },
          });
          expect(await afterReplacement.json()).toBe(6);
        } finally {
          await browser.close();
        }
        const ordinary = await fetch(url, {
          method: "POST",
          body: "ordinary",
          headers: { "content-type": "text/plain; charset=UTF-8" },
        });
        expect(await ordinary.text()).toBe("ordinary POST");
        const other = await fetch(new URL("/plain", server.url), {
          method: "POST",
          body: "original body",
        });
        expect(other.status).toBe(201);
        expect(await other.text()).toBe("original body");
      } finally {
        await server.stop();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("Forge Flight dev runs refresh under strict per-request nonce CSP", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-dev-csp-"));
  try {
    await Promise.all([
      cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true }),
      ...["package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file)),
      ),
      Bun.write(
        join(root, "forge.config.ts"),
        `import config from ${JSON.stringify(pathToFileURL(join(import.meta.dir, "forge.config.ts")).href)};
        export default { ...config, server: { port: 0 } };`,
      ),
    ]);
    await mkdir(join(root, "node_modules"));
    const packages = await readdir(join(import.meta.dir, "node_modules"));
    await Promise.all(
      packages.map((name) =>
        symlink(
          join(import.meta.dir, "node_modules", name),
          join(root, "node_modules", name),
          "junction",
        ),
      ),
    );
    await symlink(
      join(import.meta.dir, "../tanstack-start-react-refresh/node_modules/react-refresh"),
      join(root, "node_modules/react-refresh"),
      "junction",
    );
    const manifestPath = join(root, "package.json");
    const manifest = await Bun.file(manifestPath).json();
    manifest.devDependencies["react-refresh"] = "0.18.0";
    manifest.imports = {
      ...manifest.imports,
      "#csp-handlers": {
        browser: "./src/csp-handlers.browser.ts",
        default: "./src/csp-handlers.server.ts",
      },
    };
    await Bun.write(manifestPath, JSON.stringify(manifest));
    await Promise.all([
      Bun.write(join(root, "src/csp-handlers.browser.ts"), "export const handlers = {};"),
      Bun.write(
        join(root, "src/csp-handlers.server.ts"),
        `
        export const handlers = {
          GET: async ({ request, next }) => {
            const result = await next();
            const params = new URL(request.url).searchParams;
            if (params.has("replace"))
              return new Response("<html><head></head><body>replacement</body></html>", {
                headers: { "content-type": "text/html", "content-security-policy": "default-src 'none'" },
              });
            if (params.has("rewrap")) return new Response(result.response.body, result.response);
            return result;
          },
          POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
        };`,
      ),
    ]);
    const boundaryPath = join(root, "src/counter.tsx");
    await Bun.write(
      boundaryPath,
      (await Bun.file(boundaryPath).text()).replace(
        "export default function SecondCounter()",
        "export function SecondCounter()",
      ),
    );
    const providerPath = join(root, flight.entry);
    await Bun.write(
      providerPath,
      (await Bun.file(providerPath).text()).replace(
        'import SecondCounter from "./counter";',
        'import { SecondCounter } from "./counter";',
      ),
    );
    const routerPath = join(root, "src/router.tsx");
    const router = (
      `import { handlers as cspHandlers } from "#csp-handlers";\n` +
      (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n")
    )
      .replace(
        `...nativeFormRouteOptions({
    POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
  }),`,
        "...nativeFormRouteOptions(cspHandlers),",
      )
      .replace(
        "const rootRoute = createRootRoute({",
        `export function getRouter() {
        const nonce = crypto.randomUUID();
        const rootRoute = createRootRoute({
          headers: () => ({ "content-security-policy": "script-src 'nonce-" + nonce + "' 'strict-dynamic'; object-src 'none'" }),`,
      )
      .replace(
        "export function getRouter() {\n  return createRouter({",
        "  return createRouter({\n    ssr: { nonce },",
      );
    await Bun.write(routerPath, router);
    const server = await serveStart([join(import.meta.dir, "../../../bin/forge.ts"), "dev"], root);
    try {
      const responses = await Promise.all(
        Array.from({ length: 4 }, (_, index) =>
          fetch(new URL(index % 2 ? "/plain?rewrap" : "/plain", server.url), {
            headers: { "x-forge-nonce": "spoofed", "x-forge-flight-nonce": "spoofed" },
          }),
        ),
      );
      const nonces = await Promise.all(
        responses.map(async (response) => {
          const policy = response.headers.get("content-security-policy");
          const nonce = /^script-src 'nonce-([^']+)' 'strict-dynamic'; object-src 'none'$/.exec(
            policy ?? "",
          )?.[1];
          expect(nonce).toBeDefined();
          expect(nonce).not.toBe("spoofed");
          const html = await response.text();
          const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map(([tag]) => tag);
          const refresh = scripts.find((tag) => tag.includes("refresh"));
          const reload = scripts.find((tag) => tag.includes("browser-reload.js"));
          expect(refresh).toContain(`nonce="${nonce}"`);
          expect(reload).toContain(`nonce="${nonce}"`);
          return nonce;
        }),
      );
      expect(new Set(nonces).size).toBe(4);
      const replacement = await fetch(new URL("/plain?replace", server.url));
      expect(replacement.headers.get("content-security-policy")).toBe("default-src 'none'");
      expect(await replacement.text()).toBe("<html><head></head><body>replacement</body></html>");
      const action = await fetch(new URL("/plain", server.url), { method: "POST", body: "action" });
      expect(action.status).toBe(201);
      expect(await action.text()).toBe("action");
      const head = await fetch(new URL("/plain", server.url), { method: "HEAD" });
      expect(await head.text()).toBe("");

      const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(8_000);
        const errors: string[] = [];
        const sockets: string[] = [];
        let documents = 0;
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        page.on("websocket", (socket) => sockets.push(socket.url()));
        page.on("request", (request) => {
          if (request.resourceType() === "document") documents++;
        });
        await page.goto(new URL("/plain", server.url).href);
        await page.getByRole("link", { name: "Open Flight" }).waitFor();
        await expect
          .poll(() => sockets.some((url) => url.includes("forge-browser-reload")))
          .toBe(true);
        expect(errors).toEqual([]);
        expect(await page.evaluate(() => typeof Reflect.get(globalThis, "$RefreshReg$"))).toBe(
          "function",
        );
        await Bun.write(routerPath, router.replace("Open Flight", "Open updated Flight"));
        await page.getByRole("link", { name: "Open updated Flight" }).waitFor();
        expect(documents).toBeGreaterThan(1);
        expect(errors).toEqual([]);
      } finally {
        await browser.close();
      }
    } finally {
      await server.stop();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 40_000);

test("Forge dev hot swaps Flight CSS in Chrome and retains the last good generation", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-start-flight-dev-test-"));
  const deadline = AbortSignal.timeout(45_000);
  try {
    await Promise.all([
      cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true }),
      ...["package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file)),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      Bun.write(
        join(root, "forge.config.ts"),
        `
        import config from ${JSON.stringify(pathToFileURL(join(import.meta.dir, "forge.config.ts")).href)};
        export default { ...config, server: { port: 0 } };
      `,
      ),
    ]);
    const providerPath = join(root, flight.entry);
    const counterPath = join(root, "counter.tsx");
    const provider = (await Bun.file(providerPath).text())
      .replace("{ Counter }", "{ ActionProbe, Counter }")
      .replace(
        "async function FlightPage() {",
        `async function FlightPage() {
        async function pinnedAction(value: number) {
          "use server";
          return value + 41;
        }`,
      )
      .replace("<Caption />", "<Caption /><ActionProbe action={pinnedAction} />");
    await Promise.all([
      Bun.write(providerPath, provider),
      Bun.write(
        counterPath,
        `${await Bun.file(counterPath).text()}
        export function ActionProbe({ action }: { action: (value: number) => Promise<number> }) {
          const [result, setResult] = useState<number>();
          return <><button onClick={async () => setResult(await action(result === undefined ? 1 : 2))}>Run pinned action</button>
            <output>Action result: {result}</output></>;
        }`,
      ),
    ]);
    const child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const terminate = () => child.kill("SIGKILL");
    deadline.addEventListener("abort", terminate, { once: true });
    try {
      let output = "";
      let url: URL | undefined;
      const reader = child.stdout.getReader();
      try {
        const decoder = new TextDecoder();
        while (!url) {
          const { value, done } = await reader.read();
          if (done)
            throw new Error(
              `Flight dev exited before listening (${await child.exited}): ${output}`,
            );
          output += decoder.decode(value, { stream: true });
          const match = output.match(/Forge dev server listening at (http:\/\/\S+)\s/);
          if (match) url = new URL(match[1]!);
        }
      } finally {
        reader.releaseLock();
      }
      const endpoint = new URL("/_hmr", url);
      endpoint.protocol = "ws:";
      const socket = new WebSocket(endpoint);
      const next = (type: "open" | "message") =>
        new Promise<Event>((resolve, reject) => {
          deadline.throwIfAborted();
          socket.addEventListener(type, resolve, {
            once: true,
            signal: deadline,
          });
          deadline.addEventListener("abort", () => reject(deadline.reason), {
            once: true,
          });
        });
      try {
        await next("open");
        const change = async (file: string, source: string, type: "update" | "error") => {
          const event = next("message");
          await Bun.write(join(root, file), source);
          const payload = JSON.parse(((await event) as MessageEvent).data);
          expect(payload).toMatchObject({ type });
          return payload;
        };
        const browser = await chromium.launch({
          ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
          timeout: 10_000,
        });
        try {
          const page = await browser.newPage();
          page.setDefaultTimeout(8_000);
          const errors: string[] = [];
          let documents = 0;
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("request", (request) => {
            if (request.resourceType() === "document") documents++;
          });
          await page.goto(new URL("/plain", url).href);
          const wire = page.waitForResponse(
            (response) => response.headers()["content-type"] === "text/x-component",
          );
          await page.getByRole("link", { name: "Open Flight" }).click();
          const firstWire = await wire;
          expect(firstWire.status()).toBe(200);
          expect(await firstWire.text()).toContain("Start Flight");
          expect(documents).toBe(1);
          const counter = page.locator('button[data-hydrated="true"]');
          await counter.click();
          await page.getByRole("button", { name: "Count: 8", exact: true }).waitFor();

          const heading = await page.getByRole("heading", { name: "Start Flight" }).elementHandle();
          const originalCounter = await counter.elementHandle();
          const runAction = async (result: number) => {
            const [response] = await Promise.all([
              page.waitForResponse((response) => response.request().method() === "POST"),
              page.getByRole("button", { name: "Run pinned action" }).click(),
            ]);
            expect(response.status()).toBe(200);
            await page.getByText(`Action result: ${result}`).waitFor();
            return [response.url(), response.request().headers()["x-forge-flight-action"]];
          };
          const pinnedAction = await runAction(42);
          const providerEdit = await change(
            flight.entry,
            provider.replace("Start Flight", "Edited Flight"),
            "update",
          );
          expect(providerEdit.stylesheet).toBeUndefined();
          expect(providerEdit.flightRevision).toMatch(/\?forge-revision=[a-f0-9]{32}$/);
          const editedHeading = page.getByRole("heading", {
            name: "Edited Flight",
          });
          await editedHeading.waitFor();
          expect(await editedHeading.evaluate((node, before) => node === before, heading)).toBe(
            true,
          );
          await page.getByRole("button", { name: "Count: 8", exact: true }).waitFor();
          expect(documents).toBe(1);
          expect(await runAction(43)).toEqual(pinnedAction);
          const exact = new URL(providerEdit.flightRevision, url);
          expect(firstWire.url()).toBe(`${exact.origin}${exact.pathname}`);
          const [baseline, revision, html] = await Promise.all([
            fetch(firstWire.url()),
            fetch(exact),
            fetch(new URL("/", url), { headers: { accept: "text/html" } }),
          ]);
          expect(await baseline.text()).toContain("Start Flight");
          expect(await revision.text()).toContain("Edited Flight");
          const document = await html.text();
          expect(document).toContain("<h1>Edited Flight</h1>");
          expect(document).toContain(
            `data-forge-flight-revision="${exact.pathname}${exact.search}"`,
          );
          expect((await fetch(exact, { method: "POST" })).status).toBe(405);
          expect((await fetch(`${exact}&forge-revision=missing`)).status).toBe(404);

          const secondEdit = await change(
            flight.entry,
            provider.replace("Start Flight", "Second Flight"),
            "update",
          );
          expect(secondEdit.flightRevision).toMatch(/\?forge-revision=[a-f0-9]{32}$/);
          const secondHeading = page.getByRole("heading", { name: "Second Flight" });
          await secondHeading.waitFor();
          expect(await secondHeading.evaluate((node, before) => node === before, heading)).toBe(
            true,
          );
          await page.getByRole("button", { name: "Count: 8", exact: true }).waitFor();
          expect(documents).toBe(1);
          expect(await runAction(43)).toEqual(pinnedAction);
          expect(await (await fetch(exact)).text()).toContain("Edited Flight");

          const revisionCss = await change(
            "counter.css",
            ".flight-counter { color: rgb(5, 15, 25); }",
            "update",
          );
          expect(revisionCss.stylesheet).toBeDefined();
          await expect
            .poll(() => counter.evaluate((button) => getComputedStyle(button).color))
            .toBe("rgb(5, 15, 25)");
          expect(await counter.evaluate((node, before) => node === before, originalCounter)).toBe(
            true,
          );
          expect(await counter.textContent()).toBe("Count: 8");
          expect(documents).toBe(1);

          const oldAssets = await page
            .locator('link[rel="modulepreload"]')
            .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
          expect(oldAssets.length).toBeGreaterThan(0);
          const boundary = await Bun.file(join(root, "counter.tsx")).text();
          const componentEdit = await change(
            "counter.tsx",
            boundary.replace("Count: ", "Updated: "),
            "update",
          );
          expect(componentEdit.stylesheet).toBeUndefined();
          await page.getByRole("button", { name: "Updated: 7", exact: true }).waitFor();
          const beforeCss = documents;
          expect(beforeCss).toBeGreaterThan(1);
          const pinnedAssets = await page
            .locator('link[rel="modulepreload"]')
            .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
          await counter.click();
          await page.getByRole("button", { name: "Updated: 8", exact: true }).waitFor();
          const plain = await browser.newPage();
          await plain.goto(new URL("/plain", url).href);
          const plainReload = plain.waitForEvent("load", {
            timeout: 8_000,
          });
          const [css] = await Promise.all([
            change("counter.css", ".flight-counter { color: rgb(10, 20, 30); }", "update"),
            plainReload,
          ]);
          await plain.close();
          expect(css.stylesheet).toBeDefined();
          await expect
            .poll(() => counter.evaluate((button) => getComputedStyle(button).color))
            .toBe("rgb(10, 20, 30)");
          await page.getByRole("button", { name: "Updated: 8", exact: true }).waitFor();
          expect(documents).toBe(beforeCss);
          const newAssets = await page
            .locator('link[rel="modulepreload"]')
            .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
          expect(newAssets).not.toEqual(oldAssets);
          expect(new Set(newAssets)).toEqual(new Set(pinnedAssets));
          const previousCss = await fetch(new URL(css.stylesheet.from, url));
          expect(previousCss.status).toBe(200);
          expect(await previousCss.text()).toContain("#050f19");
          for (const asset of oldAssets)
            expect((await fetch(new URL(asset, url))).status).toBe(200);
          const previousFlight = await fetch(firstWire.url());
          expect(previousFlight.status).toBe(200);
          expect(await previousFlight.text()).toContain("Start Flight");

          const beforeRejected = documents;
          const rejected = await change(
            flight.entry,
            `import "./missing-flight-module";\n${provider}`,
            "error",
          );
          expect(rejected).toMatchObject({
            message: expect.stringContaining("missing-flight-module"),
          });
          const failedImport = await change(
            flight.entry,
            `throw new Error("Flight provider initialization failed");\n${provider}`,
            "error",
          );
          expect(failedImport).toMatchObject({
            message: expect.stringContaining("Flight provider initialization failed"),
          });
          expect(await (await fetch(exact)).text()).toContain("Edited Flight");
          await counter.click();
          await page.getByRole("button", { name: "Updated: 9", exact: true }).waitFor();
          expect(documents).toBe(beforeRejected);
          await page.reload();
          await page.getByRole("heading", { name: "Second Flight" }).waitFor();
          expect(await counter.evaluate((button) => getComputedStyle(button).color)).toBe(
            "rgb(10, 20, 30)",
          );
          const beforeActionEdit = documents;
          const actionEdit = await change(
            flight.entry,
            provider.replace("value + 41", "value + 99"),
            "update",
          );
          expect(actionEdit.flightRevision).toBeUndefined();
          await page.getByRole("heading", { name: "Start Flight" }).waitFor();
          expect(documents).toBeGreaterThan(beforeActionEdit);
          await counter.waitFor();
          const currentAction = await runAction(100);
          await page.goto(new URL("/plain", url).href);
          const recoveredWire = page.waitForResponse(
            (response) => response.headers()["content-type"] === "text/x-component",
          );
          await page.getByRole("link", { name: "Open Flight" }).click();
          const recovered = await recoveredWire;
          expect(recovered.status()).toBe(200);
          expect(recovered.url()).not.toBe(firstWire.url());
          const currentActionUrl = `${recovered.url()}-action`;
          expect(currentAction[1]).not.toBe(pinnedAction[1]);
          const dispatch = (endpoint: string, id: string) =>
            fetch(endpoint, {
              method: "POST",
              headers: {
                origin: url.origin,
                "content-type": "text/plain",
                "x-forge-flight-action": id,
              },
              body: "[1]",
            });
          const [staleAction, oldAction, newAction] = await Promise.all([
            dispatch(currentActionUrl, pinnedAction[1]!),
            dispatch(pinnedAction[0]!, pinnedAction[1]!),
            dispatch(currentActionUrl, currentAction[1]!),
          ]);
          expect(staleAction.status).toBe(404);
          expect(oldAction.status).toBe(200);
          expect(await oldAction.text()).toContain("42");
          expect(newAction.status).toBe(200);
          expect(await newAction.text()).toContain("100");
          expect(await counter.evaluate((button) => getComputedStyle(button).color)).toBe(
            "rgb(10, 20, 30)",
          );
          expect(errors).toEqual([]);
        } finally {
          await browser.close();
        }
      } finally {
        socket.close();
      }
    } finally {
      deadline.removeEventListener("abort", terminate);
      terminate();
      await child.exited;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 50_000);

function serveBuiltStart(serverEntry: string) {
  return serveStart([
    "--eval",
    `
    import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    console.log(server.url.href);
  `,
  ]);
}

async function serveStart(args: string[], cwd?: string) {
  const child = Bun.spawn([process.execPath, "--no-install", ...args], {
    cwd,
    stdout: "pipe",
    stderr: "inherit",
  });
  const output = child.stdout.getReader();
  const deadline = AbortSignal.timeout(15_000);
  const terminate = () => child.kill("SIGKILL");
  deadline.addEventListener("abort", terminate, { once: true });
  const stop = async () => {
    terminate();
    await output.cancel();
    await child.exited;
  };
  try {
    let log = "";
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await output.read();
      if (done) throw new Error(`Start exited before listening (${await child.exited}): ${log}`);
      log += decoder.decode(value, { stream: true });
      const match = log.match(/^(?:Forge dev server listening at )?(http:\/\/\S+)\s/m);
      if (match) return { url: new URL(match[1]!), stop };
    }
  } catch (error) {
    await stop();
    throw error;
  } finally {
    deadline.removeEventListener("abort", terminate);
  }
}

test("Flight config makes the legacy client boundary assertion optional", () => {
  const automatic = { tanstackStart: { flight: { entry: flight.entry } } };
  expect(validateForgeConfig(automatic)).toEqual(automatic);
  expect(validateForgeConfig(config)).toEqual(config);
  expect(() =>
    validateForgeConfig({
      tanstackStart: { flight: { ...flight, clientBoundary: "" } },
    }),
  ).toThrow("tanstackStart.flight.clientBoundary");
});

test("Flight streaming accepts buffered, upstream, ordered, and omission", async () => {
  for (const validFlight of [
    flight,
    { ...flight, streaming: "buffered" },
    { ...flight, streaming: "upstream" },
    { ...flight, streaming: "ordered" },
  ] as const) {
    const valid = { tanstackStart: { flight: validFlight } };
    expect(validateForgeConfig(valid)).toEqual(valid);
  }
  for (const streaming of [null, false, true, "", "UPSTREAM", 1, {}]) {
    expect(() =>
      validateForgeConfig({ tanstackStart: { flight: { ...flight, streaming } } }),
    ).toThrow("tanstackStart.flight.streaming");
    await expect(
      buildTanStackStart({
        root: import.meta.dir,
        outdir: "unused-flight-test-output",
        flight: { ...flight, streaming } as unknown as typeof flight,
      }),
    ).rejects.toThrow('flight.streaming must be "upstream", "buffered", or "ordered"');
  }
});

test("Forge rejects implicit Flight", async () => {
  const options = {
    root: import.meta.dir,
    outdir: "unused-flight-test-output",
  };
  await expect(buildTanStackStart(options)).rejects.toThrow("explicit tanstackStart.flight opt-in");
});

test.each(["production", "dev"] as const)(
  "Flight %s preserves final response headers after route middleware",
  async (mode) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-final-headers-"));
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
        Bun.write(
          join(root, "forge.config.ts"),
          `import config from ${JSON.stringify(pathToFileURL(join(import.meta.dir, "forge.config.ts")).href)};
          export default { ...config, server: { port: 0 }, tanstackStart: { ...config.tanstackStart, flight: { ...config.tanstackStart.flight, streaming: "upstream" } } };`,
        ),
      ]);
      const manifestPath = join(root, "package.json");
      const manifest = await Bun.file(manifestPath).json();
      manifest.imports = {
        ...manifest.imports,
        "#final-header-handlers": {
          browser: "./src/final-header-handlers.browser.ts",
          default: "./src/final-header-handlers.server.ts",
        },
      };
      await Promise.all([
        Bun.write(manifestPath, JSON.stringify(manifest)),
        Bun.write(
          join(root, "src/final-header-handlers.browser.ts"),
          "export const handlers = {};",
        ),
        Bun.write(
          join(root, "src/final-header-handlers.server.ts"),
          `class ImmutableHeaders extends Headers {
            set() { throw new TypeError("immutable"); }
            delete() { throw new TypeError("immutable"); }
            append() { throw new TypeError("immutable"); }
          }
          export const handlers = {
            GET: async ({ request, next }) => {
              const params = new URL(request.url).searchParams;
              if (params.has("asset-not-modified")) return new Response(null, {
                status: 304, headers: { "vary": "Accept-Language", "cache-control": "public, max-age=600", "etag": '"asset"', "x-forge-injected": "true" },
              });
              if (params.has("not-modified")) return new Response(null, {
                status: 304, headers: { "content-type": "text/html", "vary": "Accept-Language", "cache-control": "public, max-age=600", "etag": '"stale"', "last-modified": "Wed, 21 Oct 2015 07:28:00 GMT" },
              });
              const result = await next();
              if (params.has("replace-untyped-304")) {
                const headers = new Headers(params.has("copy") ? result.response.headers : undefined);
                if (params.has("html")) headers.set("content-type", "text/html");
                else headers.delete("content-type");
                headers.set("vary", params.get("vary") || "Accept-Language");
                headers.set("cache-control", "public, max-age=600");
                headers.set("etag", '"asset-after-next"');
                return new Response(null, { status: 304, headers });
              }
              if (params.has("replace")) return new Response("replacement", {
                status: 202, headers: { "content-type": "text/html", "vary": "Accept-Language", "cache-control": "public, max-age=600", "etag": '"replacement"' },
              });
              if (params.has("replace-asset")) return new Response("replacement", {
                status: 202, headers: { "content-type": "application/javascript", "vary": "Accept-Language", "cache-control": "public, max-age=600", "etag": '"replacement"', "access-control-allow-origin": "https://example.com", "x-content-type-options": "nosniff" },
              });
              result.response.headers.set("vary", params.get("vary") || "Accept-Language");
              result.response.headers.set("cache-control", "public, max-age=600");
              result.response.headers.set("etag", '"stale"');
              result.response.headers.set("last-modified", "Wed, 21 Oct 2015 07:28:00 GMT");
              result.response.headers.set("content-digest", "sha-256=:stale:");
              if (params.has("rewrap")) return new Response(result.response.body, { status: 203, headers: result.response.headers });
              if (params.has("transform")) {
                const transformed = new Response(result.response.body.pipeThrough(new TransformStream()), { status: 203, headers: result.response.headers });
                if (params.has("change-type")) transformed.headers.set("content-type", "application/octet-stream");
                if (params.has("change-type-js")) transformed.headers.set("content-type", "application/javascript");
                if (params.has("strip-provenance")) {
                  let sawProvenance = false;
                  for (const header of transformed.headers.keys()) {
                    if (header.startsWith("x-forge-injected-")) {
                      sawProvenance = true;
                      transformed.headers.delete(header);
                    }
                  }
                  transformed.headers.set("x-middleware-saw-provenance", String(sawProvenance));
                }
                if (params.has("immutable")) Object.defineProperty(transformed, "headers", { value: new ImmutableHeaders(transformed.headers) });
                return transformed;
              }
              if (params.has("immutable")) Object.defineProperty(result.response, "headers", { value: new ImmutableHeaders(result.response.headers) });
              return result;
            },
          };`,
        ),
      ]);
      const routerPath = join(root, "src/router.tsx");
      await Bun.write(
        routerPath,
        'import { handlers as finalHeaderHandlers } from "#final-header-handlers";\n' +
          (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n").replace(
            `...nativeFormRouteOptions({
    POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
  }),`,
            "...nativeFormRouteOptions(finalHeaderHandlers),",
          ),
      );
      const server =
        mode === "dev"
          ? await serveStart([join(import.meta.dir, "../../../bin/forge.ts"), "dev"], root)
          : await serveBuiltStart(
              (
                await buildTanStackStart({
                  root,
                  outdir: "dist",
                  flight: { ...flight, streaming: "upstream" },
                })
              ).serverEntry,
            );
      try {
        for (const userAgent of [streamingUserAgent, "Googlebot"]) {
          const response = await fetch(new URL("/plain", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(response.status).toBe(200);
          if (mode === "dev") {
            expect(response.headers.get("cache-control")).toBe("no-store");
            expect(response.headers.get("etag")).toBeNull();
            expect(response.headers.get("last-modified")).toBeNull();
            expect(response.headers.get("content-digest")).toBeNull();
          } else {
            expect(response.headers.get("cache-control")).toBe("public, max-age=600");
            expect(response.headers.get("etag")).toBe('"stale"');
          }
          expect(response.headers.get("vary")?.toLowerCase()).toBe("accept-language, user-agent");
          const html = await response.text();
          expect(html.includes("/_forge/browser-reload.js")).toBe(mode === "dev");
          const rewrapped = await fetch(new URL("/plain?rewrap", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(rewrapped.status).toBe(203);
          expect(rewrapped.headers.get("vary")?.toLowerCase()).toBe("accept-language, user-agent");
          expect(rewrapped.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(rewrapped.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          await rewrapped.arrayBuffer();
          const transformed = await fetch(new URL("/plain?transform", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(transformed.status).toBe(203);
          expect(transformed.headers.get("vary")?.toLowerCase()).toBe(
            "accept-language, user-agent",
          );
          expect(transformed.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(transformed.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          expect((await transformed.text()).includes("/_forge/browser-reload.js")).toBe(
            mode === "dev",
          );
          const changedType = await fetch(new URL("/plain?transform&change-type", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(changedType.status).toBe(203);
          expect(changedType.headers.get("content-type")).toBe("application/octet-stream");
          expect(changedType.headers.get("vary")?.toLowerCase()).toBe(
            "accept-language, user-agent",
          );
          expect(changedType.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(changedType.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          expect(changedType.headers.get("last-modified")).toBe(
            mode === "dev" ? null : "Wed, 21 Oct 2015 07:28:00 GMT",
          );
          expect(changedType.headers.get("content-digest")).toBe(
            mode === "dev" ? null : "sha-256=:stale:",
          );
          expect((await changedType.text()).includes("/_forge/browser-reload.js")).toBe(
            mode === "dev",
          );
          const changedTypeJs = await fetch(
            new URL("/plain?transform&change-type-js", server.url),
            {
              headers: { "user-agent": userAgent },
            },
          );
          expect(changedTypeJs.status).toBe(203);
          expect(changedTypeJs.headers.get("content-type")).toBe("application/javascript");
          expect(changedTypeJs.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(changedTypeJs.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          expect(
            [...changedTypeJs.headers.keys()].some((header) =>
              header.startsWith("x-forge-injected-"),
            ),
          ).toBe(false);
          expect((await changedTypeJs.text()).includes("/_forge/browser-reload.js")).toBe(
            mode === "dev",
          );
          const strippedProvenance = await fetch(
            new URL("/plain?transform&change-type-js&strip-provenance", server.url),
            { headers: { "user-agent": userAgent } },
          );
          expect(strippedProvenance.status).toBe(203);
          expect(strippedProvenance.headers.get("content-type")).toBe("application/javascript");
          expect(strippedProvenance.headers.get("x-middleware-saw-provenance")).toBe("false");
          expect(strippedProvenance.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(strippedProvenance.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          expect(strippedProvenance.headers.get("last-modified")).toBe(
            mode === "dev" ? null : "Wed, 21 Oct 2015 07:28:00 GMT",
          );
          expect(strippedProvenance.headers.get("content-digest")).toBe(
            mode === "dev" ? null : "sha-256=:stale:",
          );
          expect(
            [...strippedProvenance.headers.keys()].some((header) =>
              header.startsWith("x-forge-injected-"),
            ),
          ).toBe(false);
          expect((await strippedProvenance.text()).includes("/_forge/browser-reload.js")).toBe(
            mode === "dev",
          );
          const immutableTransform = await fetch(
            new URL("/plain?transform&immutable", server.url),
            {
              headers: { "user-agent": userAgent },
            },
          );
          expect(immutableTransform.status).toBe(203);
          expect(immutableTransform.headers.get("vary")?.toLowerCase()).toBe(
            "accept-language, user-agent",
          );
          expect(immutableTransform.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          await immutableTransform.arrayBuffer();
          const immutable = await fetch(new URL("/plain?immutable", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(immutable.status).toBe(200);
          expect(immutable.headers.get("vary")?.toLowerCase()).toBe("accept-language, user-agent");
          expect(immutable.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          await immutable.arrayBuffer();
          for (const vary of ["*", "Accept-Encoding, uSeR-aGeNt"]) {
            const preserved = await fetch(
              new URL(`/plain?transform&vary=${encodeURIComponent(vary)}`, server.url),
              { headers: { "user-agent": userAgent } },
            );
            expect(preserved.headers.get("vary")).toBe(vary);
            await preserved.arrayBuffer();
          }
          const replacement = await fetch(new URL("/plain?replace", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(replacement.status).toBe(202);
          expect(replacement.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(replacement.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(replacement.headers.get("etag")).toBe(mode === "dev" ? null : '"replacement"');
          expect(await replacement.text()).toBe("replacement");
          const replacedAsset = await fetch(new URL("/plain?replace-asset", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(replacedAsset.status).toBe(202);
          expect(replacedAsset.headers.get("content-type")).toBe("application/javascript");
          expect(replacedAsset.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(replacedAsset.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(replacedAsset.headers.get("etag")).toBe(mode === "dev" ? null : '"replacement"');
          expect(replacedAsset.headers.get("access-control-allow-origin")).toBe(
            "https://example.com",
          );
          expect(replacedAsset.headers.get("x-content-type-options")).toBe("nosniff");
          expect(await replacedAsset.text()).toBe("replacement");
          const head = await fetch(new URL("/plain", server.url), {
            method: "HEAD",
            headers: { "user-agent": userAgent },
          });
          expect(head.headers.get("vary")?.toLowerCase()).toBe("accept-language, user-agent");
          expect(head.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(head.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          expect(await head.text()).toBe("");
          const replacedHead = await fetch(new URL("/plain?replace", server.url), {
            method: "HEAD",
            headers: { "user-agent": userAgent },
          });
          expect(replacedHead.status).toBe(202);
          expect(replacedHead.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(replacedHead.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(replacedHead.headers.get("etag")).toBe(mode === "dev" ? null : '"replacement"');
          const notModified = await fetch(new URL("/plain?not-modified", server.url), {
            headers: { "user-agent": userAgent },
          });
          expect(notModified.status).toBe(304);
          expect(notModified.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(notModified.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(notModified.headers.get("etag")).toBe(mode === "dev" ? null : '"stale"');
          expect(notModified.headers.get("last-modified")).toBe(
            mode === "dev" ? null : "Wed, 21 Oct 2015 07:28:00 GMT",
          );
          expect(await notModified.text()).toBe("");
          const assetNotModified = await fetch(new URL("/plain?asset-not-modified", server.url), {
            headers: { "user-agent": userAgent, accept: "application/javascript" },
          });
          expect(assetNotModified.status).toBe(304);
          expect(assetNotModified.headers.get("content-type")).toBeNull();
          expect(assetNotModified.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(assetNotModified.headers.get("cache-control")).toBe("public, max-age=600");
          expect(assetNotModified.headers.get("etag")).toBe('"asset"');
          expect(await assetNotModified.text()).toBe("");
          const replacedNotModified = await fetch(
            new URL("/plain?replace-untyped-304", server.url),
            {
              headers: { "user-agent": userAgent, accept: "text/html" },
            },
          );
          expect(replacedNotModified.status).toBe(304);
          expect(replacedNotModified.headers.get("content-type")).toBeNull();
          expect(replacedNotModified.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(replacedNotModified.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(replacedNotModified.headers.get("etag")).toBe(
            mode === "dev" ? null : '"asset-after-next"',
          );
          expect(await replacedNotModified.text()).toBe("");
          const copiedNotModified = await fetch(
            new URL("/plain?replace-untyped-304&copy", server.url),
            { headers: { "user-agent": userAgent, accept: "text/html" } },
          );
          expect(copiedNotModified.status).toBe(304);
          expect(copiedNotModified.headers.get("content-type")).toBeNull();
          expect(copiedNotModified.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(copiedNotModified.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(copiedNotModified.headers.get("etag")).toBe(
            mode === "dev" ? null : '"asset-after-next"',
          );
          expect(
            [...copiedNotModified.headers.keys()].some((header) =>
              header.startsWith("x-forge-injected-"),
            ),
          ).toBe(false);
          expect(await copiedNotModified.text()).toBe("");
          for (const vary of ["*", "Accept-Encoding, uSeR-aGeNt"]) {
            const preserved = await fetch(
              new URL(`/plain?replace-untyped-304&vary=${encodeURIComponent(vary)}`, server.url),
              { headers: { "user-agent": userAgent, accept: "text/html" } },
            );
            expect(preserved.headers.get("vary")).toBe(vary);
            expect(preserved.headers.get("etag")).toBe(
              mode === "dev" ? null : '"asset-after-next"',
            );
          }
          const replacedHtmlNotModified = await fetch(
            new URL("/plain?replace-untyped-304&html", server.url),
            { headers: { "user-agent": userAgent, accept: "text/html" } },
          );
          expect(replacedHtmlNotModified.headers.get("vary")).toBe("Accept-Language, User-Agent");
          expect(replacedHtmlNotModified.headers.get("cache-control")).toBe(
            mode === "dev" ? "no-store" : "public, max-age=600",
          );
          expect(replacedHtmlNotModified.headers.get("etag")).toBe(
            mode === "dev" ? null : '"asset-after-next"',
          );
        }
        const concurrent = await Promise.all(
          ["/plain", "/plain?replace", "/plain?rewrap", "/plain?asset-not-modified"].map((path) =>
            fetch(new URL(path, server.url)),
          ),
        );
        expect(concurrent.map((response) => response.headers.get("vary"))).toEqual([
          "Accept-Language, User-Agent",
          "Accept-Language, User-Agent",
          "Accept-Language, User-Agent",
          "Accept-Language, User-Agent",
        ]);
        expect(concurrent[1]!.headers.get("cache-control")).toBe(
          mode === "dev" ? "no-store" : "public, max-age=600",
        );
        expect(concurrent[3]!.headers.get("cache-control")).toBe("public, max-age=600");
        expect(concurrent[3]!.headers.get("etag")).toBe('"asset"');
        await Promise.all(concurrent.map((response) => response.arrayBuffer()));
      } finally {
        await server.stop();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  60_000,
);

test("Flight streaming modes vary HTML responses appropriately", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-vary-"));
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    const routerPath = join(root, "src/router.tsx");
    const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
    await Bun.write(
      routerPath,
      router
        .replace(
          "const rootRoute = createRootRoute({",
          'const rootRoute = createRootRoute({ headers: () => ({ "x-flight-test": "preserved" }),',
        )
        .replace(
          "export function getRouter() {",
          `const varyRoutes = [
  ["/vary-existing", "Accept-Encoding, Accept-Language"],
  ["/vary-case", "Accept-Encoding, uSeR-aGeNt"],
  ["/vary-star", "*"],
].map(([path, vary]) => createRoute({
  getParentRoute: () => rootRoute, path, headers: () => ({ vary }), component: () => <p>Vary test</p>,
}));
export function getRouter() {`,
        )
        .replace("      plainRoute,", "      plainRoute,\n      ...varyRoutes,"),
    );
    for (const streaming of ["upstream", "buffered", undefined] as const) {
      const upstream = streaming === "upstream";
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: `dist-${streaming ?? "default"}`,
        flight: streaming === undefined ? flight : { ...flight, streaming },
      });
      const server = await serveBuiltStart(serverEntry);
      try {
        for (const userAgent of [streamingUserAgent, "Googlebot"]) {
          for (const [path, status, expectedVary] of [
            ["/plain", 200, ""],
            ["/missing-vary-test", 404, ""],
            ["/vary-existing", 200, "Accept-Encoding, Accept-Language"],
            ["/vary-case", 200, "Accept-Encoding, uSeR-aGeNt"],
            ["/vary-star", 200, "*"],
          ] as const) {
            const response = await fetch(new URL(path, server.url), {
              headers: { "user-agent": userAgent },
              signal: AbortSignal.timeout(8_000),
            });
            expect(response.status).toBe(status);
            expect(response.headers.get("x-flight-test")).toBe("preserved");
            const vary = response.headers.get("vary") ?? "";
            const tokens = vary
              .split(",")
              .map((token) => token.trim().toLowerCase())
              .filter(Boolean);
            const expectedTokens = expectedVary
              .toLowerCase()
              .split(",")
              .map((token) => token.trim())
              .filter(Boolean);
            if (
              upstream &&
              !expectedTokens.includes("*") &&
              !expectedTokens.includes("user-agent")
            ) {
              expectedTokens.push("user-agent");
            }
            expect(tokens).toEqual(expectedTokens);
            await response.arrayBuffer();
          }
        }
      } finally {
        await server.stop();
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 35_000);

test("Flight upstream streaming sends the action-capable shell before suspension resolves", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-upstream-stream-"));
  const gate = Promise.withResolvers<void>();
  const errorGate = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  let actionCalls = 0;
  const gateServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname === "/action") {
        actionCalls++;
        return new Response("counted");
      }
      if (new URL(request.url).pathname === "/error") {
        await errorGate.promise;
        return new Response("ready");
      }
      requested.resolve();
      await gate.promise;
      return new Response("ready");
    },
  });
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    const actionPath = join(root, "src/native-form-action.ts");
    await Bun.write(
      actionPath,
      (await Bun.file(actionPath).text()).replace(
        "  return ++mutations;",
        `  await fetch(${JSON.stringify(new URL("/action", gateServer.url).href)}, { method: "POST" });\n  return ++mutations;`,
      ),
    );
    const routerPath = join(root, "src/router.tsx");
    const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
    await Bun.write(
      routerPath,
      router
        .replace(
          'import { Suspense, useActionState, useEffect, useState } from "react";',
          'import { Suspense, use, useActionState, useEffect, useState } from "react";',
        )
        .replace(
          'const nativeFormPath = "/native-form";',
          'let formGate: Promise<unknown> | undefined;\nconst nativeFormPath = "/native-form";',
        )
        .replace(
          "const rootRoute = createRootRoute({",
          `const rootRoute = createRootRoute({ headers: () => ({ "content-security-policy": "script-src 'nonce-flight-test-nonce' 'strict-dynamic'; object-src 'none'" }),`,
        )
        .replace(
          "  return createRouter({",
          '  return createRouter({ ssr: { nonce: "flight-test-nonce" },',
        )
        .replace(
          "  component: function NativeForm() {",
          `  component: function NativeForm() {
    return <><h1>Flight shell</h1><Suspense fallback={<p>Form pending</p>}><DeferredNativeForm /></Suspense></>;
  },
});
function DeferredNativeForm() {
  use(formGate ??= typeof window === "undefined" ? fetch(${JSON.stringify(gateServer.url.href)}) : Promise.resolve());`,
        )
        .replace(
          "  },\n});\n\nexport function getRouter()",
          `}
      let errorGate: Promise<unknown> | undefined;
      function FailedChild() {
        use(errorGate ??= fetch(${JSON.stringify(new URL("/error", gateServer.url).href)}).then(() => { throw new Error("streamed renderer failure"); }));
        return <p>unexpected success</p>;
      }
      const errorRoute = createRoute({ getParentRoute: () => rootRoute, path: "/renderer-error", component: () => <><h1>Error shell</h1><Suspense fallback={<p>Error pending</p>}><FailedChild /></Suspense></> });
      export function getRouter()`,
        )
        .replace("      plainRoute,", "      plainRoute,\n      errorRoute,"),
    );
    const streamingFlight = { ...flight, streaming: "upstream" as const };
    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      flight: streamingFlight,
    });
    const server = await serveBuiltStart(serverEntry);
    try {
      const url = new URL("/native-form", server.url);
      const responsePromise = fetch(url, {
        signal: AbortSignal.timeout(8_000),
        headers: { "user-agent": streamingUserAgent },
      });
      await Promise.race([
        requested.promise,
        Bun.sleep(6_000).then(() => {
          throw new Error("Deferred form did not reach the gate");
        }),
      ]);
      const response = await Promise.race([
        responsePromise,
        Bun.sleep(2_000).then(() => {
          throw new Error("Flight shell was buffered behind the gate");
        }),
      ]);
      expect(response.status).toBe(200);
      expect(response.headers.get("vary")?.toLowerCase().split(", ")).toContain("user-agent");
      expect(response.headers.get("content-security-policy")).toContain(
        "'nonce-flight-test-nonce'",
      );
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let html = "";
      while (!html.includes("Form pending")) {
        const { done, value } = await reader.read();
        if (done) throw new Error("Flight stream ended before its fallback");
        html += decoder.decode(value, { stream: true });
      }
      expect(html).toContain("Flight shell");
      expect(html).not.toContain("<form");
      const botResponse = fetch(url, {
        signal: AbortSignal.timeout(8_000),
        headers: { "user-agent": "Googlebot" },
      });
      expect(
        await Promise.race([
          botResponse.then(() => "settled"),
          Bun.sleep(200).then(() => "pending"),
        ]),
      ).toBe("pending");
      const abandoned = new AbortController();
      const abandonedResponse = await fetch(url, {
        signal: abandoned.signal,
        headers: { "user-agent": streamingUserAgent },
      });
      const abandonedReader = abandonedResponse.body!.getReader();
      expect((await abandonedReader.read()).done).toBe(false);
      abandoned.abort();
      await expect(abandonedReader.read()).rejects.toThrow();
      const errorResponse = await fetch(new URL("/renderer-error", server.url), {
        signal: AbortSignal.timeout(8_000),
        headers: { "user-agent": streamingUserAgent },
      });
      expect(errorResponse.status).toBe(200);
      expect(errorResponse.headers.get("vary")?.toLowerCase().split(", ")).toContain("user-agent");
      const errorReader = errorResponse.body!.getReader();
      let errorHtml = "";
      while (!errorHtml.includes("Error pending")) {
        const { done, value } = await errorReader.read();
        if (done) throw new Error("Error stream ended before its fallback");
        errorHtml += decoder.decode(value, { stream: true });
      }
      expect(errorHtml).toContain("Error shell");
      const botErrorResponse = fetch(new URL("/renderer-error", server.url), {
        signal: AbortSignal.timeout(8_000),
        headers: { "user-agent": "Googlebot" },
      });
      expect(
        await Promise.race([
          botErrorResponse.then(() => "settled"),
          Bun.sleep(200).then(() => "pending"),
        ]),
      ).toBe("pending");
      errorGate.resolve();
      const botError = await botErrorResponse;
      expect(botError.status).toBe(200);
      expect(botError.headers.get("vary")?.toLowerCase().split(", ")).toContain("user-agent");
      await botError.arrayBuffer();
      for (;;) {
        const { done, value } = await errorReader.read();
        if (done) break;
        errorHtml += decoder.decode(value, { stream: true });
      }
      expect(errorHtml).toContain("$RX(");
      expect(errorHtml).not.toContain("unexpected success");
      const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
      try {
        const noJavaScript = await browser.newPage({
          javaScriptEnabled: false,
          userAgent: streamingUserAgent,
        });
        const page = await browser.newPage({ userAgent: streamingUserAgent });
        page.setDefaultTimeout(8_000);
        noJavaScript.setDefaultTimeout(8_000);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        await Promise.all([
          noJavaScript.goto(url.href, { waitUntil: "commit" }),
          page.goto(url.href, { waitUntil: "commit" }),
        ]);
        await Promise.all([
          noJavaScript.getByText("Form pending", { exact: true }).waitFor(),
          page.getByText("Form pending", { exact: true }).waitFor(),
        ]);
        gate.resolve();
        const bot = await botResponse;
        expect(bot.status).toBe(200);
        expect(bot.headers.get("vary")?.toLowerCase().split(", ")).toContain("user-agent");
        await bot.arrayBuffer();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          html += decoder.decode(value, { stream: true });
        }
        expect(html).toContain("<div hidden");
        expect(html).toContain('<script nonce="flight-test-nonce">');
        await noJavaScript.waitForLoadState("load");
        expect(await noJavaScript.locator("form").count()).toBe(1);
        expect(await noJavaScript.locator("form").isVisible()).toBe(false);
        await page.locator('button[data-hydrated="true"]').waitFor();
        expect(await page.locator("form").count()).toBe(1);
        const posted = page.waitForResponse((result) => result.request().method() === "POST");
        await page.getByRole("button", { name: "Increment" }).click();
        expect((await posted).status()).toBe(200);
        await page.locator("#native-form-state").filter({ hasText: /^1$/ }).waitFor();
        expect(actionCalls).toBe(1);
        expect(errors).toEqual([]);
        const fields = await noJavaScript
          .locator("form input")
          .evaluateAll((inputs) =>
            inputs.map(
              (input) => [input.getAttribute("name"), input.getAttribute("value")] as const,
            ),
          );
        const formData = new FormData();
        for (const [name, value] of fields) if (name) formData.append(name, value ?? "");
        const document = await fetch(url, {
          method: "POST",
          body: formData,
          headers: { origin: url.origin },
        });
        expect(document.status).toBe(200);
        expect(document.headers.get("cache-control")).toBe("no-store");
        expect(document.headers.get("vary")?.toLowerCase().split(", ")).toContain("user-agent");
        const postedHtml = await document.text();
        expect(postedHtml).toContain('id="native-form-state">2</output>');
        expect(postedHtml).toContain('id="native-form-loader">2</output>');
        expect(postedHtml).toContain("globalThis.__forgeNativeFormState=");
        expect(actionCalls).toBe(2);
        const ordinary = await fetch(url, {
          method: "POST",
          body: "ordinary",
          headers: { origin: url.origin, "content-type": "text/plain; charset=UTF-8" },
        });
        expect(await ordinary.text()).toBe("ordinary POST");
        expect(actionCalls).toBe(2);
      } finally {
        gate.resolve();
        await browser.close();
      }
    } finally {
      gate.resolve();
      await server.stop();
    }
  } finally {
    gate.resolve();
    errorGate.resolve();
    await gateServer.stop(true);
    await rm(root, { recursive: true, force: true });
  }
}, 35_000);

test("stock Start handler streams a suspended form shell before completion", async () => {
  expect(
    (
      await Bun.file(
        join(import.meta.dir, "node_modules/@tanstack/react-start/package.json"),
      ).json()
    ).version,
  ).toBe("1.170.1");
  const root = await mkdtemp(join(tmpdir(), "forge-stock-start-stream-"));
  const gate = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const gateServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch() {
      requested.resolve();
      await gate.promise;
      return new Response("ready");
    },
  });
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    await Bun.write(
      join(root, "src/router.tsx"),
      `import { createRootRoute, createRoute, createRouter, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
       import { Suspense, use, useEffect, useState } from "react";
       let ready: Promise<unknown> | undefined;
       function DeferredForm() {
         use(ready ??= typeof window === "undefined" ? fetch(${JSON.stringify(gateServer.url.href)}) : Promise.resolve());
         return <form action="/submit" method="post"><button>Submit</button></form>;
       }
       function Page() {
         const [count, setCount] = useState(0);
         const [hydrated, setHydrated] = useState(false);
         useEffect(() => setHydrated(true), []);
         return <main><h1>Stock shell</h1><button data-hydrated={hydrated} onClick={() => setCount(count + 1)}>Count: {count}</button><Suspense fallback={<p>Form pending</p>}><DeferredForm /></Suspense></main>;
       }
       const root = createRootRoute({ component: () => <html><head><HeadContent /></head><body><Outlet /><Scripts /></body></html> });
       const page = createRoute({ getParentRoute: () => root, path: "/", component: Page });
       export function getRouter() { return createRouter({ routeTree: root.addChildren([page]) }); }`,
    );
    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
    const server = await serveBuiltStart(serverEntry);
    try {
      const responsePromise = fetch(server.url, {
        signal: AbortSignal.timeout(10_000),
        headers: { "user-agent": streamingUserAgent },
      });
      await Promise.race([
        requested.promise,
        Bun.sleep(8_000).then(() => {
          throw new Error("Stock form did not reach the gate");
        }),
      ]);
      const response = await responsePromise;
      expect(response.status).toBe(200);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let html = "";
      while (!html.includes("Form pending")) {
        const { done, value } = await reader.read();
        if (done) throw new Error("Stock stream ended before its fallback");
        html += decoder.decode(value, { stream: true });
      }
      expect(html).toContain("Stock shell");
      expect(html).not.toContain("<form");
      const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
      const scriptsGate = Promise.withResolvers<void>();
      try {
        const noJavaScript = await browser.newPage({
          javaScriptEnabled: false,
          userAgent: streamingUserAgent,
        });
        const enabled = await browser.newPage({ userAgent: streamingUserAgent });
        const normal = await browser.newPage({ userAgent: streamingUserAgent });
        noJavaScript.setDefaultTimeout(8_000);
        enabled.setDefaultTimeout(8_000);
        normal.setDefaultTimeout(8_000);
        const errors: string[] = [];
        const posts: string[] = [];
        for (const page of [enabled, normal]) {
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });
          page.on("request", (request) => {
            if (request.method() === "POST") posts.push(request.url());
          });
        }
        await enabled.route("**/*", async (route) => {
          if (route.request().resourceType() === "script") await scriptsGate.promise;
          await route.continue();
        });
        await Promise.all([
          noJavaScript.goto(server.url.href, { waitUntil: "commit" }),
          enabled.goto(server.url.href, { waitUntil: "commit" }),
          normal.goto(server.url.href, { waitUntil: "commit" }),
        ]);
        await Promise.all([
          noJavaScript.getByText("Form pending", { exact: true }).waitFor(),
          enabled.getByText("Form pending", { exact: true }).waitFor(),
        ]);
        expect(await noJavaScript.locator("form").count()).toBe(0);
        expect(await enabled.locator("form").count()).toBe(0);
        gate.resolve();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          html += decoder.decode(value, { stream: true });
        }
        html += decoder.decode();
        expect(html).toContain("<form");
        expect(html).toContain("<div hidden");
        await noJavaScript.waitForLoadState("load");
        expect(await noJavaScript.locator("form").count()).toBe(1);
        expect(await noJavaScript.locator("form").isVisible()).toBe(false);
        expect(await noJavaScript.getByText("Form pending", { exact: true }).isVisible()).toBe(
          true,
        );
        await enabled.locator("form").waitFor({ state: "visible" });
        const serverForm = await enabled.locator("form").elementHandle();
        expect(serverForm).not.toBeNull();
        expect(await enabled.locator('button[data-hydrated="false"]').count()).toBe(1);
        scriptsGate.resolve();
        await enabled.locator('button[data-hydrated="true"]').waitFor();
        expect(await enabled.locator("form").count()).toBe(1);
        expect(await serverForm!.evaluate((form) => form === document.querySelector("form"))).toBe(
          true,
        );
        await enabled.getByRole("button", { name: "Count: 0" }).click();
        expect(await enabled.getByRole("button", { name: "Count: 1" }).count()).toBe(1);
        await normal.waitForLoadState("load");
        await normal.locator('button[data-hydrated="true"]').waitFor();
        expect(await normal.locator("form").count()).toBe(1);
        expect(await normal.locator("form").isVisible()).toBe(true);
        await normal.getByRole("button", { name: "Count: 0" }).click();
        expect(await normal.getByRole("button", { name: "Count: 1" }).count()).toBe(1);
        expect(posts).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        gate.resolve();
        scriptsGate.resolve();
        await browser.close();
      }
    } finally {
      gate.resolve();
      await server.stop();
    }
  } finally {
    gate.resolve();
    await gateServer.stop(true);
    await rm(root, { recursive: true, force: true });
  }
}, 35_000);

test("Flight renders a deferred native form without JavaScript and hydrates", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-early-form-"));
  const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const gateRequested = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const gateRequests = [0, 0];
  let actionCalls = 0;
  const gateServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/action") {
        actionCalls++;
        return new Response("counted");
      }
      if (path !== "/get" && path !== "/post") return new Response(null, { status: 404 });
      const index = path === "/post" ? 1 : 0;
      gateRequests[index]!++;
      gateRequested[index]!.resolve();
      await gates[index]!.promise;
      return new Response("ready");
    },
  });
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    const actionPath = join(root, "src/native-form-action.ts");
    await Bun.write(
      actionPath,
      (await Bun.file(actionPath).text()).replace(
        "  return ++mutations;",
        `  await fetch(${JSON.stringify(new URL("/action", gateServer.url).href)}, { method: "POST" });\n  return ++mutations;`,
      ),
    );
    const routerPath = join(root, "src/router.tsx");
    const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
    await Bun.write(
      routerPath,
      router
        .replace(
          'import { loadFlight, registerFlightRevision } from "forge-start:flight";',
          'import "../counter.css";\nimport { loadFlight, registerFlightRevision } from "forge-start:flight";',
        )
        .replace(
          'import { Suspense, useActionState, useEffect, useState } from "react";',
          'import { Suspense, use, useActionState, useEffect, useState } from "react";',
        )
        .replace(
          'const nativeFormPath = "/native-form";',
          'const formGates: (Promise<unknown> | undefined)[] = [];\nconst nativeFormPath = "/native-form";',
        )
        .replace(
          "  component: function NativeForm() {",
          `  component: function NativeForm() {
    return <><h1>Early action shell</h1><Suspense fallback={<p>Form pending</p>}><DeferredNativeForm /></Suspense></>;
  },
});
function DeferredNativeForm() {
  const gateIndex = nativeFormRoute.useLoaderData() === 0 ? 0 : 1;
  use(formGates[gateIndex] ??= typeof window === "undefined" ? fetch(${JSON.stringify(gateServer.url.href)} + (gateIndex === 0 ? "get" : "post")) : Promise.resolve());`,
        )
        .replace(
          "        <button data-hydrated={hydrated}>Increment</button>",
          '        <button className="flight-counter" data-hydrated={hydrated}>Increment</button>',
        )
        .replace("  },\n});\n\nexport function getRouter()", "}\n\nexport function getRouter()"),
    );
    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist", flight });
    const server = await serveBuiltStart(serverEntry);
    try {
      const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
      const scriptsGate = Promise.withResolvers<void>();
      const scriptRequested = Promise.withResolvers<void>();
      try {
        const url = new URL("/native-form", server.url);
        const page = await browser.newPage({ userAgent: streamingUserAgent });
        page.setDefaultTimeout(8_000);
        const posts: string[] = [];
        const navigations: string[] = [];
        const errors: string[] = [];
        page.on("request", (request) => {
          if (request.method() === "POST") posts.push(request.url());
          if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
            navigations.push(request.method());
          }
        });
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        const devtools = await page.context().newCDPSession(page);
        await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
        const navigation = page.goto(url.href, { waitUntil: "commit", timeout: 10_000 });
        void navigation.catch(() => {});
        await Promise.race([
          gateRequested[0]!.promise,
          Bun.sleep(8_000).then(() => {
            throw new Error("Deferred form did not reach the gate");
          }),
        ]);
        expect(gateRequests).toEqual([1, 0]);
        expect(
          await Promise.race([
            navigation.then(() => "settled"),
            Bun.sleep(200).then(() => "pending"),
          ]),
        ).toBe("pending");
        gates[0]!.resolve();
        const initial = await navigation;
        expect(initial?.status()).toBe(200);
        expect(initial?.headers()["content-type"]).toContain("text/html");
        const html = await initial!.text();
        await page.waitForLoadState("load");
        expect(html).toContain("Early action shell");
        expect(html).toContain('id="native-form-state">0</output>');
        expect(html.match(/name="\$ACTION_REF_[^"]*"/g)).toHaveLength(1);
        const definingId = createHash("sha256")
          .update(JSON.stringify(["src/native-form-action.ts", "increment"]))
          .digest("hex")
          .slice(0, 24);
        expect(html).toContain(`forge:file#${definingId}`);
        const { root: documentRoot } = await devtools.send("DOM.getDocument");
        const { nodeId: formId } = await devtools.send("DOM.querySelector", {
          nodeId: documentRoot.nodeId,
          selector: "form",
        });
        expect(formId).not.toBe(0);
        const { attributes: formAttributes } = await devtools.send("DOM.getAttributes", {
          nodeId: formId,
        });
        const formProperties = Object.fromEntries(
          Array.from({ length: formAttributes.length / 2 }, (_, index) => [
            formAttributes[index * 2]!,
            formAttributes[index * 2 + 1]!,
          ]),
        );
        expect(formProperties).toMatchObject({
          action: "/native-form",
          method: "POST",
          enctype: "multipart/form-data",
        });
        const { nodeId } = await devtools.send("DOM.querySelector", {
          nodeId: documentRoot.nodeId,
          selector: "form button",
        });
        expect(nodeId).not.toBe(0);
        const { attributes } = await devtools.send("DOM.getAttributes", { nodeId });
        expect(attributes).toContain("data-hydrated");
        expect(attributes).toContain("false");
        const { model } = await devtools.send("DOM.getBoxModel", { nodeId });
        expect(model.width).toBeGreaterThan(0);
        expect(model.height).toBeGreaterThan(0);
        await devtools.send("CSS.enable");
        const { computedStyle } = await devtools.send("CSS.getComputedStyleForNode", { nodeId });
        expect(computedStyle.find((property) => property.name === "visibility")?.value).toBe(
          "visible",
        );
        expect(computedStyle.find((property) => property.name === "opacity")?.value).toBe("1");
        expect(computedStyle.find((property) => property.name === "color")?.value).toBe(
          "rgb(123, 45, 67)",
        );
        await page.route("**/*", async (route) => {
          if (route.request().resourceType() === "script") {
            scriptRequested.resolve();
            await scriptsGate.promise;
          }
          await route.continue();
        });
        await page.route(url.href, async (route) => {
          if (route.request().method() === "POST" && route.request().isNavigationRequest()) {
            await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
          }
          await route.continue();
        });
        const posted = page.waitForResponse((response) => response.request().method() === "POST");
        void posted.catch(() => {});
        const click = {
          x: (model.content[0]! + model.content[4]!) / 2,
          y: (model.content[1]! + model.content[5]!) / 2,
          button: "left" as const,
          clickCount: 1,
        };
        await devtools.send("Input.dispatchMouseEvent", { ...click, type: "mousePressed" });
        await devtools.send("Input.dispatchMouseEvent", { ...click, type: "mouseReleased" });
        await Promise.race([
          gateRequested[1]!.promise,
          Bun.sleep(8_000).then(() => {
            throw new Error("Deferred POST form did not reach the gate");
          }),
        ]);
        expect(gateRequests).toEqual([1, 1]);
        expect(
          await Promise.race([posted.then(() => "settled"), Bun.sleep(200).then(() => "pending")]),
        ).toBe("pending");
        expect(actionCalls).toBe(1);
        gates[1]!.resolve();
        const postResponse = await posted;
        expect(postResponse.request().isNavigationRequest()).toBe(true);
        expect(postResponse.request().postData()).toContain("$ACTION_REF_");
        expect(postResponse.request().postData()).toContain('name="intent"');
        expect(postResponse.request().postData()).toContain("increment");
        expect(postResponse.status()).toBe(200);
        expect(postResponse.headers()["content-type"]).toContain("text/html");
        expect(postResponse.headers()["cache-control"]).toBe("no-store");
        const postedHtml = await postResponse.text();
        expect(postedHtml).toContain('id="native-form-state">1</output>');
        expect(postedHtml).toContain('id="native-form-loader">1</output>');
        expect(postedHtml).toContain("$ACTION_REF_");
        expect(postedHtml).toContain(`forge:file#${definingId}`);
        await Promise.race([
          scriptRequested.promise,
          Bun.sleep(8_000).then(() => {
            throw new Error("POST document did not request its client script");
          }),
        ]);
        await page.locator("#native-form-state").filter({ hasText: /^1$/ }).waitFor();
        expect(await page.locator('button[data-hydrated="false"]').count()).toBe(1);
        const { root: postRoot } = await devtools.send("DOM.getDocument");
        const { nodeId: postButtonId } = await devtools.send("DOM.querySelector", {
          nodeId: postRoot.nodeId,
          selector: 'form button[data-hydrated="false"]',
        });
        expect(postButtonId).not.toBe(0);
        const { model: postButtonModel } = await devtools.send("DOM.getBoxModel", {
          nodeId: postButtonId,
        });
        expect(postButtonModel.width).toBeGreaterThan(0);
        expect(postButtonModel.height).toBeGreaterThan(0);
        const { computedStyle: postButtonStyle } = await devtools.send(
          "CSS.getComputedStyleForNode",
          {
            nodeId: postButtonId,
          },
        );
        expect(postButtonStyle.find((property) => property.name === "display")?.value).not.toBe(
          "none",
        );
        expect(postButtonStyle.find((property) => property.name === "visibility")?.value).toBe(
          "visible",
        );
        expect(postButtonStyle.find((property) => property.name === "opacity")?.value).toBe("1");
        expect(postButtonStyle.find((property) => property.name === "color")?.value).toBe(
          "rgb(123, 45, 67)",
        );
        const serverForm = await page.locator("form").elementHandle();
        const serverButton = await page
          .locator('form button[data-hydrated="false"]')
          .elementHandle();
        expect(serverForm).not.toBeNull();
        expect(serverButton).not.toBeNull();
        expect(actionCalls).toBe(1);
        expect(posts).toEqual([url.href]);
        scriptsGate.resolve();
        await page.locator('button[data-hydrated="true"]').waitFor();
        expect(await serverForm!.evaluate((form) => form === document.querySelector("form"))).toBe(
          true,
        );
        expect(
          await serverButton!.evaluate(
            (button) => button === document.querySelector("form button"),
          ),
        ).toBe(true);
        expect(actionCalls).toBe(1);
        expect(await page.locator("#native-form-state").textContent()).toBe("1");
        expect(await page.locator("#native-form-loader").textContent()).toBe("1");
        expect(
          await page
            .getByRole("button", { name: "Increment" })
            .evaluate((element) => getComputedStyle(element).color),
        ).toBe("rgb(123, 45, 67)");
        expect(posts).toEqual([url.href]);
        expect(navigations).toEqual(["GET", "POST"]);
        expect(errors).toEqual([]);
        const enhanced = page.waitForResponse((response) => response.request().method() === "POST");
        await page.getByRole("button", { name: "Increment" }).click();
        const action = await enhanced;
        expect(action.request().isNavigationRequest()).toBe(false);
        expect(action.status()).toBe(200);
        expect(action.headers()["content-type"]).toBe("text/x-component");
        expect(action.headers()["x-forge-flight-form-state"]).toBe("1");
        await page.locator("#native-form-state").filter({ hasText: /^2$/ }).waitFor();
        expect(actionCalls).toBe(2);
        expect(posts).toEqual([url.href, url.href]);
        expect(navigations).toEqual(["GET", "POST"]);
        expect(errors).toEqual([]);
      } finally {
        gates.forEach((gate) => gate.resolve());
        scriptsGate.resolve();
        await browser.close();
      }
    } finally {
      gates.forEach((gate) => gate.resolve());
      await server.stop();
    }
  } finally {
    gates.forEach((gate) => gate.resolve());
    await gateServer.stop(true);
    await rm(root, { recursive: true, force: true });
  }
}, 35_000);

test.each(["component", "renderServerComponent"])(
  "Start Flight %s emits shell bytes before a suspended child completes",
  async (mode) => {
    const publicRender = mode === "renderServerComponent";
    const generation = publicRender ? undefined : "0123456789abcdef0123456789abcdef";
    const endpoint = generation ? `/_forge/start/dev-${generation}/flight` : "/_forge/start-flight";
    const root = await mkdtemp(join(tmpdir(), "forge-start-flight-stream-"));
    const shell = "Flight immediate shell";
    const completion = "Flight deferred completion";
    const gate = Promise.withResolvers<void>();
    const gateServer = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch() {
        await gate.promise;
        return new Response(completion);
      },
    });
    const parcelGlobals = [
      "parcelRequire",
      ...(generation ? [`__forgeParcel_${generation}`] : []),
    ].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
    for (const [name] of parcelGlobals) {
      Object.defineProperty(globalThis, name, {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
    try {
      await Promise.all([
        cp(join(import.meta.dir, "src"), join(root, "src"), {
          recursive: true,
        }),
        ...["package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file)),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      await Bun.write(
        join(root, flight.entry),
        `
      import { Suspense } from "react";
      ${publicRender ? 'import { renderServerComponent } from "@tanstack/react-start/rsc";' : ""}
      import { Counter } from "../counter";
      import SecondCounter from "./counter";
      async function Deferred() {
        const response = await fetch(${JSON.stringify(gateServer.url.href)});
        return <><p>{await response.text()}</p><SecondCounter /></>;
      }
      ${publicRender ? "" : "export default "}function FlightPage() {
        return <main><h1>${shell}</h1><Counter initial={7} /><Suspense fallback={<p>Flight pending</p>}><Deferred /></Suspense></main>;
      }
      ${publicRender ? "export const renderFlight = () => renderServerComponent(<FlightPage />);" : ""}
    `,
      );
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: { entry: flight.entry },
        flightDevGeneration: generation,
      });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const browser = await chromium.launch({
        ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
        timeout: 10_000,
      });
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: handler.fetch,
      });
      const controller = new AbortController();
      const userAgent =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]);
        const htmlResponse = fetch(server.url, {
          signal,
          headers: { "user-agent": userAgent },
        });
        void htmlResponse.catch(() => {});
        const response = await fetch(new URL(endpoint, server.url), { signal });
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("text/x-component");
        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let payload = "";
        while (!payload.includes(shell)) {
          const { done, value } = await reader.read();
          if (done) throw new Error("Flight stream ended before sending the shell");
          payload += decoder.decode(value, { stream: true });
        }
        expect(payload).not.toContain(completion);
        const html = await htmlResponse;
        expect(html.status).toBe(200);
        const htmlReader = html.body!.getReader();
        const htmlDecoder = new TextDecoder();
        let markup = "";
        while (!markup.includes("<p>Flight pending</p>")) {
          const { done, value } = await htmlReader.read();
          if (done) throw new Error("SSR stream ended before sending the fallback");
          markup += htmlDecoder.decode(value, { stream: true });
        }
        expect(markup).toContain(`<h1>${shell}</h1>`);
        expect(markup).not.toContain(completion);

        const page = await browser.newPage({ userAgent });
        page.setDefaultTimeout(5_000);
        const flightRequests: string[] = [];
        const errors: string[] = [];
        page.on("request", (request) => {
          if (new URL(request.url()).pathname === endpoint) flightRequests.push(request.url());
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(server.url.href, { waitUntil: "commit" });
        await page.getByText("Flight pending", { exact: true }).waitFor();
        expect(await page.getByText(completion, { exact: true }).count()).toBe(0);

        const abandoned = new AbortController();
        const abandonedResponse = await handler.fetch(
          new Request(server.url, {
            signal: abandoned.signal,
            headers: { "user-agent": userAgent },
          }),
        );
        const abandonedReader = abandonedResponse.body!.getReader();
        expect((await abandonedReader.read()).done).toBe(false);
        const reason = new Error("abandon gated Flight request");
        abandoned.abort(reason);
        await expect(abandonedReader.read()).rejects.toThrow(reason.message);

        gate.resolve();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          payload += decoder.decode(value, { stream: true });
        }
        expect(payload + decoder.decode()).toContain(completion);
        for (;;) {
          const { done, value } = await htmlReader.read();
          if (done) break;
          markup += htmlDecoder.decode(value, { stream: true });
        }
        expect(markup + htmlDecoder.decode()).toContain(`<p>${completion}</p>`);
        await page.getByText(completion, { exact: true }).waitFor();
        const second = page.getByRole("button", {
          name: "Second: 20",
          exact: true,
        });
        await second.click();
        const hydrated = page.getByRole("button", {
          name: "Second: 21",
          exact: true,
        });
        expect(await hydrated.evaluate((button) => getComputedStyle(button).color)).toBe(
          "rgb(34, 56, 78)",
        );
        expect(flightRequests).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        gate.resolve();
        controller.abort();
        await browser.close();
        await server.stop(true);
      }
    } finally {
      try {
        gate.resolve();
        await gateServer.stop(true);
        await rm(root, { recursive: true, force: true });
      } finally {
        for (const [name, previous] of parcelGlobals) {
          if (previous) Object.defineProperty(globalThis, name, previous);
          else Reflect.deleteProperty(globalThis, name);
        }
      }
    }
  },
  35_000,
);

test("Forge React Start discovers reachable Flight boundaries and hydrates both in Chrome", async () => {
  const outdir = await mkdtemp(join(tmpdir(), "forge-start-flight-"));
  try {
    const options = {
      root: import.meta.dir,
      outdir,
      flight: { entry: flight.entry },
    };
    const { serverEntry } = await buildTanStackStart(options);
    const assertedDir = join(outdir, "asserted");
    await buildTanStackStart({ ...options, outdir: assertedDir, flight });
    await expect(
      buildTanStackStart({
        ...options,
        flight: { ...flight, clientBoundary: "src/unreachable.tsx" },
      }),
    ).rejects.toThrow("configured Flight clientBoundary is not reachable");
    const server = await serveBuiltStart(serverEntry);
    try {
      const plainUrl = new URL("/plain", server.url);
      const [response, simultaneous, plainResponse] = await Promise.all([
        fetch(server.url),
        fetch(server.url),
        fetch(plainUrl),
      ]);
      expect(response.status).toBe(200);
      const html = (await response.text()).replaceAll("<!-- -->", "");
      expect(simultaneous.status).toBe(200);
      const simultaneousHtml = await simultaneous.text();
      expect(plainResponse.status).toBe(200);
      const plain = await plainResponse.text();
      expect(html).toContain("Start Flight");
      expect(html).toContain("Count: 7");
      expect(html).toContain("Second: 20");
      expect(html).toContain("$RSC");
      const flightUrl = new URL("/_forge/start-flight", server.url);
      const wire = await fetch(flightUrl);
      expect(wire.headers.get("content-type")).toBe("text/x-component");
      expect(wire.headers.get("cache-control")).toBe("no-store");
      const payload = await wire.text();
      const strings = new Map(
        [...payload.matchAll(/^([\da-f]+):("forge:[\w-]+")$/gm)].map(([, row, value]) => [
          `$${row}`,
          JSON.parse(value!) as string,
        ]),
      );
      const references = [
        ...payload.matchAll(/:I\["([\w$:-]+)","(Counter|default)",\["\1"\]\]/g),
      ].map(([, token, name]) => ({ id: strings.get(token!) ?? token!, name }));
      const named = references.find(({ name }) => name === "Counter")?.id;
      const second = references.find(({ id, name }) => name === "default" && id !== named)?.id;
      if (!named || !second) throw new Error("Missing Flight client references");
      expect(references).toContainEqual({ id: named, name: "default" });
      const boundaryPaths = [named, second].map((id) => `/_forge/start/${id.slice(6)}.js`);
      for (const path of boundaryPaths) {
        const preload = `<link rel="modulepreload" href="${path}"`;
        expect(html).toContain(preload);
        expect(simultaneousHtml).toContain(preload);
        expect(plain).not.toContain(path);
        expect(await Bun.file(join(assertedDir, "public", path.slice(1))).exists()).toBe(true);
      }
      const assets = join(outdir, "public", "_forge", "start");
      const assetNames = await readdir(assets);
      expect(assetNames.filter((file) => /^flight-[\da-f]+\.js$/.test(file)).sort()).toEqual(
        boundaryPaths.map((path) => basename(path)).sort(),
      );
      const boundaryCss = [];
      for (const file of assetNames) {
        const content = await Bun.file(join(assets, file)).text();
        expect(content).not.toContain("Unreachable Flight marker");
        if (file.endsWith(".css") && /\.(?:flight|second)-counter\b/.test(content)) {
          const href = `/_forge/start/${file}`;
          boundaryCss.push(href);
          const stylesheet = `<link rel="stylesheet" href="${href}"`;
          expect(html).toContain(stylesheet);
          expect(simultaneousHtml).toContain(stylesheet);
          expect(plain).not.toContain(href);
        }
      }
      expect(boundaryCss).toHaveLength(2);
      expect((await fetch(flightUrl, { method: "POST" })).status).toBe(405);
      const browser = await chromium.launch({
        ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
        timeout: 10_000,
      });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(5_000);
        const errors: string[] = [];
        const flightRequests: string[] = [];
        const browserAssets = new Set<string>();
        page.on("request", (request) => {
          if (request.url() === flightUrl.href) flightRequests.push(request.url());
          browserAssets.add(new URL(request.url()).pathname);
        });
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error")
            errors.push(`${message.location().url}: ${message.text()}`);
        });
        await page.goto(server.url.href);
        await page.locator('button[data-hydrated="true"]').waitFor();
        const counter = page.getByRole("button", {
          name: "Count: 7",
          exact: true,
        });
        expect(await counter.evaluate((button) => getComputedStyle(button).color)).toBe(
          "rgb(123, 45, 67)",
        );
        await counter.click();
        await page.getByRole("button", { name: "Count: 8", exact: true }).waitFor();
        const secondCounter = page.getByRole("button", {
          name: "Second: 20",
          exact: true,
        });
        expect(await secondCounter.evaluate((button) => getComputedStyle(button).color)).toBe(
          "rgb(34, 56, 78)",
        );
        await secondCounter.click();
        await page.getByRole("button", { name: "Second: 21", exact: true }).waitFor();
        for (const path of boundaryPaths) expect(browserAssets.has(path)).toBe(true);
        expect(flightRequests).toEqual([]);
        await page.goto(plainUrl.href);
        for (const href of boundaryCss)
          expect(await page.locator(`link[href="${href}"]`).count()).toBe(0);
        await page.getByRole("link", { name: "Open Flight" }).click();
        expect(await counter.evaluate((button) => getComputedStyle(button).color)).toBe(
          "rgb(123, 45, 67)",
        );
        expect(await secondCounter.evaluate((button) => getComputedStyle(button).color)).toBe(
          "rgb(34, 56, 78)",
        );
        expect(flightRequests).toEqual([flightUrl.href]);
        expect(errors).toEqual([]);
      } finally {
        await browser.close();
      }
    } finally {
      await server.stop();
    }
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
}, 35_000);

test.each([false, true])(
  "Forge React Start calls a Flight Server Function from hydrated Chrome (automatic: %s)",
  async (automatic) => {
    const root = await mkdtemp(join(tmpdir(), "forge-start-flight-function-"));
    try {
      await Promise.all([
        cp(join(import.meta.dir, "src"), join(root, "src"), {
          recursive: true,
        }),
        cp(join(import.meta.dir, "package.json"), join(root, "package.json")),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      await Bun.write(
        join(root, flight.entry),
        automatic
          ? `
      import { greet as direct } from "./greetings";
      import { greet, default as forwardedDefault, farewell } from "./forwarded.ts";
      import { ActionButton } from "./action-button";
      export default function FlightPage() {
        if (greet !== direct) throw new Error("Forwarded action lost its defining binding");
        return <ActionButton greet={greet} fallback={forwardedDefault} farewell={farewell} />;
      }
    `
          : `
      import { registerFlightServerFunction } from "forge-start:flight-functions";
      import { ActionButton } from "./action-button";
      const greet = registerFlightServerFunction("greet", async (name) => {
        if (typeof name !== "string") throw new Error("Expected a name");
        return { greeting: "Server greeted " + name, date: new Date("2026-01-02T03:04:05.000Z") };
      });
      export default function FlightPage() { return <ActionButton greet={greet} />; }
    `,
      );
      const actionFile = join(root, "src/greetings.ts");
      const implementation = "Server greeted ";
      if (automatic) {
        await Bun.write(
          actionFile,
          `
        "use server";
        async function privateGreeting(name: string) { return ${JSON.stringify(implementation)} + name; }
        export async function greet(name: string) {
          return { greeting: await privateGreeting(name), date: new Date("2026-01-02T03:04:05.000Z") };
        }
        export const farewell = async () => "Goodbye";
        export default async function () { return "Default greeting"; }
        export { greet as greetingAlias };
      `,
        );
        await Bun.write(
          join(root, "src/forwarded.ts"),
          `
          "use server";
          export { greetingAlias as greet, default, farewell } from "./greetings.ts";
        `,
        );
        await Bun.write(
          join(root, "src/unreachable-action.ts"),
          `
        "use server";
        export function unreachable() { return "UNREACHABLE_ACTION_IMPLEMENTATION"; }
      `,
        );
      }
      await Bun.write(
        join(root, "src/action-button.tsx"),
        `
      "use client";
      import { useEffect, useState } from "react";
      ${automatic ? 'import { greet as direct } from "./forwarded.ts";' : ""}
      export function ActionButton({ greet, fallback, farewell }) {
        const [ready, setReady] = useState(false);
        const [result, setResult] = useState("Waiting for greeting");
        const [additional, setAdditional] = useState("");
        useEffect(() => setReady(true), []);
        return <><button disabled={!ready} onClick={async () => {
          const value = await ${automatic ? "direct" : "greet"}("$Chrome");
          setResult(value.greeting + " at " + value.date.toISOString());
        }}>Greet</button><output>{result}</output>{fallback && <>
          <button disabled={!ready} onClick={async () => {
            setAdditional((await Promise.all([fallback(), farewell()])).join(" / "));
          }}>Run additional actions</button><output>{additional}</output>
        </>}</>;
      }
    `,
      );
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: { entry: flight.entry },
      });
      const idFor = (name: string) =>
        createHash("sha256")
          .update(JSON.stringify(["src/greetings.ts", name]))
          .digest("hex")
          .slice(0, 24);
      if (automatic) {
        const outdir = dirname(serverEntry);
        const provider = await Bun.file(join(outdir, "flight-provider.mjs")).text();
        expect(provider).toContain(implementation);
        expect(provider).not.toContain("UNREACHABLE_ACTION_IMPLEMENTATION");
        expect(provider).toContain(idFor("greet"));
        expect(provider).toContain(idFor("farewell"));
        expect(provider).toContain(idFor("default"));
        expect(provider).not.toContain(idFor("privateGreeting"));
        for await (const file of new Bun.Glob("**/*.{js,mjs}").scan(outdir)) {
          if (file !== "flight-provider.mjs") {
            const artifact = await Bun.file(join(outdir, file)).text();
            expect(artifact).not.toContain(implementation);
            expect(artifact).not.toContain("Default greeting");
            expect(artifact).not.toContain("Goodbye");
          }
        }
        await Bun.write(
          actionFile,
          (await Bun.file(actionFile).text()).replace(implementation, "Updated greeting "),
        );
        const rebuilt = await buildTanStackStart({
          root,
          outdir: "rebuilt",
          flight: { entry: flight.entry },
        });
        const updated = await Bun.file(
          join(dirname(rebuilt.serverEntry), "flight-provider.mjs"),
        ).text();
        expect(updated).toContain("Updated greeting ");
        expect(updated).toContain(idFor("greet"));
        expect(updated).toContain(idFor("farewell"));
      }
      const server = await serveBuiltStart(serverEntry);
      try {
        const ssr = await fetch(server.url);
        expect(ssr.status).toBe(200);
        expect(await ssr.text()).toContain("Waiting for greeting");
        const wire = await fetch(new URL("/_forge/start-flight", server.url));
        const payload = await wire.text();
        expect(payload).toContain(
          automatic ? `forge:file#${idFor("greet")}` : "forge:action#greet",
        );
        if (automatic) {
          expect(payload).toContain(`forge:file#${idFor("default")}`);
          expect(payload).toContain(`forge:file#${idFor("farewell")}`);
        }
        const browser = await chromium.launch({
          ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
          timeout: 10_000,
        });
        try {
          const page = await browser.newPage();
          page.setDefaultTimeout(5_000);
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          await page.goto(server.url.href);
          const endpoint = new URL("/_forge/start-flight-action", server.url);
          const response = page.waitForResponse(
            (response) =>
              response.url() === endpoint.href && response.request().method() === "POST",
          );
          await page.getByRole("button", { name: "Greet" }).click();
          const action = await response;
          expect(await action.request().headerValue("origin")).toBe(server.url.origin);
          expect(action.status()).toBe(200);
          expect(action.headers()["content-type"]).toBe("text/x-component");
          expect(await action.request().headerValue("x-forge-flight-action")).toBe(
            automatic ? `forge:file#${idFor("greet")}` : "forge:action#greet",
          );
          await page.getByText("Server greeted $Chrome at 2026-01-02T03:04:05.000Z").waitFor();
          if (automatic) {
            await page.getByRole("button", { name: "Run additional actions" }).click();
            await page.getByText("Default greeting / Goodbye", { exact: true }).waitFor();
          }
          expect(errors).toEqual([]);
        } finally {
          await browser.close();
        }
      } finally {
        await server.stop();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  35_000,
);

test.each([
  { flightResult: false, dev: false, automatic: false },
  { flightResult: true, dev: false, automatic: false },
  { flightResult: true, dev: false, automatic: true },
  { flightResult: true, dev: true, automatic: true },
])(
  "Start action called from SSR and Chrome (Flight result: $flightResult, dev: $dev, automatic: $automatic)",
  async ({ flightResult, dev, automatic }) => {
    const root = await mkdtemp(join(tmpdir(), "forge-start-flight-rpc-"));
    try {
      await Promise.all([
        cp(join(import.meta.dir, "src"), join(root, "src"), {
          recursive: true,
        }),
        ...["package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file)),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const action = "src/ordinary.functions.ts";
      const provider = join(root, flight.entry);
      if (flightResult) {
        const source = await Bun.file(provider).text();
        await Bun.write(
          provider,
          `
        import { getStartContext } from "@tanstack/start-storage-context";
        import { createCompositeComponent } from "@tanstack/react-start/rsc";
        export const renderComposite = () => createCompositeComponent(
          ({ heading }: { heading: (title: string) => React.ReactNode }) =>
            <article>{heading("Flight slot argument")}<SecondCounter /></article>,
        );
        ${source
          .replace("import Caption", 'import * as React from "react";\nimport Caption')
          .replace(
            "async function FlightPage()",
            "async function FlightPage({ label }: { label?: string })",
          )
          .replace("<h1>Start Flight</h1>", '<h1>{label ?? "Start Flight"}</h1>')
          .replace(
            "export const renderFlight = () => renderServerComponent(<FlightPage />);",
            `
          export const renderFlight = async (label?: string, request?: Request) => {
            if ("useState" in React) throw new Error("Flight provider is outside the react-server graph");
            if (request) {
              const context = getStartContext();
              await Promise.resolve();
              if (getStartContext() !== context || context.request !== request) throw new Error("Incorrect Flight request identity");
              label += ":" + context.handlerType;
            }
            return renderServerComponent(<FlightPage label={label} />);
          };
        `,
          )}`,
        );
      }
      await Bun.write(
        join(root, "src/result.server.ts"),
        `
      import { getRequest } from "@tanstack/react-start/server";
      ${flightResult ? 'import { renderComposite, renderFlight } from "./flight-provider";' : ""}
      export async function result(data, context) {
        const request = getRequest();
        const label = context.prefix + data + ":" + request.headers.get("x-flight-proof");
        return { label, date: new Date("2026-01-02T03:04:05.000Z"),
          ${flightResult ? "node: await renderFlight(label, request), composite: await renderComposite()," : ""}
        };
      }
    `,
      );
      await Bun.write(
        join(root, action),
        `
      import { createMiddleware, createServerFn } from "@tanstack/react-start";
      import { result } from "./result.server";
      const middleware = createMiddleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { prefix: "Client middleware: " } }))
        .server(({ next, context }) => next({ context: { prefix: context.prefix + "Server middleware: " } }));
      export const ordinary = createServerFn({ method: "POST" })
        .middleware([middleware])
        .validator((data: string) => data.trim())
        .handler(({ data, context }) => result(data, context));
    `,
      );
      await Bun.write(
        join(root, "src/unreachable.functions.ts"),
        `import { createServerFn } from "@tanstack/react-start";
         export const unreachable = createServerFn().handler(() => "unreachable ordinary RPC");`,
      );
      const router = join(root, "src/router.tsx");
      const routerSource = await Bun.file(router).text();
      await Bun.write(
        router,
        routerSource
          .replace("import { Suspense }", "import { Suspense, useState }")
          .replace(
            "const plainRoute =",
            `
        import { ordinary } from "./ordinary.functions";
        ${flightResult ? 'import { CompositeComponent } from "@tanstack/react-start/rsc";' : ""}
        function Plain() {
          const [result, setResult] = useState<Awaited<ReturnType<typeof ordinary>>>();
          const loaded = plainRoute.useLoaderData();
          return <><p>{loaded.label}</p><Suspense fallback={null}><section aria-label="SSR result">{loaded.node}</section></Suspense><button onClick={async () => setResult(await ordinary({ data: " Chrome " }))}>Run ordinary RPC</button><output>{result && result.label + ":" + result.date.toISOString()}</output><Suspense fallback={null}><section aria-label="RPC result">{result?.node}</section></Suspense>
            ${
              flightResult
                ? `<section aria-label="SSR composite"><CompositeComponent src={loaded.composite} heading={(title) => <h2>{title}: SSR slot</h2>} /></section>
            <section aria-label="RPC composite">{result && <CompositeComponent src={result.composite} heading={(title) => <h2>{title}: RPC slot</h2>} />}</section>`
                : ""
            }
            <Link to="/">Open Flight</Link></>;
        }
        const plainRoute =`,
          )
          .replace(
            'component: () => <Link to="/">Open Flight</Link>,',
            'loader: () => ordinary({ data: "SSR" }), component: Plain,',
          ),
      );
      const compiler = `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`;
      const options = {
        root,
        outdir: "dist",
        flight: { entry: flight.entry },
        ...(!automatic && { serverFunctionModules: [action] }),
        rustCompiler: join(
          import.meta.dir,
          "../../../crates/forge-start-compiler/target/debug",
          compiler,
        ),
      };
      const original = await Bun.file(provider).text();
      await Bun.write(
        provider,
        `import { ordinary } from "./ordinary.functions";\n${original.replace("await Promise.resolve(7)", '(await ordinary({ data: "provider" })).label.length')}`,
      );
      await expect(buildTanStackStart(options)).rejects.toThrow(
        "registered Start action in the Flight provider graph",
      );
      await Bun.write(provider, original);
      const boundary = join(root, "src/counter.tsx");
      const boundarySource = await Bun.file(boundary).text();
      await Bun.write(boundary, `${boundarySource}\nexport * from "../counter";`);
      await expect(buildTanStackStart(options)).rejects.toThrow(
        "Flight boundary requires explicit value exports",
      );
      await Bun.write(boundary, boundarySource);
      const { serverEntry, clientEntry } = await buildTanStackStart(options);
      if (flightResult) {
        const marker = "Flight provider is outside the react-server graph";
        const rpcImplementation = "2026-01-02T03:04:05.000Z";
        let foundRpcImplementation = false;
        for (const dir of [dirname(serverEntry), dirname(clientEntry)]) {
          for (const name of await readdir(dir)) {
            if (!/\.m?js$/.test(name)) continue;
            const contents = await Bun.file(join(dir, name)).text();
            expect(contents).not.toContain("unreachable ordinary RPC");
            if (name === "flight-provider.mjs") expect(contents).toContain(marker);
            else expect(contents).not.toContain(marker);
            if (name === "flight-provider.mjs" || dir === dirname(clientEntry)) {
              expect(contents).not.toContain(rpcImplementation);
            } else {
              foundRpcImplementation ||= contents.includes(rpcImplementation);
            }
          }
        }
        expect(foundRpcImplementation).toBe(true);
      }
      if (dev) {
        await Bun.write(
          join(root, "forge.config.ts"),
          `
        import config from ${JSON.stringify(pathToFileURL(join(import.meta.dir, "forge.config.ts")).href)};
        export default { ...config, server: { port: 0 }, tanstackStart: ${JSON.stringify({
          flight: options.flight,
          rustCompiler: options.rustCompiler,
          serverFunctionModules: options.serverFunctionModules,
        })} };
      `,
        );
      }
      const server = await (dev
        ? serveStart([join(import.meta.dir, "../../../bin/forge.ts"), "dev"], root)
        : serveBuiltStart(serverEntry));
      try {
        const plain = new URL("/plain", server.url);
        const response = await fetch(plain, {
          headers: { "x-flight-proof": "ssr" },
        });
        expect(response.status).toBe(200);
        const html = await response.text();
        let slotAsset: string | undefined;
        expect(html).toContain("Client middleware: Server middleware: SSR:ssr");
        if (flightResult) {
          expect(html).toContain("<h1>Client middleware: Server middleware: SSR:ssr:router</h1>");
          expect(html.replaceAll("<!-- -->", "")).toContain(
            "<h2>Flight slot argument: SSR slot</h2>",
          );
          const slotId = createHash("sha256")
            .update("@tanstack/react-start-rsc@0.1.70/ClientSlot.js")
            .digest("hex")
            .slice(0, 24);
          slotAsset = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)]
            .map(([, href]) => href)
            .find((href) => href?.endsWith(`/flight-${slotId}.js`));
          expect(slotAsset).toMatch(
            dev ? /^\/_forge\/start\/dev-[\da-f]+\// : /^\/_forge\/start\/flight-/,
          );
        }
        const browser = await chromium.launch({
          ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}),
          timeout: 10_000,
        });
        try {
          const page = await browser.newPage({
            extraHTTPHeaders: { "x-flight-proof": "chrome" },
          });
          page.setDefaultTimeout(5_000);
          const flightRequests: string[] = [];
          const browserAssets = new Set<string>();
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("request", (request) => {
            const path = new URL(request.url()).pathname;
            browserAssets.add(path);
            if (path === "/_forge/start-flight" || path.endsWith("/flight"))
              flightRequests.push(request.url());
          });
          await page.goto(plain.href);
          if (flightResult) {
            const result = page.getByRole("region", { name: "SSR result" });
            await result
              .getByRole("heading", {
                name: "Client middleware: Server middleware: SSR:chrome:router",
              })
              .waitFor();
            await result.getByRole("button", { name: "Second: 20" }).click();
            await result.getByRole("button", { name: "Second: 21" }).waitFor();
            const composite = page.getByRole("region", {
              name: "SSR composite",
            });
            await composite
              .getByRole("heading", { name: "Flight slot argument: SSR slot" })
              .waitFor();
            await composite.getByRole("button", { name: "Second: 20" }).click();
            await composite.getByRole("button", { name: "Second: 21" }).waitFor();
            expect(browserAssets.has(slotAsset!)).toBe(true);
          }
          const rpc = page.waitForResponse((response) =>
            new URL(response.url()).pathname.startsWith("/_serverFn/"),
          );
          await page.getByRole("button", { name: "Run ordinary RPC" }).click();
          const rpcResponse = await rpc;
          expect(rpcResponse.request().method()).toBe("POST");
          expect(rpcResponse.status()).toBe(200);
          await page
            .locator("output")
            .getByText(
              "Client middleware: Server middleware: Chrome:chrome:2026-01-02T03:04:05.000Z",
            )
            .waitFor();
          if (flightResult) {
            expect(rpcResponse.headers()["content-type"]).toMatch(/^application\/x-tss-framed/);
            expect((await rpcResponse.body()).toString()).toMatch(/:I\[[^\r\n]+,"ClientSlot",\[/);
            const result = page.getByRole("region", { name: "RPC result" });
            await result
              .getByRole("heading", {
                name: "Client middleware: Server middleware: Chrome:chrome:serverFn",
              })
              .waitFor();
            await result.getByRole("button", { name: "Second: 20" }).click();
            await result.getByRole("button", { name: "Second: 21" }).waitFor();
            const composite = page.getByRole("region", {
              name: "RPC composite",
            });
            await composite
              .getByRole("heading", { name: "Flight slot argument: RPC slot" })
              .waitFor();
            await composite.getByRole("button", { name: "Second: 20" }).click();
            await composite.getByRole("button", { name: "Second: 21" }).waitFor();
            expect(flightRequests).toEqual([]);
          }
          await page.getByRole("link", { name: "Open Flight" }).click();
          await page.getByRole("button", { name: "Second: 20" }).waitFor();
          expect(errors).toEqual([]);
        } finally {
          await browser.close();
        }
      } finally {
        await server.stop();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  35_000,
);
