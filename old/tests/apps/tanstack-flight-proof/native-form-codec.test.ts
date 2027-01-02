import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright-core";
import {
  createTanStackFlightModules,
  loadFlightParser,
  lowerFlightServerFile,
} from "../../../src/plugins/tanstack-flight-modules";

const root = import.meta.dir;

async function run(script: string, server = false) {
  const process = Bun.spawn(
    ["bun", "--no-env-file", ...(server ? ["--conditions=react-server"] : []), "-"],
    {
      cwd: root,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  process.stdin.write(script);
  process.stdin.end();
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  return JSON.parse(output);
}

test("ordinary object and FormData actions return FormData without a second mutation", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (value, fields) => {
      calls++;
      if (value.label !== "ordinary" || fields.get("field") !== "value") throw new Error("Incorrect arguments");
      const result = new FormData();
      result.append("answer", "done");
      return result;
    });
    sealFlightServerFunctions();
    const body = new FormData();
    body.set("0", '[{"label":"ordinary"},"$K1"]');
    body.set("_1_field", "value");
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
    }));
    console.log(JSON.stringify({ status: response.status, marker: response.headers.get("x-forge-flight-form-state"), body: await response.text(), calls }));`,
    true,
  );
  expect(result.status).toBe(200);
  expect(result.marker).toBeNull();
  expect(result.calls).toBe(1);
  const { createFromFetch } = createRequire(join(root, "package.json"))(
    "react-server-dom-parcel/client.browser",
  ) as { createFromFetch(response: Promise<Response>): Promise<FormData> };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const decoded = await createFromFetch(Promise.resolve(new Response(result.body)));
    expect(decoded).toBeInstanceOf(FormData);
    expect(decoded.get("answer")).toBe("done");
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("marked ordinary results retain Parcel fallback for unsupported inspection values", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const results = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (_value, fields) => {
      calls++;
      switch (fields.get("kind")) {
        case "buffer": return new Uint8Array([1, 2, 3]).buffer;
        case "promise": return { value: Promise.resolve("resolved") };
        case "getter": return { get value() { return "getter value"; } };
        case "string": return "x".repeat(131_073);
      }
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["buffer", "promise", "getter", "string"]) {
      const body = new FormData();
      body.set("0", '[0,"$K1"]'); body.set("_1_kind", kind); body.set("$ACTION_FORGE_PROJECTION", "1");
      const before = calls;
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      results.push({ status: response.status, marker: response.headers.get("x-forge-flight-form-state"), calls: calls - before,
        body: Buffer.from(await response.arrayBuffer()).toString("base64") });
    }
    console.log(JSON.stringify(results));`,
    true,
  );
  const { createFromFetch } = createRequire(join(root, "package.json"))(
    "react-server-dom-parcel/client.browser",
  ) as { createFromFetch(response: Promise<Response>): Promise<any> };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const decoded = [];
    for (const result of results) {
      expect([result.status, result.marker, result.calls]).toEqual([200, null, 1]);
      decoded.push(
        await createFromFetch(Promise.resolve(new Response(Buffer.from(result.body, "base64")))),
      );
    }
    expect([...new Uint8Array(decoded[0])]).toEqual([1, 2, 3]);
    expect(await decoded[1].value).toBe("resolved");
    expect(decoded[2].value).toBe("getter value");
    expect(decoded[3]).toBe("x".repeat(131_073));
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("generated client returns ordinary File-containing FormData after one mutation", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  const browserSource = `${modules.source("browser", "virtual:tanstack-rsc-browser-decode")}
    const ordinary = codec.createServerReference("forge:action", "ordinary");
    globalThis.invokeOrdinary = async () => {
      try {
        const fields = new FormData(); fields.set("field", "value"); fields.set("input", new File(["input"], "input.txt"));
        const result = await ordinary({ label: "ordinary" }, fields);
        const file = result.get("upload");
        return { form: result instanceof FormData, name: file.name, type: file.type, modified: file.lastModified, contents: await file.text() };
      } catch (error) { return { error: error.message }; }
    };`;
  const build = await Bun.build({
    entrypoints: ["ordinary-file-entry"],
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "ordinary-file-entry",
        setup(builder) {
          builder.onResolve({ filter: /^ordinary-file-entry$/ }, () => ({
            path: "ordinary-file-entry",
            namespace: "flight",
          }));
          builder.onLoad({ filter: /.*/, namespace: "flight" }, () => ({
            contents: browserSource,
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  expect(build.success).toBe(true);
  const browserCode = await build.outputs[0]!.text();
  const serverSource = `${modules.source("rsc", "forge-start:flight-functions")}
    let calls = 0, marked = 0;
    registerFlightServerFunction("ordinary", async (value, fields) => {
      calls++;
      if (value.label !== "ordinary" || fields.get("field") !== "value" || await fields.get("input").text() !== "input") throw Error("Incorrect arguments");
      const result = new FormData();
      result.set("upload", new File(["x".repeat(65_537)], "result.txt", { type: "text/plain", lastModified: 123 }));
      return result;
    });
    sealFlightServerFunctions();
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/action") {
        const body = await request.clone().formData();
        if (body.get("$ACTION_FORGE_PROJECTION") === "1" && body.get("_1_input") instanceof File) marked++;
        return dispatchFlightServerFunction(request);
      }
      if (path === "/counts") return Response.json({ calls, marked });
      if (path === "/browser.js") return new Response(${JSON.stringify(browserCode)}, { headers: { "content-type": "text/javascript" } });
      return new Response('<script type="module" src="/browser.js"></script>', { headers: { "content-type": "text/html" } });
    } });
    console.log(server.url.href);`;
  const child = Bun.spawn([process.execPath, "--no-env-file", "--conditions=react-server", "-"], {
    cwd: root,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  child.stdin.write(serverSource);
  child.stdin.end();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const output = await child.stdout.getReader().read();
    const url = new TextDecoder().decode(output.value).trim();
    expect(url).toMatch(/^http:\/\//);
    browser = await chromium.launch({
      ...(process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    const page = await browser.newPage();
    await page.goto(url);
    await page.waitForFunction(
      () => typeof Reflect.get(globalThis, "invokeOrdinary") === "function",
    );
    const response = page.waitForResponse((response) => response.request().method() === "POST");
    const result = await page.evaluate(() => Reflect.get(globalThis, "invokeOrdinary")());
    const status = (await response).status();
    expect(await (await fetch(new URL("/counts", url))).json()).toEqual({ calls: 1, marked: 1 });
    expect(status).toBe(200);
    expect(result).toEqual({
      form: true,
      name: "blob",
      type: "text/plain",
      modified: expect.any(Number),
      contents: "x".repeat(65_537),
    });
    expect(result.modified).not.toBe(123);
  } finally {
    await browser?.close();
    child.kill();
    await child.exited;
  }
}, 25_000);

test("Chrome preserves ordinary FormData and rich scalar action state through Parcel", async () => {
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([
      ["/", "forge:action#ordinary"],
      ["/binary", "forge:action#binary"],
      ["/state", "forge:action#stateful"],
      ["/captured-form", "forge:file#0123456789abcdef01234567"],
      ["/file-state", "forge:file#111111111111111111111111"],
      ["/prebound", "forge:action#prebound"],
    ]),
  });
  const browserSource = `${modules.source("browser", "virtual:tanstack-rsc-browser-decode")}
    import React, { useActionState, useState } from "react";
    import { createRoot } from "react-dom/client";
    const ordinary = codec.createServerReference("forge:action", "ordinary");
    const binary = codec.createServerReference("forge:action", "binary");
    const plain = codec.createServerReference("forge:action", "plain");
    const stateful = codec.createServerReference("forge:action", "stateful");
    const prebound = codec.createServerReference("forge:action", "prebound").bind(null, "fixed");
    const fileAction = codec.createServerReference("forge:file", "111111111111111111111111");
    const captured = await createFromFetch(fetch("/captured"));
    function App() {
      const [ordinaryResult, setOrdinaryResult] = useState("pending");
      const [binaryResult, setBinaryResult] = useState("pending");
      const [plainResult, setPlainResult] = useState("pending");
      const [ordinaryMultiResult, setOrdinaryMultiResult] = useState("pending");
      const [capturedResult, setCapturedResult] = useState("pending");
      const [state, submit] = useActionState(stateful, 0);
      const [file, submitFile] = useActionState(fileAction, 0);
      const [multiState, submitMulti] = useActionState(prebound, 0);
      globalThis.__flightState = state;
      globalThis.__flightFile = file;
      globalThis.__flightMultiState = multiState;
      const valid = state && state.file instanceof File && state.file === state.alias &&
        state.file.name === "state.txt" && state.file.type === "text/plain" && state.file.lastModified === 123;
      return React.createElement(React.Fragment, null,
        React.createElement("button", { id: "ordinary", onClick: async () => {
          try {
            const fields = new FormData(); fields.set("field", "value");
            const result = await ordinary({ label: "ordinary" }, fields);
            setOrdinaryResult(result instanceof FormData ? result.get("answer") : "wrong type");
          } catch (error) { setOrdinaryResult("error: " + error.message); }
        } }, "Ordinary"),
        React.createElement("output", { id: "ordinary-result" }, ordinaryResult),
        React.createElement("button", { id: "binary", onClick: async () => {
          try {
            const file = new File(["file"], "bound.txt", { lastModified: 123 });
            const fields = new FormData(); fields.set("field", "value");
            setBinaryResult(await binary(file, { file, blob: new Blob(["blob"]) }, fields));
          } catch (error) { setBinaryResult("error: " + error.message); }
        } }, "Binary"),
        React.createElement("output", { id: "binary-result" }, binaryResult),
        React.createElement("button", { id: "plain", onClick: async () => setPlainResult(await plain("first", 2)) }, "Plain"),
        React.createElement("output", { id: "plain-result" }, plainResult),
        React.createElement("button", { id: "ordinary-multi", onClick: async () => {
          const result = await prebound(0, new FormData());
          setOrdinaryMultiResult(result.file instanceof Blob && !(result.file instanceof File) ? "parcel" : "changed");
        } }, "Ordinary multi"),
        React.createElement("output", { id: "ordinary-multi-result" }, ordinaryMultiResult),
        React.createElement("button", { id: "captured", onClick: async () => {
          try {
            const fields = new FormData(); fields.set("field", "value");
            const results = [];
            for (const action of captured) results.push(await action(fields));
            setCapturedResult(results.join(","));
          } catch (error) { setCapturedResult("error: " + error.message); }
        } }, "Captured"),
        React.createElement("output", { id: "captured-result" }, capturedResult),
        React.createElement("form", { action: submit },
          React.createElement("input", { name: "field", value: "value", readOnly: true }),
          React.createElement("button", { id: "stateful" }, "Stateful")),
        React.createElement("output", { id: "state-result" }, state === 0 ? "pending" : valid ? "valid " + state.version : "invalid"),
        React.createElement("form", { action: submitFile }, React.createElement("button", { id: "file" }, "File")),
        React.createElement("output", { id: "file-result" }, file === 0 ? "pending" : file instanceof File && file.name === "state.txt" && file.type === "text/plain" && file.lastModified === 123 ? "valid" : "invalid"),
        React.createElement("form", { action: submitMulti }, React.createElement("button", { id: "prebound" }, "Prebound")),
        React.createElement("output", { id: "prebound-result" }, multiState === 0 ? "pending" :
          multiState.file instanceof Blob && !(multiState.file instanceof File) && multiState.file.type === "text/plain" &&
          multiState.blob instanceof Blob && !(multiState.blob instanceof File) && multiState.bytes instanceof Uint16Array &&
          multiState.bytes[1] === 257 ? "valid" : "invalid"));
    }
    createRoot(document.getElementById("root")).render(React.createElement(App));`;
  const build = await Bun.build({
    entrypoints: ["flight-action-entry"],
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "flight-action-entry",
        setup(builder) {
          builder.onResolve({ filter: /^flight-action-entry$/ }, () => ({
            path: "flight-action-entry",
            namespace: "flight",
          }));
          builder.onLoad({ filter: /.*/, namespace: "flight" }, () => ({
            contents: browserSource,
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  expect(build.success).toBe(true);
  const browserCode = await build.outputs[0]!.text();
  const serverSource = `${modules.source("rsc", "forge-start:flight-functions")}
    const calls = { ordinary: 0, binary: 0, stateful: 0, file: 0, captured: 0, prebound: 0, plain: 0 };
    const preboundRequests = [];
    registerFlightServerFunction("ordinary", async (value, fields) => {
      calls.ordinary++;
      if (value.label !== "ordinary" || fields.get("field") !== "value") throw Error("Incorrect ordinary arguments");
      const result = new FormData(); result.set("answer", "done"); return result;
    });
    registerFlightServerFunction("binary", async (file, value, fields) => {
      if (!(file instanceof File) || file.name !== "bound.txt" || file.lastModified !== 123 ||
          file !== value.file || !(value.blob instanceof Blob) || await file.text() !== "file" ||
          await value.blob.text() !== "blob" || fields.get("field") !== "value") throw Error("Incorrect binary arguments");
      calls.binary++;
      return "binary done";
    });
    registerFlightServerFunction("plain", async (first, second) => {
      calls.plain++;
      if (first !== "first" || second !== 2) throw Error("Incorrect plain arguments");
      return "plain done";
    });
    registerFlightServerFunction("stateful", async (previous, fields) => {
      calls.stateful++;
      if ((previous !== 0 && (!(previous.file instanceof File) || previous.file !== previous.alias || previous.file.lastModified !== 123)) || fields.get("field") !== "value") throw Error("Incorrect stateful arguments");
      const file = new File(["data"], "state.txt", { type: "text/plain", lastModified: 123 });
      return { file, alias: file, version: calls.stateful };
    });
    registerFlightServerFunction("prebound", async (fixed, previous) => {
      if (fixed !== "fixed" || previous !== 0) throw Error("Incorrect prebound arguments");
      calls.prebound++;
      const file = new File(["data"], "state.txt", { type: "text/plain", lastModified: 123 });
      const blob = new Blob(["blob"], { type: "application/octet-stream" });
      const bytes = new Uint16Array([1, 257]);
      return { file, fileAlias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes };
    });
    registerFlightFileFunction("111111111111111111111111", async (previous) => {
      calls.file++;
      if (previous !== 0) throw Error("Incorrect scalar state");
      return new File(["data"], "state.txt", { type: "text/plain", lastModified: 123 });
    });
    async function capturedAction(capture, fields) {
      calls.captured++;
      let nested = capture;
      for (let index = 0; index < 61 && Array.isArray(nested); index++) nested = nested[0];
      if (!(capture === 42 || capture?.$forge === "ordinary" || nested instanceof Map && (nested.get("key") === "value" || nested.get("key") === "x".repeat(16_330) || nested.get("key") === "x".repeat(low))) || fields.get("field") !== "value") throw Error("Incorrect captured arguments");
      return "captured done";
    }
    registerFlightFileFunction("0123456789abcdef01234567", capturedAction, 1);
    let deep = new Map([["key", "value"]]);
    for (let index = 0; index < 61; index++) deep = [deep];
    let low = 16_330, high = 16_384;
    while (low < high) {
      const length = Math.ceil((low + high) / 2);
      if (compatibleCaptures(projectFlightValues([new Map([["key", "x".repeat(length)]])]))) low = length;
      else high = length - 1;
    }
    let rejected = false;
    try { bindFlightFileFunction(capturedAction, new Map([["key", "x".repeat(low + 1)]])); } catch { rejected = true; }
    if (!rejected) throw Error("Oversized capture was accepted");
    const captured = [new Map([["key", "value"]]), 42, { $forge: "ordinary" }, deep, new Map([["key", "x".repeat(16_330)]]), new Map([["key", "x".repeat(low)]])].map(value => bindFlightFileFunction(capturedAction, value));
    sealFlightServerFunctions();
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
      const path = new URL(request.url).pathname;
      if (request.method === "POST" && request.headers.get("x-forge-flight-action") === "forge:action#prebound") {
        const body = await request.clone().formData();
        preboundRequests.push([body.get("0"), body.get("$ACTION_FORGE_ARGUMENTS")]);
      }
      if (path === "/action") return dispatchFlightServerFunction(request);
      if (path === "/captured") return new Response(renderToReadableStream(captured, { onError: () => {} }), { headers: { "content-type": "text/x-component" } });
      if ((path === "/" || path === "/binary" || path === "/state" || path === "/captured-form" || path === "/file-state" || path === "/prebound") && request.method === "POST") return dispatchNativeForm(request);
      if (path === "/counts") return Response.json(calls);
      if (path === "/prebound-requests") return Response.json(preboundRequests);
      if (path === "/browser.js") return new Response(${JSON.stringify(browserCode)}, { headers: { "content-type": "text/javascript" } });
      return new Response('<div id="root"></div><script type="module" src="/browser.js"></script>', { headers: { "content-type": "text/html" } });
    }, error(error) { console.error(error); return new Response(null, { status: 500 }); } });
    console.log(server.url.href);`;
  const child = Bun.spawn([process.execPath, "--no-env-file", "--conditions=react-server", "-"], {
    cwd: root,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  child.stdin.write(serverSource);
  child.stdin.end();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const output = await child.stdout.getReader().read();
    const url = new TextDecoder().decode(output.value).trim();
    expect(url).toMatch(/^http:\/\//);
    browser = await chromium.launch({
      ...(process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(8_000);
    await page.goto(url);
    const ordinaryResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.locator("#ordinary").click();
    expect(new URL((await ordinaryResponse).url()).pathname).toBe("/");
    await page.waitForFunction(
      () => document.querySelector("#ordinary-result")?.textContent !== "pending",
    );
    expect(await page.locator("#ordinary-result").textContent()).toBe("done");
    const plainResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.locator("#plain").click();
    expect((await plainResponse).status()).toBe(200);
    await page.waitForFunction(
      () => document.querySelector("#plain-result")?.textContent !== "pending",
    );
    expect(await page.locator("#plain-result").textContent()).toBe("plain done");
    await page.goto(new URL("/binary", url).href);
    const binaryResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.locator("#binary").click();
    const binaryPost = await binaryResponse;
    expect(binaryPost.status()).toBe(200);
    expect(new URL(binaryPost.url()).pathname).toBe("/binary");
    await page.waitForFunction(
      () => document.querySelector("#binary-result")?.textContent !== "pending",
    );
    expect(await page.locator("#binary-result").textContent()).toBe("binary done");
    const directResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.locator("#captured").click();
    const directPost = await directResponse;
    expect(directPost.status()).toBe(200);
    expect(new URL(directPost.url()).pathname).toBe("/action");
    await page.waitForFunction(
      () => document.querySelector("#captured-result")?.textContent !== "pending",
    );
    expect(await page.locator("#captured-result").textContent()).toBe(
      "captured done,captured done,captured done,captured done,captured done,captured done",
    );
    await page.goto(new URL("/captured-form", url).href);
    const capturedResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.locator("#captured").click();
    const capturedPost = await capturedResponse;
    expect(capturedPost.status()).toBe(200);
    expect(new URL(capturedPost.url()).pathname).toBe("/captured-form");
    await page.waitForFunction(
      () => document.querySelector("#captured-result")?.textContent !== "pending",
    );
    expect(await page.locator("#captured-result").textContent()).toBe(
      "captured done,captured done,captured done,captured done,captured done,captured done",
    );
    await page.goto(new URL("/state", url).href);
    const stateResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await page.locator("#stateful").click();
    expect(new URL((await stateResponse).url()).pathname).toBe("/state");
    await page.waitForFunction(
      () => document.querySelector("#state-result")?.textContent !== "pending",
    );
    expect(await page.locator("#state-result").textContent()).toBe("valid 1");
    await page.locator("#stateful").click();
    await page.waitForFunction(
      () => document.querySelector("#state-result")?.textContent !== "valid 1",
    );
    expect(await page.locator("#state-result").textContent()).toBe("valid 2");
    await page.goto(new URL("/file-state", url).href);
    const fileResponse = page.waitForResponse((response) => response.request().method() === "POST");
    await page.locator("#file").click();
    expect(new URL((await fileResponse).url()).pathname).toBe("/file-state");
    await page.waitForFunction(
      () => document.querySelector("#file-result")?.textContent !== "pending",
    );
    expect(await page.locator("#file-result").textContent()).toBe("valid");
    expect(
      await page.evaluate(async () => await Reflect.get(globalThis, "__flightFile").text()),
    ).toBe("data");
    const preboundResults = [];
    for (const path of ["/unmapped", "/prebound"]) {
      await page.goto(new URL(path, url).href);
      const ordinaryMulti = page.waitForResponse((value) => value.request().method() === "POST");
      await page.locator("#ordinary-multi").click();
      expect((await ordinaryMulti).status()).toBe(200);
      await page.waitForFunction(
        () => document.querySelector("#ordinary-multi-result")?.textContent !== "pending",
      );
      expect(await page.locator("#ordinary-multi-result").textContent()).toBe("parcel");
      const response = page.waitForResponse((value) => value.request().method() === "POST");
      await page.locator("#prebound").click();
      const post = await response;
      await page.waitForFunction(
        () => document.querySelector("#prebound-result")?.textContent !== "pending",
      );
      expect(await page.locator("#prebound-result").textContent()).toBe("valid");
      const state = await page.evaluate(async () => {
        const value = Reflect.get(globalThis, "__flightMultiState");
        return {
          file: value.file instanceof Blob && !(value.file instanceof File),
          name: value.file.name ?? null,
          modified: value.file.lastModified ?? null,
          fileType: value.file.type,
          fileText: await value.file.text(),
          fileAlias: value.file === value.fileAlias,
          blob: value.blob instanceof Blob && !(value.blob instanceof File),
          blobType: value.blob.type,
          blobText: await value.blob.text(),
          blobAlias: value.blob === value.blobAlias,
          typed: value.bytes instanceof Uint16Array,
          bytes: [...value.bytes],
          bytesAlias: value.bytes === value.bytesAlias,
        };
      });
      preboundResults.push([new URL(post.url()).pathname, post.status(), state]);
    }
    const requests = await (await fetch(new URL("/prebound-requests", url))).json();
    expect(requests).toEqual(Array(4).fill([requests[0][0], "1"]));
    const expectedState = {
      file: true,
      name: null,
      modified: null,
      fileType: "text/plain",
      fileText: "data",
      fileAlias: false,
      blob: true,
      blobType: "application/octet-stream",
      blobText: "blob",
      blobAlias: false,
      typed: true,
      bytes: [1, 257],
      bytesAlias: true,
    };
    expect(await (await fetch(new URL("/counts", url))).json()).toEqual({
      ordinary: 1,
      binary: 1,
      stateful: 2,
      file: 1,
      captured: 12,
      prebound: 4,
      plain: 1,
    });
    expect(preboundResults).toEqual([
      ["/action", 200, expectedState],
      ["/prebound", 200, expectedState],
    ]);
  } finally {
    await browser?.close();
    child.kill();
    await child.exited;
  }
}, 25_000);

test("validates projection markers and origin before action mutation", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; return "done"; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["valid", "duplicate", "invalid", "malformed", "origin"]) {
      const body = new FormData();
      body.set("0", kind === "malformed" ? '["$h2","$K1"]' : '[{"value":1},"$K1"]');
      body.append("$ACTION_FORGE_PROJECTION", kind === "invalid" ? "2" : "1");
      if (kind === "duplicate") body.append("$ACTION_FORGE_PROJECTION", "1");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: kind === "origin" ? "https://evil.test" : "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      statuses.push(response.status);
      await response.text();
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 400, 400, 400, 403], calls: 1 });
});

test("dispatches projected multi-bound File and Blob arguments before mutation checks", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (file, value, fields) => {
      if (!(file instanceof File) || file.name !== "bound.txt" || file.lastModified !== 123 ||
          value.file !== file || !(value.blob instanceof Blob) || await value.blob.text() !== "blob" ||
          await file.text() !== "file" || fields.get("field") !== "value") throw Error("Invalid binary arguments");
      calls++;
      return "done";
    });
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const statuses = [];
    for (const kind of ["endpoint", "mapped"]) {
      for (const probe of ["valid", "duplicate", "origin", "oversized"]) {
        const file = new File(["file"], "bound.txt", { lastModified: 123 });
        const projected = await projectFlightFormValue([file, { file, blob: new Blob(["blob"]) }]);
        if (probe === "oversized") projected[0].$forge[1][0] = btoa("x".repeat(16_385));
        const fields = new BrowserFormData(); fields.set("field", "value");
        const body = await encodeReply([projected, fields]);
        body.append("$ACTION_FORGE_ARGUMENTS", "1");
        if (probe === "duplicate") body.append("$ACTION_FORGE_ARGUMENTS", "1");
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: probe === "origin" ? "https://evil.test" : "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
        });
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        statuses.push([response.status, calls]);
      }
    }
    console.log(JSON.stringify({ statuses }));`,
    true,
  );
  expect(result).toEqual({
    statuses: [
      [200, 1],
      [400, 1],
      [403, 1],
      [400, 1],
      [200, 2],
      [400, 2],
      [403, 2],
      [400, 2],
    ],
  });
});

test("explicit stateful multi-bound actions project repeated binary results on both routes", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    const action = registerFlightServerFunction("submit", async (fixed, previous, fields) => {
      if (fixed !== "fixed" || previous.file !== previous.alias || previous.file.name !== "state.txt" ||
          previous.file.type !== "text/plain" || previous.file.lastModified !== 123 ||
          await previous.file.text() !== "contents" || fields.get("intent") !== "increment") throw Error("Invalid state");
      calls++;
        if (fields.has("oversized-result")) return new File([new Uint8Array(16_385)], "large.txt");
      const file = new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 });
      return { file, alias: file, count: previous.count + 1 };
    });
    const stateful = statefulFlightAction(action);
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const results = [];
    for (const kind of ["endpoint", "mapped"]) for (const probe of ["valid", "valid", "metadata", "duplicate", "origin", "oversized-result"]) {
      const file = new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 });
      const projected = await projectFlightFormValue(["fixed", { file, alias: file, count: 0 }]);
      if (probe === "metadata") projected[1].file.$forge[1][1] = "TEXT/PLAIN";
      const fields = new BrowserFormData(); fields.set("intent", "increment");
      if (probe === "oversized-result") fields.set("oversized-result", "1");
      const body = await encodeReply([projected, fields]);
      body.append("$ACTION_FORGE_ARGUMENTS", "1");
      if (probe === "duplicate") body.append("$ACTION_FORGE_ARGUMENTS", "1");
      const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
        method: "POST", headers: { origin: probe === "origin" ? "https://evil.test" : "https://example.test", "x-forge-flight-action": stateful.$$id }, body,
      });
      const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
      results.push([response.status, response.headers.get("x-forge-flight-form-state"), calls]);
      await response.text();
    }
    console.log(JSON.stringify({ results }));`,
    true,
  );
  expect(result.results).toEqual([
    [200, "1", 1],
    [200, "1", 2],
    [400, null, 2],
    [400, null, 2],
    [403, null, 2],
    [500, null, 3],
    [200, "1", 4],
    [200, "1", 5],
    [400, null, 5],
    [400, null, 5],
    [403, null, 5],
    [500, null, 6],
  ]);
});

test("stateful projected results remain submitable across mapped and unmapped requests", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply, createFromReadableStream } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    const action = registerFlightServerFunction("submit", async (...args) => {
      const fields = args.at(-1), previous = args.at(-2);
      if ((args.length === 3 && args[0] !== "fixed") || fields.get("intent") !== "increment" ||
          (previous.count > 0 && previous.text !== "small")) throw Error("Invalid arguments");
      calls++;
      return { count: previous.count + 1, text: previous.count === 2 ? "x".repeat(70_000) : "small" };
    });
    const stateful = statefulFlightAction(action);
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const results = [];
    for (const kind of ["endpoint", "mapped"]) for (const prebound of [false, true]) {
      let previous = { count: 0 };
      for (let attempt = 0; attempt < 3; attempt++) {
        const fields = new BrowserFormData(); fields.set("intent", "increment");
        const body = await encodeReply([await projectFlightFormValue(prebound ? ["fixed", previous] : previous), fields]);
        body.append(prebound ? "$ACTION_FORGE_ARGUMENTS" : "$ACTION_FORGE_PROJECTION", "1");
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": stateful.$$id }, body,
        });
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        results.push([response.status, calls]);
        if (response.ok) previous = decodeFlightFormState(JSON.parse(await createFromReadableStream(response.body)));
      }
    }
    console.log(JSON.stringify({ results }));`,
    true,
  );
  expect(result.results).toEqual([
    [200, 1],
    [200, 2],
    [500, 3],
    [200, 4],
    [200, 5],
    [500, 6],
    [200, 7],
    [200, 8],
    [500, 9],
    [200, 10],
    [200, 11],
    [500, 12],
  ]);
});

test("stateful projected results account for prebound arguments in the next request", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    const stateful = statefulFlightAction(registerFlightServerFunction("submit", async (fixed, previous) => {
      if (fixed.length !== 33_000 || previous !== 0) throw Error("Invalid arguments");
      calls++;
      return "y".repeat(33_000);
    }));
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const results = [];
    for (const kind of ["endpoint", "mapped"]) {
      const body = await encodeReply([await projectFlightFormValue(["x".repeat(33_000), 0]), new BrowserFormData()]);
      body.append("$ACTION_FORGE_ARGUMENTS", "1");
      const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": stateful.$$id }, body,
      });
      const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
      results.push([response.status, calls]);
    }
    console.log(JSON.stringify({ results }));`,
    true,
  );
  expect(result.results).toEqual([
    [500, 1],
    [500, 2],
  ]);
});

test.each(["mutated binding", "unchanged fields"])(
  "stateful preflight includes %s in the next request budget",
  async (probe) => {
    const generated = createTanStackFlightModules({
      root,
      boundaries: [],
      nativeForms: new Map([["/form", "forge:action#submit"]]),
    }).source("rsc", "forge-start:flight-functions");
    const result = await run(
      `import { encodeReply } from "react-server-dom-parcel/client.browser";
      ${generated}
      let calls = 0;
      const stateful = statefulFlightAction(registerFlightServerFunction("submit", async (fixed, previous, fields) => {
        calls++;
        if (fixed.value.length === 33_000) fixed.value = "";
        return "y".repeat(fields.get("result-size") === "large" ? 61_000 : 33_000);
      }));
      sealFlightServerFunctions();
      class BrowserFormData extends FormData { toJSON() { return this; } }
      const results = [];
      for (const kind of ["endpoint", "mapped"]) {
        const fields = new BrowserFormData();
        fields.set("result-size", ${JSON.stringify(probe)} === "unchanged fields" ? "large" : "small");
        if (${JSON.stringify(probe)} === "unchanged fields") fields.set("payload", "f".repeat(6_000));
        const fixed = { value: ${JSON.stringify(probe)} === "mutated binding" ? "x".repeat(33_000) : "fixed" };
        const body = await encodeReply([await projectFlightFormValue([fixed, 0]), fields]);
        body.append("$ACTION_FORGE_ARGUMENTS", "1");
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": stateful.$$id }, body,
        });
        const before = calls;
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        results.push([response.status, calls - before]);
        await response.text();
      }
      console.log(JSON.stringify(results));`,
      true,
    );
    expect(result).toEqual([
      [500, 1],
      [500, 1],
    ]);
  },
);

test("stateful preflight preserves prebound aliases and snapshots fields before mutation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    let getters = 0;
    const stateful = statefulFlightAction(registerFlightServerFunction("submit", async (...args) => {
      calls++;
      const fields = args.at(-1);
      if (args.length === 4) {
        if (args[0] !== args[1] || args[0].value.length !== 33_000) throw Error("Invalid alias");
        args[0].value = "";
        Object.defineProperty(args[0], "trap", { enumerable: true, get() { getters++; return "unsafe"; } });
        return "ok";
      }
      fields.delete("payload");
      return "y".repeat(61_000);
    }));
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const results = [];
    for (const kind of ["endpoint", "mapped"]) for (const probe of ["aliases", "fields"]) {
      const fields = new BrowserFormData();
      if (probe === "fields") fields.set("payload", "f".repeat(6_000));
      const fixed = { value: "x".repeat(33_000) };
      const projected = await projectFlightFormValue(probe === "aliases" ? [fixed, fixed, 0] : 0);
      const body = await encodeReply([projected, fields]);
      body.append(probe === "aliases" ? "$ACTION_FORGE_ARGUMENTS" : "$ACTION_FORGE_PROJECTION", "1");
      const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": stateful.$$id }, body,
      });
      const before = calls;
      const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
      results.push([response.status, calls - before]);
      await response.text();
    }
    console.log(JSON.stringify({ results, getters }));`,
    true,
  );
  expect(result).toEqual({
    results: [
      [200, 1],
      [500, 1],
      [200, 1],
      [500, 1],
    ],
    getters: 0,
  });
});

test("stateful enhanced preflight accounts for native metadata and field count", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    const action = statefulFlightAction(registerFlightServerFunction("submit", async () => { calls++; return "ok"; }));
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const results = [];
    for (const count of [124, 125, 126]) {
      const fields = new BrowserFormData();
      for (let index = 0; index < count; index++) fields.append("field" + index, "x");
      const body = await encodeReply([await projectFlightFormValue(0), fields]);
      body.append("$ACTION_FORGE_PROJECTION", "1");
      const before = calls;
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": action.$$id }, body,
      }));
      results.push([response.status, calls - before]);
      await response.text();
    }
    console.log(JSON.stringify(results));`,
    true,
  );
  expect(result).toEqual([
    [200, 1],
    [500, 1],
    [500, 1],
  ]);
});

test("capture-free inline actions opt into repeated enhanced binary state before sealing", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      async function increment(fixed, previous, fields) {
        "use server";
        return update(fixed, previous, fields);
      }
      const action = stateful(increment);
      return action.bind(null, "fixed");
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.kind).toBe("inline");
  const provider = lowered!.contents
    .replace(
      'import { statefulFlightAction as stateful } from "forge-start:flight-functions";',
      "const stateful = statefulFlightAction;",
    )
    .replace(
      'import { registerFlightFileFunction as __forgeRegisterFlightFile } from "forge-start:flight-functions";',
      "const __forgeRegisterFlightFile = registerFlightFileFunction;",
    );
  const result = await run(
    `import { encodeReply, createFromReadableStream } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    async function update(fixed, previous, fields) {
      if (fixed !== "fixed" || fields.get("intent") !== "increment" ||
          !(previous.file instanceof File) || previous.file !== previous.alias ||
          previous.file.name !== "state.txt" || await previous.file.text() !== "contents") throw Error("Invalid state");
      calls++;
      const file = new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 });
      return { file, alias: file, count: previous.count + 1 };
    }
    ${provider}
    sealFlightServerFunctions();
    const action = Provider();
    let previous = { file: new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 }), count: 0 };
    previous.alias = previous.file;
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const statuses = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const fields = new BrowserFormData(); fields.set("intent", "increment");
      const body = await encodeReply([await projectFlightFormValue(["fixed", previous]), fields]);
      body.append("$ACTION_FORGE_ARGUMENTS", "1");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": action.$$id }, body,
      }));
      statuses.push(response.status);
      if (response.ok) previous = decodeFlightFormState(JSON.parse(await createFromReadableStream(response.body)));
    }
    console.log(JSON.stringify({ statuses, calls, count: previous.count, alias: previous.file === previous.alias }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 200], calls: 2, count: 2, alias: true });
});

test.each([
  ["direct const", "const action = stateful(increment); return { action, ordinary: increment };"],
  ["return", "return { action: stateful((increment)), ordinary: increment };"],
  ["optional call", "return { action: stateful?.(increment), ordinary: increment };"],
  ["JSX", "return <Form action={stateful(increment)} ordinary={increment} />;"],
  [
    "action alias",
    "const alias = increment; return { action: stateful(alias), ordinary: increment };",
  ],
  [
    "opt-in alias",
    "const optIn = stateful; return { action: optIn(increment), ordinary: increment };",
  ],
  [
    "property return",
    "const box = { optIn: stateful }; return { action: box.optIn(increment), ordinary: increment };",
  ],
  [
    "property JSX alias",
    "const box = { optIn: stateful }; const alias = box; return <Form action={alias['optIn'](increment)} ordinary={increment} />;",
  ],
  [
    "extracted property",
    "const box = { optIn: stateful }; const optIn = box.optIn; return { action: optIn(increment), ordinary: increment };",
  ],
  [
    "literal property",
    "return { action: ({ optIn: stateful }).optIn(increment), ordinary: increment };",
  ],
  [
    "nested property alias",
    "const box = { optIn: stateful }; const wrapper = { apply: box.optIn }; return { action: wrapper.apply(increment), ordinary: increment };",
  ],
  [
    "destructured property alias",
    "const box = { optIn: stateful }; const { optIn: selected } = box; return { action: selected(increment), ordinary: increment };",
  ],
  [
    "unrelated property read",
    "const box = { optIn: stateful, label: 'submit' }; const label = box.label; return { action: box.optIn(increment), ordinary: increment };",
  ],
  [
    "unrelated unary property read",
    "const box = { optIn: stateful, label: 'submit' }; const missing = !box.label; return { action: box.optIn(increment), ordinary: increment };",
  ],
  [
    "destructured property with default",
    "const box = { optIn: stateful }; const { optIn = stateful } = box; return { action: optIn(increment), ordinary: increment };",
  ],
  [
    "unrelated computed property read",
    "const box = { optIn: stateful, label: 'submit' }; const label = box['label']; return { action: box.optIn(increment), ordinary: increment };",
  ],
  [
    "eval with a shadowed object",
    "const box = { optIn: stateful }; function unrelated(box, increment) { eval('box.optIn = null'); } return { action: box.optIn(increment), ordinary: increment };",
  ],
])("inline stateful %s preregisters without evaluating the provider", async (_shape, statement) => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const lowered = lowerFlightServerFile(
    "provider.tsx",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      effects++;
      async function increment(previous) { "use server"; return previous + 1; }
      ${statement}
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  const provider = new Bun.Transpiler({ loader: "tsx" }).transformSync(
    "/** @jsxRuntime classic */\n/** @jsx React.createElement */\n" +
      lowered!.contents
        .replace(
          'import { statefulFlightAction as stateful } from "forge-start:flight-functions";',
          "const stateful = statefulFlightAction;",
        )
        .replace(
          'import { registerFlightFileFunction as __forgeRegisterFlightFile } from "forge-start:flight-functions";',
          "const __forgeRegisterFlightFile = registerFlightFileFunction;",
        ),
  );
  const result = await run(
    `${generated}
    let effects = 0;
    const React = { createElement(_type, props) { return props; } };
    function Form() {}
    ${provider}
    const before = effects;
    sealFlightServerFunctions();
    const first = Provider();
    const second = Provider();
    console.log(JSON.stringify({ before, effects, sameStateful: first.action === second.action,
      sameOrdinary: first.ordinary === second.ordinary, distinct: first.action !== first.ordinary,
      ordinaryId: first.ordinary.$$id, statefulId: first.action.$$id,
      ordinaryResult: await first.ordinary(1), statefulResult: await first.action(1) }));`,
    true,
  );
  expect(result).toEqual({
    before: 0,
    effects: 2,
    sameStateful: true,
    sameOrdinary: true,
    distinct: true,
    ordinaryId: "forge:file#0123456789abcdef01234567",
    statefulId: "forge:file#0123456789abcdef01234567:forge-state",
    ordinaryResult: 2,
    statefulResult: 2,
  });
});

test.each([
  "return stateful(increment);",
  "const alias = increment; return stateful(alias);",
  "return stateful(identity(increment));",
  "return <Form action={stateful(increment)} />;",
  "const box = { optIn: stateful }; return box.optIn(increment);",
  "const box = { optIn: stateful, label: 'submit' }; const label = box.label; return box.optIn(increment);",
  "const box = { optIn: stateful }; const alias = box; return <Form action={alias.optIn(increment)} />;",
  "const box = { optIn: stateful }; const { optIn } = box; return optIn(increment);",
  "const box = { optIn: stateful }; const { optIn = stateful } = box; return optIn(increment);",
])("captured inline stateful opt-in fails at build: %s", (statement) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.tsx",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider(value) {
        async function increment(previous) { "use server"; return previous + value; }
        ${statement}
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(capture|inline)/i);
});

test("inline stateful wrappers that may change action identity fail at build", () => {
  for (const statement of [
    "return stateful(identity(increment));",
    "let alias = increment; return stateful(alias);",
    "let alias; alias = increment; return stateful(alias);",
    "let optIn = stateful; return optIn(increment);",
    "return (0, stateful)(increment);",
    "const box = { action: increment }; return stateful(box.action);",
    "const box = { optIn: stateful }; return box.optIn(identity(increment));",
    "const box = { optIn: stateful }; const forged = identity(increment); return box.optIn(forged);",
    "const box = { optIn: stateful }; return (0, box.optIn)(increment);",
    "const box = {}; box.optIn = stateful; return box.optIn(increment);",
    "const box = {}; box.optIn = stateful; const alias = box; return alias.optIn(increment);",
  ]) {
    expect(() =>
      lowerFlightServerFile(
        "provider.js",
        `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
        function Provider() {
          async function increment(previous) { "use server"; return previous; }
          ${statement}
        }`,
        loadFlightParser(root),
        () => "0123456789abcdef01234567",
      ),
    ).toThrow(/stateful.*(direct|alias)/i);
  }
});

test.each([
  "const optIn = stateful; return optIn.call(null, increment);",
  "const box = { optIn: stateful }; return box.optIn.call(null, increment);",
  "const invoke = stateful.call; return invoke(null, increment);",
  "const invoke = stateful.bind(null); return invoke(increment);",
  "return stateful.apply(null, [increment]);",
])("inline stateful indirect invocation fails at build: %s", (statement) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      async function increment(previous) { "use server"; return previous; }
      ${statement}
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(direct|alias|call)/i);
});

test.each([
  "const box = { optIn: stateful }; box.optIn = other; const { optIn = stateful } = box; return optIn(increment);",
  "const box = { optIn: stateful }; consume(box); const { optIn = stateful } = box; return optIn(increment);",
  "const box = { optIn: undefined }; const { optIn = stateful } = box; return optIn(increment);",
])("inline stateful ambiguous defaults fail at build: %s", (statement) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      async function increment(previous) { "use server"; return previous; }
      ${statement}
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(direct|alias|identity)/i);
});

test.each(["eval('increment');", "function read() { return eval('increment'); } read();"])(
  "captured inline actions exposed to direct eval fail at build: %s",
  (statement) => {
    expect(() =>
      lowerFlightServerFile(
        "provider.js",
        `function Provider(value) {
      ${statement}
      async function increment(previous) { "use server"; return previous + value; }
      return increment;
    }`,
        loadFlightParser(root),
        () => "0123456789abcdef01234567",
      ),
    ).toThrow(/captured.*(eval|before)/i);
  },
);

test.each([
  ["action reassignment", "eval('increment = other'); return stateful(increment);", false],
  [
    "alias mutation",
    "let alias = increment; eval('alias = other'); return stateful(alias);",
    false,
  ],
  ["hidden helper", "eval('stateful(increment)'); return increment;", false],
  [
    "nested hidden helper",
    "function invoke() { eval('stateful(increment)'); } return increment;",
    false,
  ],
  [
    "shadowed action with exposed alias",
    "const alias = increment; function invoke(increment) { eval('stateful(alias)'); } return alias;",
    false,
  ],
  [
    "shadowed action with assigned alias",
    "let alias; alias = increment; function invoke(increment) { eval('alias = other'); } return alias;",
    false,
  ],
  [
    "shadowed action with object alias",
    "const box = { action: increment }; function invoke(increment) { eval('stateful(box.action)'); } return box;",
    false,
  ],
  [
    "shadowed action with array alias",
    "const box = [increment]; function invoke(increment) { eval('stateful(box[0])'); } return box;",
    false,
  ],
  [
    "shadowed action with destructured object alias",
    "const { action: alias } = { action: increment }; function invoke(increment) { eval('stateful(alias)'); } return alias;",
    false,
  ],
  [
    "shadowed action with destructured array alias",
    "const [alias] = [increment]; function invoke(increment) { eval('stateful(alias)'); } return alias;",
    false,
  ],
  [
    "shadowed action with property-assigned alias",
    "const box = {}; box.action = increment; function invoke(increment) { eval('stateful(box.action)'); } return box;",
    false,
  ],
  [
    "shadowed action with aliased property-assigned container",
    "const box = {}; box.action = increment; const alias = box; function invoke(increment, box) { eval('stateful(alias.action)'); } return alias;",
    false,
  ],
  [
    "shadowed action with global property-assigned alias",
    "globalThis.action = increment; function invoke(increment) { eval('stateful(globalThis.action)'); } return increment;",
    false,
  ],
  [
    "shadowed action with property-assigned helper",
    "const box = {}; box.optIn = stateful; function invoke(increment) { eval('box.optIn = other'); } return box.optIn(increment);",
    false,
  ],
  [
    "shadowed action with captured parameter mutation",
    "function invoke(increment) { eval('value = 42'); } invoke(null); return increment;",
    true,
  ],
  ["captured hidden helper", "eval('stateful(increment)'); return increment;", true],
])("inline actions reject direct eval with %s at build", (_shape, statement, captured) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider(value) {
        async function increment(previous) { "use server"; return previous + ${captured ? "value" : "1"}; }
        ${statement}
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/eval/i);
});

test("captured inline actions ignore eval in a separately shadowed scope", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `function Provider(value) {
        async function increment(previous) { "use server"; return previous + value; }
        function unrelated(increment, value) { eval('value = 42'); }
        return increment;
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).not.toThrow();
});

