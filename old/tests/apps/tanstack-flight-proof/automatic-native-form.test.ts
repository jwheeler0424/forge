import { expect, test } from "bun:test";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { createTanStackFlightModules } from "../../../src/plugins/tanstack-flight-modules";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";
import config from "./forge.config";

function decodeFormState(wire: unknown) {
  const source = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    source.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { decodeFlightFormState };",
  )();
  return runtime.decodeFlightFormState(wire);
}

async function runGeneratedFlightScript(source: string) {
  const root = await mkdtemp(join(import.meta.dir, ".flight-script-"));
  try {
    const script = join(root, "flight.mjs");
    await Bun.write(script, source);
    const child = Bun.spawn(
      [process.execPath, "--no-env-file", "--conditions=react-server", script],
      {
        cwd: import.meta.dir,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    return await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test.each([
  [
    "alias mutation",
    "let alias = submit; eval('alias = other'); return statefulFlightAction(alias);",
  ],
  ["hidden helper", "eval('statefulFlightAction(submit)'); return submit;"],
  [
    "property-assigned alias with shadowed action",
    "const box = {}; box.action = submit; function invoke(submit) { eval('statefulFlightAction(box.action)'); } return box;",
  ],
  [
    "destructured alias with shadowed action",
    "const { action: alias } = { action: submit }; function invoke(submit) { eval('statefulFlightAction(alias)'); } return alias;",
  ],
  [
    "captured parameter with shadowed action",
    "function invoke(submit) { eval('value = 42'); } return submit;",
  ],
])(
  "production build rejects inline action direct eval with %s before execution",
  async (_shape, statement) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-inline-eval-"));
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      await Bun.write(
        join(root, "src/flight-provider.tsx"),
        `import { renderServerComponent } from "@tanstack/react-start/rsc";
      import { statefulFlightAction } from "forge-start:flight-functions";
      import { Counter } from "../counter";
      throw new Error("provider executed during build");
      function Provider(value) {
        async function submit(previous) { "use server"; return previous + ${_shape === "captured parameter with shadowed action" ? "value" : "1"}; }
        ${statement}
      }
      export const renderFlight = () => renderServerComponent(<><Counter initial={1} />{Provider(1)}</>);`,
      );
      await expect(
        buildTanStackStart({ root, outdir: "dist", flight: config.tanstackStart.flight }),
      ).rejects.toThrow(/eval/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each([
  ["factory", "const factory = () => statefulFlightAction; return factory()(submit);"],
  ["wrapper", "const wrap = action => statefulFlightAction(action); return wrap(submit);"],
  ["escaped helper", "consume(statefulFlightAction); return consume(submit);"],
  [
    "class getter",
    "class Box { get optIn() { return statefulFlightAction; } } const box = new Box(); return box.optIn(submit);",
  ],
  [
    "side-effectful getter",
    "let optIn = action => action; const box = { get setup() { optIn = statefulFlightAction; } }; box.setup; return optIn(submit);",
  ],
])(
  "production build rejects unproven inline action %s before execution",
  async (_shape, statement) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-inline-helper-"));
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      await Bun.write(
        join(root, "src/flight-provider.tsx"),
        `import { renderServerComponent } from "@tanstack/react-start/rsc";
      import { statefulFlightAction } from "forge-start:flight-functions";
      import { Counter } from "../counter";
      throw new Error("provider executed during build");
      function Provider() {
        async function submit(previous) { "use server"; return previous + 1; }
        ${statement}
      }
      export const renderFlight = () => renderServerComponent(<><Counter initial={1} /><Provider /></>);`,
      );
      await expect(
        buildTanStackStart({ root, outdir: "dist", flight: config.tanstackStart.flight }),
      ).rejects.toThrow(/inline action.*(helper|direct|safe)/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each([
  [false, false, false, false, false],
  [true, false, false, false, false],
  [false, true, false, false, false],
  [true, true, false, false, false],
  [false, true, true, false, false],
  [true, true, true, false, false],
  [false, false, true, true, false],
  [true, false, true, true, false],
  [false, true, true, true, false],
  [true, true, true, true, false],
  [false, true, true, true, "const"],
  [false, true, true, true, "jsx"],
  [false, true, true, true, "return"],
  [false, true, true, true, "object-jsx"],
  [false, true, true, true, "object-return"],
  [false, true, true, true, "object-read"],
  [false, true, true, true, "object-unary"],
  [false, true, true, true, "object-default"],
  [false, true, true, true, "namespace-destructure"],
  [false, true, true, true, "string-import"],
])(
  "production Flight progressively submits binary state without hydration replay (mapped: %s, transition: %s, prebound: %s, stateful opt-in: %s, inline: %s; prebound rejection: no retries within 500ms)",
  async (mapped, transition, prebound, stateful, inline) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-progressive-binary-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      if (mapped) {
        const routerPath = join(root, "src/router.tsx");
        const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
        await Bun.write(
          routerPath,
          router.replace(
            '  path: "/",\n  staleTime: Infinity,',
            '  path: "/",\n  ...nativeFormRouteOptions({ POST: ({ request, next }) => delegateNativeForm(request, next) }),\n  staleTime: Infinity,',
          ),
        );
      }
      await Promise.all([
        Bun.write(
          join(root, "src/native-form-action.ts"),
          `"use server";
        export async function increment(${prebound ? "fixed, " : ""}previous, fields) {
          globalThis.__progressiveBinaryAttempts = (globalThis.__progressiveBinaryAttempts ?? 0) + 1;
          ${prebound ? 'if (fixed !== "fixed") throw Error("Invalid binding");' : ""}
          if (fields.get("intent") !== "increment") {
            globalThis.__progressiveBinaryFailure = "Invalid intent";
            throw Error("Invalid intent");
          }
            if (!(${transition} && previous.count === 0) && (!(previous.file instanceof File) || previous.file !== previous.alias ||
              previous.file.name !== "state.txt" || previous.file.lastModified !== 123 ||
              await previous.file.text() !== "contents" || !(previous.bytes instanceof Uint16Array) ||
              previous.bytes[1] !== 257${prebound ? " || !(previous.blob instanceof Blob) || previous.blob !== previous.blobAlias || previous.bytes !== previous.bytesAlias" : ""})) {
            globalThis.__progressiveBinaryFailure = "Invalid binary state";
            throw Error("Invalid binary state");
          }
          globalThis.__progressiveBinaryCalls = (globalThis.__progressiveBinaryCalls ?? 0) + 1;
          const file = new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 });
          ${prebound ? 'const blob = new Blob(["blob"]), bytes = new Uint16Array([1, 257]);' : ""}
          return ${prebound ? "{ file, alias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes, count: previous.count + 1 }" : "{ file, alias: file, bytes: new Uint16Array([1, 257]), count: previous.count + 1 }"};
        }`,
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `
        import { renderServerComponent } from "@tanstack/react-start/rsc";
        ${stateful ? (inline === "namespace-destructure" ? 'import * as flight from "forge-start:flight-functions";' : inline === "string-import" ? 'import { "statefulFlightAction" as statefulFlightAction } from "forge-start:flight-functions";' : 'import { statefulFlightAction } from "forge-start:flight-functions";') : ""}
        import { increment } from "./native-form-action";
        import { Form } from "../counter";
        ${
          inline
            ? `
        function Provider() {
          async function submit(fixed, previous, fields) {
            "use server";
            return increment(fixed, previous, fields);
          }
          ${inline === "const" || inline === "string-import" ? "const action = statefulFlightAction(submit);" : ""}
          ${typeof inline === "string" && inline.startsWith("object-") ? "const box = { optIn: statefulFlightAction, label: 'submit' }; const alias = box;" : ""}
          ${inline === "object-read" ? "const label = box.label;" : ""}
          ${inline === "object-unary" ? "const missing = !box.label;" : ""}
          ${inline === "object-default" ? "const { optIn = statefulFlightAction } = box;" : ""}
          ${inline === "namespace-destructure" ? "const { statefulFlightAction: optIn } = flight;" : ""}
          ${inline === "return" || inline === "object-return" || inline === "object-read" || inline === "object-unary" || inline === "object-default" ? `return ${inline === "return" ? "statefulFlightAction" : inline === "object-default" ? "optIn" : "alias.optIn"}(submit);` : `return <Form action={${inline === "jsx" ? "statefulFlightAction(submit)" : inline === "object-jsx" ? "alias.optIn(submit)" : inline === "namespace-destructure" ? "optIn(submit)" : "action"}.bind(null, "fixed")} />;`}
        }
        export const renderFlight = () => ${inline === "return" || inline === "object-return" || inline === "object-read" || inline === "object-unary" || inline === "object-default" ? 'renderServerComponent(<Form action={Provider().bind(null, "fixed")} />)' : "renderServerComponent(<Provider />)"};`
            : `
        ${stateful ? "const statefulIncrement = statefulFlightAction(increment);" : ""}
        export const renderFlight = () => renderServerComponent(<Form action={${prebound ? `${stateful ? "statefulIncrement" : "increment"}.bind(null, "fixed")` : "increment"}} />);`
        }`,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
        import { useActionState, useEffect, useState } from "react";
        export function Form({ action }) {
          const file = new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 });
          ${stateful && !transition ? 'const blob = new Blob(["blob"]), bytes = new Uint16Array([1, 257]);' : ""}
          const [state, submit] = useActionState(action, ${transition ? "{ count: 0 }" : stateful ? "{ file, alias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes, count: 0 }" : "{ file, alias: file, bytes: new Uint16Array([1, 257]), count: 0 }"}, "/");
          const [hydrated, setHydrated] = useState(false);
          useEffect(() => setHydrated(true), []);
          ${prebound ? "globalThis.__progressiveBinaryState = state;" : ""}
          const valid = (${transition} && state.count === 0) || (${prebound && !stateful} && state.count > 1 ?
            state.file instanceof Blob && !(state.file instanceof File) && state.file.type === "text/plain" && state.file.name === undefined &&
            state.file.lastModified === undefined && state.alias === null && state.blob instanceof Blob && !(state.blob instanceof File) && state.blobAlias === null &&
            state.bytes instanceof Uint16Array && state.bytes === state.bytesAlias && state.bytes[1] === 257 :
            state.file instanceof File && state.file === state.alias && state.file.name === "state.txt" &&
            state.file.lastModified === 123 && state.bytes instanceof Uint16Array && state.bytes[1] === 257${prebound ? " && state.blob instanceof Blob && state.blob === state.blobAlias && state.bytes === state.bytesAlias" : ""});
          return <form action={submit}><input name="intent" value="increment" readOnly />
            <output id="binary-result">{valid ? state.count : "invalid"}</output>
            <button data-hydrated={hydrated}>Increment</button></form>;
        }`,
        ),
      ]);
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: mapped
          ? { ...flight, nativeForms: { "/": "src/native-form-action.ts#increment" } }
          : flight,
      });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
      import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
        if (new URL(request.url).pathname === "/calls") return Response.json(globalThis.__progressiveBinaryCalls ?? 0);
        if (new URL(request.url).pathname === "/attempts") return Response.json(globalThis.__progressiveBinaryAttempts ?? 0);
        if (new URL(request.url).pathname === "/failure") return Response.json(globalThis.__progressiveBinaryFailure ?? null);
        return handler.fetch(request);
      } });
      console.log(server.url.href);`,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      const url = new TextDecoder()
        .decode((await serverProcess.stdout.getReader().read()).value)
        .trim();
      browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const errors: string[] = [];
      const posts: string[] = [];
      const consoleErrors: string[] = [];
      const failedRequests: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      page.on("requestfailed", (request) => {
        if (request.method() === "POST") failedRequests.push(request.failure()?.errorText ?? "");
      });
      page.on("request", (request) => {
        if (request.method() === "POST") posts.push(request.url());
      });
      const devtools = await context.newCDPSession(page);
      await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
      await page.goto(url);
      expect(await page.locator("#binary-result").textContent()).toBe("0");
      if (prebound) expect(await page.locator("form").getAttribute("action")).toBe("/");
      if (prebound) expect(await page.locator("form").getAttribute("method")).toBe("POST");
      if (prebound) expect(await page.locator('input[name^="$ACTION_REF_"]').count()).toBe(1);
      if (!transition)
        expect(
          await page.locator(`input[name$=":forge-${prebound ? "args" : "state"}-v1"]`).count(),
        ).toBe(1);
      for (const count of prebound && !stateful ? [] : [1, 2]) {
        const response = page.waitForResponse((value) => value.request().method() === "POST");
        await page.getByRole("button", { name: "Increment" }).click();
        expect((await response).status()).toBe(200);
        expect(await page.locator("#binary-result").textContent()).toBe(String(count));
      }
      await page.route("**/*", async (route) => {
        if (route.request().method() === "POST")
          await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
        await route.continue();
      });
      const native = page.waitForResponse((value) => value.request().method() === "POST");
      await page.getByRole("button", { name: "Increment" }).click();
      expect((await native).status()).toBe(200);
      await page.locator('button[data-hydrated="true"]').waitFor();
      const nativeCount = prebound && !stateful ? 1 : 3;
      expect(await page.locator("#binary-result").textContent()).toBe(String(nativeCount));
      expect(await (await fetch(new URL("/calls", url))).json()).toBe(nativeCount);
      const enhanced = page.waitForResponse((value) => value.request().method() === "POST");
      await page.getByRole("button", { name: "Increment" }).click();
      expect((await enhanced).status()).toBe(200);
      await page.waitForFunction(
        (previous) => document.querySelector("#binary-result")?.textContent !== previous,
        String(nativeCount),
      );
      expect(await (await fetch(new URL("/calls", url))).json()).toBe(nativeCount + 1);
      expect(posts).toHaveLength(nativeCount + 1);
      expect(errors).toEqual([]);
      expect(await page.locator("#binary-result").textContent()).toBe(String(nativeCount + 1));
      if (prebound && !stateful) {
        expect(
          await page.evaluate(async () => {
            const state = Reflect.get(globalThis, "__progressiveBinaryState");
            return [
              await state.file.text(),
              state.alias == null ? null : await state.alias.text(),
              await state.blob.text(),
              state.blobAlias == null ? null : await state.blobAlias.text(),
            ];
          }),
        ).toEqual(["contents", null, "blob", null]);
        const nextEnhanced = page.waitForResponse((value) => value.request().method() === "POST");
        await page.getByRole("button", { name: "Increment" }).click();
        const failed = await nextEnhanced;
        const failedStatus = failed.status();
        const retryObservationMs = 500;
        await page.waitForTimeout(retryObservationMs);
        expect(failedStatus).toBe(500);
        expect(await (await fetch(new URL("/failure", url))).json()).toBe("Invalid binary state");
        expect(await (await fetch(new URL("/attempts", url))).json()).toBe(3);
        expect(await (await fetch(new URL("/calls", url))).json()).toBe(2);
        expect(posts).toHaveLength(3);
        expect(errors).toEqual([]);
        expect(failedRequests.filter((error) => error !== "net::ERR_ABORTED")).toEqual([]);
        expect(consoleErrors).toEqual([
          "Failed to load resource: the server responded with a status of 500 (Internal Server Error)",
          expect.stringMatching(
            /^Error: Forge Flight Server Function request failed: 500\n    at http:\/\/127\.0\.0\.1:\d+\/_forge\/start\/forge-flight-client\.js:\d+:\d+$/,
          ),
        ]);
      }
      if (stateful) {
        for (const count of [5, 6]) {
          const nextEnhanced = page.waitForResponse((value) => value.request().method() === "POST");
          await page.getByRole("button", { name: "Increment" }).click();
          expect((await nextEnhanced).status()).toBe(200);
          await page.waitForFunction(
            (expected) => document.querySelector("#binary-result")?.textContent === expected,
            String(count),
          );
          expect(await (await fetch(new URL("/calls", url))).json()).toBe(count);
        }
        expect(posts).toHaveLength(6);
        expect(errors).toEqual([]);
        expect(consoleErrors).toEqual([]);
        expect(failedRequests.filter((error) => error !== "net::ERR_ABORTED")).toEqual([]);
      }
      await context.close();
    } finally {
      await browser?.close();
      child?.kill();
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  60_000,
);

test.each([false, true])(
  "production Flight submits stable pre-bound scalar state repeatedly (mapped: %s)",
  async (mapped) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-prebound-scalar-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      if (mapped) {
        const routerPath = join(root, "src/router.tsx");
        const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
        await Bun.write(
          routerPath,
          router.replace(
            '  path: "/",\n  staleTime: Infinity,',
            '  path: "/",\n  ...nativeFormRouteOptions({ POST: ({ request, next }) => delegateNativeForm(request, next) }),\n  staleTime: Infinity,',
          ),
        );
      }
      await Promise.all([
        Bun.write(
          join(root, "src/native-form-action.ts"),
          `"use server";
          export async function increment(fixed, previous, fields) {
            const calls = globalThis.__preboundScalarCalls ?? 0;
            if (fixed !== "fixed" || previous !== calls || fields.get("intent") !== "increment") throw Error("Invalid scalar state");
            globalThis.__preboundScalarCalls = calls + 1;
            return calls + 1;
          }`,
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `import { renderServerComponent } from "@tanstack/react-start/rsc";
          import { increment } from "./native-form-action";
          import { Form } from "../counter";
          export const renderFlight = () => renderServerComponent(<Form action={increment.bind(null, "fixed")} />);`,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
          import { useActionState, useEffect, useState } from "react";
          export function Form({ action }) {
            const [state, submit] = useActionState(action, 0, "/");
            const [hydrated, setHydrated] = useState(false);
            useEffect(() => setHydrated(true), []);
            return <form action={submit}><input name="intent" value="increment" readOnly />
              <output id="scalar-result">{state}</output><button data-hydrated={hydrated}>Increment</button></form>;
          }`,
        ),
      ]);
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: mapped
          ? { ...flight, nativeForms: { "/": "src/native-form-action.ts#increment" } }
          : flight,
      });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
          const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
            if (new URL(request.url).pathname === "/calls") return Response.json(globalThis.__preboundScalarCalls ?? 0);
            return handler.fetch(request);
          } });
          console.log(server.url.href);`,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      const url = new TextDecoder()
        .decode((await serverProcess.stdout.getReader().read()).value)
        .trim();
      browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const errors: string[] = [];
      const posts: string[] = [];
      const failedRequests: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      page.on("request", (request) => {
        if (request.method() === "POST") posts.push(request.url());
      });
      page.on("requestfailed", (request) => {
        if (request.method() === "POST") failedRequests.push(request.failure()?.errorText ?? "");
      });
      const devtools = await context.newCDPSession(page);
      await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
      await page.goto(url);
      expect(await page.locator("#scalar-result").textContent()).toBe("0");
      expect(await page.locator('input[name^="$ACTION_REF_"]').count()).toBe(1);
      await page.route("**/*", async (route) => {
        if (route.request().method() === "POST")
          await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
        await route.continue();
      });
      for (const count of [1, 2, 3]) {
        const submitted = page.waitForResponse(
          (response) => response.request().method() === "POST",
        );
        await page.getByRole("button", { name: "Increment" }).click();
        expect((await submitted).status()).toBe(200);
        if (count === 1) await page.locator('button[data-hydrated="true"]').waitFor();
        await page.waitForFunction(
          (expected) => document.querySelector("#scalar-result")?.textContent === expected,
          String(count),
        );
        expect(await (await fetch(new URL("/calls", url))).json()).toBe(count);
      }
      expect(posts).toHaveLength(3);
      expect(errors).toEqual([]);
      expect(failedRequests.filter((error) => error !== "net::ERR_ABORTED")).toEqual([]);
      await context.close();
    } finally {
      await browser?.close();
      child?.kill();
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  60_000,
);

test.each([false, true])(
  "production Flight submits multiple ordinary binary bindings in Chrome (mapped: %s)",
  async (mapped) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-multi-binary-form-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      if (mapped) {
        const routerPath = join(root, "src/router.tsx");
        const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
        await Bun.write(
          routerPath,
          router.replace(
            '  path: "/",\n  staleTime: Infinity,',
            '  path: "/",\n  ...nativeFormRouteOptions({ POST: ({ request, next }) => delegateNativeForm(request, next) }),\n  staleTime: Infinity,',
          ),
        );
      }
      await Promise.all([
        Bun.write(
          join(root, "src/native-form-action.ts"),
          `"use server";
          export async function increment(first, second, last, fields) {
            if (first !== second.shared || first.file !== second.file || first.file.name !== "bound.txt" ||
              first.file.type !== "text/plain" || first.file.lastModified !== 123 || await first.file.text() !== "file" ||
              !(first.blob instanceof Blob) || first.blob.type !== "application/octet-stream" || await first.blob.text() !== "blob" ||
              !(first.bytes instanceof Uint16Array) || first.bytes[1] !== 257 || first.$forge !== "literal" ||
              last !== "last" || fields.get("value") !== "submitted") throw Error("Invalid binary arguments");
            globalThis.__multiBinaryCalls = (globalThis.__multiBinaryCalls ?? 0) + 1;
          }`,
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `
          import { renderServerComponent } from "@tanstack/react-start/rsc";
          import { increment } from "./native-form-action";
          import { Form } from "../counter";
          export const renderFlight = () => renderServerComponent(<Form action={increment} />);`,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
          import { useEffect, useState } from "react";
          export function Form({ action }) {
            const [hydrated, setHydrated] = useState(false);
            useEffect(() => setHydrated(true), []);
            const file = new File(["file"], "bound.txt", { type: "text/plain", lastModified: 123 });
            const shared = { file, blob: new Blob(["blob"], { type: "application/octet-stream" }), bytes: new Uint16Array([1, 257]), $forge: "literal" };
            return <form action={action.bind(null, shared, { shared, file }, "last")}>
              <input name="value" value="submitted" readOnly /><button data-hydrated={hydrated}>Submit binary</button>
            </form>;
          }`,
        ),
      ]);
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: mapped
          ? { ...flight, nativeForms: { "/": "src/native-form-action.ts#increment" } }
          : flight,
      });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
        import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
        const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
          if (new URL(request.url).pathname === "/calls") return Response.json(globalThis.__multiBinaryCalls ?? 0);
          return handler.fetch(request);
        } });
        console.log(server.url.href);`,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      const url = new TextDecoder()
        .decode((await serverProcess.stdout.getReader().read()).value)
        .trim();
      browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(8_000);
      const errors: string[] = [];
      const posts: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        if (request.method() === "POST") posts.push(request.url());
      });
      const devtools = await context.newCDPSession(page);
      await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
      await page.goto(url);
      expect(await page.locator('input[name$=":forge-args-v1"]').count()).toBe(1);
      expect(await page.locator('input[name="$ACTION_KEY"]').count()).toBe(0);
      await page.route("**/*", async (route) => {
        if (route.request().method() === "POST")
          await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
        await route.continue();
      });
      const native = page.waitForResponse((response) => response.request().method() === "POST");
      await page.getByRole("button", { name: "Submit binary" }).click();
      expect((await native).status()).toBe(200);
      await page.locator('button[data-hydrated="true"]').waitFor();
      expect(await (await fetch(new URL("/calls", url))).json()).toBe(1);
      const enhanced = page.waitForResponse((response) => response.request().method() === "POST");
      await page.getByRole("button", { name: "Submit binary" }).click();
      expect((await enhanced).status()).toBe(200);
      await expect.poll(async () => (await fetch(new URL("/calls", url))).json()).toBe(2);
      expect(posts).toHaveLength(2);
      expect(errors).toEqual([]);
      await context.close();
    } finally {
      await browser?.close();
      child?.kill();
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  60_000,
);

test.each([false, true])(
  "Forge submits ordinary bound forms in Chrome (mapped: %s)",
  async (mapped) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-bound-form-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const routerPath = join(root, "src/router.tsx");
      const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
      const packagePath = join(root, "package.json");
      const packageJson = await Bun.file(packagePath).json();
      await Promise.all([
        Bun.write(
          join(root, "src/native-form-action.ts"),
          `"use server";
        export async function increment(first, second, data) {
          if (first !== "first" || second.label !== "second" || data.get("value") !== "submitted") throw Error("Invalid arguments");
          if (!(second.date instanceof Date) || second.date.toISOString() !== "2024-01-02T03:04:05.000Z" || !(second.map instanceof Map) || second.map.get("key") !== "value") throw Error("Invalid rich arguments");
          const upload = data.get("upload");
          if (!(upload instanceof File) || upload.name !== "bound.txt" || await upload.text() !== "contents") throw Error("Invalid upload");
          globalThis.__boundFormCalls = (globalThis.__boundFormCalls ?? 0) + 1;
        }`,
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `
        import { renderServerComponent } from "@tanstack/react-start/rsc";
        import { increment } from "./native-form-action";
        import { Form } from "../counter";
        export const renderFlight = () => renderServerComponent(<Form action={increment} />);`,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
        import { useEffect, useState } from "react";
        export function Form({ action }) {
          const [hydrated, setHydrated] = useState(false);
          useEffect(() => setHydrated(true), []);
          return <form action={action.bind(null, "first", { label: "second", date: new Date("2024-01-02T03:04:05.000Z"), map: new Map([["key", "value"]]) })}>
            <input name="value" value="submitted" readOnly /><input name="upload" type="file" /><button data-hydrated={hydrated}>Submit bound</button>
          </form>;
        }`,
        ),
        Bun.write(
          packagePath,
          JSON.stringify({
            ...packageJson,
            imports: {
              "#bound-handler": {
                browser: "./src/bound-handler.browser.ts",
                default: "./src/bound-handler.server.ts",
              },
            },
          }),
        ),
        Bun.write(join(root, "src/bound-handler.browser.ts"), "export const options = {};"),
        Bun.write(
          join(root, "src/bound-handler.server.ts"),
          `${mapped ? 'import { delegateNativeForm } from "forge-start:native-forms";' : ""}
        const handlers = { POST: ({ request, next }) => request.headers.has("x-terminal")
          ? new Response("owned", { status: 202 }) : ${mapped ? "delegateNativeForm(request, next)" : "next()"} };
        export const options = Object.fromEntries([["server", { handlers }]]);`,
        ),
        Bun.write(
          routerPath,
          `import { options as boundOptions } from "#bound-handler";\n${router}`.replace(
            '  path: "/",\n  staleTime: Infinity,',
            '  path: "/",\n  ...boundOptions,\n  staleTime: Infinity,',
          ),
        ),
      ]);
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: mapped
          ? { ...flight, nativeForms: { "/": "src/native-form-action.ts#increment" } }
          : flight,
      });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
      import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
        if (new URL(request.url).pathname === "/calls") return Response.json(globalThis.__boundFormCalls ?? 0);
        return handler.fetch(request);
      } });
      console.log(server.url.href);`,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      const output = await serverProcess.stdout.getReader().read();
      const url = new TextDecoder().decode(output.value).trim();
      const browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      try {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        page.setDefaultTimeout(8_000);
        await page.goto(url);
        expect(await page.locator('input[name="$ACTION_KEY"]').count()).toBe(0);
        expect(await page.locator('input[name^="$ACTION_REF_"]').count()).toBe(1);
        const entries: [string, string][] = [];
        for (const input of await page.locator('form input:not([type="file"])').all()) {
          const name = await input.getAttribute("name");
          if (name) entries.push([name, (await input.getAttribute("value")) ?? ""]);
        }
        const reference = entries.find(([name]) => name.startsWith("$ACTION_REF_"))![0];
        const prefix = "$ACTION_" + reference.slice(12) + ":";
        const makeBody = () => {
          const body = new FormData();
          for (const [name, value] of entries) body.append(name, value);
          body.set("upload", new File(["contents"], "bound.txt"));
          return body;
        };
        const send = (body: FormData, headers: Record<string, string> = {}) =>
          fetch(url, {
            method: "POST",
            body,
            headers: { origin: new URL(url).origin, ...headers },
          });
        expect((await send(makeBody(), { "x-terminal": "yes" })).status).toBe(202);
        const invalid: {
          status: number;
          headers?: Record<string, string>;
          mutate?: (body: FormData) => void;
        }[] = [
          { status: 403, headers: { origin: "https://invalid.example" } },
          { status: 403, headers: { "sec-fetch-site": "cross-site" } },
          { status: 400, mutate: (body: FormData) => body.append(reference, "") },
          { status: 400, mutate: (body: FormData) => body.set("$ACTION_KEY", "invalid") },
          {
            status: 400,
            mutate: (body: FormData) => body.set(prefix + "1", JSON.stringify(Array(33).fill("x"))),
          },
          {
            status: 400,
            mutate: (body: FormData) => body.set(prefix + "1", '["first",{"constructor":{}}]'),
          },
          { status: 400, mutate: (body: FormData) => body.set(prefix + "1", '["first","$9"]') },
          {
            status: 400,
            mutate: (body: FormData) =>
              body.set(
                prefix + "1",
                JSON.stringify(["first", { nested: Array.from({ length: 17_000 }, () => 1) }]),
              ),
          },
          {
            status: mapped ? 400 : 404,
            mutate: (body: FormData) =>
              body.set(prefix + "0", JSON.stringify({ id: "forge:action#unknown", bound: "$@1" })),
          },
          { status: 400, mutate: (body: FormData) => body.set(prefix + "forge-state-v1", "{}") },
          {
            status: 400,
            mutate: (body: FormData) => {
              for (let index = 0; index < 130; index++) body.append("field" + index, "x");
            },
          },
        ];
        for (const probe of invalid) {
          const body = makeBody();
          probe.mutate?.(body);
          expect((await send(body, probe.headers)).status).toBe(probe.status);
          expect(await (await fetch(new URL("/calls", url))).json()).toBe(0);
        }
        await page.locator('input[type="file"]').setInputFiles({
          name: "bound.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("contents"),
        });
        const posted = page.waitForResponse((response) => response.request().method() === "POST");
        await page.getByRole("button", { name: "Submit bound" }).click();
        const response = await posted;
        expect(response.status()).toBe(200);
        expect(await response.text()).not.toContain("globalThis.__forgeNativeFormState=");
        expect(await (await fetch(new URL("/calls", url))).json()).toBe(1);
        await context.close();
        const json = await send(makeBody(), { accept: "application/json" });
        expect(json.status).toBe(200);
        expect(json.headers.get("cache-control")).toBe("no-store");
        expect(await json.json()).toBeNull();
        expect(await (await fetch(new URL("/calls", url))).json()).toBe(2);
        const tampered = await browser.newPage();
        tampered.setDefaultTimeout(8_000);
        await tampered.goto(url);
        await tampered.locator('button[data-hydrated="true"]').waitFor();
        await tampered.locator('input[type="file"]').setInputFiles({
          name: "bound.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("contents"),
        });
        let changed = false;
        await tampered.route("**/*", async (route) => {
          const request = route.request();
          if (request.method() !== "POST") return route.continue();
          const body = request.postDataBuffer()!.toString();
          const altered = body.replace('"second"', '"$@999"');
          changed = altered !== body;
          await route.continue({ postData: altered });
        });
        const rejected = tampered.waitForResponse((result) => result.request().method() === "POST");
        await tampered.getByRole("button", { name: "Submit bound" }).click();
        expect((await rejected).status()).toBe(400);
        expect(changed).toBe(true);
        expect(await (await fetch(new URL("/calls", url))).json()).toBe(2);
        await tampered.close();
        if (mapped) {
          const terminal = await browser.newPage();
          terminal.setDefaultTimeout(8_000);
          await terminal.goto(url);
          await terminal.locator('button[data-hydrated="true"]').waitFor();
          await terminal.route("**/*", async (route) => {
            const request = route.request();
            await route.continue({
              headers:
                request.method() === "POST"
                  ? { ...request.headers(), "x-terminal": "yes" }
                  : request.headers(),
            });
          });
          const response = terminal.waitForResponse(
            (result) => result.request().method() === "POST",
          );
          await terminal.getByRole("button", { name: "Submit bound" }).click();
          const terminalResponse = await response;
          expect(new URL(terminalResponse.url()).pathname).toBe("/");
          expect(terminalResponse.status()).toBe(202);
          expect(await terminalResponse.text()).toBe("owned");
          expect(await (await fetch(new URL("/calls", url))).json()).toBe(2);
          await terminal.close();
        }
        const hydrated = await browser.newPage();
        hydrated.setDefaultTimeout(8_000);
        const errors: string[] = [];
        const posts: string[] = [];
        hydrated.on("pageerror", (error) => errors.push(error.message));
        hydrated.on("request", (request) => {
          if (request.method() === "POST") posts.push(request.url());
        });
        await hydrated.goto(url);
        await hydrated.locator('button[data-hydrated="true"]').waitFor();
        await hydrated.locator('input[type="file"]').setInputFiles({
          name: "bound.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("contents"),
        });
        const enhanced = hydrated.waitForResponse((result) => result.request().method() === "POST");
        await hydrated.getByRole("button", { name: "Submit bound" }).click();
        const enhancedResponse = await enhanced;
        expect(enhancedResponse.status()).toBe(200);
        if (mapped) expect(new URL(enhancedResponse.url()).pathname).toBe("/");
        await expect.poll(async () => (await fetch(new URL("/calls", url))).json()).toBe(3);
        await hydrated.reload();
        await hydrated.locator('button[data-hydrated="true"]').waitFor();
        expect(await (await fetch(new URL("/calls", url))).json()).toBe(3);
        expect(posts).toHaveLength(1);
        expect(errors).toEqual([]);
        await hydrated.close();
      } finally {
        await browser.close();
      }
    } finally {
      child?.kill();
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([false, true, "parenthesized parent"] as const)(
  "Flight streams a gated action-free route in an action-capable build (router variant: %s)",
  async (routerVariant) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-route-stream-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    let url: string | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const routerPath = join(root, "src/router.tsx");
      const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
      await Promise.all([
        Bun.write(
          routerPath,
          `import "./stream.css";\nimport { getRouter as streamText } from "./stream-helper";\n${router}`
            .replace("import { Suspense,", "import { use, Suspense,")
            .replace(
              "const plainRoute = createRoute({",
              `function DeferredStream() {
              use((globalThis.__flightStreamGate ??= { promise: Promise.resolve() }).promise);
              const [count, setCount] = useState(0);
              const rootRoute = { label: "stream resolved" };
              return <button className="stream-probe" onClick={() => setCount(count + 1)}>{streamText(rootRoute.label)} {count}</button>;
            }
            const streamRoute = createRoute({
              getParentRoute: () => rootRoute,
              path: "/stream",
              component: () => <Suspense fallback={<p>stream pending</p>}><DeferredStream /></Suspense>,
            });
            const plainRoute = createRoute({`,
            )
            .replace("      plainRoute,", "      plainRoute,\n      streamRoute,")
            .replaceAll(
              "getParentRoute: () => rootRoute",
              routerVariant === "parenthesized parent"
                ? "getParentRoute: () => ((rootRoute))"
                : "getParentRoute: () => rootRoute",
            ),
        ),
        Bun.write(join(root, "src/stream.css"), ".stream-probe { color: rgb(34, 56, 78); }"),
        Bun.write(
          join(root, "src/stream-helper.ts"),
          "export function getRouter(routesById) { const loadFlight = routesById; return loadFlight; }",
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `import { renderServerComponent } from "@tanstack/react-start/rsc";
        import { getStartContext } from "@tanstack/start-storage-context";
        import { increment } from "./native-form-action";
        import { Form } from "../counter";
        export const renderFlight = async () => {
          const context = getStartContext();
          await Promise.resolve();
          if (getStartContext() !== context || context.request.headers.get("x-flight-request") !== "action") throw new Error("Incorrect Flight request context");
          globalThis.__flightProviderCalled.resolve();
          return renderServerComponent(<Form action={increment} />);
        };`,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
        import { use } from "react";
        export function Form({ action }) { use(globalThis.__flightStreamGate.promise); return <form action={action}><button>Submit</button></form>; }`,
        ),
      ]);
      if (routerVariant === true) {
        await Bun.write(join(root, "src/router-core.tsx"), await Bun.file(routerPath).text());
        await Bun.write(routerPath, 'export { getRouter } from "./router-core";');
      }
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({ root, outdir: "dist", flight });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
        import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
        globalThis.__flightStreamGate = Promise.withResolvers();
        globalThis.__flightProviderCalled = Promise.withResolvers();
        const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
          if (new URL(request.url).pathname === "/provider-called") return globalThis.__flightProviderCalled.promise.then(() => new Response("called"));
          if (new URL(request.url).pathname === "/release") {
            globalThis.__flightStreamGate.resolve();
            return new Response("released");
          }
          if (new URL(request.url).pathname === "/shutdown") {
            setTimeout(() => server.stop(true), 10);
            return new Response("stopping");
          }
          return handler.fetch(request);
        } });
        console.log(server.url.href);
      `,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      const output = await serverProcess.stdout.getReader().read();
      url = new TextDecoder().decode(output.value).trim();
      let actionResponseReceived = false;
      const actionResponse = fetch(url, { headers: { "x-flight-request": "action" } }).then(
        (response) => {
          actionResponseReceived = true;
          return response;
        },
      );
      await fetch(new URL("/provider-called", url), { signal: AbortSignal.timeout(5_000) });
      const response = await Promise.race([
        fetch(new URL("/stream", url)),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("shell did not stream")), 5_000),
        ),
      ]);
      const reader = response.body!.getReader();
      const first = await reader.read();
      expect(new TextDecoder().decode(first.value)).toContain("stream pending");
      expect(actionResponseReceived).toBe(false);
      browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      const page = await browser.newPage();
      page.setDefaultTimeout(8_000);
      await page.goto(new URL("/stream", url).href, { waitUntil: "commit" });
      await page.getByText("stream pending").waitFor();
      await fetch(new URL("/release", url));
      expect(await (await actionResponse).text()).toContain("<form");
      expect(
        await new Response(
          new ReadableStream({
            async pull(controller) {
              const chunk = await reader.read();
              if (chunk.done) controller.close();
              else controller.enqueue(chunk.value);
            },
          }),
        ).text(),
      ).toContain("stream resolved");
      const button = page.locator(".stream-probe");
      await button.waitFor();
      expect(await button.evaluate((element) => getComputedStyle(element).color)).toBe(
        "rgb(34, 56, 78)",
      );
      await button.click();
      expect(await button.textContent()).toBe("stream resolved 1");
    } finally {
      await browser?.close();
      if (url && child) {
        await fetch(new URL("/release", url));
        await fetch(new URL("/shutdown", url));
      }
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([
  "provider",
  "loader",
  "consumer action",
  "dependency registration",
  "invoked route loader",
  "escaped route loader",
  "root children loader",
  "parenthesized root children loader",
  "nested root alias loader",
  "nested child alias loader",
  "router lookup loader",
  "local router loader",
  "escaped local router loader",
  "reused router factory loader",
  "imported router loader",
  "imported nested router loader",
  "virtual imported router loader",
  "large suspended form",
] as const)(
  "Flight buffers when %s can run after the shell decision",
  async (mode) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-late-provider-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    let url: string | undefined;
    try {
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const packagePath = join(root, "package.json");
      const packageJson = await Bun.file(packagePath).json();
      const routerPath = join(root, "src/router.tsx");
      const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
      await Promise.all([
        Bun.write(
          packagePath,
          JSON.stringify({
            ...packageJson,
            imports: {
              "#late-provider": {
                browser: "./src/late-provider.browser.ts",
                default: "./src/late-provider.server.ts",
              },
            },
          }),
        ),
        Bun.write(
          join(root, "src/late-provider.browser.ts"),
          "export const renderFlight = () => Promise.reject(new Error('server only'));",
        ),
        Bun.write(
          join(root, "src/late-provider.server.ts"),
          'export { renderFlight } from "./flight-provider";',
        ),
        Bun.write(
          join(root, "src/late-route.ts"),
          `import { getRouter as createLocalRouter } from "${mode === "virtual imported router loader" ? "#tanstack-router-entry" : mode === "imported nested router loader" ? "./router-core" : "./router"}"; export const lateLoad = () => createLocalRouter().routesById["/"].options.loader({ abortController: new AbortController() });`,
        ),
        Bun.write(
          join(root, "src/node_modules/late-actions/package.json"),
          JSON.stringify({
            name: "late-actions",
            type: "module",
            exports: "./index.js",
            imports: { "#implementation": "./action.js" },
          }),
        ),
        Bun.write(
          join(root, "src/node_modules/late-actions/index.js"),
          'export { increment } from "#implementation";',
        ),
        Bun.write(
          join(root, "src/node_modules/late-actions/action.js"),
          `
        import { registerFlightServerFunction } from "forge-start:flight-functions";
        export const increment = registerFlightServerFunction("late-increment", async () => 1);`,
        ),
        Bun.write(
          routerPath,
          `${mode === "provider" ? 'import { renderFlight } from "#late-provider";\n' : mode === "consumer action" ? 'import { increment } from "./native-form-action";\n' : mode === "imported router loader" || mode === "imported nested router loader" || mode === "virtual imported router loader" ? 'import { lateLoad } from "./late-route";\n' : ""}${router}`
            .replace(
              "  createRouter,",
              mode === "router lookup loader"
                ? "  createRouter,\n  useRouter,"
                : mode === "local router loader" || mode === "escaped local router loader"
                  ? "  createRouter,\n  createRouter as assembleLocalRouter,"
                  : "  createRouter,",
            )
            .replace("import { Suspense,", "import { use, Suspense,")
            .replace(
              "const plainRoute = createRoute({",
              `
              ${mode === "escaped route loader" ? "const escape = { addChildren(routes) { globalThis.__escapedRoute = routes[0]; } }; escape.addChildren([indexRoute]);" : ""}
                ${mode === "nested root alias loader" ? "const rootHolder = { nested: { route: rootRoute } };" : ""}
              ${mode === "nested child alias loader" ? "const childHolder = () => ({ nested: { route: plainRoute } });" : ""}
          function LateProvider() {
                ${mode === "router lookup loader" ? "const router = useRouter();" : ""}
              ${mode === "local router loader" || mode === "escaped local router loader" ? `const localRouter = assembleLocalRouter({ routeTree: rootRoute.addChildren([indexRoute]) });${mode === "escaped local router loader" ? " globalThis.__lateRouter = localRouter;" : ""}` : ""}
            globalThis.__lateStarted.resolve();
            use(globalThis.__lateGate.promise);
              ${mode === "consumer action" ? "return <form action={increment}><button>Submit</button></form>;" : `return use(globalThis.__lateResult ??= ${mode === "invoked route loader" ? "indexRoute.options.loader({ abortController: new AbortController() })" : mode === "escaped route loader" ? "globalThis.__escapedRoute.options.loader({ abortController: new AbortController() })" : mode === "root children loader" ? "rootRoute.children[0].options.loader({ abortController: new AbortController() })" : mode === "parenthesized root children loader" ? "(rootRoute).children[0].options.loader({ abortController: new AbortController() })" : mode === "nested root alias loader" ? "rootHolder.nested.route.children[0].options.loader({ abortController: new AbortController() })" : mode === "nested child alias loader" ? "childHolder().nested.route.options.getParentRoute().children[0].options.loader({ abortController: new AbortController() })" : mode === "router lookup loader" ? 'router.routesById["/"].options.loader({ abortController: new AbortController() })' : mode === "local router loader" ? 'localRouter.routesById["/"].options.loader({ abortController: new AbortController() })' : mode === "escaped local router loader" ? 'globalThis.__lateRouter.routesById["/"].options.loader({ abortController: new AbortController() })' : mode === "reused router factory loader" ? 'getRouter().routesById["/"].options.loader({ abortController: new AbortController() })' : mode === "imported router loader" || mode === "imported nested router loader" || mode === "virtual imported router loader" ? "lateLoad()" : `${mode === "provider" ? "renderFlight" : "loadFlight"}()`});`}
          }
          const lateRoute = createRoute({
            getParentRoute: () => rootRoute,
            path: "/late",
            component: () => <Suspense fallback={<p>late pending</p>}><LateProvider /></Suspense>,
          });
          const plainRoute = createRoute({`,
            )
            .replace("      plainRoute,", "      plainRoute,\n      lateRoute,")
            .replaceAll(
              "getParentRoute: () => rootRoute",
              mode === "parenthesized root children loader"
                ? "getParentRoute: () => ((rootRoute))"
                : "getParentRoute: () => rootRoute",
            ),
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `
        import { renderServerComponent } from "@tanstack/react-start/rsc";
        import { increment } from ${JSON.stringify(mode === "dependency registration" ? "late-actions" : "./native-form-action")};
        import { Form } from "../counter";
        export const renderFlight = () => renderServerComponent(<Form action={increment} />);`,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `"use client";
        import { useActionState } from "react";
        export function Form({ action }) {
          const [state, submit] = useActionState(action, 0);
          return <form action={submit}>${mode === "large suspended form" ? '<p>{"x".repeat(30_000)}</p>' : ""}<input name="intent" value="increment" readOnly /><output>{state}</output><button>Submit</button></form>;
        }`,
        ),
      ]);
      if (mode === "imported nested router loader") {
        await Bun.write(join(root, "src/router-core.tsx"), await Bun.file(routerPath).text());
        await Bun.write(routerPath, 'export { getRouter } from "./router-core";');
      }
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({ root, outdir: "dist", flight });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
      import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
      globalThis.__lateStarted = Promise.withResolvers();
      globalThis.__lateGate = Promise.withResolvers();
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/started") return globalThis.__lateStarted.promise.then(() => new Response("started"));
        if (path === "/release") { globalThis.__lateGate.resolve(); return new Response("released"); }
        if (path === "/shutdown") { setTimeout(() => server.stop(true), 10); return new Response("stopping"); }
        return handler.fetch(request);
      } });
      console.log(server.url.href);
    `,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      url = new TextDecoder().decode((await serverProcess.stdout.getReader().read()).value).trim();
      browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      const context = await browser.newContext();
      const page = await context.newPage();
      const devtools = await context.newCDPSession(page);
      await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
      const navigation = page.goto(new URL("/late", url).href).then(
        () => undefined,
        (error) => error,
      );
      const response = fetch(new URL("/late", url));
      await fetch(new URL("/started", url), { signal: AbortSignal.timeout(5_000) });
      expect(
        await Promise.race([
          response.then(() => "responded"),
          Bun.sleep(200).then(() => "waiting"),
        ]),
      ).toBe("waiting");
      await fetch(new URL("/release", url));
      expect(await (await response).text()).toContain("<form");
      const navigationError = await navigation;
      if (navigationError) throw navigationError;
      expect(await page.locator("form").isVisible()).toBe(true);
      if (
        mode === "root children loader" ||
        mode === "parenthesized root children loader" ||
        mode === "nested root alias loader" ||
        mode === "nested child alias loader" ||
        mode === "large suspended form"
      ) {
        const submitted = page.waitForResponse((result) => result.request().method() === "POST");
        await page.locator("form button").click();
        expect((await submitted).status()).toBe(200);
        expect(await page.locator("form output").textContent()).toBe("1");
      }
    } finally {
      await browser?.close();
      if (url && child) {
        await fetch(new URL("/release", url)).catch(() => undefined);
        await fetch(new URL("/shutdown", url)).catch(() => undefined);
      }
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("Flight hydrated multipart arguments are bounded before action execution", async () => {
  const generated = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const [output, error, exit] = await runGeneratedFlightScript(`${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (...args) => {
      if (args.length !== 33 || args.at(-1).get("value") !== "submitted") throw Error("Invalid arguments");
      calls++;
    });
    sealFlightServerFunctions();
    const send = async (args, options = {}) => {
      const body = new FormData();
      body.set("0", JSON.stringify([...args, "$K1"]));
      body.set("_1_value", "submitted");
      if (options.duplicate) body.append("0", "[]");
      if (options.reserved) body.set("_1_$ACTION_KEY", "p/form");
      if (options.marker) body.append("$ACTION_FORGE_ARGUMENTS", options.marker);
      if (options.duplicateMarker) body.append("$ACTION_FORGE_ARGUMENTS", "1");
      if (options.conflictingMarker) body.append("$ACTION_FORGE_PROJECTION", "1");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: options.origin ?? "https://example.test", "x-forge-flight-action": options.id ?? "forge:action#submit" }, body,
      }));
      return [response.status, calls];
    };
    const valid = Array(32).fill("value");
    let deep = "value";
    for (let index = 0; index < 262; index++) deep = [deep];
    const results = [];
    results.push(await send(Array(33).fill("value")));
    results.push(await send([{ constructor: {} }]));
    results.push(await send(["$@999"]));
    results.push(await send([Array(17000).fill(1)]));
    results.push(await send([deep]));
    results.push(await send(valid, { duplicate: true }));
    results.push(await send(valid, { reserved: true }));
    results.push(await send([valid], { marker: "2" }));
    results.push(await send([valid], { marker: "1", duplicateMarker: true }));
    results.push(await send([valid], { marker: "1", conflictingMarker: true }));
    results.push(await send([Array(33).fill("value")], { marker: "1" }));
    results.push(await send([[{ $forge: ["Map", "invalid"] }, "value"]], { marker: "1" }));
    results.push(await send(valid, { origin: "https://invalid.example" }));
    results.push(await send(valid, { id: "forge:action#unknown" }));
    results.push(await send(valid));
    console.log(JSON.stringify(results));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual([
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [400, 0],
    [403, 0],
    [404, 0],
    [200, 1],
  ]);
});

test("Flight registered form dispatch leaves ordinary multipart uploads untouched", async () => {
  const generated = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const [output, error, exit] = await runGeneratedFlightScript(`
    ${generated}
    sealFlightServerFunctions();
    const body = new FormData();
    body.set("$ACTION_KEY", "ordinary value");
    body.set("upload", new File(["x".repeat(128 * 1024)], "hello.txt", { type: "text/plain" }));
    const request = new Request("https://example.test/", { method: "POST", body });
    const result = await dispatchRegisteredNativeForm(request);
    const bodyUsed = request.bodyUsed;
    const submitted = await request.formData();
    const upload = submitted.get("upload");
    console.log(JSON.stringify({ handled: result.handled, status: result.response?.status, bodyUsed, key: submitted.get("$ACTION_KEY"), size: upload.size, contents: (await upload.text()) === "x".repeat(128 * 1024) }));
  `);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    handled: false,
    bodyUsed: false,
    key: "ordinary value",
    size: 128 * 1024,
    contents: true,
  });
});

test("Flight multipart inspection accepts a slow action with its context exactly once", async () => {
  const generation = "0123456789abcdef0123456789abcdef";
  const generated = createTanStackFlightModules({
    root: import.meta.dir,
    boundaries: [],
    generation,
  }).source("rsc", "forge-start:flight-functions");
  const [output, error, exit] = await runGeneratedFlightScript(
    String.raw`import { AsyncLocalStorage } from "node:async_hooks";
      ${generated}
      const context = new AsyncLocalStorage();
      let calls = 0;
      let received;
      registerFlightServerFunction("submit", async (fields) => {
        calls++;
        const upload = fields.get("upload");
        received = { context: context.getStore(), message: fields.get("message"), name: upload.name, contents: await upload.text() };
      });
      sealFlightServerFunctions();
      const encoder = new TextEncoder();
      const stream = new ReadableStream({ start(controller) {
        controller.enqueue(encoder.encode('--example\r\nContent-Disposition: form-data; name="message"\r\n\r\nhello\r\n'));
        controller.enqueue(encoder.encode('--example\r\nContent-Disposition: form-data; name="upload"; filename="hello.txt"\r\nContent-Type: text/plain\r\n\r\nfile contents\r\n'));
        setTimeout(() => {
          controller.enqueue(encoder.encode('--example\r\nContent-Disposition: form-data; name="$ACTION_ID_forge:action:${generation}#submit"\r\n\r\n\r\n--example--\r\n'));
          controller.close();
        }, 1_200);
      } });
      const request = new Request("https://example.test/", {
        method: "POST", headers: { origin: "https://example.test", "content-type": "multipart/form-data; boundary=example" }, body: stream, duplex: "half",
      });
      const result = await context.run("forwarded", () => dispatchRegisteredNativeForm(request));
      console.log(JSON.stringify({ handled: result.handled, direct: result.direct, status: result.response?.status, calls, received }));`,
  );
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    handled: true,
    direct: true,
    calls: 1,
    received: {
      context: "forwarded",
      message: "hello",
      name: "hello.txt",
      contents: "file contents",
    },
  });
});

test("Flight multipart inspection accepts the exact recognized body limit", async () => {
  const generated = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const [output, error, exit] = await runGeneratedFlightScript(String.raw`${generated}
      let calls = 0;
      registerFlightServerFunction("submit", async () => { calls++; });
      sealFlightServerFunctions();
      const encoder = new TextEncoder();
      const prefix = '--example\r\nContent-Disposition: form-data; name="$ACTION_ID_forge:action#submit"\r\n\r\n\r\n--example\r\nContent-Disposition: form-data; name="padding"\r\n\r\n';
      const suffix = '\r\n--example--\r\n';
      const results = [];
      for (const [size, split] of [[65_535, 32_768], [65_536, 32_768], [65_536, 65_536], [65_537, 32_768], [65_537, 65_536]]) {
        const bytes = encoder.encode(prefix + 'x'.repeat(size - prefix.length - suffix.length) + suffix);
        const stream = new ReadableStream({ start(controller) {
          controller.enqueue(bytes.subarray(0, split));
          if (split < bytes.length) controller.enqueue(bytes.subarray(split));
          controller.close();
        } });
        const request = new Request("https://example.test/", {
          method: "POST", headers: { origin: "https://example.test", "content-type": "multipart/form-data; boundary=example" }, body: stream, duplex: "half",
        });
        const result = await dispatchRegisteredNativeForm(request);
        results.push({ size: bytes.length, handled: result.handled, direct: result.direct, status: result.response?.status });
      }
      console.log(JSON.stringify({ results, calls }));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    results: [
      { size: 65_535, handled: true, direct: true },
      { size: 65_536, handled: true, direct: true },
      { size: 65_536, handled: true, direct: true },
      { size: 65_537, handled: true, status: 413 },
      { size: 65_537, handled: true, status: 413 },
    ],
    calls: 3,
  });
});

test("Flight multipart inspection passes through an ordinary long header", async () => {
  const generated = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const [output, error, exit] = await runGeneratedFlightScript(`${generated}
      const body = '--example\\r\\nX-Long: ' + 'x'.repeat(70_000) + '\\r\\nContent-Disposition: form-data; name="message"\\r\\n\\r\\nordinary\\r\\n--example--\\r\\n';
      const encoded = new TextEncoder().encode(body);
      const stream = new ReadableStream({ start(controller) { controller.enqueue(encoded.subarray(0, 69_000)); controller.enqueue(encoded.subarray(69_000)); controller.close(); } });
      const request = new Request("https://example.test/", {
        method: "POST", headers: { "content-type": "multipart/form-data; boundary=example" }, body: stream, duplex: "half",
      });
      const result = await dispatchRegisteredNativeForm(request);
      console.log(JSON.stringify({ handled: result.handled, status: result.response?.status, bodyUsed: request.bodyUsed, intact: await request.text() === body }));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({ handled: false, bodyUsed: false, intact: true });
});

test("Flight multipart inspection bounds chunked and stalled ordinary requests", async () => {
  const generated = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const [output, error, exit] = await runGeneratedFlightScript(String.raw`${generated}
      let calls = 0;
      registerFlightServerFunction("submit", async () => { calls++; });
      sealFlightServerFunctions();
      const encoder = new TextEncoder();
      const headers = { origin: "https://example.test", "content-type": "multipart/form-data; boundary=example" };
      const prefix = '--example\r\nContent-Disposition: form-data; name="upload"\r\n\r\n';
      const suffix = '\r\n--example\r\nContent-Disposition: form-data; name="$ACTION_ID_forge:action#submit"\r\n\r\n\r\n--example--\r\n';
      const body = prefix + 'x'.repeat(128 * 1024) + suffix;
      const encoded = encoder.encode(body);
      let pulls = 0;
      let offset = 0;
      const stream = new ReadableStream({ pull(controller) {
        pulls++;
        controller.enqueue(encoded.subarray(offset, offset + 4096));
        offset += 4096;
        if (offset >= encoded.length) controller.close();
      } }, { highWaterMark: 0 });
      const request = new Request("https://example.test/", { method: "POST", headers, body: stream, duplex: "half" });
      const result = await dispatchRegisteredNativeForm(request);
      const inspectedPulls = pulls;
      const bodyUsed = request.bodyUsed;
      const intact = await request.text() === body;

      let stalledController;
      const stalled = new ReadableStream({ start(controller) {
        stalledController = controller;
        controller.enqueue(encoder.encode(prefix));
      } });
      const stalledRequest = new Request("https://example.test/", { method: "POST", headers, body: stalled, duplex: "half" });
      const started = Date.now();
      const stalledResult = await dispatchRegisteredNativeForm(stalledRequest);
      const elapsed = Date.now() - started;
      const stalledUsed = stalledRequest.bodyUsed;
      stalledController.enqueue(encoder.encode('ordinary\r\n--example--\r\n'));
      stalledController.close();
      const stalledIntact = await stalledRequest.text() === prefix + 'ordinary\r\n--example--\r\n';
      console.log(JSON.stringify({ handled: result.handled, bodyUsed, intact, inspectedPulls, stalledHandled: stalledResult.handled, stalledUsed, stalledIntact, elapsed, calls }));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  const result = JSON.parse(output);
  expect(result).toMatchObject({
    handled: false,
    bodyUsed: false,
    intact: true,
    stalledHandled: false,
    stalledUsed: false,
    stalledIntact: true,
    calls: 0,
  });
  expect(result.inspectedPulls).toBeLessThanOrEqual(20);
  expect(result.elapsed).toBeGreaterThanOrEqual(9_000);
  expect(result.elapsed).toBeLessThan(13_000);
}, 15_000);

test("Flight configured native forms accept files but reject file-valued metadata", async () => {
  const id = "forge:action#submit";
  const generated = createTanStackFlightModules({
    root: import.meta.dir,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const [output, error, exit] = await runGeneratedFlightScript(`${generated}
      let calls = 0;
      registerFlightServerFunction("submit", async (previous, fields) => {
        calls++;
        const upload = fields.get("upload");
        if (!(upload instanceof File) || upload.name !== "blob.txt" || await upload.text() !== "contents") throw new Error("Invalid file");
        return previous + 1;
      });
      sealFlightServerFunctions();
      const submit = async (badMetadata) => {
        const fields = new FormData();
        fields.set("upload", new Blob(["contents"], { type: "text/plain" }), "blob.txt");
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: ${JSON.stringify(id)}, bound: "$@1" }));
        fields.set("$ACTION_forge:1", "[0]");
        fields.set("$ACTION_KEY", badMetadata ? new File(["p/form"], "key.txt") : "p/form");
        return dispatchNativeForm(new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields }));
      };
      const bad = await submit(true);
      const valid = await submit(false);
      console.log(JSON.stringify({ bad: bad.status, valid, calls }));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({ bad: 400, valid: [1, "p/form", id, 0], calls: 1 });
});

test("Flight direct forms require the sealed generation and reject captured targets", async () => {
  const generation = "0123456789abcdef0123456789abcdef";
  const generated = createTanStackFlightModules({
    root: import.meta.dir,
    boundaries: [],
    generation,
  }).source("rsc", "forge-start:flight-functions");
  const [output, error, exit] = await runGeneratedFlightScript(`
    ${generated}
    let calls = 0;
    registerFlightServerFunction("direct", async () => { calls++; });
    registerFlightFileFunction("0123456789abcdef01234567", async () => { calls++; }, 1);
    const submit = async (id) => {
      const body = new FormData();
      body.set("$ACTION_ID_" + id, "");
      const result = await dispatchRegisteredNativeForm(new Request("https://example.test/", {
        method: "POST", headers: { origin: "https://example.test" }, body,
      }));
      return result.response?.status ?? (result.direct ? 200 : 0);
    };
    const id = "forge:action:${generation}#direct";
    const unsealed = await submit(id);
    sealFlightServerFunctions();
    const foreign = await submit("forge:action:foreign#direct");
    const captured = await submit("forge:file:${generation}#0123456789abcdef01234567");
    const loader = globalThis.parcelRequire;
    globalThis.parcelRequire = () => ({});
    const replaced = await submit(id);
    globalThis.parcelRequire = loader;
    const valid = await submit(id);
    console.log(JSON.stringify({ unsealed, foreign, captured, replaced, valid, calls }));
  `);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    unsealed: 400,
    foreign: 404,
    captured: 404,
    replaced: 400,
    valid: 200,
    calls: 1,
  });
});

test("Flight multipart inspection validates chunked recognized forms and bounds failures", async () => {
  const generation = "0123456789abcdef0123456789abcdef";
  const generated = createTanStackFlightModules({
    root: import.meta.dir,
    boundaries: [],
    generation,
  }).source("rsc", "forge-start:flight-functions");
  const [output, error, exit] = await runGeneratedFlightScript(String.raw`${generated}
      let calls = 0;
      registerFlightServerFunction("submit", async () => { calls++; });
      sealFlightServerFunctions();
      const encoder = new TextEncoder();
      const id = "forge:action:${generation}#submit";
      const form = (actionId, extra = "") => '--example\r\nContent-Disposition: form-data; name="$ACTION_ID_' + actionId + '"\r\n\r\n\r\n--example\r\nContent-Disposition: form-data; name="message"\r\n\r\n' + extra + '\r\n--example--\r\n';
      const submit = async (body, extraHeaders = {}) => {
        const encoded = encoder.encode(body);
        let offset = 0;
        const stream = new ReadableStream({ pull(controller) {
          controller.enqueue(encoded.subarray(offset, offset + 7));
          offset += 7;
          if (offset >= encoded.length) controller.close();
        } });
        const result = await dispatchRegisteredNativeForm(new Request("https://example.test/", {
          method: "POST", headers: { origin: "https://example.test", "content-type": "multipart/form-data; boundary=example", ...extraHeaders }, body: stream, duplex: "half",
        }));
        return result.response?.status ?? (result.direct ? 200 : 0);
      };
      const foreign = await submit(form("forge:action:foreign#submit"));
      const crossOrigin = await submit(form(id), { origin: "https://example.invalid" });
      const crossSite = await submit(form(id), { "sec-fetch-site": "cross-site" });
      const badLength = await submit(form(id), { "content-length": "1" });
      const oversized = await submit(form(id, "x".repeat(70_000)));
      const stalledBody = new ReadableStream({ start(controller) {
        controller.enqueue(encoder.encode('--example\r\nContent-Disposition: form-data; name="$ACTION_ID_' + id + '"\r\n\r\n'));
      } });
      const stalled = await dispatchRegisteredNativeForm(new Request("https://example.test/", {
        method: "POST", headers: { origin: "https://example.test", "content-type": "multipart/form-data; boundary=example" }, body: stalledBody, duplex: "half",
      }));
      const valid = await submit(form(id));
      const longValid = await submit(form(id).replace('Content-Disposition:', 'X-Padding: ' + 'x'.repeat(30_000) + '\r\nContent-Disposition:'));
      console.log(JSON.stringify({ foreign, crossOrigin, crossSite, badLength, oversized, stalled: stalled.response?.status, valid, longValid, calls }));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    foreign: 404,
    crossOrigin: 403,
    crossSite: 403,
    badLength: 400,
    oversized: 413,
    stalled: 408,
    valid: 200,
    longValid: 200,
    calls: 2,
  });
}, 15_000);

test("Flight multipart inspection cancels its clone when the request aborts", async () => {
  const generated = createTanStackFlightModules({ root: import.meta.dir, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const [output, error, exit] = await runGeneratedFlightScript(String.raw`${generated}
      let canceled = 0;
      const abortController = new AbortController();
      const body = new ReadableStream({ start(controller) {
        controller.enqueue(new TextEncoder().encode('--example\r\nContent-Disposition: form-data; name="$ACTION_ID_forge:action#submit"\r\n\r\n'));
      }, cancel() { canceled++; } });
      const request = new Request("https://example.test/", {
        method: "POST", headers: { "content-type": "multipart/form-data; boundary=example" }, body, duplex: "half", signal: abortController.signal,
      });
      setTimeout(() => abortController.abort(), 20);
      const result = await dispatchRegisteredNativeForm(request);
      await Promise.race([request.body.cancel(), new Promise(resolve => setTimeout(resolve, 500))]);
      console.log(JSON.stringify({ status: result.response?.status, canceled }));`);
  expect({ exit, error }).toEqual({ exit: 0, error: "" });
  expect(JSON.parse(output)).toEqual({ status: 408, canceled: 1 });
});

test("a suspended form cannot be distinguished before the ordinary shell streams", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const { createElement, Suspense } = await import(reactModule);
  const { renderToReadableStream } = await import(serverModule);
  const formGate = Promise.withResolvers<boolean>();
  const ordinaryGate = Promise.withResolvers<boolean>();
  async function Deferred({ result }: { result: Promise<boolean> }) {
    const form = await result;
    return form ? createElement("form", { action: "/" }) : createElement("p", null, "ordinary");
  }
  const render = (result: Promise<boolean>) =>
    renderToReadableStream(
      createElement(
        "main",
        null,
        createElement("h1", null, "shell"),
        createElement(
          Suspense,
          { fallback: createElement("p", null, "pending") },
          createElement(Deferred, { result }),
        ),
      ),
    );
  const [formStream, ordinaryStream] = await Promise.all([
    render(formGate.promise),
    render(ordinaryGate.promise),
  ]);
  const formReader = formStream.getReader();
  const ordinaryReader = ordinaryStream.getReader();
  const [formShell, ordinaryShell] = await Promise.all([formReader.read(), ordinaryReader.read()]);
  expect(new TextDecoder().decode(formShell.value)).toBe(
    new TextDecoder().decode(ordinaryShell.value),
  );
  let ready = false;
  void formStream.allReady.then(() => {
    ready = true;
  });
  await Promise.resolve();
  expect(ready).toBe(false);
  formGate.resolve(true);
  ordinaryGate.resolve(false);
  const [formRest, ordinaryRest] = await Promise.all([
    new Response(
      new ReadableStream({
        async pull(controller) {
          const { value, done } = await formReader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        },
      }),
    ).text(),
    new Response(
      new ReadableStream({
        async pull(controller) {
          const { value, done } = await ordinaryReader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        },
      }),
    ).text(),
  ]);
  expect(formRest).toContain("<div hidden");
  expect(formRest).toContain("<form");
  expect(ordinaryRest).toContain("ordinary");
});

test("Chrome sends the same navigation headers with scripts disabled and hides a streamed form", async () => {
  const reactModule: string = "react";
  const serverModule: string = "react-dom/server";
  const { createElement, Suspense } = await import(reactModule);
  const { renderToReadableStream } = await import(serverModule);
  const headers: Record<string, string | null>[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname !== "/") return new Response(null, { status: 404 });
      headers.push(Object.fromEntries(request.headers));
      async function DeferredForm() {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return createElement(
          "form",
          { action: "/", method: "post" },
          createElement("button", null, "Submit"),
        );
      }
      const document = createElement(
        "html",
        null,
        createElement("head"),
        createElement(
          "body",
          null,
          createElement(
            Suspense,
            { fallback: createElement("p", null, "pending") },
            createElement(DeferredForm),
          ),
        ),
      );
      return new Response(await renderToReadableStream(document), {
        headers: { "content-type": "text/html" },
      });
    },
  });
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    browser = await chromium.launch({
      ...(process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    const context = await browser.newContext();
    const noJavaScript = await context.newPage();
    const devtools = await context.newCDPSession(noJavaScript);
    await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
    await noJavaScript.goto(server.url.href);
    expect(await noJavaScript.locator("form").count()).toBe(1);
    expect(await noJavaScript.locator("form").isVisible()).toBe(false);
    const ordinary = await context.newPage();
    await ordinary.goto(server.url.href);
    await ordinary.locator("form").waitFor({ state: "visible", timeout: 5_000 });
    expect(await ordinary.locator("form").isVisible()).toBe(true);
    expect(headers).toHaveLength(2);
    expect(headers[0]).toEqual(headers[1]);
    await context.close();
  } finally {
    await browser?.close();
    server.stop(true);
  }
});

test.each([
  ["POST", "file", "/", false, false, false, false, false, false, false],
  ["ANY", "file", "/", false, false, false, false, false, false, false],
  ["POST", "registered", "/", false, false, false, false, false, false, false],
  ["POST", "file", undefined, false, false, false, false, false, false, false],
  ["POST", "registered", "/?view=all#section", true, false, false, false, false, false, false],
  ["POST", "file", "/?view=<tag>", false, true, false, false, false, false, false],
  ["POST", "file", "/?view=<tag>", false, true, false, true, false, false, false],
  ["POST", "file", "/", false, false, true, false, false, false, false],
  ["POST", "file", "/", false, false, true, true, false, false, false],
  ["POST", "file", "/", false, false, true, false, true, false, false],
  ["POST", "file", "/", false, false, false, false, false, true, false],
  ["POST", "registered", "/", false, false, false, false, false, true, false],
  ["POST", "file", "/", false, false, false, true, false, true, false],
  ["POST", "file", "/", false, false, false, false, false, false, true],
  ["POST", "registered", "/", false, false, false, false, false, false, true],
  ["POST", "file", "/", false, false, false, true, false, false, true],
] as const)(
  "Flight automatically handles native and enhanced forms after %s handlers yield (%s action, permalink %s, negative zero input %s, negative zero output %s, rich state %s, delegated %s, binary state %s, undefined state %s, large initial %s)",
  async (
    method,
    kind,
    permalink,
    negativeZero,
    negativeZeroOutput,
    richState,
    delegated,
    binaryState,
    undefinedState,
    largeInitial = false,
  ) => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-auto-form-"));
    let child: ReturnType<typeof Bun.spawn> | undefined;
    try {
      const richStateHelpers = richState
        ? `function richValue(count) {
          ${binaryState ? 'const file = new File(["file contents"], "state.txt", { type: "text/plain", lastModified: 123 });' : ""}
          return { count, date: new Date("2024-01-02T03:04:05.000Z"), map: new Map([["key", "value"]]), set: new Set(["value"]), bigint: 123n, nan: NaN, negativeZero: -0, text: ${JSON.stringify("</script><script>globalThis.__formInjected=true</script>\u2028\u2029")}${binaryState ? ', file, alias: file, blob: new Blob(["blob contents"], { type: "text/plain" }), bytes: new Uint16Array([1, 257])' : ""} };
        }
        function isRichState(value) {
          return value && Number.isSafeInteger(value.count) && value.date instanceof Date && value.date.toISOString() === "2024-01-02T03:04:05.000Z" && value.map instanceof Map && value.map.get("key") === "value" && value.set instanceof Set && value.set.has("value") && value.bigint === 123n && Number.isNaN(value.nan) && Object.is(value.negativeZero, -0) && value.text === ${JSON.stringify("</script><script>globalThis.__formInjected=true</script>\u2028\u2029")}${binaryState ? ' && value.file instanceof File && value.file === value.alias && value.file.name === "state.txt" && value.file.type === "text/plain" && value.file.lastModified === 123 && value.blob instanceof Blob && value.blob.type === "text/plain" && value.bytes instanceof Uint16Array && value.bytes[0] === 1 && value.bytes[1] === 257' : ""};
        }`
        : "";
      await Promise.all([
        ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
          cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
        ),
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
      ]);
      const packagePath = join(root, "package.json");
      const packageJson = await Bun.file(packagePath).json();
      const routerPath = join(root, "src/router.tsx");
      const router = (await Bun.file(routerPath).text()).replaceAll("\r\n", "\n");
      await Promise.all([
        Bun.write(
          packagePath,
          JSON.stringify({
            ...packageJson,
            imports: {
              "#automatic-handler": {
                browser: "./src/automatic-handler.browser.ts",
                default: "./src/automatic-handler.server.ts",
              },
            },
          }),
        ),
        Bun.write(
          routerPath,
          `import { options as automaticOptions } from "#automatic-handler";\n${router}`.replace(
            '  path: "/",\n  staleTime: Infinity,',
            '  path: "/",\n  ...automaticOptions,\n  staleTime: Infinity,',
          ),
        ),
        Bun.write(join(root, "src/automatic-handler.browser.ts"), "export const options = {};"),
        Bun.write(
          join(root, "src/native-form-action.ts"),
          `"use server";
        ${richStateHelpers}
        let mutations = 0;
        export async function increment(previous, data) {
          if (!${largeInitial ? '(previous === "x".repeat(33_000) || previous instanceof Blob)' : undefinedState ? "(mutations === 0 ? previous === undefined : previous === mutations)" : richState ? "isRichState(previous)" : "Number.isSafeInteger(previous)"} || data.get("intent") !== "increment") throw new Error("Invalid increment");
          const upload = data.get("upload");
          if (!(upload instanceof File) || upload.name !== "hello.txt" || await upload.text() !== "file contents") throw new Error("Invalid upload");
          if (${negativeZero} && previous === 0 && !Object.is(previous, -0)) throw new Error("Lost negative zero");
          return ${largeInitial ? 'new Blob(["x".repeat(++mutations)], { type: "text/plain" })' : richState ? "richValue(++mutations)" : negativeZeroOutput ? "-0" : "++mutations"};
        }
        export async function direct(data) {
          if (data.get("intent") !== "direct") throw new Error("Invalid direct action");
          const upload = data.get("upload");
          if (!(upload instanceof File) || upload.name !== "hello.txt" || await upload.text() !== "file contents") throw new Error("Invalid upload");
          return ++mutations;
        }`,
        ),
        Bun.write(
          join(root, "src/automatic-handler.server.ts"),
          `
        ${delegated ? 'import { delegateNativeForm } from "forge-start:native-forms";' : ""}
        const handlers = { ${method}: async ({ request, next }) => {
          if (request.headers.has("x-terminal")) return new Response("terminal", { status: 202 });
          if (request.headers.has("x-consumed")) await request.formData();
          const result = await ${delegated ? "delegateNativeForm(request, next)" : 'next({ context: { marker: "forwarded" } })'};
          if (result instanceof Response) return result;
          if (request.headers.has("x-upload")) {
            const data = await request.formData();
            const file = data.get("upload");
            return Response.json({ name: file.name, contents: await file.text(), ...(data.has("$ACTION_KEY") ? { key: data.get("$ACTION_KEY") } : {}) });
          }
          result.response.headers.set("x-handler-context", "forwarded");
          return result;
        } };
        export const options = Object.fromEntries([["server", { handlers }]]);
      `,
        ),
        Bun.write(
          join(root, "src/flight-provider.tsx"),
          `
        import { renderServerComponent } from "@tanstack/react-start/rsc";
        ${
          kind === "file"
            ? 'import { increment, direct } from "./native-form-action";'
            : `
        import { registerFlightServerFunction } from "forge-start:flight-functions";
        ${richStateHelpers}
        let mutations = 0;
        const increment = registerFlightServerFunction("increment", async (previous, data) => {
          if (!${largeInitial ? '(previous === "x".repeat(33_000) || previous instanceof Blob)' : undefinedState ? "(mutations === 0 ? previous === undefined : previous === mutations)" : richState ? "isRichState(previous)" : "Number.isSafeInteger(previous)"} || data.get("intent") !== "increment") throw new Error("Invalid increment");
          const upload = data.get("upload");
          if (!(upload instanceof File) || upload.name !== "hello.txt" || await upload.text() !== "file contents") throw new Error("Invalid upload");
          if (${negativeZero} && previous === 0 && !Object.is(previous, -0)) throw new Error("Lost negative zero");
          return ${largeInitial ? 'new Blob(["x".repeat(++mutations)], { type: "text/plain" })' : richState ? "richValue(++mutations)" : negativeZeroOutput ? "-0" : "++mutations"};
        });
        const direct = registerFlightServerFunction("direct", async (data) => {
          if (data.get("intent") !== "direct") throw new Error("Invalid direct action");
          const upload = data.get("upload");
          if (!(upload instanceof File) || upload.name !== "hello.txt" || await upload.text() !== "file contents") throw new Error("Invalid upload");
          return ++mutations;
        });`
        }
        import { Form } from "../counter";
        export const renderFlight = () => renderServerComponent(<Form action={increment} direct={direct} />);
      `,
        ),
        Bun.write(
          join(root, "counter.tsx"),
          `
        "use client";
        import { useActionState, useEffect, useState } from "react";
        ${richStateHelpers}
        export function Form({ action, direct }) {
          const [state, submit] = useActionState(action, ${largeInitial ? '"x".repeat(33_000)' : undefinedState ? "undefined" : richState ? "richValue(0)" : negativeZero ? "-0" : "0"}${permalink === undefined ? "" : `, ${JSON.stringify(permalink)}`});
          const [hydrated, setHydrated] = useState(false);
          useEffect(() => setHydrated(true), []);
          return <><form id="state-form" action={submit}><input name="intent" value="increment" readOnly /><input name="upload" type="file" />
            <output id="state">{${largeInitial ? 'state instanceof Blob ? String(state.size) : "initial"' : undefinedState ? "String(state)" : richState ? "state.count" : negativeZeroOutput ? 'Object.is(state, -0) ? "-0" : String(state)' : "state"}}</output>${richState ? '<output id="rich-state">{isRichState(state) ? "valid" : "invalid"}</output>' : ""}<button data-hydrated={hydrated}>Increment</button></form>
            <form id="direct-form" action={direct}><input name="intent" value="direct" readOnly /><input name="upload" type="file" /><button>Direct</button></form></>;
        }
      `,
        ),
      ]);
      const { nativeForms: _nativeForms, ...flight } = config.tanstackStart.flight;
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        flight: delegated
          ? { ...flight, nativeForms: { "/": "src/native-form-action.ts#increment" } }
          : flight,
      });
      const serverProcess = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          `
      import handler from ${JSON.stringify(pathToFileURL(serverEntry).href)};
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
      console.log(server.url.href);
    `,
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      child = serverProcess;
      const reader = serverProcess.stdout.getReader();
      const output = await reader.read();
      const url = new TextDecoder().decode(output.value).trim();
      expect(url).toMatch(/^http:\/\//);
      const browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      try {
        const context = await browser.newContext();
        const page = await context.newPage();
        page.setDefaultTimeout(8_000);
        const selectUpload = async (target: typeof page) => {
          await target.locator('#state-form input[type="file"]').setInputFiles({
            name: "hello.txt",
            mimeType: "text/plain",
            buffer: Buffer.from("file contents"),
          });
        };
        const devtools = await context.newCDPSession(page);
        await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
        await page.goto(url);
        if (undefinedState) {
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });
          expect(await page.locator("#state").textContent()).toBe("undefined");
          const entries = await page
            .locator("#state-form")
            .evaluate((form) => Array.from(new FormData(form as HTMLFormElement).entries()));
          const graphEntry = entries.find(([name]) => /^\$ACTION_\w+:forge-state-v1$/.test(name));
          expect(graphEntry).toBeDefined();
          expect(typeof graphEntry![1]).toBe("string");
          expect(decodeFormState(JSON.parse(graphEntry![1] as string))).toBeUndefined();
          await page.route("**/*", async (route) => {
            if (route.request().method() === "POST") {
              await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
            }
            await route.continue();
          });
          await selectUpload(page);
          const native = page.waitForResponse((response) => response.request().method() === "POST");
          await page.locator("#state-form button").click();
          expect((await native).status()).toBe(200);
          await page.locator('button[data-hydrated="true"]').waitFor();
          expect(await page.locator("#state").textContent()).toBe("1");
          await selectUpload(page);
          const enhanced = page.waitForResponse(
            (response) => response.request().method() === "POST",
          );
          await page.locator("#state-form button").click();
          expect((await enhanced).status()).toBe(200);
          await page.waitForFunction(() => document.querySelector("#state")?.textContent === "2");
          expect(errors).toEqual([]);
          await context.close();
          return;
        }
        if (largeInitial) {
          expect(await page.locator("#state").textContent()).toBe("initial");
          expect(await page.locator('#state-form input[name$=":forge-state-v1"]').count()).toBe(0);
          await selectUpload(page);
          const native = page.waitForResponse((response) => response.request().method() === "POST");
          await page.locator("#state-form button").click();
          expect((await native).status()).toBe(200);
          expect(await page.locator("#state").textContent()).toBe("1");
          expect(await page.locator('#state-form input[name$=":forge-state-v1"]').count()).toBe(1);
          await selectUpload(page);
          const nativeGraph = page.waitForResponse(
            (response) => response.request().method() === "POST",
          );
          await page.locator("#state-form button").click();
          expect((await nativeGraph).status()).toBe(200);
          expect(await page.locator("#state").textContent()).toBe("2");

          const hydrationPage = await context.newPage();
          hydrationPage.setDefaultTimeout(8_000);
          const errors: string[] = [];
          hydrationPage.on("pageerror", (error) => errors.push(error.message));
          hydrationPage.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });
          const hydrationDevtools = await context.newCDPSession(hydrationPage);
          await hydrationDevtools.send("Emulation.setScriptExecutionDisabled", { value: true });
          await hydrationPage.goto(url);
          await hydrationPage.route("**/*", async (route) => {
            if (route.request().method() === "POST")
              await hydrationDevtools.send("Emulation.setScriptExecutionDisabled", {
                value: false,
              });
            await route.continue();
          });
          await selectUpload(hydrationPage);
          const hydration = hydrationPage.waitForResponse(
            (response) => response.request().method() === "POST",
          );
          await hydrationPage.locator("#state-form button").click();
          expect((await hydration).status()).toBe(200);
          await hydrationPage.locator('button[data-hydrated="true"]').waitFor();
          expect(await hydrationPage.locator("#state").textContent()).toBe("3");
          await selectUpload(hydrationPage);
          const enhanced = hydrationPage.waitForResponse(
            (response) => response.request().method() === "POST",
          );
          await hydrationPage.locator("#state-form button").click();
          expect((await enhanced).status()).toBe(200);
          await hydrationPage.waitForFunction(
            () => document.querySelector("#state")?.textContent === "4",
          );
          expect(errors).toEqual([]);
          await context.close();
          return;
        }
        expect(await page.locator("#state").textContent()).toBe("0");
        if (richState) expect(await page.locator("#rich-state").textContent()).toBe("valid");
        if (binaryState) {
          expect(await page.locator("#state-form").getAttribute("action")).toBe("/");
          expect(await page.locator('#state-form input[name$=":forge-state-v1"]').count()).toBe(1);
          await selectUpload(page);
          const native = page.waitForResponse((response) => response.request().method() === "POST");
          await page.locator("#state-form button").click();
          expect((await native).status()).toBe(200);
          expect(await page.locator("#state").textContent()).toBe("1");
          expect(await page.locator("#rich-state").textContent()).toBe("valid");

          const enhancedPage = await context.newPage();
          enhancedPage.setDefaultTimeout(8_000);
          await enhancedPage.goto(url);
          await enhancedPage.locator('button[data-hydrated="true"]').waitFor();
          for (const count of [2, 3]) {
            await selectUpload(enhancedPage);
            const submitted = enhancedPage.waitForResponse(
              (response) => response.request().method() === "POST",
            );
            await enhancedPage.locator("#state-form button").click();
            expect((await submitted).status()).toBe(200);
            await enhancedPage.waitForFunction(
              (expected) => document.querySelector("#state")?.textContent === expected,
              String(count),
            );
            expect(await enhancedPage.locator("#rich-state").textContent()).toBe("valid");
          }
          await context.close();
          return;
        }
        if (negativeZeroOutput) {
          const entries = await page
            .locator("#state-form")
            .evaluate((form) =>
              Array.from(new FormData(form as HTMLFormElement).entries()).filter(
                (entry): entry is [string, string] => typeof entry[1] === "string",
              ),
            );
          const jsonFields = new FormData();
          for (const [name, value] of entries) jsonFields.append(name, value);
          jsonFields.set("upload", new File(["file contents"], "hello.txt"));
          const jsonResponse = await fetch(url, {
            method: "POST",
            body: jsonFields,
            headers: { origin: new URL(url).origin, accept: "application/json" },
          });
          expect(jsonResponse.status).toBe(200);
          const json = await jsonResponse.json();
          expect(Object.is(decodeFormState(json.$forgeFormState), -0)).toBe(true);
          await selectUpload(page);
          const submitted = page.waitForResponse(
            (response) => response.request().method() === "POST",
          );
          await page.locator("#state-form button").click();
          const response = await submitted;
          expect(response.status()).toBe(200);
          expect(response.headers()["cache-control"]).toContain("no-store");
          expect(response.headers()["x-handler-context"]).toBe("forwarded");
          expect(await response.text()).toMatch(
            /globalThis\.__forgeNativeFormState=\[[^<]*\\u003c/,
          );
          expect(await page.locator("#state").textContent()).toBe("-0");

          const hydrationPage = await context.newPage();
          hydrationPage.setDefaultTimeout(8_000);
          const errors: string[] = [];
          hydrationPage.on("pageerror", (error) => errors.push(error.message));
          hydrationPage.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });
          const hydrationDevtools = await context.newCDPSession(hydrationPage);
          await hydrationDevtools.send("Emulation.setScriptExecutionDisabled", { value: true });
          await hydrationPage.goto(url);
          await hydrationPage.route("**/*", async (route) => {
            if (route.request().method() === "POST") {
              await hydrationDevtools.send("Emulation.setScriptExecutionDisabled", {
                value: false,
              });
            }
            await route.continue();
          });
          await selectUpload(hydrationPage);
          const hydrationResponse = hydrationPage.waitForResponse(
            (result) => result.request().method() === "POST",
          );
          await hydrationPage.locator("#state-form button").click();
          expect((await hydrationResponse).status()).toBe(200);
          await hydrationPage.locator('button[data-hydrated="true"]').waitFor();
          expect(await hydrationPage.locator("#state").textContent()).toBe("-0");
          expect(
            await hydrationPage.evaluate(() =>
              Object.is((globalThis as any).__forgeNativeFormState[0], -0),
            ),
          ).toBe(true);
          expect(errors).toEqual([]);
          await context.close();
          return;
        }
        expect(await page.locator("#state-form").isVisible()).toBe(true);
        expect(await page.locator("#state-form").getAttribute("action")).toBe(permalink ?? "");
        expect(await page.locator("#state-form").getAttribute("method")).toBe("POST");
        const fields = await page
          .locator("#state-form")
          .evaluate(
            (form) =>
              Array.from(new FormData(form as HTMLFormElement).entries()) as [string, string][],
          );
        const makeForm = () => {
          const data = new FormData();
          for (const [name, value] of fields) data.append(name, value);
          return data;
        };
        if (!delegated) {
          const directFields = await page
            .locator("#direct-form")
            .evaluate(
              (form) =>
                Array.from(new FormData(form as HTMLFormElement).entries()) as [string, string][],
            );
          const directMetadata = directFields.filter(([name]) => name.startsWith("$ACTION_"));
          expect(directMetadata).toHaveLength(1);
          expect(directMetadata[0]).toEqual([expect.stringMatching(/^\$ACTION_ID_.+#.+$/), ""]);
          const makeDirectForm = () => {
            const data = new FormData();
            for (const [name, value] of directFields) data.append(name, value);
            return data;
          };
          const directOrigin = await fetch(url, {
            method: "POST",
            body: makeDirectForm(),
            headers: { origin: "https://example.invalid" },
          });
          expect(directOrigin.status).toBe(403);
          const duplicateDirect = makeDirectForm();
          duplicateDirect.append(directMetadata[0]![0], "");
          const mixedDirect = makeDirectForm();
          mixedDirect.set("$ACTION_KEY", "p/");
          const oversizedDirect = makeDirectForm();
          oversizedDirect.set("extra", "x".repeat(128 * 1024));
          const unknownDirect = new FormData();
          unknownDirect.set("$ACTION_ID_forge:unknown#missing", "");
          for (const [data, status] of [
            [duplicateDirect, 400],
            [mixedDirect, 400],
            [oversizedDirect, 413],
            [unknownDirect, 404],
          ] as const) {
            const response = await fetch(url, {
              method: "POST",
              body: data,
              headers: { origin: new URL(url).origin },
            });
            expect(response.status).toBe(status);
          }
          const terminal = await fetch(url, {
            method: "POST",
            body: makeForm(),
            headers: { origin: new URL(url).origin, "x-terminal": "yes" },
          });
          expect(terminal.status).toBe(202);
          expect(await terminal.text()).toBe("terminal");
          const crossOrigin = await fetch(url, {
            method: "POST",
            body: makeForm(),
            headers: { origin: "https://example.invalid" },
          });
          expect(crossOrigin.status).toBe(403);
          const reserved = new FormData();
          reserved.set("$ACTION_KEY", "p/");
          reserved.set("upload", new File(["ordinary"], "small.txt"));
          const reservedResponse = await fetch(url, {
            method: "POST",
            body: reserved,
            headers: { "x-upload": "yes" },
          });
          expect(await reservedResponse.json()).toEqual({
            name: "small.txt",
            contents: "ordinary",
            key: "p/",
          });
          const lateReserved = new FormData();
          lateReserved.set("upload", new File(["x".repeat(128 * 1024)], "large.txt"));
          lateReserved.set("$ACTION_KEY", "p/");
          const lateResponse = await fetch(url, {
            method: "POST",
            body: lateReserved,
            headers: { origin: new URL(url).origin, "x-upload": "yes" },
          });
          expect(await lateResponse.json()).toEqual({
            name: "large.txt",
            contents: "x".repeat(128 * 1024),
            key: "p/",
          });
          const upload = new FormData();
          upload.set(
            "upload",
            new File(["x".repeat(128 * 1024)], "hello.txt", { type: "text/plain" }),
          );
          const passthrough = await fetch(url, {
            method: "POST",
            body: upload,
            headers: { "x-upload": "yes" },
          });
          expect(await passthrough.json()).toEqual({
            name: "hello.txt",
            contents: "x".repeat(128 * 1024),
          });
          const consumed = new FormData();
          consumed.set("message", "ordinary");
          const continued = await fetch(url, {
            method: "POST",
            body: consumed,
            headers: { accept: "text/html", "x-consumed": "yes" },
          });
          expect(continued.status).toBe(200);
          expect(continued.headers.get("x-handler-context")).toBe("forwarded");
        }
        await selectUpload(page);
        const submitted = page.waitForResponse(
          (response) => response.request().method() === "POST",
        );
        await page.locator("#state-form button").click();
        const nativeResponse = await submitted;
        expect(nativeResponse.status()).toBe(200);
        expect(nativeResponse.headers()["cache-control"]).toContain("no-store");
        expect(nativeResponse.headers()["x-handler-context"]).toBe("forwarded");
        if (richState) {
          const html = await nativeResponse.text();
          expect(html).not.toContain("</script><script>globalThis.__formInjected");
          expect(html).toContain("\\u003c/script>");
          expect(html).toContain("\\u2028");
          expect(html).toContain("\\u2029");
        }
        expect(await page.locator("#state").textContent()).toBe("1");
        if (richState) expect(await page.locator("#rich-state").textContent()).toBe("valid");

        const hydrationPage = await context.newPage();
        hydrationPage.setDefaultTimeout(8_000);
        const hydrationErrors: string[] = [];
        if (richState) {
          hydrationPage.on("pageerror", (error) => hydrationErrors.push(error.message));
          hydrationPage.on("console", (message) => {
            if (message.type() === "error") hydrationErrors.push(message.text());
          });
        }
        const hydrationDevtools = await context.newCDPSession(hydrationPage);
        await hydrationDevtools.send("Emulation.setScriptExecutionDisabled", { value: true });
        await hydrationPage.goto(url);
        await hydrationPage.route("**/*", async (route) => {
          if (route.request().method() === "POST") {
            await hydrationDevtools.send("Emulation.setScriptExecutionDisabled", { value: false });
          }
          await route.continue();
        });
        await selectUpload(hydrationPage);
        const hydrationResponse = hydrationPage.waitForResponse(
          (response) => response.request().method() === "POST",
        );
        await hydrationPage.locator("#state-form button").click();
        expect((await hydrationResponse).status()).toBe(200);
        await hydrationPage.locator('button[data-hydrated="true"]').waitFor();
        expect(await hydrationPage.locator("#state").textContent()).toBe("2");
        if (richState)
          expect(await hydrationPage.locator("#rich-state").textContent()).toBe("valid");
        await selectUpload(hydrationPage);
        const enhanced = hydrationPage.waitForResponse(
          (response) => response.request().method() === "POST",
        );
        await hydrationPage.locator("#state-form button").click();
        const enhancedResponse = await enhanced;
        expect({
          status: enhancedResponse.status(),
          body: enhancedResponse.request().postData(),
        }).toMatchObject({ status: 200 });
        await hydrationPage.waitForFunction(
          () => document.querySelector("#state")?.textContent === "3",
        );
        if (richState)
          expect(await hydrationPage.locator("#rich-state").textContent()).toBe("valid");
        if (richState) {
          expect(
            await hydrationPage.evaluate(() => Reflect.has(globalThis, "__formInjected")),
          ).toBe(false);
          const jsonFields = makeForm();
          jsonFields.set("upload", new File(["file contents"], "hello.txt"));
          const jsonResponse = await fetch(url, {
            method: "POST",
            body: jsonFields,
            headers: { origin: new URL(url).origin, accept: "application/json" },
          });
          expect(jsonResponse.status).toBe(200);
          expect(jsonResponse.headers.get("cache-control")).toContain("no-store");
          const json = await jsonResponse.json();
          const decoded = decodeFormState(json.$forgeFormState);
          expect(decoded.count).toBe(4);
          expect(decoded.bigint).toBe(123n);
          expect(Object.is(decoded.negativeZero, -0)).toBe(true);
          expect(decoded.date).toBeInstanceOf(Date);
          expect(decoded.map).toBeInstanceOf(Map);
          expect(decoded.set).toBeInstanceOf(Set);
        }
        if (delegated) {
          expect(hydrationErrors).toEqual([]);
          await context.close();
          return;
        }
        await page.locator('#direct-form input[type="file"]').setInputFiles({
          name: "hello.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("file contents"),
        });
        const direct = page.waitForResponse((response) => response.request().method() === "POST");
        await page.locator("#direct-form button").click();
        const directResponse = await direct;
        expect(directResponse.status()).toBe(200);
        expect(directResponse.headers()["cache-control"]).toContain("no-store");
        await selectUpload(hydrationPage);
        const afterDirect = hydrationPage.waitForResponse(
          (response) => response.request().method() === "POST",
        );
        await hydrationPage.locator("#state-form button").click();
        expect((await afterDirect).status()).toBe(200);
        await hydrationPage.waitForFunction(
          (expected) => document.querySelector("#state")?.textContent === expected,
          richState ? "6" : "5",
        );
        if (richState)
          expect(await hydrationPage.locator("#rich-state").textContent()).toBe("valid");
        if (richState) expect(hydrationErrors).toEqual([]);
        await context.close();
      } finally {
        await browser.close();
      }
    } finally {
      child?.kill();
      if (child) await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  },
  60_000,
);