test("inline actions ignore eval affecting a separate assigned helper", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      import { other } from "./actions";
      function Provider() {
        async function increment(previous) { "use server"; return previous; }
        const box = {}; box.optIn = stateful;
        function unrelated(increment) { eval('box.optIn = null'); return box.optIn(other); }
        return increment;
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).not.toThrow();
});

test("scope analysis ignores a shadowed eval binding", () => {
  const parser = loadFlightParser(root);
  const nonStrictParser = Object.assign(
    (code: string, options: Parameters<typeof parser>[1]) =>
      parser(code, Object.assign({}, options, { strictMode: false })),
    { loadScope: parser.loadScope },
  );
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      async function increment(previous) { "use server"; return previous + 1; }
      function invoke(eval) { eval('increment = null'); }
      return stateful(increment);
    }`,
    nonStrictParser,
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.contents).toContain("stateful(__forgeInlineFlightAction)");
});

test("captured inline actions in indirect stateful arguments fail at build", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider(value) {
        async function increment(previous) { "use server"; return previous + value; }
        const box = { action: increment };
        return stateful(box.action);
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(direct|identity)/i);
});

test("inline providers can opt into an unrelated module-level action", () => {
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    import { other } from "./actions";
    function Provider() {
      async function increment(previous) { "use server"; return previous + 1; }
      return { ordinary: increment, other: stateful(other) };
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.contents).not.toContain("stateful(__forgeInlineFlightAction)");
});

test("inline providers preserve module actions passed to another function", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      import { other } from "./actions";
      function Provider() {
        async function increment(previous) { "use server"; return previous; }
        consume(stateful(other));
        return increment;
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).not.toThrow();
});

test.each([false, true])(
  "inline providers preserve unrelated namespace actions (captured: %s)",
  async (captured) => {
    const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
      "rsc",
      "forge-start:flight-functions",
    );
    const lowered = lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    import * as actions from "./actions";
    function Provider(value) {
      async function increment(previous) { "use server"; return previous + ${captured ? "value" : "1"}; }
      return { ordinary: increment, other: stateful(actions.other) };
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    );
    expect(lowered?.contents).toContain("stateful(actions.other)");
    expect(lowered?.contents).not.toContain("stateful(__forgeInlineFlightAction)");
    const provider = lowered!.contents
      .replace(
        'import { statefulFlightAction as stateful } from "forge-start:flight-functions";',
        "const stateful = statefulFlightAction;",
      )
      .replace('import * as actions from "./actions";', "")
      .replace(
        /import \{ registerFlightFileFunction as __forgeRegisterFlightFile(?:, bindFlightFileFunction as __forgeBindFlightAction)? \} from "forge-start:flight-functions";/,
        "function __forgeRegisterFlightFile(...args) { return registerFlightFileFunction(...args); } function __forgeBindFlightAction(...args) { return bindFlightFileFunction(...args); }",
      );
    const result = await run(
      `${generated}
    const other = async value => value + 2;
    registerFlightServerFunction("other", other);
    const registeredOther = statefulFlightAction(other);
    {
    const actions = { other };
    ${provider}
    sealFlightServerFunctions();
    const result = Provider(1);
    console.log(JSON.stringify({ same: result.other === registeredOther,
      other: await result.other(1), ordinary: await result.ordinary(1) }));
    }`,
      true,
    );
    expect(result).toEqual({ same: true, other: 3, ordinary: 2 });
  },
);

test("inline providers preserve indirect calls for unrelated module actions", () => {
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    import { other } from "./actions";
    function Provider() {
      async function increment(previous) { "use server"; return previous + 1; }
      const alias = other;
      return { ordinary: increment, other: stateful.call(null, alias) };
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.contents).not.toContain("stateful(__forgeInlineFlightAction)");
});

test("inline providers preserve bound helpers for unrelated module actions", () => {
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    import { other } from "./actions";
    function Provider() {
      async function increment(previous) { "use server"; return previous + 1; }
      const invoke = stateful.bind(null);
      return { ordinary: increment, other: invoke(other) };
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.contents).not.toContain("stateful(__forgeInlineFlightAction)");
});

test("inline providers preserve aliases of unrelated module-level actions", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    import { other } from "./actions";
    function Provider() {
      async function increment(previous) { "use server"; return previous + 1; }
      const alias = other;
      return { ordinary: increment, other: stateful(alias) };
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.contents).not.toContain("stateful(__forgeInlineFlightAction)");
  const provider = lowered!.contents
    .replace(
      'import { statefulFlightAction as stateful } from "forge-start:flight-functions";',
      "const stateful = statefulFlightAction;",
    )
    .replace('import { other } from "./actions";', "")
    .replace(
      'import { registerFlightFileFunction as __forgeRegisterFlightFile } from "forge-start:flight-functions";',
      "const __forgeRegisterFlightFile = registerFlightFileFunction;",
    );
  const result = await run(
    `${generated}
    const other = async value => value + 2;
    registerFlightServerFunction("other", other);
    const registeredOther = statefulFlightAction(other);
    ${provider}
    sealFlightServerFunctions();
    const result = Provider();
    console.log(JSON.stringify({ same: result.other === registeredOther,
      other: await result.other(1), ordinary: await result.ordinary(1) }));`,
    true,
  );
  expect(result).toEqual({ same: true, other: 3, ordinary: 2 });
});

test.each([
  "eval('box.optIn = action => action');",
  "(eval as typeof eval)('box.optIn = action => action');",
  "function mutate() { eval('box.optIn = action => action'); } mutate();",
  "const alias = box; eval('alias.optIn = action => action');",
])("inline stateful object rejects direct eval mutation: %s", (mutation) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.ts",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const box = { optIn: stateful };
      ${mutation}
      async function increment(previous) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful|eval/i);
});

test.each([
  "const key = 'optIn'; box[key] = action => action;",
  "const value = box.unknown;",
  "const { unknown } = box;",
  "box.optIn = action => action;",
  "delete box.optIn;",
  "consume(box);",
  "const alias = box; alias.optIn = action => action;",
])("inline stateful object rejects unsafe use: %s", (mutation) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const box = { optIn: stateful };
      ${mutation}
      async function increment(previous) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(direct|alias|identity)/i);
});

test("inline stateful helper objects that escape fail at build", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const box = { optIn: stateful };
      consume(box);
      async function increment(previous) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(direct|alias|identity)/i);
});

test.each([
  ["returned helper", "const factory = () => stateful; return factory()(increment);"],
  ["inline factory", "return (() => stateful)()(increment);"],
  [
    "factory object",
    "const factory = () => ({ optIn: stateful }); return factory().optIn(increment);",
  ],
  [
    "stored factory result",
    "const factory = () => stateful; const optIn = factory(); return optIn(increment);",
  ],
  [
    "stored factory property",
    "const factory = () => stateful; const box = { optIn: factory() }; return box.optIn(increment);",
  ],
  ["helper wrapper", "const wrap = action => stateful(action); return wrap(increment);"],
  ["escaped helper", "consume(stateful); return consume(increment);"],
  ["escaped helper through another consumer", "register(stateful); return consume(increment);"],
  ["helper escaped inside object", "register({ optIn: stateful }); return consume(increment);"],
  [
    "helper escaped inside aliased object",
    "const box = { optIn: stateful }; register(box); return consume(increment);",
  ],
  ["escaped helper and returned action", "register(stateful); return increment;"],
])("inline actions reject unproven %s at build", (_shape, statement) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider() {
        async function increment(previous) { "use server"; return previous; }
        ${statement}
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/inline action.*(helper|direct|safe)/i);
});

test("inline actions reject a module-level escaped helper at build", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      register(stateful);
      function Provider() {
        async function increment(previous) { "use server"; return previous; }
        return consume(increment);
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/inline action.*(helper|direct|safe)/i);
});

test("string-named inline stateful import is preregistered", () => {
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import { "statefulFlightAction" as stateful } from "forge-start:flight-functions";
    function Provider() {
      async function increment(previous) { "use server"; return previous; }
      return stateful(increment);
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  expect(lowered?.contents).toContain("stateful(__forgeInlineFlightAction)");
});

test.each([
  ['import { statefulFlightAction as stateful } from "forge-start:flight-functions";', "stateful"],
  ['import * as flight from "forge-start:flight-functions";', "flight.statefulFlightAction"],
])("inline stateful object getters fail at build: %s", (importSource, helper) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `${importSource}
    function Provider() {
      const box = { get optIn() { return ${helper}; } };
      async function increment(previous) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful|getter|accessor/i);
});

test("inline stateful getters in objects with other methods fail at build", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider() {
        const box = { other() {}, get optIn() { return stateful; } };
        async function increment(previous) { "use server"; return previous; }
        return box.optIn(increment);
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful|getter|accessor/i);
});

test("inline action calls through getters with unprovable return values fail at build", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider() {
        const getHelper = () => stateful;
        const box = { get optIn() { return getHelper(); } };
        async function increment(previous) { "use server"; return previous; }
        return box.optIn(increment);
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/getter|accessor/i);
});

test.each([
  "const optIn = box.optIn; return optIn(increment);",
  "const { optIn } = box; return optIn(increment);",
  "const alias = box; return alias.optIn(increment);",
])("inline action calls through getter aliases fail at build: %s", (statement) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      function Provider() {
        const getHelper = () => stateful;
        const box = { get optIn() { return getHelper(); } };
        async function increment(previous) { "use server"; return previous; }
        ${statement}
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/getter|accessor/i);
});

test("inline actions preserve unrelated getter calls with module actions", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      import { other } from "./actions";
      function Provider() {
        const getHelper = () => stateful;
        const box = { get optIn() { return getHelper(); }, get label() { return "label"; } };
        async function increment(previous) { "use server"; return previous; }
        return { ordinary: increment, other: box.optIn(other), label: box.label };
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).not.toThrow();
});

test.each([
  [
    "class getter",
    "class Box { get optIn() { return stateful; } } const box = new Box(); return box.optIn(increment);",
  ],
  [
    "opaque class getter",
    "class Box { get optIn() { return getHelper(); } } const box = new Box(); return box.optIn(increment);",
  ],
  [
    "destructured opaque class getter",
    "class Box { get optIn() { return getHelper(); } } const box = new Box(); const { optIn } = box; return optIn(increment);",
  ],
  [
    "side-effectful getter",
    "let optIn = action => action; const box = { get setup() { optIn = stateful; } }; box.setup; return optIn(increment);",
  ],
])("inline actions reject unproven %s before sealing", (_shape, statement) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      import { getHelper } from "./helpers";
      function Provider() {
        async function increment(previous) { "use server"; return previous; }
        ${statement}
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/inline action.*(helper|direct|safe)/i);
});

test("inline actions preserve unrelated class getter calls with module actions and ordinary getters", () => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
      import { other } from "./actions";
      function Provider() {
        class Box { get optIn() { return stateful; } get label() { throw new Error("executed at build"); } }
        const box = new Box();
        const ordinary = action => action;
        async function increment(previous) { "use server"; return previous; }
        return { ordinary: ordinary(increment), other: box.optIn(other), label: box.label };
      }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).not.toThrow();
});

test.each([
  "return flight.statefulFlightAction(increment);",
  "const optIn = flight.statefulFlightAction; return optIn(increment);",
  "const { statefulFlightAction: optIn } = flight; return optIn(increment);",
])("namespace opt-in for inline actions is preregistered: %s", async (statement) => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const lowered = lowerFlightServerFile(
    "provider.js",
    `import * as flight from "forge-start:flight-functions";
    function Provider() {
      async function increment(previous) { "use server"; return previous + 1; }
      ${statement}
    }`,
    loadFlightParser(root),
    () => "0123456789abcdef01234567",
  );
  const provider = lowered!.contents
    .replace(
      'import * as flight from "forge-start:flight-functions";',
      "const flight = { statefulFlightAction };",
    )
    .replace(
      'import { registerFlightFileFunction as __forgeRegisterFlightFile } from "forge-start:flight-functions";',
      "const __forgeRegisterFlightFile = registerFlightFileFunction;",
    );
  const result = await run(
    `${generated}\n${provider}\nsealFlightServerFunctions();
    const action = Provider();
    console.log(JSON.stringify({ id: action.$$id, value: await action(1) }));`,
    true,
  );
  expect(result).toEqual({ id: "forge:file#0123456789abcdef01234567:forge-state", value: 2 });
});

test("inline stateful registration requires the actual unshadowed opt-in import", () => {
  for (const source of [
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const stateful = action => action;
      async function increment(previous, fields) { "use server"; return previous; }
      const action = stateful(increment);
      return action;
    }`,
    `import { statefulFlightAction as stateful } from "another-module";
    function Provider() {
      async function increment(previous, fields) { "use server"; return previous; }
      const action = stateful(increment);
      return action;
    }`,
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const box = { optIn: action => action, unrelated: stateful };
      async function increment(previous, fields) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
    `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const box = { optIn: action => action };
      async function increment(previous, fields) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
  ]) {
    const lowered = lowerFlightServerFile(
      "provider.js",
      source,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    );
    expect(lowered?.contents).not.toContain("stateful(__forgeInlineFlightAction)");
  }
});

test.each([
  "box.optIn = action => action;",
  "(box.optIn) = action => action;",
  "({ replacement: box.optIn } = { replacement: action => action });",
])("inline stateful helper mutation fails at build: %s", (mutation) => {
  expect(() =>
    lowerFlightServerFile(
      "provider.js",
      `import { statefulFlightAction as stateful } from "forge-start:flight-functions";
    function Provider() {
      const box = { optIn: stateful };
      ${mutation}
      async function increment(previous, fields) { "use server"; return previous; }
      return box.optIn(increment);
    }`,
      loadFlightParser(root),
      () => "0123456789abcdef01234567",
    ),
  ).toThrow(/stateful.*(direct|alias|identity)/i);
});

test("sealed capture-free inline actions cannot register stateful aliases after rendering begins", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    const action = async () => { calls++; };
    registerFlightFileFunction("0123456789abcdef01234567", action);
    sealFlightServerFunctions();
    let error;
    try { statefulFlightAction(action); } catch (caught) { error = caught.message; }
    const body = new FormData();
    body.set("0", '[0,"$K1"]');
    body.set("$ACTION_FORGE_PROJECTION", "1");
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:file#0123456789abcdef01234567:forge-state" }, body,
    }));
    console.log(JSON.stringify({ error, status: response.status, calls }));`,
    true,
  );
  expect(result).toEqual({
    error: "Forge Flight stateful actions must be registered before sealing",
    status: 404,
    calls: 0,
  });
});

test("rejects stateful aliases for actions that did not opt in", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; return 1; });
    sealFlightServerFunctions();
    const enhanced = new FormData();
    enhanced.set("0", '[0,"$K1"]');
    enhanced.set("$ACTION_FORGE_PROJECTION", "1");
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit:forge-state" }, body: enhanced,
    }));
    const native = new FormData();
    native.set("$ACTION_REF_forge", "");
    native.set("$ACTION_KEY", "p/form");
    native.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit:forge-state", bound: "$@1" }));
    native.set("$ACTION_forge:forge-state-v1", await encodeFlightFormState(0));
    const mapped = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: native,
    }));
    console.log(JSON.stringify({ enhanced: response.status, mapped: mapped.status, calls }));`,
    true,
  );
  expect(result).toEqual({ enhanced: 404, mapped: 400, calls: 0 });
});

test("keeps captured and ordinary projected argument budgets independent", async () => {
  const id = "forge:file#0123456789abcdef01234567";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightFileFunction("0123456789abcdef01234567", async (capture, value, fields) => {
      if (capture.length !== 16380 || value.length !== 16380 || fields.get("field") !== "value") throw Error("Invalid arguments");
      calls++;
    }, 1);
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const statuses = [];
    let sizes;
    for (const kind of ["endpoint", "mapped"]) {
      for (const [capture, value, probe] of [[16381, 1, "capture"], [1, 16381, "ordinary"], [1, 1, "reference"], [1, 1, "body"], [16380, 16380, "valid"]]) {
        const projected = await projectFlightFormValue(["c".repeat(capture), "v".repeat(value)]);
        const fields = new BrowserFormData(); fields.set("field", "value");
        if (probe === "body") fields.set("padding", "x".repeat(65_536));
        const body = await encodeReply([projected, fields]);
        body.append("$ACTION_FORGE_ARGUMENTS", "1");
        if (probe === "reference") body.set("0", '["$F2","$K1"]');
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": ${JSON.stringify(id)} }, body,
        });
        if (probe === "valid") {
          const model = JSON.parse(body.get("0")).slice(0, -1);
          const encoder = new TextEncoder();
          sizes = [encoder.encode(JSON.stringify(projected.slice(0, 1))).byteLength,
            encoder.encode(JSON.stringify(projected.slice(1))).byteLength,
            encoder.encode(JSON.stringify(model)).byteLength, (await request.clone().arrayBuffer()).byteLength];
        }
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        statuses.push([response.status, calls]);
      }
    }
    console.log(JSON.stringify({ statuses, sizes }));`,
    true,
  );
  expect(result.statuses).toEqual([
    [413, 0],
    [413, 0],
    [400, 0],
    [413, 0],
    [200, 1],
    [413, 1],
    [413, 1],
    [400, 1],
    [413, 1],
    [200, 2],
  ]);
  expect(result.sizes.slice(0, 3)).toEqual([16_384, 16_384, 32_769]);
  expect(result.sizes[3]).toBeLessThanOrEqual(65_536);
});

test("keeps captured and ordinary projected argument budgets independent with rich captures", async () => {
  const id = "forge:file#0123456789abcdef01234567";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    let expectedLength = 0;
    registerFlightFileFunction("0123456789abcdef01234567", async (capture, value, fields) => {
      if (!(capture instanceof Map) || capture.get("key").length !== expectedLength || value !== "ordinary" || fields.get("field") !== "value") throw Error("Invalid arguments");
      calls++;
    }, 1);
    let low = 16_300, high = 16_384;
    while (low < high) {
      const length = Math.ceil((low + high) / 2);
      if (compatibleCaptures(projectFlightValues([new Map([["key", "x".repeat(length)]])]))) low = length;
      else high = length - 1;
    }
    expectedLength = low;
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const statuses = [];
    let sizes;
    for (const kind of ["endpoint", "mapped"]) {
      for (const length of [low + 1, low]) {
        const [capture] = projectFlightValues([new Map([["key", "x".repeat(length)]])]);
        const projected = await projectFlightFormValue([capture, "ordinary"]);
        const fields = new BrowserFormData(); fields.set("field", "value");
        const body = await encodeReply([projected, fields]);
        body.append("$ACTION_FORGE_ARGUMENTS", "1");
        if (length === low) {
          const encoder = new TextEncoder();
          sizes = [encoder.encode(JSON.stringify([capture])).byteLength,
            encoder.encode(JSON.stringify(projected.slice(0, 1))).byteLength];
        }
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": ${JSON.stringify(id)} }, body,
        });
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        statuses.push([response.status, calls]);
      }
    }
    console.log(JSON.stringify({ statuses, sizes }));`,
    true,
  );
  expect(result.statuses).toEqual([
    [413, 0],
    [200, 1],
    [413, 1],
    [200, 2],
  ]);
  expect(result.sizes[0]).toBe(16_384);
  expect(result.sizes[1]).toBeGreaterThan(16_384);
});

test("dispatches mapped enhanced forms with zero bound arguments", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (fields) => { if (fields.get("field") === "value") calls++; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const id of ["forge:action#submit", "forge:action#forged"]) {
      const body = new FormData(); body.set("0", '["$K1"]'); body.set("_1_field", "value");
      const response = await dispatchNativeForm(new Request("https://example.test/form", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": id }, body,
      }));
      statuses.push([response.status, calls]);
    }
    console.log(JSON.stringify({ statuses }));`,
    true,
  );
  expect(result).toEqual({
    statuses: [
      [200, 1],
      [400, 1],
    ],
  });
});

test("rejects oversized marked captured forms before mutation on both routes", async () => {
  const id = "forge:file#0123456789abcdef01234567";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    async function action(capture) { calls++; return capture.get("key").length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    let low = 16_330, high = 16_384;
    while (low < high) {
      const length = Math.ceil((low + high) / 2);
      if (compatibleCaptures(projectFlightValues([new Map([["key", "x".repeat(length)]])]))) low = length;
      else high = length - 1;
    }
    let rejected = false;
    try { bindFlightFileFunction(action, new Map([["key", "x".repeat(low + 1)]])); } catch { rejected = true; }
    const sizes = [];
    for (const length of [low, low + 1]) {
      const encoded = await encodeReply(projectFlightValues([new Map([["key", "x".repeat(length)]])]));
      if (typeof encoded !== "string") throw Error("Expected text capture encoding");
      sizes.push(new TextEncoder().encode(encoded).byteLength);
    }
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const statuses = [];
    for (const kind of ["action", "mapped"]) {
      for (const length of [low, low + 1]) {
        const [capture] = projectFlightValues([new Map([["key", "x".repeat(length)]])]);
        const body = await encodeReply([await projectFlightFormValue(capture), new BrowserFormData()]);
        body.set("$ACTION_FORGE_PROJECTION", "1");
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": ${JSON.stringify(id)} }, body,
        });
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        statuses.push(response.status);
        await response.text();
      }
    }
    console.log(JSON.stringify({ rejected, sizes, statuses, calls }));`,
    true,
  );
  expect(result).toEqual({
    rejected: true,
    sizes: [16_384, 16_385],
    statuses: [200, 400, 200, 400],
    calls: 2,
  });
});

test("marked results use ordinary Flight for unsupported state without claiming projection", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
      if (fields.get("kind") === "form") { const result = new FormData(); result.set("answer", "done"); return result; }
      if (fields.get("kind") === "disguised") {
        class DisguisedFormData extends FormData { *values() {} }
        const result = new DisguisedFormData();
        result.set("file", new File(["data"], "state.txt", { lastModified: 123 }));
        return result;
      }
      if (fields.get("kind") === "override") {
        const result = new FormData();
        result.toJSON = () => new File(["data"], "state.txt", { lastModified: 123 });
        return result;
      }
      const file = new File(["x".repeat(16_385)], "state.txt", { lastModified: 123 });
      return { file };
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["file", "disguised", "override", "form"]) {
      const body = new FormData();
      body.set("0", '[0,"$K1"]');
      body.set("_1_kind", kind);
      body.set("$ACTION_FORGE_PROJECTION", "1");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      results.push([response.status, response.headers.get("x-forge-flight-form-state"), await response.text()]);
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result.calls).toBe(4);
  expect(result.results.map((entry: unknown[]) => entry.slice(0, 2))).toEqual([
    [200, null],
    [200, null],
    [500, null],
    [200, null],
  ]);
});

test("rejects forged binary MIME metadata before native or enhanced action mutation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; return "ok"; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured", "enhanced"]) {
      for (const [type, mime] of ["Blob", "File"].flatMap(type =>
        ["", "text/plain", "TEXT/PLAIN", "text/\\u0001plain", "text/\\u00e9"].map(mime => [type, mime]))) {
        const projected = { $forge: [type, ["YQ==", mime, ...(type === "File" ? ["state.txt", 123] : [])]] };
        const body = new FormData();
        if (kind === "enhanced") {
          body.set("0", JSON.stringify([projected, "$K1"]));
          body.set("$ACTION_FORGE_PROJECTION", "1");
        } else {
          body.set("$ACTION_REF_forge", "");
          body.set("$ACTION_KEY", "p/form");
          body.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
          body.set("$ACTION_forge:forge-state-v1", encodeProjectedFlightFormState(projected));
        }
        const request = new Request("https://example.test/" + (kind === "enhanced" ? "action" : "form"), {
          method: "POST", headers: { origin: "https://example.test", ...(kind === "enhanced" ? { "x-forge-flight-action": "forge:action#submit" } : {}) }, body,
        });
        const result = kind === "registered" ? await dispatchRegisteredNativeForm(request)
          : kind === "configured" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        statuses.push((result.response ?? result).status ?? 200);
      }
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({
    statuses: Array.from({ length: 6 }, () => [200, 200, 400, 400, 400]).flat(),
    calls: 12,
  });
});

test("rejects noncanonical File names before native or enhanced action mutation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const names = [
    "plain.txt",
    "\ud83d\ude00.txt",
    "\ufffd.txt",
    "\ud800",
    "\udc00",
    "x\ud800y",
    "\ud800\ud800",
    [0xd800],
    [65],
  ];
  const result = await run(
    `${generated}
    let calls = 0;
    const seen = [];
    registerFlightServerFunction("submit", async previous => { calls++; seen.push(previous.name); return previous.name; });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured", "enhanced", "arguments", "mapped-arguments"]) {
      for (const name of ${JSON.stringify(names)}) {
        const projected = { $forge: ["File", ["eA==", "text/plain", name, 123]] };
        const body = new FormData();
        if (kind === "enhanced" || kind.endsWith("arguments")) {
          body.set("0", JSON.stringify([kind.endsWith("arguments") ? [projected, 0] : projected, "$K1"]));
          body.set(kind.endsWith("arguments") ? "$ACTION_FORGE_ARGUMENTS" : "$ACTION_FORGE_PROJECTION", "1");
        } else {
          body.set("$ACTION_REF_forge", "");
          body.set("$ACTION_KEY", "p/form");
          body.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
          body.set("$ACTION_forge:forge-state-v1", encodeProjectedFlightFormState(projected));
        }
        const request = new Request("https://example.test/" + (["enhanced", "arguments"].includes(kind) ? "action" : "form"), {
          method: "POST", headers: { origin: "https://example.test", ...(["enhanced", "arguments", "mapped-arguments"].includes(kind) ? { "x-forge-flight-action": "forge:action#submit" } : {}) }, body,
        });
        const before = calls;
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request)
          : ["configured", "mapped-arguments"].includes(kind) ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        results.push([(dispatched.response ?? dispatched).status ?? 200, calls - before]);
      }
    }
    console.log(JSON.stringify({ results, calls, seen }));`,
    true,
  );
  expect(result).toEqual({
    results: Array.from({ length: 5 }, () => [
      [200, 1],
      [200, 1],
      [200, 1],
      [400, 0],
      [400, 0],
      [400, 0],
      [400, 0],
      [400, 0],
      [400, 0],
    ]).flat(),
    calls: 15,
    seen: Array.from({ length: 5 }, () => ["plain.txt", "\ud83d\ude00.txt", "\ufffd.txt"]).flat(),
  });
});

test("fails explicitly when an action returns a File with an unpaired surrogate name", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => {
      calls++;
      const file = new File(["x"], "\\ud800", { lastModified: 123 });
      return { file, alias: file };
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured", "enhanced", "mapped-enhanced"]) {
      const body = new FormData();
      if (kind.endsWith("enhanced")) {
        body.set("0", '[0,"$K1"]');
        body.set("$ACTION_FORGE_PROJECTION", "1");
      } else {
        body.set("$ACTION_REF_forge", "");
        body.set("$ACTION_KEY", "p/form");
        body.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        body.set("$ACTION_forge:forge-state-v1", await encodeFlightFormState(0));
      }
      const request = new Request("https://example.test/" + (kind === "enhanced" ? "action" : "form"), {
        method: "POST", headers: { origin: "https://example.test", ...(kind.endsWith("enhanced") ? { "x-forge-flight-action": "forge:action#submit" } : {}) }, body,
      });
      const before = calls;
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request)
        : kind === "enhanced" ? await dispatchFlightServerFunction(request) : await dispatchNativeForm(request);
      const response = dispatched.response ?? dispatched;
      results.push([response.status, response.headers?.get("x-forge-flight-form-state") ?? null, calls - before]);
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result).toEqual({ results: Array.from({ length: 4 }, () => [500, null, 1]), calls: 4 });
});

test("rejects malformed result File names after an oversized Blob without repeating the action", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => {
      calls++;
      return [new Blob([new Uint8Array(16_385)]), new File(["x"], "\\ud800")];
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured", "enhanced", "mapped-enhanced"]) {
      const body = new FormData();
      if (kind.endsWith("enhanced")) {
        body.set("0", '[0,"$K1"]');
        body.set("$ACTION_FORGE_PROJECTION", "1");
      } else {
        body.set("$ACTION_REF_forge", "");
        body.set("$ACTION_KEY", "p/form");
        body.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        body.set("$ACTION_forge:forge-state-v1", await encodeFlightFormState(0));
      }
      const request = new Request("https://example.test/" + (kind === "enhanced" ? "action" : "form"), {
        method: "POST", headers: { origin: "https://example.test", ...(kind.endsWith("enhanced") ? { "x-forge-flight-action": "forge:action#submit" } : {}) }, body,
      });
      const before = calls;
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request)
        : kind === "enhanced" ? await dispatchFlightServerFunction(request) : await dispatchNativeForm(request);
      const response = dispatched.response ?? dispatched;
      results.push([response.status, response.headers?.get("x-forge-flight-form-state") ?? null, calls - before]);
      await response.text();
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result).toEqual({ results: Array.from({ length: 4 }, () => [500, null, 1]), calls: 4 });
});

test("falls back for marked containers that cannot be inspected within bounds", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    console.error = () => {};
    let calls = 0, getters = 0, traps = 0;
    registerFlightServerFunction("submit", async (_previous, fields) => {
      calls++;
      const kind = fields.get("kind");
      const bad = () => new File(["x"], "\\ud800");
      if (kind === "map") return [new Blob([new Uint8Array(16_385)]), new Map([["key", new Set([bad()])]])];
      if (kind === "form") { const form = new FormData(); form.set("file", bad()); return form; }
      if (kind === "accessor") return { get value() { getters++; return bad(); } };
      if (kind === "typed-accessor") { const bytes = new Uint8Array(1); Object.defineProperty(bytes, "length", { get() { getters++; return 1; } }); return bytes; }
      if (kind === "proxy") return new Proxy({}, { ownKeys() { traps++; return []; }, getPrototypeOf() { traps++; return Object.prototype; } });
      if (kind === "opaque") return new (class Result { constructor() { this.file = bad(); } })();
      if (kind === "depth") { let value = 0; for (let index = 0; index < 70; index++) value = [value]; return value; }
      if (kind === "count") return Array.from({ length: 16_385 }, () => 0);
      if (kind === "sparse") return Array(1_000_000);
      if (kind === "binary-budget") return Array.from({ length: 5 }, () => new Blob([new Uint8Array(16_385)]));
      if (kind === "valid-form") { const form = new FormData(); form.set("file", new File(["ok"], "ok.txt")); return form; }
      return { file: new File([new Uint8Array(16_385)], "ok.txt") };
    });
    sealFlightServerFunctions();
    const results = [];
    for (const route of ["action", "form"]) {
      for (const kind of ["map", "form", "accessor", "typed-accessor", "proxy", "opaque", "depth", "count", "sparse", "binary-budget", "valid-form", "valid-oversized"]) {
        const body = new FormData();
        body.set("0", '[0,"$K1"]');
        body.set("_1_kind", kind);
        body.set("$ACTION_FORGE_PROJECTION", "1");
        const before = calls;
        const request = new Request("https://example.test/" + route, { method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body });
        const response = route === "action" ? await dispatchFlightServerFunction(request) : await dispatchNativeForm(request);
        results.push([response.status, response.headers.get("x-forge-flight-form-state"), calls - before]);
        await response.text();
      }
    }
    console.log(JSON.stringify({ results, calls, getters, traps }));`,
    true,
  );
  expect(result.results).toEqual(
    Array.from({ length: 2 }, () => [
      [500, null, 1],
      [500, null, 1],
      ...Array.from({ length: 10 }, () => [200, null, 1]),
    ]).flat(),
  );
  expect(result.calls).toBe(24);
  expect(result.getters).toBeGreaterThan(0);
  expect(result.traps).toBeGreaterThan(0);
});

test("marked result fallback cannot observe mutations after validation", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0, getters = 0;
    registerFlightServerFunction("submit", async () => {
      calls++;
      const result = [new Blob([new Uint8Array(16_385)]), { marker: "validated-result", file: new File(["ok"], "ok.txt") }];
      queueMicrotask(() => queueMicrotask(() => {
        Object.defineProperty(result[1], "file", { enumerable: true, get() { getters++; return new File(["x"], "\\ud800"); } });
      }));
      return result;
    });
    sealFlightServerFunctions();
    const body = new FormData();
    body.set("0", '[0,"$K1"]');
    body.set("$ACTION_FORGE_PROJECTION", "1");
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
    }));
    const text = await response.text();
    console.log(JSON.stringify({ status: response.status, calls, getters, valid: text.includes("validated-result") }));`,
    true,
  );
  expect(result).toEqual({ status: 200, calls: 1, getters: 0, valid: true });
});

test("Node marked dispatch falls back for opaque manipulated binary internals", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = Bun.spawn(["node", "--conditions=react-server", "--input-type=module", "-"], {
    cwd: root,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  child.stdin.write(`${generated}
    let calls = 0, getters = 0;
    registerFlightServerFunction("submit", async (_previous, fields) => {
      calls++;
      const file = new File(["ok"], "ok.txt", { lastModified: 123 });
      const state = file[Reflect.ownKeys(file).find(key => String(key) === "Symbol(state)")];
      if (fields.get("kind") === "bad") state.name = "\\ud800";
      if (fields.get("kind") === "state-getter") Object.defineProperty(state, "name", { get() { getters++; return "ok.txt"; } });
      if (fields.get("kind") === "own-getter") Object.defineProperty(file, Reflect.ownKeys(file).find(key => String(key) === "Symbol(kType)"), { get() { getters++; return ""; } });
      return [new Blob([new Uint8Array(16_385)]), file];
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["bad", "state-getter", "own-getter", "valid"]) {
      const body = new FormData();
      body.set("0", '[0,"$K1"]'); body.set("_1_kind", kind); body.set("$ACTION_FORGE_PROJECTION", "1");
      const before = calls;
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      results.push([response.status, response.headers.get("x-forge-flight-form-state"), calls - before]);
      await response.text();
    }
    console.log(JSON.stringify({ results, calls, getters }));`);
  child.stdin.end();
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output);
  expect(result.results).toEqual([
    [500, null, 1],
    [200, null, 1],
    [200, null, 1],
    [200, null, 1],
  ]);
  expect(result.calls).toBe(4);
  expect(result.getters).toBeGreaterThan(0);
});

test("rejects noncanonical binary state metadata before action mutation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous) => {
      calls++;
      return await previous.text();
    });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["action", "mapped"]) {
      for (const base64 of ["YQ==", "YQ", "YR==", "YQ==\\n"]) {
        const body = new FormData();
        body.set("0", JSON.stringify([{ $forge: ["Blob", [base64, "text/plain"]] }, "$K1"]));
        body.set("$ACTION_FORGE_PROJECTION", "1");
        const request = new Request("https://example.test/" + (kind === "mapped" ? "form" : "action"), {
          method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
        });
        const response = kind === "mapped" ? await dispatchNativeForm(request) : await dispatchFlightServerFunction(request);
        statuses.push(response.status);
        await response.text();
      }
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 400, 400, 400, 200, 400, 400, 400], calls: 2 });
});

test("rejects marked native-form projections for captured targets before invocation", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    const calls = [];
    const single = "111111111111111111111111";
    const multiple = "222222222222222222222222";
    registerFlightFileFunction(single, async (captured) => { calls.push(["single", captured instanceof Map]); return "done"; }, 1);
    registerFlightFileFunction(multiple, async () => { calls.push(["multiple"]); return "done"; }, 2);
    sealFlightServerFunctions();
    const projected = projectFlightValues([new Map([["key", "value"]])]);
    const statuses = [];
    for (const [target, marked] of [[single, true], [multiple, true], [single, false]]) {
      const body = new FormData();
      body.set("0", JSON.stringify([...projected, "$K1"]));
      if (marked) body.set("$ACTION_FORGE_PROJECTION", "1");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:file#" + target }, body,
      }));
      statuses.push(response.status);
      await response.text();
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [400, 400, 200], calls: [["single", true]] });
});

test("mapped projections use the configured target and retain origin checks", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const calls = { submit: 0, other: 0 };
    registerFlightServerFunction("submit", async () => { calls.submit++; return "done"; });
    registerFlightServerFunction("other", async () => { calls.other++; return "wrong"; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["valid", "origin", "duplicate", "negative-zero-bigint"]) {
      const body = new FormData();
      body.set("0", kind === "negative-zero-bigint" ? '["$n-0","$K1"]' : '[{"value":1},"$K1"]');
      body.append("$ACTION_FORGE_PROJECTION", "1");
      if (kind === "duplicate") body.append("$ACTION_FORGE_PROJECTION", "1");
      const response = await dispatchNativeForm(new Request("https://example.test/form", {
        method: "POST", headers: { origin: kind === "origin" ? "https://evil.test" : "https://example.test", "x-forge-flight-action": "forge:action#other" }, body,
      }));
      statuses.push(response.status);
      await response.text();
    }
    const scalarResponse = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:action#submit" }, body: '["$n-0"]',
    }));
    statuses.push(scalarResponse.status);
    await scalarResponse.text();
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 403, 400, 400, 400], calls: { submit: 1, other: 0 } });
});

test("does not interpret ordinary user objects as projected values", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (value) => {
      calls++;
      return value.$forge[0] === "Date" && value.$forge[1] === "2024-01-02T03:04:05.000Z";
    });
    sealFlightServerFunctions();
    const body = new FormData();
    body.set("0", '[{"$forge":["Date","2024-01-02T03:04:05.000Z"]},"$K1"]');
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit", "x-forge-flight-form-state": "1" }, body,
    }));
    console.log(JSON.stringify({ status: response.status, marker: response.headers.get("x-forge-flight-form-state"), body: await response.text(), calls }));`,
    true,
  );
  expect(result.status).toBe(200);
  expect(result.marker).toBeNull();
  expect(result.body).toContain("true");
  expect(result.calls).toBe(1);
});

test("ordinary multipart actions with scalar arguments use ordinary Flight responses", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (value, fields) => {
      if (value === 7 && fields.get("amount") === "3") calls++;
      if (fields.get("return-value") === "scalar") return "done";
      if (fields.get("return-value") === "rich") {
        const shared = { label: "shared" };
        return { shared, map: new Map([["key", shared]]), date: new Date("2024-01-02T03:04:05.000Z") };
      }
    });
    sealFlightServerFunctions();
    const responses = [];
    for (const returnsValue of ["", "scalar", "rich"]) {
      const body = new FormData();
      body.set("0", '[7,"$K1"]');
      body.set("_1_amount", "3");
      if (returnsValue) body.set("_1_return-value", returnsValue);
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      responses.push([response.status, response.headers.get("x-forge-flight-form-state"), await response.text()]);
    }
    console.log(JSON.stringify({ responses, calls }));
  `,
    true,
  );
  expect(result.calls).toBe(3);
  expect(result.responses.map((response: unknown[]) => response.slice(0, 2))).toEqual([
    [200, null],
    [200, null],
    [200, null],
  ]);
  expect(result.responses[1][2]).toContain("done");
  const { createFromFetch } = createRequire(join(root, "package.json"))(
    "react-server-dom-parcel/client.browser",
  ) as { createFromFetch(response: Promise<Response>): Promise<any> };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const rich = await createFromFetch(Promise.resolve(new Response(result.responses[2][2])));
    expect(rich.map.get("key")).toBe(rich.shared);
    expect(rich.date).toEqual(new Date("2024-01-02T03:04:05.000Z"));
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("special scalar multipart arguments use ordinary Flight responses", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    const seen = [];
    registerFlightServerFunction("submit", async (value) => {
      seen.push(typeof value === "bigint" ? String(value) + "n" : Object.is(value, -0) ? "-0" : String(value));
      return "done";
    });
    sealFlightServerFunctions();
    const responses = [];
    for (const scalar of ["$-0", "$NaN", "$Infinity", "$-Infinity", "$n42", "$n" + "9".repeat(300), "$n-" + "9".repeat(299), "$n-" + "9".repeat(300)]) {
      const body = new FormData();
      body.set("0", JSON.stringify([scalar, "$K1"]));
      body.set("_1_field", "value");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      responses.push([response.status, response.headers.get("x-forge-flight-form-state")]);
      await response.text();
    }
    console.log(JSON.stringify({ seen, responses }));`,
    true,
  );
  expect(result).toEqual({
    seen: [
      "-0",
      "NaN",
      "Infinity",
      "-Infinity",
      "42n",
      "9".repeat(300) + "n",
      "-" + "9".repeat(299) + "n",
    ],
    responses: [...Array.from({ length: 7 }, () => [200, null]), [400, null]],
  });
});

test("encodes undefined structured action state without disguising it as an ordinary response", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; });
    sealFlightServerFunctions();
    const body = new FormData();
    body.set("0", '[{"value":1},"$K1"]');
    body.set("$ACTION_FORGE_PROJECTION", "1");
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
    }));
    console.log(JSON.stringify({ status: response.status, marker: response.headers.get("x-forge-flight-form-state"), body: await response.text(), calls }));`,
    true,
  );
  expect(result.status).toBe(200);
  expect(result.marker).toBe("1");
  expect(result.calls).toBe(1);
  const { createFromFetch } = createRequire(join(root, "package.json"))(
    "react-server-dom-parcel/client.browser",
  ) as { createFromFetch(response: Promise<Response>): Promise<string> };
  const codec = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { decodeFlightFormState };",
  )() as { decodeFlightFormState(value: unknown): unknown };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const wire = await createFromFetch(Promise.resolve(new Response(result.body)));
    expect(codec.decodeFlightFormState(JSON.parse(wire))).toBeUndefined();
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("accepts undefined nested in structured multipart state", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous) => {
      calls++;
      if (!Object.hasOwn(previous, "value") || previous.value !== undefined) throw new Error("Undefined property was lost");
      return true;
    });
    sealFlightServerFunctions();
    class BrowserFormData extends FormData { toJSON() { return this; } }
    const statuses = [];
    for (const previous of [await projectFlightFormValue({ value: undefined }), { value: undefined }]) {
      const body = await encodeReply([previous, new BrowserFormData()]);
      body.set("$ACTION_FORGE_PROJECTION", "1");
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
      }));
      statuses.push(response.status);
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 400], calls: 1 });
});

test("native action uploads retain metadata from the parsed multipart request", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const received = [];
    registerFlightServerFunction("submit", async (...args) => {
      const file = args.at(-1).get("upload");
      received.push({ name: file.name, type: file.type, lastModified: file.lastModified, contents: await file.text() });
      return null;
    });
    sealFlightServerFunctions();
    const expected = [];
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      fields.set("upload", new File(["data"], "sample.txt", { type: "text/plain", lastModified: 123 }));
      if (kind === "registered") fields.set("$ACTION_ID_forge:action#submit", "");
      else {
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", "p/form");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        fields.set("$ACTION_forge:1", "[null]");
      }
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const file = (await request.clone().formData()).get("upload");
      expected.push({ name: file.name, type: file.type, lastModified: file.lastModified, contents: await file.text() });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      statuses.push((dispatched.response ?? dispatched).status ?? 200);
    }
    console.log(JSON.stringify({ expected, received, statuses }));`,
    true,
  );
  expect(result.statuses).toEqual([200, 200]);
  expect(result.received).toEqual(result.expected);
});

test("React renders binary progressive state as a JavaScript-only fallback", async () => {
  const result = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createServerReference } from "react-server-dom-parcel/client.node";
    console.error = () => {};
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const fallbacks = [];
    for (const previous of [new File(["data"], "state.txt"), new Blob(["data"]), new Uint8Array([1])]) {
      function Form() {
        const [, submit] = useActionState(createServerReference("forge:action", "submit"), previous, "/form");
        return React.createElement("form", { action: submit }, React.createElement("button", null, "Submit"));
      }
      const html = await new Response(await renderToReadableStream(React.createElement(Form))).text();
      fallbacks.push(html.includes("javascript:throw"));
    }
    console.log(JSON.stringify(fallbacks));
  `);
  expect(result).toEqual([true, true, true]);
});

test("React resumes binary action state but cannot render its next progressive submission", async () => {
  const result = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createServerReference } from "react-server-dom-parcel/client.node";
    console.error = () => {};
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const action = createServerReference("forge:action", "submit");
    const results = [];
    for (const previous of [new File(["data"], "state.txt"), new Blob(["data"]), new Uint8Array([1])]) {
      function Form() {
        const [state, submit] = useActionState(action, "initial", "/form");
        return React.createElement("form", { action: submit },
          React.createElement("output", null, state === previous ? "resumed" : "initial"),
          React.createElement("button", null, "Submit"));
      }
      const formState = [previous, "p/form", "forge:action#submit", 0];
      const html = await new Response(await renderToReadableStream(React.createElement(Form), { formState })).text();
      results.push({ resumed: html.includes("<output>resumed</output>"), fallback: html.includes("javascript:throw") });
    }
    console.log(JSON.stringify(results));
  `);
  expect(result).toEqual(Array.from({ length: 3 }, () => ({ resumed: true, fallback: true })));
});

test("React Flight loses File metadata while transporting binary values", async () => {
  const flight = await run(
    `import { renderToReadableStream } from "react-server-dom-parcel/server.node";
    const file = new File(["file"], "state.txt", { type: "text/plain", lastModified: 123 });
    const blob = new Blob(["blob"], { type: "text/plain" });
    const bytes = new Uint16Array([1, 65535]);
    const stream = renderToReadableStream({ file, fileAlias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes }, { onError: () => {} });
    console.log(JSON.stringify(Buffer.from(await new Response(stream).arrayBuffer()).toString("base64")));`,
    true,
  );
  const { createFromReadableStream } = createRequire(join(root, "package.json"))(
    "react-server-dom-parcel/client.browser",
  ) as { createFromReadableStream(stream: ReadableStream<Uint8Array>): Promise<any> };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const value = await createFromReadableStream(
      new Response(Uint8Array.from(Buffer.from(flight, "base64"))).body!,
    );
    expect(value.file).toBeInstanceOf(Blob);
    expect(value.file).not.toBeInstanceOf(File);
    expect(value.file.type).toBe("text/plain");
    expect(await value.file.text()).toBe("file");
    expect(value.file.name).toBeUndefined();
    expect(value.file.lastModified).not.toBe(123);
    expect(value.file).toBe(value.fileAlias);
    expect(value.blob).toBe(value.blobAlias);
    expect(value.bytes).toBe(value.bytesAlias);
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("React gives the form encoder indistinguishable stateful and ordinary bound references", async () => {
  const result = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    const calls = [];
    const initial = { value: "same" };
    const action = registerServerReference(async () => {}, "forge:action#submit", (id, bound) => {
      calls.push(Promise.resolve(bound).then(args => ({ id, length: args.length, same: args[0] === initial })));
      return { name: "$ACTION_REF_probe", method: "POST", encType: "multipart/form-data", data: new FormData() };
    });
    function Stateful() {
      const [, submit] = useActionState(action, initial, "/form");
      return React.createElement("form", { action: submit });
    }
    function Ordinary() {
      return React.createElement("form", { action: action.bind(null, initial) });
    }
    for (const component of [Stateful, Ordinary]) {
      await new Response(await renderToReadableStream(React.createElement(component))).text();
    }
    console.log(JSON.stringify(await Promise.all(calls)));
  `);
  expect(result).toEqual([
    { id: "forge:action#submit", length: 1, same: true },
    { id: "forge:action#submit", length: 1, same: true },
  ]);
});

test("Bun.peek exposes bound arguments but not whether React forms are stateful", async () => {
  const result = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    const calls = [];
    const action = registerServerReference(async () => {}, "forge:action#submit", (id, bound) => {
      const peeked = Bun.peek(bound);
      calls.push({ id, status: Bun.peek.status(bound), pending: peeked === bound, args: peeked });
      const data = new FormData();
      data.set("$ACTION_probe:0", JSON.stringify({ id, bound: "$@1" }));
      return { name: "$ACTION_REF_probe", method: "POST", encType: "multipart/form-data", data };
    });
    function Forms() {
      const first = { file: new File(["first"], "state.txt", { type: "text/plain", lastModified: 123 }) };
      first.alias = first.file;
      const second = { file: new File(["other"], "state.txt", { type: "text/plain", lastModified: 123 }) };
      second.alias = second.file;
      const [, firstSubmit] = useActionState(action, first, "/first");
      const [, secondSubmit] = useActionState(action, second, "/second");
      return React.createElement(React.Fragment, null,
        React.createElement("form", { action }),
        React.createElement("form", { action: action.bind(null) }),
        React.createElement("form", { action: action.bind(null, first) }),
        React.createElement("form", { action: action.bind(null, "one", "two") }),
        React.createElement("form", { action: firstSubmit }),
        React.createElement("form", { action: secondSubmit }));
    }
    const html = await new Response(await renderToReadableStream(React.createElement(Forms))).text();
    console.log(JSON.stringify({ calls: await Promise.all(calls.map(async call => ({
      id: call.id, status: call.status, pending: call.pending, length: call.args.length,
      file: call.args[0]?.file ? { name: call.args[0].file.name, type: call.args[0].file.type,
        modified: call.args[0].file.lastModified, contents: await call.args[0].file.text(),
        alias: call.args[0].file === call.args[0].alias } : null,
    }))), keys: [...html.matchAll(/name="\\$ACTION_KEY" value="([^"]*)"/g)].map(match => match[1]) }));
  `);
  const first = {
    name: "state.txt",
    type: "text/plain",
    modified: 123,
    contents: "first",
    alias: true,
  };
  const second = { ...first, contents: "other" };
  expect(result.calls).toEqual(
    [null, null, first, null, first, second].map((file, index) => ({
      id: "forge:action#submit",
      status: "fulfilled",
      pending: false,
      length: [0, 0, 1, 2, 1, 1][index],
      file,
    })),
  );
  expect(result.keys).toEqual(["p/first", "p/second"]);
});

test("React retains separate inline binary form state across repeated encoder suspensions", async () => {
  const result = await run(`
    import React, { Suspense, useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    const calls = [];
    const labels = new WeakMap();
    const counts = { first: 0, other: 0 };
    const action = registerServerReference(async () => {}, "forge:action#submit", (id, bound) => {
      const args = Bun.peek(bound);
      if (args instanceof Promise) throw args;
      const label = labels.get(args[0].file);
      calls.push({ label, bound, state: args[0], file: args[0].file });
      if (++counts[label] <= 2) throw Promise.resolve();
      const data = new FormData();
      data.set("$ACTION_probe:0", JSON.stringify({ id, bound: "$@1" }));
      return { name: "$ACTION_REF_probe", method: "POST", encType: "multipart/form-data", data };
    });
    function Form({ label }) {
      const file = new File([label], "state.txt", { type: "text/plain", lastModified: 123 });
      labels.set(file, label);
      const [state, submit] = useActionState(action, { file, alias: file }, "/" + label);
      return React.createElement("form", { action: submit }, React.createElement("output", null, state.file.name));
    }
    const tree = React.createElement(React.Fragment, null, ...["first", "other"].map(label =>
      React.createElement(Suspense, { key: label, fallback: "pending" }, React.createElement(Form, { label }))));
    const html = await new Response(await renderToReadableStream(tree, { signal: AbortSignal.timeout(3000) })).text();
    console.log(JSON.stringify({ counts, forms: await Promise.all(["first", "other"].map(async label => {
      const group = calls.filter(call => call.label === label);
      const other = calls.find(call => call.label !== label);
      return { label, calls: group.length, sameBound: group.every(call => call.bound === group[0].bound),
        sameState: group.every(call => call.state === group[0].state),
        sameFile: group.every(call => call.file === group[0].file),
        separate: group[0].bound !== other.bound && group[0].state !== other.state && group[0].file !== other.file,
        alias: group.every(call => call.state.file === call.state.alias), contents: await group[0].file.text() };
    })), keys: [...html.matchAll(/name="\\$ACTION_KEY" value="([^"]*)"/g)].map(match => match[1]).sort() }));
  `);
  expect(result.counts).toEqual({ first: 3, other: 3 });
  expect(result.forms).toEqual(
    ["first", "other"].map((label) => ({
      label,
      calls: 3,
      sameBound: true,
      sameState: true,
      sameFile: true,
      separate: true,
      alias: true,
      contents: label,
    })),
  );
  expect(result.keys).toEqual(["p/first", "p/other"]);
});

test("a peek-based graph encoder accepts ordinary and stateful forms with the same binary state", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const encoder = generated.replace(/^import .*?;\n/, "").replaceAll("export ", "");
  const html = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    ${encoder}
    const graphEncoder = createFlightFormActionEncoder();
    const action = registerServerReference(async () => {}, "forge:action#submit", (id, bound) => {
      const args = Bun.peek(bound);
      if (Array.isArray(args) && args.length === 0) return { name: "$ACTION_ID_" + id, method: "POST", encType: "multipart/form-data", data: null };
      return graphEncoder(id, bound);
    });
    const file = new File(["first"], "state.txt", { type: "text/plain", lastModified: 123 });
    const initial = { file, alias: file };
    function Forms() {
      const [, submit] = useActionState(action, initial, "/state");
      return React.createElement(React.Fragment, null,
        React.createElement("form", { action: action.bind(null, initial) }),
        React.createElement("form", { action: submit }));
    }
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Forms), { signal: AbortSignal.timeout(3000) })).text()));
  `);
  const forms: [string, string][][] = [];
  let current: [string, string][] = [];
  const unescape = (value: string) =>
    value.replace(
      /&(?:quot|#x27|lt|gt|amp);/g,
      (entity) =>
        ({ "&quot;": '"', "&#x27;": "'", "&lt;": "<", "&gt;": ">", "&amp;": "&" })[entity]!,
    );
  await new HTMLRewriter()
    .on("form", {
      element() {
        current = [];
        forms.push(current);
      },
    })
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null)
          current.push([unescape(name), unescape(element.getAttribute("value") ?? "")]);
      },
    })
    .transform(new Response(html))
    .text();
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous) => {
      if (previous.file !== previous.alias || await previous.file.text() !== "first") throw new Error("Invalid state");
      calls++;
      return previous;
    });
    sealFlightServerFunctions();
    const results = [];
    for (const entries of ${JSON.stringify(forms)}) {
      const fields = new FormData();
      for (const [name, value] of entries) fields.append(name, value);
      const dispatched = await dispatchRegisteredNativeForm(new Request("https://example.test/state", {
        method: "POST", headers: { origin: "https://example.test" }, body: fields,
      }));
      results.push({ status: dispatched.response?.status ?? 200, direct: dispatched.direct ?? false,
        key: dispatched.formState?.[1] ?? null });
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(forms).toHaveLength(2);
  expect(result).toEqual({
    results: [
      { status: 200, direct: true, key: null },
      { status: 200, direct: false, key: "p/state" },
    ],
    calls: 2,
  });
});

test("React recreates unbound encoder promises and does not fall back on undefined", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] })
    .source("rsc", "forge-start:flight-functions")
    .replace(/^import .*?;\n/, "")
    .replaceAll("export ", "");
  const result = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    ${generated}
    console.error = () => {};
    const action = registerServerReference(async () => {}, "forge:action#submit", createFlightFormActionEncoder());
    let first;
    let second;
    try { action.$$FORM_ACTION("first"); } catch (value) { first = value; }
    await first;
    try { action.$$FORM_ACTION("second"); } catch (value) { second = value; }
    const calls = [];
    const noFallback = registerServerReference(async () => {}, "forge:action#other", (id, bound) => {
      calls.push(bound);
      return undefined;
    });
    let renderError = false;
    try { await new Response(await renderToReadableStream(React.createElement("form", { action: noFallback }))).text(); }
    catch { renderError = true; }
    console.log(JSON.stringify({ firstPending: first instanceof Promise, secondPending: second instanceof Promise,
      different: first !== second, calls: calls.length, renderError }));
  `);
  expect(result).toEqual({
    firstPending: true,
    secondPending: true,
    different: true,
    calls: 1,
    renderError: true,
  });
});

test("React cannot synchronously distinguish direct from bound form encoder promises", async () => {
  const result = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    const calls = [];
    const action = registerServerReference(async () => {}, "forge:action#submit", (id, bound) => {
      calls.push({ id, promise: bound instanceof Promise, keys: Reflect.ownKeys(bound), args: bound });
      return { name: "$ACTION_ID_" + id, method: "POST", encType: "multipart/form-data", data: null };
    });
    function Forms() {
      const [, stateful] = useActionState(action, "state", "/form");
      return React.createElement(React.Fragment, null,
        React.createElement("form", { action }),
        React.createElement("form", { action: action.bind(null, "bound") }),
        React.createElement("form", { action: stateful }));
    }
    const html = await new Response(await renderToReadableStream(React.createElement(Forms))).text();
    console.log(JSON.stringify({ calls: await Promise.all(calls.map(async ({ id, promise, keys, args }) =>
      ({ id, promise, keys, args: await args }))), directFields: (html.match(/\\$ACTION_ID_forge:action#submit/g) || []).length,
      stateKey: html.includes("$ACTION_KEY") }));
  `);
  expect(result).toEqual({
    calls: [[], ["bound"], ["state"]].map((args) => ({
      id: "forge:action#submit",
      promise: true,
      keys: [],
      args,
    })),
    directFields: 3,
    stateKey: false,
  });
});

test("the sealed automatic dispatcher accepts React's ordinary bound form metadata", async () => {
  const html = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    const action = registerServerReference(async () => {}, "forge:action#submit");
    const form = React.createElement("form", { action: action.bind(null, "first", "second") },
      React.createElement("input", { name: "value", value: "ordinary", readOnly: true }));
    console.log(JSON.stringify(await new Response(await renderToReadableStream(form)).text()));
  `);
  const entries: [string, string][] = [];
  const unescape = (value: string) =>
    value.replace(
      /&(?:quot|#x27|lt|gt|amp);/g,
      (entity) =>
        ({ "&quot;": '"', "&#x27;": "'", "&lt;": "<", "&gt;": ">", "&amp;": "&" })[entity]!,
    );
  await new HTMLRewriter()
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name) entries.push([unescape(name), unescape(element.getAttribute("value") ?? "")]);
      },
    })
    .transform(new Response(html))
    .text();
  expect(entries.some(([name]) => name.startsWith("$ACTION_REF_"))).toBe(true);
  expect(entries.some(([name]) => name === "$ACTION_KEY")).toBe(false);
  expect(JSON.parse(entries.find(([name]) => name.endsWith(":0"))![1])).toEqual({
    id: "forge:action#submit",
    bound: "$@1",
  });
  expect(JSON.parse(entries.find(([name]) => name.endsWith(":1"))![1])).toEqual([
    "first",
    "second",
  ]);
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (first, second, fields) => {
      if (first === "first" && second === "second" && fields.get("value") === "ordinary") calls++;
    });
    sealFlightServerFunctions();
    const fields = new FormData();
    for (const [name, value] of ${JSON.stringify(entries)}) fields.append(name, value);
    const result = await dispatchRegisteredNativeForm(new Request("https://example.test/", {
      method: "POST", headers: { origin: "https://example.test" }, body: fields,
    }));
    console.log(JSON.stringify({ handled: result.handled, direct: result.direct, calls }));`,
    true,
  );
  expect(result).toEqual({ handled: true, direct: true, calls: 1 });
});

test("dispatches pre-bound action state graph arguments on both native form paths", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (...args) => {
      const [first, second, previous, fields] = args;
      calls.push({ count: args.length, alias: first === second.shared && first === previous.shared,
        value: first.value, previous: previous.value, field: fields.get("value") });
      return "result";
    });
    sealFlightServerFunctions();
    const shared = { value: "fixed" };
    const graph = await encodeFlightFormState([shared, { shared }, { shared, value: "previous" }]);
    const variants = [
      {}, { graph: "not json" }, { graph: await encodeFlightFormState([]) },
      { graph: await encodeFlightFormState([1]) }, { graph: await encodeFlightFormState(Array(33).fill(1)) },
      { graph: await encodeFlightFormState({ value: 1 }) }, { graph: "x".repeat(32_769) },
      { duplicate: true }, { extra: true }, { wrongId: true }, { origin: "https://other.test" }, { crossSite: true },
    ];
    const results = [];
    for (const kind of ["registered", "configured"]) for (const variant of variants) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p/form");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: variant.wrongId ? "forge:action#other" : "forge:action#submit", bound: "$@1" }));
      fields.set("$ACTION_forge:forge-args-v1", variant.graph ?? graph);
      if (variant.duplicate) fields.append("$ACTION_forge:forge-args-v1", graph);
      if (variant.extra) fields.set("$ACTION_forge:extra", "1");
      fields.set("value", "submitted");
      const before = calls.length;
      const request = new Request("https://example.test/form", { method: "POST",
        headers: { origin: variant.origin ?? "https://example.test", ...(variant.crossSite ? { "sec-fetch-site": "cross-site" } : {}) }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push({ status: (dispatched.response ?? dispatched).status ?? 200, calls: calls.length - before,
        state: dispatched.formState ?? (Array.isArray(dispatched) ? dispatched : null) });
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result.results).toEqual(
    ["registered", "configured"].flatMap((kind) => [
      { status: 200, calls: 1, state: ["result", "p/form", "forge:action#submit", 2] },
      ...Array.from({ length: 8 }, () => ({ status: 400, calls: 0, state: null })),
      { status: kind === "registered" ? 404 : 400, calls: 0, state: null },
      ...Array.from({ length: 2 }, () => ({ status: 403, calls: 0, state: null })),
    ]),
  );
  expect(result.calls).toEqual(
    Array.from({ length: 2 }, () => ({
      count: 4,
      alias: true,
      value: "fixed",
      previous: "previous",
      field: "submitted",
    })),
  );
});

test("dispatches pre-bound action state native fallback on both native form paths", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (...args) => {
      const [first, second, previous, fields] = args;
      calls.push({ count: args.length, alias: first === second.shared && first === previous.shared,
        value: first.value, previous: previous.value, field: fields.get("value") });
      return "result";
    });
    sealFlightServerFunctions();
    const shared = { value: "fixed" };
    const bindings = [[shared, { shared }, { shared, value: "previous" }], [], Array(33).fill(1)];
    const results = [];
    for (const kind of ["registered", "configured"]) for (const bound of bindings) {
      const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve(bound) });
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p/form");
      if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
      else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
      fields.set("value", "submitted");
      const before = calls.length;
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push({ status: (dispatched.response ?? dispatched).status ?? 200, calls: calls.length - before,
        state: dispatched.formState ?? (Array.isArray(dispatched) ? dispatched : null) });
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result.results).toEqual(
    Array.from({ length: 2 }, () => [
      { status: 200, calls: 1, state: ["result", "p/form", "forge:action#submit", 2] },
      { status: 400, calls: 0, state: null },
      { status: 400, calls: 0, state: null },
    ]).flat(),
  );
  expect(result.calls).toEqual(
    Array.from({ length: 2 }, () => ({
      count: 4,
      alias: true,
      value: "fixed",
      previous: "previous",
      field: "submitted",
    })),
  );
});

test("preflights the complete next pre-bound action state binding", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (fixed, previous, fields) => {
      calls++;
      return "r".repeat(Number(fields.get("size")));
    });
    sealFlightServerFunctions();
    const results = [];
    const resubmissions = [];
    for (const kind of ["registered", "configured"]) for (const variant of [
      { fixed: "f".repeat(20_000), size: 14_000 },
      { fixed: "f".repeat(25_000), size: 41_000 },
      { fixed: new Blob(["b".repeat(10_000)]), size: 30_000 },
    ]) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p/form");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
      fields.set("$ACTION_forge:forge-args-v1", await encodeFlightFormState([variant.fixed, 0]));
      fields.set("size", String(variant.size));
      const before = calls;
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      const state = dispatched.formState ?? (Array.isArray(dispatched) ? dispatched : null);
      results.push({ status: (dispatched.response ?? dispatched).status ?? 200, calls: calls - before,
        state: state && [state[0].length, ...state.slice(1)] });
      if (state) {
        const encoded = await encodeNativeFlightReply({ id: "forge:action#submit", bound: Promise.resolve([variant.fixed, state[0]]) });
        const nextFields = new FormData();
        nextFields.set("$ACTION_REF_forge", "");
        nextFields.set("$ACTION_KEY", "p/form");
        if (typeof encoded === "string") nextFields.set("$ACTION_forge:0", encoded);
        else for (const [name, value] of encoded) nextFields.append("$ACTION_forge:" + name, value);
        nextFields.set("size", "1");
        const nextRequest = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: nextFields });
        const next = kind === "registered" ? await dispatchRegisteredNativeForm(nextRequest) : await dispatchNativeForm(nextRequest);
        resubmissions.push({ status: (next.response ?? next).status ?? 200, state: next.formState ?? (Array.isArray(next) ? next : null) });
      }
    }
    console.log(JSON.stringify({ results, resubmissions }));`,
    true,
  );
  expect(result.results).toEqual(
    Array.from({ length: 2 }, () => [
      { status: 200, calls: 1, state: [14_000, "p/form", "forge:action#submit", 1] },
      { status: 500, calls: 1, state: null },
      { status: 500, calls: 1, state: null },
    ]).flat(),
  );
  expect(result.resubmissions).toEqual(
    Array.from({ length: 2 }, () => ({
      status: 200,
      state: ["r", "p/form", "forge:action#submit", 1],
    })),
  );
});

test("native preflight snapshots bindings and submitted fields before action mutation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (fixed, previous, fields) => {
      calls++;
      fixed.value = "";
      fields.delete("payload");
      return "r".repeat(Number(fields.get("size")));
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) for (const format of ["graph", "fallback"]) for (const probe of ["binding", "fields"]) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p/form");
      const bound = [{ value: probe === "binding" ? "f".repeat(25_000) : "fixed" }, 0];
      if (format === "graph") {
        fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        fields.set("$ACTION_forge:forge-args-v1", await encodeFlightFormState(bound));
      } else {
        const encoded = await encodeNativeFlightReply({ id: "forge:action#submit", bound: Promise.resolve(bound) });
        if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
        else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
      }
      fields.set("size", probe === "binding" ? "41000" : "61000");
      if (probe === "fields") fields.set("payload", "p".repeat(6_000));
      const before = calls;
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push([(dispatched.response ?? dispatched).status ?? 200, calls - before]);
    }
    console.log(JSON.stringify(results));`,
    true,
  );
  expect(result).toEqual(Array.from({ length: 8 }, () => [500, 1]));
});

test("native preflight keeps binary argument aliases and never observes action mutations", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    let getters = 0;
    registerFlightServerFunction("submit", async (fixed, alias, previous, fields) => {
      calls++;
      if (fixed !== alias || fixed.file !== fixed.fileAlias || fixed.blob !== fixed.blobAlias ||
          !(fixed.file instanceof File) || fixed.file.name !== "fixed.txt" || fixed.file.lastModified !== 123 ||
          !(fixed.blob instanceof Blob) || fixed.blob instanceof File || fields.get("field") !== "value") throw Error("Invalid binding");
      Object.defineProperty(fixed, "trap", { enumerable: true, get() { getters++; return "unsafe"; } });
      return "ok";
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      const file = new File(["file"], "fixed.txt", { lastModified: 123 });
      const blob = new Blob(["blob"]);
      const fixed = { file, fileAlias: file, blob, blobAlias: blob };
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p/form");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
      fields.set("$ACTION_forge:forge-args-v1", await encodeFlightFormState([fixed, fixed, 0]));
      fields.set("field", "value");
      const before = calls;
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push([(dispatched.response ?? dispatched).status ?? 200, calls - before]);
    }
    console.log(JSON.stringify({ results, getters }));`,
    true,
  );
  expect(result).toEqual({
    results: [
      [200, 1],
      [200, 1],
    ],
    getters: 0,
  });
});

test("React resumes and hydrates pre-bound action state with the dispatched arity", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const formState = await run(
    `${generated}
    registerFlightServerFunction("submit", async (first, second, previous) => first + second + previous);
    sealFlightServerFunctions();
    const fields = new FormData();
    fields.set("$ACTION_REF_forge", "");
    fields.set("$ACTION_KEY", "p/form");
    fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
    fields.set("$ACTION_forge:forge-args-v1", await encodeFlightFormState(["a", "b", "c"]));
    const result = await dispatchRegisteredNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: fields,
    }));
    console.log(JSON.stringify(result.formState));`,
    true,
  );
  expect(formState).toEqual(["abc", "p/form", "forge:action#submit", 2]);
  const render = `
    import React, { useActionState, useEffect, useState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createServerReference } from "react-server-dom-parcel/client.node";
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const action = createServerReference("forge:action", "submit").bind(null, "a", "b");
    function App() {
      const [state, submit] = useActionState(action, "initial", "/form");
      const [hydrated, setHydrated] = useState(false);
      useEffect(() => setHydrated(true), []);
      return React.createElement("form", { action: submit },
        React.createElement("output", { id: "state", "data-hydrated": hydrated }, state));
    }
  `;
  const html = await run(`${render}
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(App), { formState: ${JSON.stringify(formState)} })).text()));
  `);
  expect(html).toContain(">abc</output>");
  const wrongArity = await run(`${render}
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(App), { formState: ["abc", "p/form", "forge:action#submit", 1] })).text()));
  `);
  expect(wrongArity).toContain(">initial</output>");
  const browserSource = `
    import React, { useActionState, useEffect, useState } from "react";
    import { hydrateRoot } from "react-dom/client";
    import { createServerReference } from "react-server-dom-parcel/client.browser";
    const action = createServerReference("forge:action", "submit").bind(null, "a", "b");
    function App() {
      const [state, submit] = useActionState(action, "initial", "/form");
      const [hydrated, setHydrated] = useState(false);
      useEffect(() => setHydrated(true), []);
      return React.createElement("form", { action: submit },
        React.createElement("output", { id: "state", "data-hydrated": hydrated }, state));
    }
    globalThis.hydrationErrors = [];
    hydrateRoot(document.getElementById("root"), React.createElement(App), {
      formState: ${JSON.stringify(formState)}, onRecoverableError: error => globalThis.hydrationErrors.push(error.message),
    });`;
  const build = await Bun.build({
    entrypoints: ["pre-bound-hydration-entry"],
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "pre-bound-hydration-entry",
        setup(builder) {
          builder.onResolve({ filter: /^pre-bound-hydration-entry$/ }, () => ({
            path: "entry",
            namespace: "pre-bound",
          }));
          builder.onLoad({ filter: /.*/, namespace: "pre-bound" }, () => ({
            contents: browserSource,
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  expect(build.success).toBe(true);
  const browser = await chromium.launch({
    ...(process.platform === "linux"
      ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
      : { channel: "chrome" }),
    timeout: 10_000,
  });
  try {
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.setContent(`<div id="root">${html}</div>`);
    await page.addScriptTag({
      content: "globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });",
    });
    await page.addScriptTag({ content: await build.outputs[0]!.text() });
    try {
      await page.locator('#state[data-hydrated="true"]').waitFor({ timeout: 5_000 });
    } catch {
      throw new Error(`Hydration did not complete: ${pageErrors.join("; ")}`);
    }
    expect(await page.locator("#state").textContent()).toBe("abc");
    expect(await page.evaluate(() => Reflect.get(globalThis, "hydrationErrors"))).toEqual([]);
  } finally {
    await browser.close();
  }
}, 25_000);

test("dispatches bounded ordinary binary graph bindings and rejects invalid ones before mutation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (value, fields) => {
      calls.push({ file: value.file instanceof File, name: value.file.name, modified: value.file.lastModified,
        fileType: value.file.type, fileText: await value.file.text(), fileAlias: value.file === value.fileAlias,
        blob: value.blob instanceof Blob && !(value.blob instanceof File), blobType: value.blob.type,
        blobText: await value.blob.text(), blobAlias: value.blob === value.blobAlias,
        typed: value.typed instanceof Uint16Array, bytes: [...value.typed], typedAlias: value.typed === value.typedAlias,
        field: fields.get("value") });
    });
    sealFlightServerFunctions();
    const file = new File(["file"], "bound.txt", { type: "text/plain", lastModified: 123 });
    const blob = new Blob(["blob"], { type: "application/octet-stream" });
    const typed = new Uint16Array([1, 256]);
    const valid = await encodeFlightFormState({ file, fileAlias: file, blob, blobAlias: blob, typed, typedAlias: typed });
    const invalid = [
      encodeProjectedFlightFormState({ $forge: ["Blob", ["YQ=", "text/plain"]] }),
      encodeProjectedFlightFormState({ $forge: ["File", ["YQ==", "TEXT/PLAIN", "file.txt", 123]] }),
      encodeProjectedFlightFormState({ $forge: ["File", ["YQ==", "text/plain", "\\ud800", 123]] }),
      encodeProjectedFlightFormState({ $forge: ["Uint16Array", [1]] }),
      encodeProjectedFlightFormState({ $forge: ["Blob", [btoa("a".repeat(16_385)), ""]] }),
      "x".repeat(32_769),
      JSON.stringify([[5, 0], [[0, [[5, 0]]]]]),
    ];
    const results = [];
    for (const kind of ["registered", "configured"]) {
      for (const variant of [{ graph: valid }, ...invalid.map(graph => ({ graph })), { graph: valid, extra: true },
        { graph: valid, duplicate: true }, { graph: valid, origin: "https://other.test" }]) {
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        fields.set("$ACTION_forge:forge-state-v1", variant.graph);
        if (variant.extra) fields.set("$ACTION_forge:extra", "1");
        if (variant.duplicate) fields.append("$ACTION_forge:forge-state-v1", variant.graph);
        fields.set("value", "submitted");
        const before = calls.length;
        const request = new Request("https://example.test/form", { method: "POST",
          headers: { origin: variant.origin ?? "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        results.push([(dispatched.response ?? dispatched).status ?? 200, calls.length - before]);
      }
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result).toEqual({
    results: Array.from({ length: 2 }, () => [
      [200, 1],
      ...Array.from({ length: 9 }, () => [400, 0]),
      [403, 0],
    ]).flat(),
    calls: Array.from({ length: 2 }, () => ({
      file: true,
      name: "bound.txt",
      modified: 123,
      fileType: "text/plain",
      fileText: "file",
      fileAlias: true,
      blob: true,
      blobType: "application/octet-stream",
      blobText: "blob",
      blobAlias: true,
      typed: true,
      bytes: [1, 256],
      typedAlias: true,
      field: "submitted",
    })),
  });
});

test("encodes and dispatches multiple ordinary binary graph arguments on both native form paths", async () => {
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  });
  const encoder = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const entries = await run(`
    ${encoder}
    const file = new File(["file"], "bound.txt", { type: "text/plain", lastModified: 123 });
    const sharedValue = { file, blob: new Blob(["blob"], { type: "application/octet-stream" }), bytes: new Uint16Array([1, 257]), $forge: "literal" };
    const bound = Promise.resolve([sharedValue, { shared: sharedValue, file }, "last"]);
    await bound;
    let result;
    for (;;) {
      try { result = hybridFlightFormEncoder("forge:action#submit", bound); break; }
      catch (error) { if (error instanceof Promise) await error; else throw error; }
    }
    console.log(JSON.stringify([[result.name, ""], ...result.data]));
  `);
  expect(entries.some(([name]: [string, string]) => name.endsWith(":forge-args-v1"))).toBe(true);
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (...args) => {
      const [first, second, third, fields] = args;
      calls.push({ count: args.length, alias: first === second.shared && first.file === second.file,
        name: first.file.name, modified: first.file.lastModified, fileType: first.file.type, fileText: await first.file.text(),
        blob: first.blob instanceof Blob && !(first.blob instanceof File), blobType: first.blob.type,
        blobText: await first.blob.text(), bytes: [...first.bytes], literal: first.$forge, third, field: fields.get("value") });
    });
    sealFlightServerFunctions();
    const source = ${JSON.stringify(entries)};
    const reference = source.find(([name]) => name.startsWith("$ACTION_REF_"))[0];
    const graphName = source.find(([name]) => name.endsWith(":forge-args-v1"))[0];
    const variants = [
      {}, { key: "p/form" }, { graph: "not json" }, { graph: "x".repeat(32_769) },
      { graph: await encodeFlightFormState([]) }, { graph: await encodeFlightFormState([1]) },
      { graph: await encodeFlightFormState(Array(33).fill(1)) },
      { graph: encodeProjectedFlightFormState([{ $forge: ["Blob", ["YQ=", "text/plain"]] }, 1]) },
      { graph: encodeProjectedFlightFormState([{ $forge: ["File", ["YQ==", "TEXT/PLAIN", "name", 123]] }, 1]) },
      { graph: encodeProjectedFlightFormState([{ $forge: ["Blob", [btoa("a".repeat(16_385)), ""]] }, 1]) },
      { graph: JSON.stringify([[5, 0], [[0, [[5, 0]]]]]) },
      { extra: true }, { duplicate: true }, { wrongId: true }, { oversized: true },
      { origin: "https://other.test" }, { crossSite: true },
    ];
    const results = [];
    for (const kind of ["registered", "configured"]) for (const variant of variants) {
      const fields = new FormData();
      for (const [name, value] of source) fields.append(name, value);
      if (variant.graph !== undefined) fields.set(graphName, variant.graph);
      if (variant.key) fields.set("$ACTION_KEY", variant.key);
      if (variant.extra) fields.set(graphName.replace("forge-args-v1", "forge-state-v1"), "{}");
      if (variant.duplicate) fields.append(graphName, fields.get(graphName));
      if (variant.wrongId) fields.set(graphName.replace("forge-args-v1", "0"), JSON.stringify({ id: "forge:action#unknown", bound: "$@1" }));
      fields.set("value", "submitted");
      if (variant.oversized) fields.set("oversized", "x".repeat(65_536));
      const before = calls.length;
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: variant.origin ?? "https://example.test", ...(variant.crossSite ? { "sec-fetch-site": "cross-site" } : {}) }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push([(dispatched.response ?? dispatched).status ?? 200, calls.length - before]);
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result.results).toEqual(
    ["registered", "configured"].flatMap((kind) => [
      [200, 1],
      [200, 1],
      ...Array.from({ length: 11 }, () => [400, 0]),
      [kind === "registered" ? 404 : 400, 0],
      [413, 0],
      [403, 0],
      [403, 0],
    ]),
  );
  expect(result.calls).toEqual(
    Array.from({ length: 4 }, () => ({
      count: 4,
      alias: true,
      name: "bound.txt",
      modified: 123,
      fileType: "text/plain",
      fileText: "file",
      blob: true,
      blobType: "application/octet-stream",
      blobText: "blob",
      bytes: [1, 257],
      literal: "literal",
      third: "last",
      field: "submitted",
    })),
  );
});

test("dispatches one ordinary graph-bound argument on both native form paths", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (...args) => {
      const [value, fields] = args;
      calls.push({ alias: value.nested === value.alias, own: Object.hasOwn(value, "missing"),
        undefined: value.missing === undefined, field: fields.get("value"), count: args.length });
    });
    sealFlightServerFunctions();
    const nested = { label: "ordinary" };
    const graph = await encodeFlightFormState({ nested, alias: nested, missing: undefined });
    const results = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
      fields.set("$ACTION_forge:forge-state-v1", graph);
      fields.set("value", "ordinary");
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push({ status: (dispatched.response ?? dispatched).status ?? 200, direct: dispatched.direct });
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result).toEqual({
    results: [
      { status: 200, direct: true },
      { status: 200, direct: true },
    ],
    calls: Array.from({ length: 2 }, () => ({
      alias: true,
      own: true,
      undefined: true,
      field: "ordinary",
      count: 2,
    })),
  });
});

test("dispatches React-rendered ordinary graph-bound forms on both native form paths", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const encoder = generated.replace(/^import .*?;\n/, "").replaceAll("export ", "");
  const html = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    ${encoder}
    const action = registerServerReference(async () => {}, "forge:action#submit", createFlightFormActionEncoder());
    const form = React.createElement("form", { action: action.bind(null, { label: "ordinary" }) },
      React.createElement("input", { name: "value", value: "submitted", readOnly: true }));
    console.log(JSON.stringify(await new Response(await renderToReadableStream(form)).text()));
  `);
  const entries: [string, string][] = [];
  const unescape = (value: string) =>
    value.replace(
      /&(?:quot|#x27|lt|gt|amp);/g,
      (entity) =>
        ({ "&quot;": '"', "&#x27;": "'", "&lt;": "<", "&gt;": ">", "&amp;": "&" })[entity]!,
    );
  await new HTMLRewriter()
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null)
          entries.push([unescape(name), unescape(element.getAttribute("value") ?? "")]);
      },
    })
    .transform(new Response(html))
    .text();
  expect(entries.some(([name]) => name === "$ACTION_KEY")).toBe(false);
  expect(entries.some(([name]) => name.endsWith(":forge-state-v1"))).toBe(true);
  const result = await run(
    `${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (value, fields) => { calls.push([value.label, fields.get("value")]); });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      for (const [name, value] of ${JSON.stringify(entries)}) fields.append(name, value);
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      results.push({ status: (dispatched.response ?? dispatched).status ?? 200, direct: dispatched.direct });
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result).toEqual({
    results: [
      { status: 200, direct: true },
      { status: 200, direct: true },
    ],
    calls: [
      ["ordinary", "submitted"],
      ["ordinary", "submitted"],
    ],
  });
});

test("validates ordinary graph-bound metadata on both native form paths", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; });
    sealFlightServerFunctions();
    const valid = await encodeFlightFormState({ value: "ordinary" });
    const graphs = [
      await encodeFlightFormState({ nested: new Blob(["data"]) }),
      await encodeFlightFormState(new Map([["file", new File(["data"], "file.txt")]])),
      await encodeFlightFormState(new Set([new Uint8Array([1, 2])])),
      "not json",
      JSON.stringify([[5, 0], [[0, [[5, 0]]]]]),
      JSON.stringify([[0], [[0, []]]]),
      "x".repeat(32_769),
    ];
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      for (const variant of [...graphs.map((graph) => ({ graph })),
        { graph: valid, extra: true }, { graph: valid, duplicate: true },
        { graph: valid, wrongId: true }, { graph: valid, invalidKey: true }]) {
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: variant.wrongId ? "forge:action#other" : "forge:action#submit", bound: "$@1" }));
        fields.set("$ACTION_forge:forge-state-v1", variant.graph);
        if (variant.extra) fields.set("$ACTION_forge:extra", "1");
        if (variant.duplicate) fields.append("$ACTION_forge:forge-state-v1", variant.graph);
        if (variant.invalidKey) fields.set("$ACTION_KEY", "invalid");
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        statuses.push((dispatched.response ?? dispatched).status ?? 200);
      }
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({
    statuses: [
      ...Array(3).fill(200),
      ...Array(6).fill(400),
      404,
      400,
      ...Array(3).fill(200),
      ...Array(8).fill(400),
    ],
    calls: 6,
  });
});

test("dispatches empty ordinary bound arrays on both native form paths", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (fields) => {
      if (fields.get("value") === "ordinary") calls++;
    });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve([]) });
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
      else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
      fields.set("value", "ordinary");
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      statuses.push((dispatched.response ?? dispatched).status ?? 200);
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 200], calls: 2 });
});

test("round-trips large nested undefined state through both native paths", async () => {
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  });
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const first = await run(
    `${generated}
    registerFlightServerFunction("submit", async () => {
      const nested = { missing: undefined };
      return { text: "x".repeat(40_000), nested, alias: nested, list: [undefined],
        map: new Map([["key", undefined]]), set: new Set([undefined]), literal: "forge-undefined0;" };
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
      fields.set("$ACTION_forge:1", JSON.stringify(["initial"]));
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      const state = dispatched.formState ?? dispatched;
      results.push({ status: (dispatched.response ?? dispatched).status ?? 200, graph: await encodeFlightFormState(state[0]) });
    }
    console.log(JSON.stringify(results));`,
    true,
  );
  expect(first.map((result: { status: number }) => result.status)).toEqual([200, 200]);
  expect(
    first.every(
      (result: { graph: string }) => new TextEncoder().encode(result.graph).byteLength > 32_768,
    ),
  ).toBe(true);
  const decoder = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const submissions = await run(`
    ${decoder}
    const results = [];
    for (const result of ${JSON.stringify(first)}) {
      const state = decodeFlightFormState(JSON.parse(result.graph));
      const bound = Promise.resolve([state]);
      await bound;
      let encoded;
      for (;;) {
        try { encoded = hybridFlightFormEncoder("forge:action#submit", bound); break; }
        catch (error) { if (error instanceof Promise) await error; else throw error; }
      }
      results.push([[encoded.name, ""], ["$ACTION_KEY", "p"], ...encoded.data]);
    }
    console.log(JSON.stringify(results));
  `);
  expect(
    submissions.every((entries: [string, string][]) =>
      entries.every(([name]) => !name.endsWith(":forge-state-v1")),
    ),
  ).toBe(true);
  const second = await run(
    `${generated}
    const calls = [];
    registerFlightServerFunction("submit", async previous => {
      calls.push({ length: previous.text.length, own: Object.hasOwn(previous.nested, "missing"), missing: previous.nested.missing === undefined,
        alias: previous.nested === previous.alias, list: Object.hasOwn(previous.list, 0) && previous.list[0] === undefined,
        map: previous.map.has("key") && previous.map.get("key") === undefined, set: previous.set.has(undefined), literal: previous.literal });
      return previous;
    });
    sealFlightServerFunctions();
    const statuses = [];
    for (const [index, entries] of ${JSON.stringify(submissions)}.entries()) {
      const fields = new FormData();
      for (const [name, value] of entries) fields.append(name, value);
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = index === 0 ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      statuses.push((dispatched.response ?? dispatched).status ?? 200);
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(second).toEqual({
    statuses: [200, 200],
    calls: Array.from({ length: 2 }, () => ({
      length: 40_000,
      own: true,
      missing: true,
      alias: true,
      list: true,
      map: true,
      set: true,
      literal: "forge-undefined0;",
    })),
  });
});

test("rejects returned nested undefined state that cannot fit a native submission", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; return { text: "x".repeat(65_536), nested: { missing: undefined } }; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_KEY", "p");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
      fields.set("$ACTION_forge:1", JSON.stringify(["initial"]));
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      statuses.push((dispatched.response ?? dispatched).status ?? 200);
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [500, 500], calls: 2 });
});

test("bounds undefined marker selection on adversarial native metadata", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    const calls = [];
    registerFlightServerFunction("submit", async value => {
      calls.push({ length: value.literal.length, literal: value.literal.startsWith("forge-undefined"),
        collision: value.collision, own: Object.hasOwn(value, "missing"), missing: value.missing === undefined });
    });
    sealFlightServerFunctions();
    const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve([{ literal: "forge-undefined" + "_".repeat(58_000), collision: ["forge-undefined0;", "forge-undefined1;", "prefix forge-undefined2; suffix"], missing: undefined }]) });
    const statuses = [];
    let searches = 0;
    const includes = String.prototype.includes;
    String.prototype.includes = function(search, ...args) {
      if (typeof search === "string" && search.startsWith("forge-undefined") && ++searches > 2) throw new Error("Unbounded marker searches");
      return includes.call(this, search, ...args);
    };
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
      else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      statuses.push((dispatched.response ?? dispatched).status ?? 200);
    }
    String.prototype.includes = includes;
    console.log(JSON.stringify({ statuses, searches, calls }));`,
    true,
  );
  expect(result.statuses).toEqual([200, 200]);
  expect(result.searches).toBeLessThanOrEqual(2);
  expect(result.calls).toEqual(
    Array.from({ length: 2 }, () => ({
      length: 58_015,
      literal: true,
      collision: ["forge-undefined0;", "forge-undefined1;", "prefix forge-undefined2; suffix"],
      own: true,
      missing: true,
    })),
  );
});

test("preserves own undefined properties in ordinary bound form arguments", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    const calls = [];
    registerFlightServerFunction("submit", async (value, fields) => {
      calls.push({ own: Object.hasOwn(value, "key"), undefined: value.key === undefined,
        nested: Object.hasOwn(value.nested, "key"), alias: value.nested === value.alias,
        array: Object.hasOwn(value.list, 0) && value.list[0] === undefined,
        map: value.map.has("key") && value.map.get("key") === undefined,
        set: value.set.has(undefined), literal: value.literal, field: fields.get("value") });
    });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      const nested = { key: undefined };
      const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve([{ key: undefined, nested, alias: nested,
        list: [undefined], map: new Map([["key", undefined]]), set: new Set([undefined]), literal: "forge-undefined" }]) });
      const fields = new FormData();
      fields.set("$ACTION_REF_forge", "");
      if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
      else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
      fields.set("value", "ordinary");
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      statuses.push((dispatched.response ?? dispatched).status ?? 200);
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({
    statuses: [200, 200],
    calls: Array.from({ length: 2 }, () => ({
      own: true,
      undefined: true,
      nested: true,
      alias: true,
      array: true,
      map: true,
      set: true,
      literal: "forge-undefined",
      field: "ordinary",
    })),
  });
});

test("fails closed on nested server-reference metadata before native actions", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; });
    registerFlightServerFunction("nested", async () => { calls++; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      for (const id of ["forge:action#nested", "forge:action#unknown", "foreign#nested"]) {
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        fields.set("$ACTION_forge:1", '["$h2"]');
        fields.set("$ACTION_forge:2", JSON.stringify({ id, bound: null }));
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        statuses.push((dispatched.response ?? dispatched).status ?? 200);
      }
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [400, 400, 400, 400, 400, 400], calls: 0 });
});

test("Flight decoding cannot selectively encode stateful references or recover File metadata", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const file = new File(["data"], "state.txt", { type: "text/plain", lastModified: 123 });
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    const stream = renderToReadableStream({ action, initial: { file, alias: file } }, { onError: () => {} });
    console.log(JSON.stringify(Buffer.from(await new Response(stream).arrayBuffer()).toString("base64")));`,
    true,
  );
  const result = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createFromReadableStream } from "react-server-dom-parcel/client.node";
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const calls = [];
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body, {
      encodeFormAction(id, bound) {
        calls.push(Promise.resolve(bound).then(args => ({ id, length: args.length, same: args[0] === model.initial })));
        return { name: "$ACTION_REF_probe", method: "POST", encType: "multipart/form-data", data: new FormData() };
      },
    });
    function Stateful() {
      const [, submit] = useActionState(model.action, model.initial, "/form");
      return React.createElement("form", { action: submit });
    }
    function Ordinary() {
      return React.createElement("form", { action: model.action.bind(null, model.initial) });
    }
    const html = [];
    for (const component of [Stateful, Ordinary]) html.push(await new Response(await renderToReadableStream(React.createElement(component))).text());
    console.log(JSON.stringify({
      calls: await Promise.all(calls),
      keys: html.map(value => value.includes('$ACTION_KEY')),
      file: { blob: model.initial.file instanceof Blob, file: model.initial.file instanceof File,
        name: model.initial.file.name ?? null, alias: model.initial.file === model.initial.alias,
        type: model.initial.file.type, contents: await model.initial.file.text() },
    }));
  `);
  expect(result).toEqual({
    calls: [
      { id: "forge:action#submit", length: 1, same: true },
      { id: "forge:action#submit", length: 1, same: true },
    ],
    keys: [true, false],
    file: {
      blob: true,
      file: false,
      name: null,
      alias: true,
      type: "text/plain",
      contents: "data",
    },
  });
});

test("SSR Flight decoded references preserve ordinary direct and bound forms", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const result = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    const refs = [model.action, model.action.bind(null, "one"), model.action.bind(null, "one", "two")];
    const html = await new Response(await renderToReadableStream(React.createElement(React.Fragment, null,
      ...refs.map((action, index) => React.createElement("form", { action, key: index }))))).text();
    console.log(JSON.stringify({ direct: (html.match(/\\$ACTION_ID_forge:action#submit/g) || []).length,
      bound: (html.match(/\\$ACTION_REF_/g) || []).length, fallback: html.includes("javascript:throw"),
      keys: (html.match(/\\$ACTION_KEY/g) || []).length }));
  `);
  expect(result).toEqual({ direct: 1, bound: 2, fallback: false, keys: 0 });
});

test("SSR Flight decoded forms retain distinct metadata and unsupported graph fallback", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const first = registerServerReference(async () => {}, "forge:action", "first");
    const second = registerServerReference(async () => {}, "forge:action", "second");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ first, second }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const html = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    function Forms() {
      const first = new File(["first"], "state.txt", { lastModified: 123 });
      const second = new File(["second"], "state.txt", { lastModified: 456 });
      const [, firstSubmit] = useActionState(model.first, { first }, "/first");
      const [, secondSubmit] = useActionState(model.second, { second }, "/second");
      const fallback = model.first.bind(null, new URL("https://example.test/"));
      return React.createElement(React.Fragment, null,
        React.createElement("form", { action: firstSubmit }),
        React.createElement("form", { action: secondSubmit }),
        React.createElement("form", { action: fallback }));
    }
    console.error = () => {};
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Forms), { signal: AbortSignal.timeout(3000) })).text()));
  `);
  const references = [...html.matchAll(/name="(\$ACTION_REF_[^"]+)"/g)].map((match) => match[1]);
  expect(references).toHaveLength(3);
  expect(new Set(references).size).toBe(3);
  expect(html).toContain("forge:action#first");
  expect(html).toContain("forge:action#second");
  expect(html).not.toContain("javascript:throw");
});

test("SSR Flight hybrid keeps ordinary and stateful binary actions distinct across retries", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const first = registerServerReference(async () => {}, "forge:action", "first");
    const second = registerServerReference(async () => {}, "forge:action", "second");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ first, second }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#first"]]),
  });
  const decoder = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const html = await run(`
    import React, { Suspense, useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    const file = new File(["contents"], "state.txt", { type: "text/plain", lastModified: 123 });
    const value = { file, alias: file };
    function Stateful() {
      const [, submit] = useActionState(model.first, value, "/form");
      return React.createElement("form", { action: submit });
    }
    const tree = React.createElement(React.Fragment, null,
      React.createElement(Suspense, { fallback: "pending" }, React.createElement(Stateful)),
      React.createElement("form", { action: model.first.bind(null, value) }),
      React.createElement("form", { action: model.second.bind(null, value) }));
    console.log(JSON.stringify(await new Response(await renderToReadableStream(tree, { signal: AbortSignal.timeout(3000) })).text()));
  `);
  const forms: [string, string][][] = [];
  let current: [string, string][] = [];
  await new HTMLRewriter()
    .on("form", {
      element() {
        current = [];
        forms.push(current);
      },
    })
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null) current.push([name, element.getAttribute("value") ?? ""]);
      },
    })
    .transform(new Response(html))
    .text();
  expect(forms).toHaveLength(3);
  const references = forms.map(
    (entries) => entries.find(([name]) => name.startsWith("$ACTION_REF_"))?.[0],
  );
  expect(new Set(references).size).toBe(3);
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    const calls = [];
    for (const name of ["first", "second"]) registerFlightServerFunction(name, async (value, fields) => {
      if (!(value.file instanceof File) || value.file !== value.alias || value.file.lastModified !== 123 ||
          value.file.name !== "state.txt" || await value.file.text() !== "contents") throw Error("Invalid binary");
      calls.push(name);
      return name;
    });
    sealFlightServerFunctions();
    const results = [];
    for (const [index, entries] of ${JSON.stringify(forms)}.entries()) {
      for (const kind of index < 2 ? ["registered", "configured"] : ["registered"]) {
        const fields = new FormData();
        for (const [name, value] of entries) fields.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        results.push({ status: (dispatched.response ?? dispatched).status ?? 200,
          direct: dispatched.direct ?? false, state: dispatched.formState?.[0] ?? (Array.isArray(dispatched) ? dispatched[0] : null) });
      }
    }
    console.log(JSON.stringify({ calls, results }));`,
    true,
  );
  expect(result).toEqual({
    calls: ["first", "first", "first", "first", "second"],
    results: [
      { status: 200, direct: false, state: "first" },
      { status: 200, direct: false, state: "first" },
      { status: 200, direct: true, state: null },
      { status: 200, direct: true, state: null },
      { status: 200, direct: true, state: null },
    ],
  });
});

test("SSR Flight hybrid gives repeated bound references distinct metadata", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const result = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    const binary = model.action.bind(null, new Blob(["data"]));
    const ordinary = model.action.bind(null, "ordinary");
    const tree = React.createElement(React.Fragment, null, ...[binary, binary, ordinary, ordinary].map((action, index) =>
      React.createElement("form", { action, key: index })));
    const html = await new Response(await renderToReadableStream(tree, { signal: AbortSignal.timeout(3000) })).text();
    console.log(JSON.stringify([...html.matchAll(/name="(\\$ACTION_REF_[^"]+)"/g)].map(match => match[1])));
  `);
  expect(result).toHaveLength(4);
  expect(new Set(result).size).toBe(4);
});

test("SSR Flight hybrid gives reused stateful forms fresh metadata", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  });
  const decoder = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const html = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    function Forms() {
      const [, submit] = useActionState(model.action, { count: 0 }, "/form");
      return React.createElement(React.Fragment, null,
        React.createElement("form", { action: submit }), React.createElement("form", { action: submit }));
    }
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Forms), { signal: AbortSignal.timeout(3000) })).text()));
  `);
  const forms: [string, string][][] = [];
  let current: [string, string][] = [];
  await new HTMLRewriter()
    .on("form", {
      element() {
        current = [];
        forms.push(current);
      },
    })
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null) current.push([name, element.getAttribute("value") ?? ""]);
      },
    })
    .transform(new Response(html))
    .text();
  expect(forms).toHaveLength(2);
  expect(forms.map((entries) => entries.filter(([name]) => name === "$ACTION_KEY").length)).toEqual(
    [1, 1],
  );
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async state => { if (state.count === 0) calls++; return state.count + 1; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const entries of ${JSON.stringify(forms)}) {
      const fields = new FormData();
      for (const [name, value] of entries) fields.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
      const result = await dispatchNativeForm(new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields }));
      statuses.push(result.status ?? 200);
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 200], calls: 2 });
});

test("SSR Flight hybrid refreshes native fallback metadata without inspecting proxies", async () => {
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const result = await run(`
    import { runInNewContext } from "node:vm";
    ${decoder}
    async function encode(bound) {
      for (;;) {
        try { return hybridFlightFormEncoder("forge:action#submit", bound); }
        catch (error) { if (error instanceof Promise) await error; else throw error; }
      }
    }
    const bound = Promise.resolve(["one", "two"]);
    const first = await encode(bound);
    first.data.append("$ACTION_KEY", "p/form");
    const second = await encode(bound);
    let proxyInspections = 0;
    const proxy = new Proxy({}, { getPrototypeOf() { proxyInspections++; throw new Error("proxy inspected"); } });
    const proxied = Promise.resolve([proxy]);
    try { await codec.encodeReply({ id: "forge:action#submit", bound: proxied }); } catch {}
    const nativeInspections = proxyInspections;
    proxyInspections = 0;
    try { hybridFlightFormEncoder("forge:action#submit", proxied); }
    catch (error) { if (error instanceof Promise) await error; }
    const sameInspection = proxyInspections === nativeInspections;
    proxyInspections = 0;
    const parent = new Proxy(Object.prototype, { getOwnPropertyDescriptor() { proxyInspections++; throw new Error("prototype inspected"); } });
    const foreign = runInNewContext("[]");
    Object.setPrototypeOf(Object.getPrototypeOf(foreign), parent);
    const inherited = Promise.resolve([foreign]);
    try { await codec.encodeReply({ id: "forge:action#submit", bound: inherited }); } catch {}
    const nativeParentInspections = proxyInspections;
    proxyInspections = 0;
    try { hybridFlightFormEncoder("forge:action#submit", inherited); }
    catch (error) { if (error instanceof Promise) await error; }
    console.log(JSON.stringify({ distinct: first.name !== second.name, fresh: !second.data.has("$ACTION_KEY"), sameInspection,
      sameParentInspection: proxyInspections === nativeParentInspections }));
  `);
  expect(result).toEqual({
    distinct: true,
    fresh: true,
    sameInspection: true,
    sameParentInspection: true,
  });
});

test("SSR Flight empty bound forms reach configured native dispatch", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  });
  const decoder = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const html = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement("form", { action: model.action.bind(null) },
      React.createElement("input", { name: "value", value: "submitted", readOnly: true })))).text()));
  `);
  const entries: [string, string][] = [];
  await new HTMLRewriter()
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null) entries.push([name, element.getAttribute("value") ?? ""]);
      },
    })
    .transform(new Response(html))
    .text();
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async fields => { if (fields.get("value") === "submitted") calls++; });
    registerFlightServerFunction("other", async () => { calls += 100; });
    sealFlightServerFunctions();
    const results = [];
    for (const variant of ["duplicate", "wrong", "origin", "valid"]) {
      const fields = new FormData();
      for (const [name, value] of ${JSON.stringify(entries)}) fields.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
      if (variant === "duplicate") fields.append("$ACTION_ID_forge:action#submit", "");
      if (variant === "wrong") { fields.delete("$ACTION_ID_forge:action#submit"); fields.set("$ACTION_ID_forge:action#other", ""); }
      const response = await dispatchNativeForm(new Request("https://example.test/form", { method: "POST",
        headers: { origin: variant === "origin" ? "https://other.test" : "https://example.test" }, body: fields }));
      results.push({ status: response.status ?? 200, direct: response.direct ?? false, calls });
    }
    console.log(JSON.stringify(results));`,
    true,
  );
  expect(result).toEqual([
    { status: 400, direct: false, calls: 0 },
    { status: 400, direct: false, calls: 0 },
    { status: 403, direct: false, calls: 0 },
    { status: 200, direct: true, calls: 1 },
  ]);
});

test("SSR Flight decoder preserves an explicit React form encoder", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const result = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const calls = [];
    const options = {
      encodeFormAction(id, bound) {
        calls.push(id);
        return { name: "$ACTION_ID_custom", method: "POST", encType: "multipart/form-data", data: null };
      },
    };
    const custom = [];
    for (const supplied of [options, Object.create(options)]) {
      const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body, supplied);
      const html = await new Response(await renderToReadableStream(React.createElement("form", { action: model.action }))).text();
      custom.push(html.includes("$ACTION_ID_custom"));
    }
    console.log(JSON.stringify({ calls, custom }));
  `);
  expect(result).toEqual({
    calls: ["forge:action#submit", "forge:action#submit"],
    custom: [true, true],
  });
});

test("SSR Flight decoder uses hybrid for an explicit undefined encoder", async () => {
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const result = await run(`
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    console.error = () => {};
    let inheritedReads = 0;
    const inherited = { get encodeFormAction() { return undefined; }, get nonce() { inheritedReads++; return undefined; } };
    const options = [{ encodeFormAction: undefined }, Object.freeze({ encodeFormAction: undefined }), Object.create(inherited), Object.freeze(inherited)];
    const results = [];
    for (const supplied of options) {
      const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body, supplied);
      const html = await new Response(await renderToReadableStream(React.createElement("form", { action: model.action.bind(null, new Blob(["data"])) }), { signal: AbortSignal.timeout(3000) })).text();
      results.push({ graph: html.includes(":forge-state-v1"), fallback: html.includes("javascript:throw") });
    }
    console.log(JSON.stringify({ results, inheritedReads }));
  `);
  expect(result.results).toEqual(
    Array.from({ length: 4 }, () => ({ graph: true, fallback: false })),
  );
  expect(result.inheritedReads).toBeGreaterThanOrEqual(2);
});

test("SSR Flight hybrid suspends pending bindings and throws rejected bindings", async () => {
  const decoder = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const result = await run(`
    ${decoder}
    const binding = Promise.withResolvers();
    let suspended = false;
    try { hybridFlightFormEncoder("forge:action#submit", binding.promise); }
    catch (value) { suspended = value === binding.promise; }
    binding.resolve([]);
    await binding.promise;
    const resumed = hybridFlightFormEncoder("forge:action#submit", binding.promise);
    const failure = new Error("binding failed");
    const rejected = Promise.reject(failure);
    rejected.catch(() => {});
    let thrown = false;
    try { hybridFlightFormEncoder("forge:action#submit", rejected); }
    catch (error) { thrown = error === failure; }
    console.log(JSON.stringify({ suspended, name: resumed.name, thrown }));
  `);
  expect(result).toEqual({ suspended: true, name: "$ACTION_ID_forge:action#submit", thrown: true });
});

test("React custom form encoder can render binary state as string-only metadata", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] })
    .source("rsc", "forge-start:flight-functions")
    .replace(/^import .*?;\n/, "")
    .replaceAll("export ", "");
  const html = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    ${generated}
    const records = new WeakMap();
    const action = registerServerReference(async () => {}, "forge:action#submit", (id, bound) => {
      let record = records.get(bound);
      if (!record) {
        record = { status: "pending" };
        records.set(bound, record);
        record.promise = Promise.resolve(bound).then(async ([state]) => {
          const data = new FormData();
          data.set("$ACTION_forge:state", await encodeFlightFormState(state));
          record.data = data;
          record.status = "fulfilled";
        }).catch(error => { record.error = error; record.status = "rejected"; });
      }
      if (record.status === "pending") throw record.promise;
      if (record.status === "rejected") throw record.error;
      return { name: "$ACTION_REF_forge", method: "POST", encType: "multipart/form-data", data: record.data };
    });
    const file = new File(["data"], "state.txt", { lastModified: 123 });
    const bytes = new Uint16Array([1, 65535]);
    const blob = new Blob(["blob"], { type: "text/plain" });
    const previous = { file, alias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes, text: "</script>" };
    function Form({ initial }) {
      const [state, submit] = useActionState(action, initial, "/form");
      return React.createElement("form", { action: submit }, React.createElement("output", null, state.file.name), React.createElement("button", null, "Submit"));
    }
    const initial = await new Response(await renderToReadableStream(React.createElement(Form, { initial: previous }))).text();
    const resumed = await new Response(await renderToReadableStream(React.createElement(Form, { initial: null }), {
      formState: [previous, "p/form", "forge:action#submit", 0],
    })).text();
    console.log(JSON.stringify([initial, resumed]));
  `);
  const unescape = (value: string) =>
    value.replace(
      /&(?:quot|#x27|lt|gt|amp);/g,
      (entity) =>
        ({ "&quot;": '"', "&#x27;": "'", "&lt;": "<", "&gt;": ">", "&amp;": "&" })[entity]!,
    );
  const runtime = new Function(generated + "\nreturn { decodeFlightFormState };")() as {
    decodeFlightFormState(value: unknown): any;
  };
  for (const rendered of html as string[]) {
    expect(rendered).not.toContain("javascript:throw");
    expect(rendered).toContain("<output>state.txt</output>");
    const fields = new Map<string, string>();
    await new HTMLRewriter()
      .on("input", {
        element(element) {
          const name = element.getAttribute("name");
          if (name) fields.set(unescape(name), unescape(element.getAttribute("value") ?? ""));
        },
      })
      .transform(new Response(rendered))
      .text();
    expect(fields.get("$ACTION_KEY")).toBe("p/form");
    const wire = fields.get("$ACTION_forge:state");
    expect(wire).toBeDefined();
    const decoded = runtime.decodeFlightFormState(JSON.parse(wire!));
    expect(decoded.file).toBe(decoded.alias);
    expect(decoded.file.lastModified).toBe(123);
    expect(await decoded.file.text()).toBe("data");
    expect(decoded.blob).toBe(decoded.blobAlias);
    expect(decoded.blob.type).toBe("text/plain");
    expect(await decoded.blob.text()).toBe("blob");
    expect(decoded.bytes).toBe(decoded.bytesAlias);
    expect([...decoded.bytes]).toEqual([1, 65535]);
    expect(decoded.text).toBe("</script>");
  }
});

test("dispatches React-generated string graph metadata with binary state", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const encoder = generated.replace(/^import .*?;\n/, "").replaceAll("export ", "");
  const html = await run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { registerServerReference } from "react-server-dom-parcel/client.node";
    ${encoder}
    const action = registerServerReference(async () => {}, "forge:action#submit", createFlightFormActionEncoder());
    const file = new File(["file"], "state.txt", { type: "text/plain", lastModified: 123 });
    const blob = new Blob(["blob"], { type: "text/plain" });
    const bytes = new Uint16Array([1, 65535]);
    function Form() {
      const [state, submit] = useActionState(action, { file, fileAlias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes }, "/form");
      return React.createElement("form", { action: submit }, React.createElement("input", { name: "amount", value: "3", readOnly: true }));
    }
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Form))).text()));
  `);
  const entries: [string, string][] = [];
  const unescape = (value: string) =>
    value.replace(
      /&(?:quot|#x27|lt|gt|amp);/g,
      (entity) =>
        ({ "&quot;": '"', "&#x27;": "'", "&lt;": "<", "&gt;": ">", "&amp;": "&" })[entity]!,
    );
  await new HTMLRewriter()
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null)
          entries.push([unescape(name), unescape(element.getAttribute("value") ?? "")]);
      },
    })
    .transform(new Response(html))
    .text();
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
      return { file: await previous.file.text(), name: previous.file.name, modified: previous.file.lastModified,
        blob: await previous.blob.text(), bytes: Array.from(previous.bytes), amount: fields.get("amount"),
        identities: previous.file === previous.fileAlias && previous.blob === previous.blobAlias && previous.bytes === previous.bytesAlias };
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      for (const [name, value] of ${JSON.stringify(entries)}) fields.append(name, value);
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      const state = kind === "registered" ? dispatched.formState : dispatched;
      results.push(state instanceof Response ? state.status : dispatched.response?.status ?? state);
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  const expected = {
    file: "file",
    name: "state.txt",
    modified: 123,
    blob: "blob",
    bytes: [1, 65535],
    amount: "3",
    identities: true,
  };
  expect(result).toEqual({
    results: [
      [expected, "p/form", "forge:action#submit", 0],
      [expected, "p/form", "forge:action#submit", 0],
    ],
    calls: 2,
  });
  for (const formState of result.results) {
    const resumed = await run(`
      import React, { useActionState } from "react";
      import { renderToReadableStream } from "react-dom/server";
      import { registerServerReference } from "react-server-dom-parcel/client.node";
      ${encoder}
      const action = registerServerReference(async () => {}, "forge:action#submit", createFlightFormActionEncoder());
      function Form() {
        const [state, submit] = useActionState(action, { name: "initial" }, "/form");
        return React.createElement("form", { action: submit }, React.createElement("output", null, state.name));
      }
      console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Form), { formState: ${JSON.stringify(formState)} })).text()));
    `);
    expect(resumed).toContain("<output>state.txt</output>");
    expect(resumed).toContain("$ACTION_forge:forge-state-v1");
    expect(resumed).not.toContain("javascript:throw");
  }
});

test("native fallback actions replay small binary results from large initial state", async () => {
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  });
  const decoder = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const flight = await run(
    `import { registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
    const action = registerServerReference(async () => {}, "forge:action", "submit");
    console.log(JSON.stringify(Buffer.from(await new Response(renderToReadableStream({ action }, { onError: () => {} })).arrayBuffer()).toString("base64")));`,
    true,
  );
  const render = async (state?: string) =>
    run(`
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    ${decoder}
    const model = await createFromReadableStream(new Response(Buffer.from(${JSON.stringify(flight)}, "base64")).body);
    function Form() {
      const [state, submit] = useActionState(model.action, "x".repeat(33_000), "/form");
      return React.createElement("form", { action: submit }, React.createElement("output", null,
        state instanceof Blob ? state.type + ":" + state.size : "initial"));
    }
    const formState = ${state === undefined ? "undefined" : `decodeFlightFormState(JSON.parse(${JSON.stringify(state)}))`};
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Form), { formState, signal: AbortSignal.timeout(3000) })).text()));
  `);
  const initial = await render();
  expect(initial).toContain("$ACTION_REF_");
  expect(initial).not.toContain(":forge-state-v1");
  const entries: [string, string][] = [];
  await new HTMLRewriter()
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null) entries.push([name, element.getAttribute("value") ?? ""]);
      },
    })
    .transform(new Response(initial))
    .text();
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      if (previous !== "x".repeat(33_000)) throw new Error("Invalid initial state");
      calls++;
      if (fields.get("result") === "large-text") return "y".repeat(33_000);
      if (fields.get("result") === "oversized") return new Blob([new Uint8Array(16_385)]);
      if (fields.get("result") === "large-graph") return new Uint8Array(10_000).fill(255);
      return new Blob(["result"], { type: "text/plain" });
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      for (const result of ["valid", "large-text", "oversized", "large-graph"]) {
        const fields = new FormData();
        for (const [name, value] of ${JSON.stringify(entries)}) fields.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
        fields.set("result", result);
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        const state = kind === "registered" ? dispatched.formState : dispatched;
        results.push(dispatched.response?.status ?? (state instanceof Response ? state.status : await encodeFlightFormState(state)));
      }
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result.calls).toBe(8);
  for (const index of [0, 4]) {
    const state = result.results[index];
    expect(typeof state).toBe("string");
    const resumed = await render(state);
    expect(resumed).toContain("<output>text/plain:6</output>");
    expect(resumed).toContain(":forge-state-v1");
    expect(resumed).not.toContain("javascript:throw");
    const largeText = result.results[index + 1];
    expect(typeof largeText).toBe("string");
    const nativeFallback = await render(largeText);
    expect(nativeFallback).toContain("$ACTION_REF_");
    expect(nativeFallback).not.toContain(":forge-state-v1");
    expect(nativeFallback).not.toContain("javascript:throw");
    expect(result.results.slice(index + 2, index + 4)).toEqual([500, 500]);
  }
});

test("native graph actions return bounded binary state with aliases and metadata", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
      if (!(previous.file instanceof File) || previous.file !== previous.alias || previous.file.lastModified !== 123) throw new Error("Invalid previous state");
      const file = new File(["result"], "result.txt", { type: "text/plain", lastModified: 456 });
      if (fields.get("result") === "oversized") return new Blob([new Uint8Array(16_385)]);
      if (fields.get("result") === "large-graph") return new Uint8Array(10_000).fill(255);
      if (fields.get("result") === "large-text") return "y".repeat(33_000);
      return { file, alias: file, bytes: new Uint16Array([1, 257]) };
    });
    sealFlightServerFunctions();
    const file = new File(["input"], "input.txt", { type: "text/plain", lastModified: 123 });
    const graph = await encodeFlightFormState({ file, alias: file });
    const results = [];
    for (const kind of ["registered", "configured"]) {
      for (const result of ["valid", "oversized", "large-graph", "large-text"]) {
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", "p/form");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        fields.set("$ACTION_forge:forge-state-v1", graph);
        fields.set("result", result);
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        const state = kind === "registered" ? dispatched.formState : dispatched;
        if (dispatched.response || state instanceof Response) results.push((dispatched.response ?? state).status);
        else {
          const decoded = decodeFlightFormState(JSON.parse(await encodeFlightFormState(state)));
          if (typeof decoded[0] === "string") results.push({ length: decoded[0].length, key: decoded[1], id: decoded[2], bound: decoded[3] });
          else results.push({ name: decoded[0].file.name, type: decoded[0].file.type, modified: decoded[0].file.lastModified,
            contents: await decoded[0].file.text(), alias: decoded[0].file === decoded[0].alias, bytes: Array.from(decoded[0].bytes), key: decoded[1], id: decoded[2], bound: decoded[3] });
        }
      }
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  const expected = {
    name: "result.txt",
    type: "text/plain",
    modified: 456,
    contents: "result",
    alias: true,
    bytes: [1, 257],
    key: "p/form",
    id: "forge:action#submit",
    bound: 0,
  };
  const largeText = { length: 33_000, key: "p/form", id: "forge:action#submit", bound: 0 };
  expect(result).toEqual({
    results: [expected, 500, 500, largeText, expected, 500, 500, largeText],
    calls: 8,
  });
});

test("Chrome resumes explicit binary graph forms and submits again after hydration", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const runtime = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { createFlightFormActionEncoder, encodeFlightFormState, decodeFlightFormState };",
  )();
  const browserSource = `${modules.source("browser", "virtual:tanstack-rsc-browser-decode")}
    import React, { useActionState, useEffect, useState } from "react";
    import { hydrateRoot } from "react-dom/client";
    const action = codec.createServerReference("forge:action", "submit");
    const file = new File(["initial"], "initial.txt", { type: "text/plain", lastModified: 123 });
    const blob = new Blob(["blob"], { type: "text/plain" });
    const bytes = new Uint16Array([1, 257]);
    const initial = { file, alias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes, version: 0 };
    function App() {
      const [state, submit] = useActionState(action, initial, "/form");
      const [hydrated, setHydrated] = useState(false);
      useEffect(() => setHydrated(true), []);
      const valid = state.file instanceof File && state.file === state.alias && state.file.type === "text/plain" &&
        state.file.name === (state.version ? "result.txt" : "initial.txt") && state.file.lastModified === (state.version ? 456 : 123) &&
        state.blob instanceof Blob && !(state.blob instanceof File) && state.blob === state.blobAlias && state.blob.type === "text/plain" &&
        state.bytes instanceof Uint16Array && state.bytes === state.bytesAlias && state.bytes[0] === 1 && state.bytes[1] === 257;
      return React.createElement("form", { action: submit },
        React.createElement("output", { id: "state" }, valid ? "valid " + state.version : "invalid"),
        React.createElement("button", { "data-hydrated": hydrated }, "Submit"));
    }
    const formState = globalThis.__formState === undefined ? undefined : decodeFlightFormState(globalThis.__formState);
    hydrateRoot(document.getElementById("root"), React.createElement(App), { formState });`;
  const build = await Bun.build({
    entrypoints: ["binary-form-entry"],
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: "binary-form-entry",
        setup(builder) {
          builder.onResolve({ filter: /^binary-form-entry$/ }, () => ({
            path: "entry",
            namespace: "binary-form",
          }));
          builder.onLoad({ filter: /.*/, namespace: "binary-form" }, () => ({
            contents: browserSource,
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  expect(build.success).toBe(true);
  const browserCode = await build.outputs[0]!.text();
  const child = Bun.spawn([process.execPath, "--no-env-file", "--conditions=react-server", "-"], {
    cwd: root,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  child.stdin.write(`${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous) => {
      if (!(previous.file instanceof File) || previous.file !== previous.alias || previous.file.lastModified !== (previous.version ? 456 : 123) ||
          await previous.file.text() !== (previous.version ? "result" : "initial") || !(previous.blob instanceof Blob) || previous.blob instanceof File ||
          previous.blob !== previous.blobAlias || await previous.blob.text() !== "blob" || !(previous.bytes instanceof Uint16Array) ||
          previous.bytes !== previous.bytesAlias || previous.bytes[0] !== 1 || previous.bytes[1] !== 257) throw new Error("Invalid binary state");
      calls++;
      const file = new File(["result"], "result.txt", { type: "text/plain", lastModified: 456 });
      const blob = new Blob(["blob"], { type: "text/plain" });
      const bytes = new Uint16Array([1, 257]);
      return { file, alias: file, blob, blobAlias: blob, bytes, bytesAlias: bytes, version: previous.version + 1 };
    });
    sealFlightServerFunctions();
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/counts") return Response.json(calls);
      if (path === "/action") return dispatchFlightServerFunction(request);
      const result = await dispatchRegisteredNativeForm(request);
      if (result.response) return result.response;
      return new Response(await encodeFlightFormState(result.formState), { headers: { "content-type": "application/json" } });
    } });
    console.log(server.url.href);`);
  child.stdin.end();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    const childUrl = new TextDecoder().decode((await child.stdout.getReader().read()).value).trim();
    expect(childUrl).toMatch(/^http:\/\//);
    const reactModule: string = "react";
    const serverModule: string = "react-dom/server";
    const React = await import(reactModule);
    const { renderToReadableStream } = await import(serverModule);
    const { registerServerReference } = createRequire(join(root, "package.json"))(
      "react-server-dom-parcel/client.node",
    );
    const action = registerServerReference(
      async () => {},
      "forge:action#submit",
      runtime.createFlightFormActionEncoder(),
    );
    const file = new File(["initial"], "initial.txt", { type: "text/plain", lastModified: 123 });
    const blob = new Blob(["blob"], { type: "text/plain" });
    const bytes = new Uint16Array([1, 257]);
    const initial = {
      file,
      alias: file,
      blob,
      blobAlias: blob,
      bytes,
      bytesAlias: bytes,
      version: 0,
    };
    function App() {
      const [state, submit] = React.useActionState(action, initial, "/form");
      const [hydrated] = React.useState(false);
      const valid =
        state.file instanceof File &&
        state.file === state.alias &&
        state.file.type === "text/plain" &&
        state.file.name === (state.version ? "result.txt" : "initial.txt") &&
        state.file.lastModified === (state.version ? 456 : 123) &&
        state.blob instanceof Blob &&
        !(state.blob instanceof File) &&
        state.blob === state.blobAlias &&
        state.blob.type === "text/plain" &&
        state.bytes instanceof Uint16Array &&
        state.bytes === state.bytesAlias &&
        state.bytes[0] === 1 &&
        state.bytes[1] === 257;
      return React.createElement(
        "form",
        { action: submit },
        React.createElement(
          "output",
          { id: "state" },
          valid ? "valid " + state.version : "invalid",
        ),
        React.createElement("button", { "data-hydrated": hydrated }, "Submit"),
      );
    }
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/browser.js")
          return new Response(browserCode, { headers: { "content-type": "text/javascript" } });
        if (path === "/counts") return fetch(new URL(path, childUrl));
        let formState;
        let wire;
        if (request.method === "POST") {
          const headers = new Headers(request.headers);
          headers.set("origin", new URL(childUrl).origin);
          headers.set("host", new URL(childUrl).host);
          const response = await fetch(new URL(path, childUrl), {
            method: "POST",
            headers,
            body: await request.arrayBuffer(),
          });
          if (path === "/action" || !response.ok) return response;
          wire = await response.text();
          formState = runtime.decodeFlightFormState(JSON.parse(wire));
        }
        const stream = await renderToReadableStream(React.createElement(App), { formState });
        const html = await new Response(stream).text();
        return new Response(
          `<div id="root">${html}</div>${wire ? `<script>globalThis.__formState=${wire}</script>` : ""}<script type="module" src="/browser.js"></script>`,
          { headers: { "content-type": "text/html" } },
        );
      },
    });
    browser = await chromium.launch({
      ...(process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.setDefaultTimeout(8_000);
    const devtools = await context.newCDPSession(page);
    await devtools.send("Emulation.setScriptExecutionDisabled", { value: true });
    await page.goto(new URL("/form", server.url).href);
    expect(await page.locator("#state").textContent()).toBe("valid 0");
    for (const version of [1, 2]) {
      const response = page.waitForResponse((value) => value.request().method() === "POST");
      await page.locator("form button").click();
      expect((await response).status()).toBe(200);
      expect(await page.locator("#state").textContent()).toBe(`valid ${version}`);
      expect(await page.locator("form button").getAttribute("data-hydrated")).toBe("false");
    }
    await page.route("**/*", async (route) => {
      if (route.request().method() === "POST")
        await devtools.send("Emulation.setScriptExecutionDisabled", { value: false });
      await route.continue();
    });
    const native = page.waitForResponse((value) => value.request().method() === "POST");
    await page.locator("form button").click();
    expect((await native).status()).toBe(200);
    await page.locator('button[data-hydrated="true"]').waitFor();
    expect(await page.locator("#state").textContent()).toBe("valid 3");
    const enhanced = page.waitForResponse((value) => value.request().method() === "POST");
    await page.locator("form button").click();
    expect((await enhanced).status()).toBe(200);
    await page.waitForFunction(() => document.querySelector("#state")?.textContent === "valid 4");
    expect(await (await fetch(new URL("/counts", server.url))).json()).toBe(4);
    expect(errors).toEqual([]);
    await context.close();
  } finally {
    await browser?.close();
    server?.stop(true);
    child.kill();
    await child.exited;
  }
}, 25_000);

test("bounds the custom React form encoder and rejects incompatible bindings", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const { createFlightFormActionEncoder } = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { createFlightFormActionEncoder };",
  )() as { createFlightFormActionEncoder(): (id: string, bound: Promise<unknown[]>) => unknown };
  const encoder = createFlightFormActionEncoder();
  async function encode(id: string, args: unknown[]) {
    const bound = Promise.resolve(args);
    try {
      return encoder(id, bound);
    } catch (pending) {
      if (!(pending instanceof Promise)) throw pending;
      await pending;
      return encoder(id, bound);
    }
  }
  await expect(encode("forge:action#submit", [])).rejects.toThrow("arguments");
  await expect(encode("forge:action#submit", Array(33).fill(0))).rejects.toThrow("arguments");
  await expect(encode("forge:action#submit", ["x".repeat(33_000)])).rejects.toThrow("form limits");
  const deep = Array.from({ length: 64 }).reduce<unknown>((value) => [value], null);
  await expect(encode("forge:action#submit", [deep])).rejects.toThrow("limits");
  const [first, second] = (await Promise.all([
    encode("forge:action#submit", ["first"]),
    encode("forge:action#submit", ["second"]),
  ])) as [{ data: FormData }, { data: FormData }];
  expect(first.data.get("$ACTION_forge:forge-state-v1")).not.toBe(
    second.data.get("$ACTION_forge:forge-state-v1"),
  );
});

test("rejects progressive binary prior state before invoking either native action path", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous) => { calls++; return previous; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      for (const previous of [new File(["data"], "state.txt", { type: "text/plain", lastModified: 123 }), new Blob(["data"], { type: "text/plain" }), new Uint8Array([1, 2])]) {
        const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve([previous]) });
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", "p/form");
        if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
        else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        statuses.push((dispatched.response ?? dispatched).status ?? 200);
      }
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: Array(6).fill(400), calls: 0 });
});

test("preflights the hydration tuple depth before invoking native actions", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous) => { calls++; return previous; });
    sealFlightServerFunctions();
    const statuses = [];
    for (const kind of ["registered", "configured"]) {
      for (const depth of [63, 64]) {
        let previous = null;
        for (let index = 0; index < depth; index++) previous = [previous];
        const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve([previous]) });
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", "p/form");
        if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
        else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        const state = kind === "registered" ? dispatched.formState : dispatched;
        if (dispatched.response || state instanceof Response) statuses.push((dispatched.response ?? state).status);
        else { try { await encodeFlightFormState(state); statuses.push(200); } catch { statuses.push(500); } }
      }
    }
    console.log(JSON.stringify({ statuses, calls }));`,
    true,
  );
  expect(result).toEqual({ statuses: [200, 400, 200, 400], calls: 2 });
});

test("accepts bounded binary results and rejects deep results before returning a native hydration tuple", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `import { encodeReply } from "react-server-dom-parcel/client.browser";
    ${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
      if (fields.get("result") === "binary") return new File(["data"], "state.txt");
      let value = null;
      for (let index = 0; index < 64; index++) value = [value];
      return value;
    });
    sealFlightServerFunctions();
    const statuses = [];
    const files = [];
    for (const kind of ["registered", "configured"]) {
      for (const result of ["binary", "deep"]) {
        const encoded = await encodeReply({ id: "forge:action#submit", bound: Promise.resolve([null]) });
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", "p/form");
        if (typeof encoded === "string") fields.set("$ACTION_forge:0", encoded);
        else for (const [name, value] of encoded) fields.append("$ACTION_forge:" + name, value);
        fields.set("result", result);
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        statuses.push((dispatched.response ?? dispatched).status ?? 200);
        const state = kind === "registered" ? dispatched.formState : dispatched;
        if (result === "binary" && Array.isArray(state)) files.push({ name: state[0].name, contents: await state[0].text() });
      }
    }
    console.log(JSON.stringify({ statuses, calls, files }));`,
    true,
  );
  expect(result).toEqual({
    statuses: [200, 500, 200, 500],
    calls: 4,
    files: [
      { name: "state.txt", contents: "data" },
      { name: "state.txt", contents: "data" },
    ],
  });
});

test("round-trips cross-realm plain form objects without accepting custom prototypes", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const codec = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { encodeFlightFormState, decodeFlightFormState };",
  )() as {
    encodeFlightFormState(value: unknown): Promise<string>;
    decodeFlightFormState(value: unknown): unknown;
  };
  const value = runInNewContext('({ nested: [{ value: "cross-realm" }] })');
  expect(codec.decodeFlightFormState(JSON.parse(await codec.encodeFlightFormState(value)))).toEqual(
    {
      nested: [{ value: "cross-realm" }],
    },
  );
  for (const expression of ["new Date(0)", "new Map()", "new Set()", "new Uint8Array([1])"]) {
    await expect(codec.encodeFlightFormState(runInNewContext(expression))).rejects.toThrow();
  }
  await expect(codec.encodeFlightFormState(Object.create({ inherited: true }))).rejects.toThrow();
  let invoked = false;
  const constructor = () => {};
  Object.defineProperty(constructor, "prototype", {
    get() {
      invoked = true;
      return null;
    },
  });
  const prototype = Object.create(null);
  Object.defineProperty(prototype, "constructor", { value: constructor });
  await expect(codec.encodeFlightFormState(Object.create(prototype))).rejects.toThrow();
  expect(invoked).toBe(false);
});

test("dispatches React-generated structured action state through both native form paths", async () => {
  const render = `
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createServerReference } from "react-server-dom-parcel/client.node";
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const action = createServerReference("forge:action", "submit");
    const shared = { label: "shared" };
    function Form() {
      const [state, submit] = useActionState(action, { shared, list: [shared, new Date("2024-01-02T03:04:05.000Z")] }, "/form");
      return React.createElement("form", { action: submit }, React.createElement("input", { name: "amount", value: "3", readOnly: true }),
        React.createElement("output", null, state.value ?? "initial"));
    }
  `;
  const html = await run(`${render}
    console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Form))).text()));
  `);
  const entries: [string, string][] = [];
  const unescape = (value: string) =>
    value.replace(
      /&(?:quot|#x27|lt|gt|amp);/g,
      (entity) =>
        ({
          "&quot;": '"',
          "&#x27;": "'",
          "&lt;": "<",
          "&gt;": ">",
          "&amp;": "&",
        })[entity]!,
    );
  await new HTMLRewriter()
    .on("input", {
      element(element) {
        const name = element.getAttribute("name");
        if (name !== null)
          entries.push([unescape(name), unescape(element.getAttribute("value") ?? "")]);
      },
    })
    .transform(new Response(html))
    .text();
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
      return { same: previous.shared === previous.list[0], date: previous.list[1].toISOString(), value: Number(fields.get("amount")) };
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      const fields = new FormData();
      for (const [name, value] of ${JSON.stringify(entries)}) fields.append(name, value);
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      const state = kind === "registered" ? dispatched.formState : dispatched;
      results.push(state instanceof Response ? state.status : dispatched.response?.status ?? state);
    }
    console.log(JSON.stringify({ results, calls }));
  `,
    true,
  );
  const key = entries.find(([name]) => name === "$ACTION_KEY")?.[1];
  expect(result).toEqual({
    results: Array.from({ length: 2 }, () => [
      { same: true, date: "2024-01-02T03:04:05.000Z", value: 3 },
      key,
      "forge:action#submit",
      0,
    ]),
    calls: 2,
  });
  for (const formState of result.results) {
    const resumed = await run(`${render}
      console.log(JSON.stringify(await new Response(await renderToReadableStream(React.createElement(Form), { formState: ${JSON.stringify(formState)} })).text()));
    `);
    expect(resumed).toContain("<output>3</output>");
  }
});

test("encodes an HTML-safe hydration graph without losing rich values or identity", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { encodeFlightFormState, decodeFlightFormState };",
  )() as {
    encodeFlightFormState(value: unknown): Promise<string>;
    decodeFlightFormState(value: unknown): any;
  };
  const shared = { label: "</script>\u2028" };
  const file = new File([new Uint8Array([0, 127, 255])], "photo.bin", {
    type: "application/octet-stream",
    lastModified: 12345,
  });
  const blob = new Blob(["hello"], { type: "text/plain" });
  const value = {
    shared,
    list: [shared, new Date("2024-01-02T03:04:05.000Z")],
    files: [file, blob, file],
    map: new Map([["key", shared]]),
    set: new Set([shared]),
    bytes: new Uint8Array([0, 127, 255]),
    negativeZero: -0,
    big: 42n,
  };
  const encoded = await runtime.encodeFlightFormState(value);
  expect(encoded).not.toContain("<");
  expect(encoded).not.toContain("\u2028");
  const decoded = runtime.decodeFlightFormState(JSON.parse(encoded));
  expect(decoded.shared).toBe(decoded.list[0]);
  expect(decoded.map.get("key")).toBe(decoded.shared);
  expect(decoded.set.has(decoded.shared)).toBe(true);
  expect(decoded.list[1]).toEqual(value.list[1]);
  expect(decoded.bytes).toEqual(value.bytes);
  expect(decoded.files[0]).toBe(decoded.files[2]);
  expect(decoded.files[0]).toBeInstanceOf(File);
  expect(decoded.files[0]).toMatchObject({
    name: file.name,
    type: file.type,
    lastModified: file.lastModified,
  });
  expect(new Uint8Array(await decoded.files[0].arrayBuffer())).toEqual(
    new Uint8Array([0, 127, 255]),
  );
  expect(decoded.files[1]).toBeInstanceOf(Blob);
  expect(decoded.files[1].name).toBeUndefined();
  expect(await decoded.files[1].text()).toBe("hello");
  expect(Object.is(decoded.negativeZero, -0)).toBe(true);
  expect(decoded.big).toBe(42n);
  await expect(runtime.encodeFlightFormState({ hidden: () => {} })).rejects.toThrow();
  await expect(
    runtime.encodeFlightFormState({
      get secret() {
        throw new Error("executed");
      },
    }),
  ).rejects.toThrow("accessors");
  let invoked = false;
  const thenable = {
    then(resolve: (value: string) => void) {
      invoked = true;
      resolve("not data");
    },
  };
  await expect(runtime.encodeFlightFormState(thenable)).rejects.toThrow();
  expect(invoked).toBe(false);
  const decoratedBlob = new Blob(["data"]);
  Object.defineProperty(decoratedBlob, "then", {
    get() {
      invoked = true;
      return thenable.then;
    },
  });
  await expect(runtime.encodeFlightFormState(decoratedBlob)).rejects.toThrow();
  expect(invoked).toBe(false);
  const blobWithHiddenState = new Blob(["data"]);
  Object.defineProperty(blobWithHiddenState, "hidden", { value: "lost" });
  await expect(runtime.encodeFlightFormState(blobWithHiddenState)).rejects.toThrow();
  const cycle: unknown[] = [];
  cycle.push(cycle);
  await expect(runtime.encodeFlightFormState(cycle)).rejects.toThrow("cyclic");
  const deep = Array.from({ length: 65 }).reduce<unknown>((child) => [child], null);
  await expect(runtime.encodeFlightFormState(deep)).rejects.toThrow("limits");
  await expect(runtime.encodeFlightFormState(new Blob([new Uint8Array(16_385)]))).rejects.toThrow();
  await expect(runtime.encodeFlightFormState("<".repeat(32_768))).rejects.toThrow("limits");
  expect(() => runtime.decodeFlightFormState([[5, 0], [[0, [[5, 0]]]]])).toThrow();
  expect(() => runtime.decodeFlightFormState([[5, 0], [[1, [["__proto__", [0]]]]]])).toThrow();
  expect(() => runtime.decodeFlightFormState([[2, "x".repeat(131_073)], []])).toThrow();
  expect(() => runtime.decodeFlightFormState([[4, "-0"], []])).toThrow();
});

test("round-trips adversarial graphs across generated runtimes and rejects malformed wire data", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  type Runtime = {
    encodeFlightFormState(value: unknown): Promise<string>;
    encodeProjectedFlightFormState(value: unknown): string;
    decodeFlightFormState(value: unknown): any;
  };
  const exports =
    "\nreturn { encodeFlightFormState, encodeProjectedFlightFormState, decodeFlightFormState };";
  const server = new Function(
    modules
      .source("rsc", "forge-start:flight-functions")
      .replace(/^import .*?;\n/, "")
      .replaceAll("export ", "") + exports,
  )() as Runtime;
  const browser = new Function(
    "codec",
    "globalThis",
    modules
      .source("browser", "virtual:tanstack-rsc-browser-decode")
      .replace(/^import .*?;\n/, "")
      .replaceAll("export ", "") + exports,
  )({ setServerCallback() {} }, {}) as Runtime;

  const shared = { $forge: ["Date", "not a tag"], text: "</script>\u2028\u2029" };
  const input = {
    shared,
    aliases: [shared, new Map([[shared, new Set([shared])]])],
    numbers: [NaN, Infinity, -Infinity, -0, 0, 1.5],
    optional: { value: undefined },
    bigints: [0n, -42n, BigInt("9".repeat(300))],
    typed: [new Int16Array([-32768, 0, 32767]), new Float64Array([-0, Infinity, NaN])],
  };
  for (const [encoder, decoder] of [
    [server, browser],
    [browser, server],
  ] as const) {
    const wire = await encoder.encodeFlightFormState(input);
    expect(wire).not.toContain("<");
    expect(wire).not.toContain("\u2028");
    expect(wire).not.toContain("\u2029");
    const result = decoder.decodeFlightFormState(JSON.parse(wire));
    expect(result.shared).toBe(result.aliases[0]);
    expect(result.aliases[1].get(result.shared).has(result.shared)).toBe(true);
    expect(result.shared).toEqual(shared);
    expect(result.numbers).toEqual(input.numbers);
    expect(Object.is(result.numbers[3], -0)).toBe(true);
    expect(Object.hasOwn(result.optional, "value")).toBe(true);
    expect(result.optional.value).toBeUndefined();
    expect(result.bigints).toEqual(input.bigints);
    for (let index = 0; index < input.typed.length; index++) {
      expect(result.typed[index].constructor).toBe(input.typed[index]!.constructor);
      expect([...new Uint8Array(result.typed[index].buffer)]).toEqual([
        ...new Uint8Array(input.typed[index]!.buffer),
      ]);
    }
  }

  const invalid = [
    [[5, 1], [[0, []]]],
    [[0], [[0, []]]],
    [
      [5, 0],
      [
        [
          1,
          [
            ["same", [0]],
            ["same", [0]],
          ],
        ],
      ],
    ],
    [[3, "01"], []],
    [[4, "-0"], []],
    ...[
      { $forge: ["Date", "not a date"] },
      { $forge: ["Map", [[1]]] },
      { $forge: ["Object", [["constructor", 1]]] },
      { $forge: ["Uint16Array", [1]] },
      { $forge: ["Blob", ["!", "text/plain"]] },
      { $forge: ["unknown", []] },
    ].map((value) => JSON.parse(server.encodeProjectedFlightFormState(value))),
  ];
  for (const runtime of [server, browser]) {
    for (const wire of invalid) expect(() => runtime.decodeFlightFormState(wire)).toThrow();
  }
});

test("preserves legacy v1 File name decoding while rejecting unsupported metadata", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const codec = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { encodeFlightFormState, encodeProjectedFlightFormState, decodeFlightFormState };",
  )() as {
    encodeFlightFormState(value: unknown): Promise<string>;
    encodeProjectedFlightFormState(value: unknown): string;
    decodeFlightFormState(value: unknown): File;
  };
  for (const name of [
    "plain.txt",
    "\ud83d\ude00.txt",
    "\ufffd.txt",
    "a".repeat(254) + "\ud83d\ude00",
  ]) {
    const file = new File(["x"], name, { type: "text/plain", lastModified: 123 });
    const wire = await codec.encodeFlightFormState(file);
    expect(wire).toBe(
      codec.encodeProjectedFlightFormState({ $forge: ["File", ["eA==", "text/plain", name, 123]] }),
    );
    const decoded = codec.decodeFlightFormState(JSON.parse(wire));
    expect(decoded.name).toBe(name);
    expect(await decoded.text()).toBe("x");
  }
  for (const name of ["\ud800", "\udc00", "x\ud800y", "\ud800\ud800", "a".repeat(255) + "\ud800"]) {
    await expect(codec.encodeFlightFormState(new File(["x"], name))).rejects.toThrow(
      "Invalid Flight File name",
    );
  }
  for (const name of ["\ud800", "\udc00", "x\ud800y"]) {
    const wire = codec.encodeProjectedFlightFormState({
      $forge: ["File", ["eA==", "text/plain", name, 123]],
    });
    expect(codec.decodeFlightFormState(JSON.parse(wire)).name).toBe(new File(["x"], name).name);
  }
  for (const name of [
    [0xd800],
    [65],
    [],
    [0xd800, -1],
    [0xd800, -0],
    [0xd800, 65536],
    [0xd800, 0.5],
    Array(257).fill(0xd800),
  ]) {
    const wire = codec.encodeProjectedFlightFormState({
      $forge: ["File", ["eA==", "text/plain", name, 123]],
    });
    expect(() => codec.decodeFlightFormState(JSON.parse(wire))).toThrow();
  }
});

test("enforces File name metadata across the actual Node runtime", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const source = generated.replace(/^import .*?;\n/, "").replaceAll("export ", "");
  const codec = new Function(
    source +
      "\nreturn { encodeFlightFormState, encodeProjectedFlightFormState, decodeFlightFormState };",
  )() as {
    encodeFlightFormState(value: unknown): Promise<string>;
    encodeProjectedFlightFormState(value: unknown): string;
    decodeFlightFormState(value: unknown): File;
  };
  const forgedWire = codec.encodeProjectedFlightFormState({
    $forge: ["File", ["eA==", "", "\ud800", 123]],
  });
  const arrayWire = codec.encodeProjectedFlightFormState({
    $forge: ["File", ["eA==", "", [0xd800], 123]],
  });
  const sharedFile = new File(["x"], "\ud83d\ude00-\ufffd", { lastModified: 123 });
  const standardWire = await codec.encodeFlightFormState({ file: sharedFile, alias: sharedFile });
  const child = Bun.spawn(["node", "-"], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  child.stdin.write(`${source}
    (async () => {
      const failures = [];
      for (const wire of ${JSON.stringify([arrayWire, forgedWire])}) {
        try { decodeFlightFormState(JSON.parse(wire)); failures.push(false); } catch { failures.push(true); }
      }
      const file = new File(["x"], "\\ud800", { lastModified: 123 });
      const standard = decodeFlightFormState(JSON.parse(${JSON.stringify(standardWire)}));
      const nodeFile = new File(["x"], "\\ud83d\\ude00-\\ufffd", { lastModified: 123 });
      const projected = { $forge: ["File", ["eA==", "", nodeFile.name, nodeFile.lastModified]] };
      console.log(JSON.stringify({ version: process.version, failures, constructorName: file.name,
        legacyName: decodeFlightFormState(JSON.parse(${JSON.stringify(forgedWire)})).name,
        standardName: standard.file.name, alias: standard.file === standard.alias,
        nodeWire: encodeProjectedFlightFormState({ file: projected, alias: projected }) }));
    })().catch(error => { console.error(error); process.exitCode = 1; });`);
  child.stdin.end();
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output);
  expect(result.version).toMatch(/^v/);
  expect(result.failures).toEqual([true, false]);
  expect(result.constructorName).toBe("\ufffd");
  expect(result.legacyName).toBe("\ufffd");
  expect(result.standardName).toBe("\ud83d\ude00-\ufffd");
  expect(result.alias).toBe(true);
  const nodeDecoded = codec.decodeFlightFormState(JSON.parse(result.nodeWire)) as any;
  expect(nodeDecoded.file.name).toBe("\ud83d\ude00-\ufffd");
  expect(nodeDecoded.alias).toBe(nodeDecoded.file);
});

test("interoperates between Bun and Chrome for rich hydration graphs", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const serverCodec = new Function(
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { encodeFlightFormState, encodeProjectedFlightFormState, decodeFlightFormState };",
  )() as {
    encodeFlightFormState(value: unknown): Promise<string>;
    encodeProjectedFlightFormState(value: unknown): string;
    decodeFlightFormState(value: unknown): any;
  };
  const shared = { label: "</script>\u2028\u2029" };
  const sharedFile = new File([new Uint8Array([0, 127, 255])], "\ud83d\ude00-state.bin", {
    lastModified: 123,
  });
  const wire = await serverCodec.encodeFlightFormState({
    shared,
    map: new Map([[shared, new Set([shared])]]),
    file: sharedFile,
    alias: sharedFile,
  });
  const bunOnlyWire = serverCodec.encodeProjectedFlightFormState({
    $forge: ["File", ["eA==", "", [0xd800], 123]],
  });
  const browserSource = `${modules.source("browser", "virtual:tanstack-rsc-browser-decode")}
    globalThis.flightCodec = { encodeFlightFormState, decodeFlightFormState };`;
  const build = await Bun.build({
    entrypoints: ["flight-codec-entry"],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "flight-codec-entry",
        setup(builder) {
          builder.onResolve({ filter: /^flight-codec-entry$/ }, () => ({
            path: "flight-codec-entry",
            namespace: "flight",
          }));
          builder.onLoad({ filter: /.*/, namespace: "flight" }, () => ({
            contents: browserSource,
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  expect(build.success).toBe(true);
  const browserCode = await build.outputs[0]!.text();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      return new URL(request.url).pathname === "/browser.js"
        ? new Response(browserCode, { headers: { "content-type": "text/javascript" } })
        : new Response('<script type="module" src="/browser.js"></script>', {
            headers: { "content-type": "text/html" },
          });
    },
  });
  try {
    const browser = await chromium.launch({
      ...(process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(server.url.href);
      await page.waitForFunction(() => Reflect.has(globalThis, "flightCodec"));
      const result = await page.evaluate(
        async ({ serverWire, bunOnlyWire }) => {
          const codec = Reflect.get(globalThis, "flightCodec");
          const value = codec.decodeFlightFormState(JSON.parse(serverWire));
          let rejectsBunOnly = false;
          try {
            codec.decodeFlightFormState(JSON.parse(bunOnlyWire));
          } catch {
            rejectsBunOnly = true;
          }
          const canonicalFile = new File(["x"], "\ud800", { lastModified: 123 });
          const shared = { label: "browser" };
          const browserFile = new File(
            [new Uint8Array([255, 0, 127])],
            "\ud83d\ude00-browser.bin",
            { lastModified: 456 },
          );
          const browserWire = await codec.encodeFlightFormState({
            shared,
            set: new Set([shared]),
            file: browserFile,
            alias: browserFile,
          });
          return {
            identity: value.map.get(value.shared).has(value.shared),
            label: value.shared.label,
            name: value.file.name,
            fileAlias: value.file === value.alias,
            lastModified: value.file.lastModified,
            bytes: [...new Uint8Array(await value.file.arrayBuffer())],
            browserWire,
            rejectsBunOnly,
            canonicalName: canonicalFile.name,
            canonicalWire: await codec.encodeFlightFormState(canonicalFile),
          };
        },
        { serverWire: wire, bunOnlyWire },
      );
      expect(errors).toEqual([]);
      expect(result).toMatchObject({
        identity: true,
        label: shared.label,
        name: "\ud83d\ude00-state.bin",
        fileAlias: true,
        lastModified: 123,
        bytes: [0, 127, 255],
        rejectsBunOnly: true,
        canonicalName: "\ufffd",
      });
      expect(serverCodec.decodeFlightFormState(JSON.parse(result.canonicalWire)).name).toBe(
        "\ufffd",
      );
      const decoded = serverCodec.decodeFlightFormState(JSON.parse(result.browserWire));
      expect(decoded.set.has(decoded.shared)).toBe(true);
      expect(decoded.file.name).toBe("\ud83d\ude00-browser.bin");
      expect(decoded.alias).toBe(decoded.file);
      expect(decoded.file.lastModified).toBe(456);
      expect([...new Uint8Array(await decoded.file.arrayBuffer())]).toEqual([255, 0, 127]);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop(true);
  }
}, 25_000);

test("accepts explicit undefined values but rejects malformed native React metadata", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const cases = [
    ["undefined", '["$undefined"]'],
    ["literal", '["$$undefined"]'],
    ["null", "[null]"],
    ["absent-property", "[{}]"],
    ["missing", null],
    ["empty", "[]"],
    ["nested-object", '[{"present":"$undefined"}]'],
    ["nested-array", '[["$undefined"]]'],
    ["extra-part", '["$undefined"]'],
    ["indirect", '["$2"]'],
    ["prototype", '[{"__proto__":"$undefined"}]'],
    ["unknown-token", '["$undefinedx"]'],
    ["oversized", JSON.stringify(["x".repeat(65_536)])],
  ];
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async previous => {
      calls++;
      return previous === undefined ? "undefined" : previous === "$undefined" ? "literal" : previous === null ? "null" :
        Array.isArray(previous) && Object.hasOwn(previous, 0) && previous[0] === undefined ? "nested-array" :
        previous && Object.hasOwn(previous, "present") && previous.present === undefined ? "nested-object" :
        previous && typeof previous === "object" && !Object.hasOwn(previous, "present") ? "absent-property" : "wrong";
    });
    sealFlightServerFunctions();
    const results = [];
    for (const kind of ["registered", "configured"]) {
      for (const [name, model] of ${JSON.stringify(cases)}) {
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", "p/form");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
        if (model !== null) fields.set("$ACTION_forge:1", model);
        if (name === "extra-part") fields.set("$ACTION_forge:2", '"unused"');
        if (name === "indirect") fields.set("$ACTION_forge:2", '"$undefined"');
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
        const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        const state = kind === "registered" ? dispatched.formState : dispatched;
        results.push(dispatched.response?.status ?? (state instanceof Response ? state.status : state[0]));
      }
    }
    console.log(JSON.stringify({ results, calls }));`,
    true,
  );
  expect(result).toEqual({
    results: Array.from({ length: 2 }, () => [
      "undefined",
      "literal",
      "null",
      "absent-property",
      400,
      400,
      "nested-object",
      "nested-array",
      400,
      400,
      400,
      400,
      413,
    ]).flat(),
    calls: 12,
  });
});

test("preflights official multipart state and rejects executable or oversized metadata before actions", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const shared = { label: "shared" };
  const encoded = await encodeReply({
    id: "forge:action#submit",
    bound: Promise.resolve([
      {
        shared,
        map: new Map([["key", shared]]),
        set: new Set([shared]),
      },
    ]),
  });
  expect(encoded).toBeInstanceOf(FormData);
  const parts: [string, string | number[]][] = [];
  for (const [name, value] of encoded as FormData) {
    parts.push([
      name,
      typeof value === "string" ? value : [...new Uint8Array(await value.arrayBuffer())],
    ]);
  }
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
      if (fields.has("invalid-result")) {
        const cycle = [];
        cycle.push(cycle);
        return cycle;
      }
      return previous.map.get("key") === previous.shared && previous.set.has(previous.shared) &&
        (await fields.get("upload").text()) === "data" && fields.get("upload").name === "test.txt"
        ? { uploaded: true } : "wrong";
    });
    sealFlightServerFunctions();
    async function submit(kind, mutation) {
      const fields = new FormData();
      fields.append("$ACTION_REF_forge", "");
      fields.append("$ACTION_KEY", "p/form");
      for (const [name, value] of ${JSON.stringify(parts)}) fields.append("$ACTION_forge:" + name, typeof value === "string" ? value : new Blob([new Uint8Array(value)]));
      fields.append("upload", new File(["data"], "test.txt"));
      if (mutation === "function") fields.set("$ACTION_forge:1", '["$h2"]');
      if (mutation === "promise") fields.set("$ACTION_forge:1", '["$@2"]');
      if (mutation === "cycle") fields.set("$ACTION_forge:1", '["$1:0"]');
      if (mutation === "missing") fields.set("$ACTION_forge:1", '["$Qff"]');
      if (mutation === "large") { fields.set("$ACTION_forge:1", '["$B255"]'); fields.set("$ACTION_forge:597", new Blob([new Uint8Array(16385)])); }
      if (mutation === "duplicate") fields.append("$ACTION_forge:1", "[]");
      if (mutation === "deep") fields.set("$ACTION_forge:1", "[".repeat(66) + "0" + "]".repeat(66));
      if (mutation === "unchecked-part") {
        fields.append("$ACTION_forge:255", '{"other":"$notSupported"}');
      }
      if (mutation === "invalid-result") fields.set("invalid-result", "1");
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: fields });
      const dispatched = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      const state = kind === "registered" ? dispatched.formState : dispatched;
      if (dispatched.response || state instanceof Response) return (dispatched.response ?? state).status;
      return state?.[0]?.uploaded === true ? "ok" : "wrong";
    }
    const results = [];
    for (const kind of ["registered", "configured"]) {
      for (const mutation of ["valid", "function", "promise", "cycle", "missing", "large", "duplicate", "deep", "unchecked-part", "invalid-result"]) results.push(await submit(kind, mutation));
    }
    console.log(JSON.stringify({ results, calls }));
  `,
    true,
  );
  expect(result).toEqual({
    results: Array.from({ length: 2 }, () => ["ok", ...Array(8).fill(400), 500]).flat(),
    calls: 4,
  });
});

test("posts hydrated structured state through the generated browser callback", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  const browser = modules.source("browser", "virtual:tanstack-rsc-browser-decode");
  class BrowserFormData extends FormData {
    toJSON() {
      return this;
    }
  }
  let callback: ((id: string, args: unknown[]) => Promise<unknown>) | undefined;
  let posted: FormData | undefined;
  let response = new Response("result", { headers: { "content-type": "text/x-component" } });
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    "FormData",
    browser.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    {
      encodeReply,
      setServerCallback(value: typeof callback) {
        callback = value;
      },
      createFromFetch: async () => "ok",
    },
    {},
    async (_url: string, init: RequestInit) => {
      posted = init.body as FormData;
      return response;
    },
    { pathname: "/form" },
    BrowserFormData,
  );
  const shared = { label: "shared" };
  const fields = new BrowserFormData();
  fields.set("amount", "3");
  const file = new File(["previous"], "state.txt", { lastModified: 123 });
  const args = [{ shared, list: [shared, new Date("2024-01-02T03:04:05.000Z")], file }, fields];
  expect(await callback!("forge:action#submit", args)).toBe("ok");
  const parts: [string, string][] = [];
  for (const [name, value] of posted!) {
    expect(typeof value).toBe("string");
    parts.push([name, value as string]);
  }
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const result = await run(
    `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async (previous, fields) => {
      calls++;
        if (previous.shared !== previous.list[0] || !(previous.list[1] instanceof Date) || fields.get("amount") !== "3" ||
          previous.file.name !== "state.txt" || previous.file.lastModified !== 123 || await previous.file.text() !== "previous") throw Error("Wrong arguments");
        return [previous.file, previous.file];
    });
    sealFlightServerFunctions();
    const body = new FormData();
    for (const [name, value] of ${JSON.stringify(parts)}) body.append(name, value);
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": "forge:action#submit" }, body,
    }));
    console.log(JSON.stringify({ status: response.status, formState: response.headers.get("x-forge-flight-form-state"), body: await response.text(), calls }));
  `,
    true,
  );
  expect(result.status).toBe(200);
  expect(result.formState).toBe("1");
  const { createFromFetch } = require("react-server-dom-parcel/client.browser") as {
    createFromFetch(response: Promise<Response>): Promise<unknown>;
  };
  const parcel = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    response = new Response(result.body, {
      headers: { "content-type": "text/x-component", "x-forge-flight-form-state": "1" },
    });
    const codec = {
      encodeReply,
      setServerCallback(value: typeof callback) {
        callback = value;
      },
      createFromFetch,
    };
    new Function(
      "codec",
      "globalThis",
      "fetch",
      "location",
      "FormData",
      browser.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
    )(codec, {}, async () => response, { pathname: "/form" }, BrowserFormData);
    const decoded = await callback!("forge:action#submit", args);
    if (!Array.isArray(decoded) || !(decoded[0] instanceof File))
      throw new Error("Expected File result");
    expect(decoded[0]).toBe(decoded[1]);
    expect(decoded[0].name).toBe("state.txt");
    expect(decoded[0].lastModified).toBe(123);
    expect(await decoded[0].text()).toBe("previous");
  } finally {
    if (parcel) Object.defineProperty(globalThis, "parcelRequire", parcel);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
  expect(result.calls).toBe(1);
});

test("uses the mapped route and explicit projection for enhanced mapped forms", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const modules = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  });
  const server = modules.source("rsc", "forge-start:flight-functions");
  const { encodeFlightFormState } = new Function(
    server.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { encodeFlightFormState };",
  )() as { encodeFlightFormState(value: unknown): Promise<string> };
  const browser = modules.source("browser", "virtual:tanstack-rsc-browser-decode");
  class BrowserFormData extends FormData {
    toJSON() {
      return this;
    }
  }
  let callback: ((id: string, args: unknown[]) => Promise<unknown>) | undefined;
  let posted: FormData | undefined;
  let endpoint: string | undefined;
  let calls = 0;
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    "FormData",
    browser.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    {
      encodeReply,
      setServerCallback(value: typeof callback) {
        callback = value;
      },
      createFromFetch: async () =>
        await encodeFlightFormState({
          shared: resultShared,
          list: [resultShared, new Date("2024-01-02T03:04:05.000Z")],
        }),
    },
    {},
    async (url: string, init: RequestInit) => {
      calls++;
      endpoint = url;
      posted = init.body as FormData;
      return new Response("result", {
        headers: { "content-type": "text/x-component", "x-forge-flight-form-state": "1" },
      });
    },
    { pathname: "/form" },
    BrowserFormData,
  );
  const shared = { label: "before" };
  const resultShared = { label: "after" };
  const result = (await callback!("forge:action#submit", [
    { shared, list: [shared] },
    new BrowserFormData(),
  ])) as any;
  expect(result.shared).toBe(result.list[0]);
  expect(result.list[1]).toEqual(new Date("2024-01-02T03:04:05.000Z"));
  expect(endpoint).toBe("/form");
  expect(posted?.get("$ACTION_FORGE_PROJECTION")).toBe("1");
  expect(posted?.get("0")).toContain('"shared"');
  await expect(
    callback!("forge:action#submit", [{ hidden: () => {} }, new BrowserFormData()]),
  ).rejects.toThrow();
  await expect(
    callback!("forge:action#submit", [
      { file: new File([new Uint8Array(16_385)], "state.txt") },
      new BrowserFormData(),
    ]),
  ).rejects.toThrow("Invalid Flight form binary");
  expect(calls).toBe(1);
});
