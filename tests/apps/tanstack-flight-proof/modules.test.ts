import { expect, test } from "bun:test";
import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";
import { join } from "node:path";
import { chromium } from "playwright-core";
import {
  createTanStackFlightModules,
  loadFlightParser,
  lowerFlightServerFile,
} from "../../../src/plugins/tanstack-flight-modules";

const root = import.meta.dir;

function spawnFlightScript(script: string, env?: NodeJS.ProcessEnv) {
  const child = Bun.spawn([process.execPath, "--no-env-file", "--conditions=react-server", "-"], {
    cwd: root,
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  child.stdin.write(script);
  child.stdin.end();
  return child;
}
const source = join(root, "counter.tsx");
const boundary = {
  id: "counter",
  source,
  exports: ["Counter", "default"],
  artifact: "counter.mjs",
};

const parse = loadFlightParser(root);
const lower = (source: string) =>
  lowerFlightServerFile("src/actions.ts", source, parse, (name) => name);

async function decodeFlightResult(body: string): Promise<unknown> {
  const require = createRequire(join(root, "package.json"));
  const codec = require("react-server-dom-parcel/client.browser") as {
    createFromReadableStream(stream: ReadableStream<Uint8Array>): Promise<unknown>;
  };
  return codec.createFromReadableStream(new Response(body).body!);
}

test("plans inline Flight actions without exposing module exports", () => {
  const lowered = lower(`
    import { offset } from './state';
    function Provider() {
      async function add(value: number) { 'use server'; return value + offset; }
      return add;
    }
  `);
  expect(lowered?.exports.size).toBe(0);
  expect(lowered?.contents).toContain('"inline:Provider:add"');
});

test("binds provider parameters and earlier constants at the inline declaration", () => {
  const lowered = lower(`
    function Provider({ label }: { label: string }) {
      const offset = label.length;
      async function add(value: number) { 'use server'; return label + (offset + value + offset); }
      return add;
    }
  `);
  expect(lowered?.exports.size).toBe(0);
  expect(lowered?.contents).toContain('"inline:Provider:add"');
  expect(lowered?.contents).toContain("__forgeInlineFlightAction(label, offset, value: number)");
  expect(lowered?.contents).toContain(
    "__forgeBindFlightAction(__forgeInlineFlightAction, label, offset)",
  );
});

test("lowers multiple inline actions with independent registrations and captures", async () => {
  const lowered = lower(`
    function Provider(offset: number) {
      const early = plain;
      const anotherEarly = subtract;
      async function plain(value: number) { 'use server'; return value * 2; }
      async function subtract(value: number) { 'use server'; return value - 1; }
      async function add(value: number) { 'use server'; return offset + value; }
      return [early, anotherEarly, add];
    }
    function Other() {
      async function plain(value: number) { 'use server'; return value * 3; }
      return plain;
    }
  `);
  const registrations = new Map<
    string,
    { action: (...args: number[]) => Promise<number>; count: number }
  >();
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const { Provider, Other } = new Function(
    "__forgeRegisterFlightFile",
    "__forgeBindFlightAction",
    `${code}\nreturn { Provider, Other };`,
  )(
    (name: string, action: (...args: number[]) => Promise<number>, count = 0) =>
      registrations.set(name, { action, count }),
    (action: (...args: number[]) => Promise<number>, ...captures: number[]) =>
      (...args: number[]) =>
        action(...captures, ...args),
  ) as {
    Provider: (offset: number) => ((value: number) => Promise<number>)[];
    Other: () => (value: number) => Promise<number>;
  };
  const [plain, subtract, add] = Provider(10);
  expect(await plain!(4)).toBe(8);
  expect(await subtract!(4)).toBe(3);
  expect(await add!(4)).toBe(14);
  expect(await Other()(4)).toBe(12);
  expect([...registrations.keys()]).toEqual([
    "inline:Provider:plain",
    "inline:Provider:subtract",
    "inline:Provider:add",
    "inline:Other:plain",
  ]);
  expect([...registrations.values()].map(({ count }) => count)).toEqual([0, 0, 1, 0]);
});

test("rejects unsafe captures in any inline action", () => {
  expect(() =>
    lower(`
    function Provider() {
      async function first() { 'use server'; return 1; }
      let secret = 2;
      async function second() { 'use server'; return secret; }
      return [first, second];
    }
  `),
  ).toThrow('captures unsupported local binding "secret"');
});

test("rejects an inline action captured by another inline action", () => {
  expect(() =>
    lower(`
    function Provider() {
      const a = async () => { 'use server'; return 1; };
      const b = async () => { 'use server'; return a(); };
      return b;
    }
  `),
  ).toThrow('captures inline action "a"');
});

test("rejects an aliased inline action captured by another inline action", () => {
  expect(() =>
    lower(`
    function Provider() {
      const a = async () => { 'use server'; return 1; };
      const alias = a;
      const b = async () => { 'use server'; return alias(); };
      return b;
    }
  `),
  ).toThrow('captures inline action "alias"');
});

test("rejects an aliased named action captured by another inline action", () => {
  expect(() =>
    lower(`
    function Provider() {
      async function a() { 'use server'; return 1; }
      const alias = a;
      const b = async () => { 'use server'; return alias(); };
      return b;
    }
  `),
  ).toThrow('captures inline action "alias"');
});

test.each([
  "const carrier = { first };",
  "const alias = first; const carrier = { alias };",
  "const inner = { first }; const alias = inner; const carrier = { nested: alias };",
  "const carrier = { nested: [{ first }] };",
  "const inner = { first }; const carrier = { ...inner };",
  "const inner = { first }; const alias = inner.first; const carrier = { alias };",
])("rejects objects that indirectly capture inline actions: %s", (declarations) => {
  expect(() =>
    lower(`
    function Provider() {
      const first = async () => { 'use server'; return 1; };
      ${declarations}
      const second = async () => { 'use server'; return carrier; };
      return second;
    }
  `),
  ).toThrow('captures inline action "carrier"');
});

test("rejects an object containing an aliased named action", () => {
  expect(() =>
    lower(`
    function Provider() {
      async function first() { 'use server'; return 1; }
      const alias = first;
      const carrier = { nested: { alias } };
      const second = async () => { 'use server'; return carrier.nested.alias(); };
      return second;
    }
  `),
  ).toThrow('captures inline action "carrier"');
});

test("rejects a named action extracted through nested object aliases", () => {
  expect(() =>
    lower(`
    function Provider() {
      async function first() { 'use server'; return 1; }
      const inner = { nested: { first } };
      const alias = inner.nested.first;
      const carrier = { alias };
      const second = async () => { 'use server'; return carrier.alias(); };
      return second;
    }
  `),
  ).toThrow('captures inline action "carrier"');
});

test("accepts serializable object captures through aliases and nesting", () => {
  expect(() =>
    lower(`
    function Provider(value) {
      const inner = { value, items: [1, { enabled: true }] };
      const alias = inner;
      const carrier = { nested: alias, first: 'ordinary value', ...{ count: 2 } };
      const action = async () => { 'use server'; return carrier; };
      return action;
    }
  `),
  ).not.toThrow();
});

test("accepts a safe property extracted from an object that also contains an action", () => {
  expect(() =>
    lower(`
    function Provider() {
      const first = async () => { 'use server'; return 1; };
      const inner = { first, value: 2 };
      const alias = inner.value;
      const carrier = { alias };
      const second = async () => { 'use server'; return carrier.alias; };
      return second;
    }
  `),
  ).not.toThrow();
});

test.each([
  "const helper = () => action;",
  "const original = () => action; const helper = original;",
  "const helper = function () { return action; };",
])("rejects function captures that transitively reference an inline action: %s", (helper) => {
  expect(() =>
    lower(`
    function Provider() {
      ${helper}
      const action = async () => { 'use server'; return helper()(); };
      return action;
    }
  `),
  ).toThrow('captures unsupported local binding "helper"');
});

test("rejects captured named actions referenced through nested functions", () => {
  expect(() =>
    lower(`
    function Provider(x) {
      const result = call();
      async function action() { 'use server'; return x; }
      function call() { return action(); }
      return result;
    }
  `),
  ).toThrow("captured action is referenced from a nested function");
});

test("registers captured named actions before module initialization invokes their provider", async () => {
  const lowered = lower(`
    function Provider(x) {
      async function action() { 'use server'; return x; }
      return action;
    }
    const initialized = Provider(2);
  `);
  const registered = new Set<(...args: number[]) => Promise<number>>();
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const initialized = new Function(
    "__forgeRegisterFlightFile",
    "__forgeBindFlightAction",
    `${code}\nreturn initialized;`,
  )(
    (_name: string, action: (...args: number[]) => Promise<number>) => registered.add(action),
    (action: (...args: number[]) => Promise<number>, ...captures: number[]) => {
      if (!registered.has(action)) throw new Error("Action not registered");
      return (...args: number[]) => action(...captures, ...args);
    },
  ) as () => Promise<number>;
  expect(await initialized()).toBe(2);
});

test("registers stateful named actions before module initialization alongside arrows", async () => {
  const lowered = lower(`
    import { statefulFlightAction } from 'forge-start:flight-functions';
    function Provider() {
      async function action(value) { 'use server'; return value + 1; }
      return statefulFlightAction(action);
    }
    function Other() {
      const action = async () => { 'use server'; return 2; };
      return action;
    }
    const initialized = Provider();
  `);
  const registered = new Set<(...args: number[]) => Promise<number>>();
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from ['"]forge-start:flight-functions['"];?/g, ""),
  );
  const initialized = new Function(
    "__forgeRegisterFlightFile",
    "__forgeBindFlightAction",
    "statefulFlightAction",
    `${code}\nreturn initialized;`,
  )(
    (_name: string, action: (...args: number[]) => Promise<number>) => registered.add(action),
    (action: (...args: number[]) => Promise<number>) => action,
    (action: (...args: number[]) => Promise<number>) => {
      if (!registered.has(action)) throw new Error("Action not registered");
      return action;
    },
  ) as (value: number) => Promise<number>;
  expect(await initialized(2)).toBe(3);
});

test("dispatches module-initialized stateful named and arrow actions", async () => {
  const first = "0123456789abcdef01234567";
  const second = "abcdef0123456789abcdef01";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    import { statefulFlightAction } from 'forge-start:flight-functions';
    function Provider() {
      async function named(value) { 'use server'; return value + 1; }
      return statefulFlightAction(named);
    }
    function Other() {
      const arrow = async (value) => { 'use server'; return value * 2; };
      return arrow;
    }
    const initialized = [Provider(), Other()];
  `,
    parse,
    (name) => (name.endsWith(":named") ? first : second),
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from ['"]forge-start:flight-functions['"];?/g, ""),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const __forgeRegisterFlightFile = registerFlightFileFunction;
    const __forgeBindFlightAction = bindFlightFileFunction;
    ${provider}
    const values = await Promise.all(initialized.map((action) => action(4)));
    const results = [];
    for (const id of [${JSON.stringify(first)} + ':forge-state', ${JSON.stringify(second)}]) {
      const response = await dispatchFlightServerFunction(new Request('https://example.test/action', {
        method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'text/plain', 'x-forge-flight-action': 'forge:file#' + id }, body: '[4]'
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ values, results }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    values: number[];
    results: { status: number; body: string }[];
  };
  expect(result.values).toEqual([5, 8]);
  expect(result.results.map(({ status }) => status)).toEqual([200, 200]);
  expect(await Promise.all(result.results.map(({ body }) => decodeFlightResult(body)))).toEqual([
    5, 8,
  ]);
});

test("registers two named actions before module initialization invokes a stateful provider", async () => {
  const first = "0123456789abcdef01234567";
  const second = "abcdef0123456789abcdef01";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    import { statefulFlightAction } from 'forge-start:flight-functions';
    const trace = ['before'];
    function Provider() {
      async function first(value) { 'use server'; return value + 1; }
      async function second(value) { 'use server'; return value * 2; }
      trace.push('provider');
      return [statefulFlightAction(first), second];
    }
    const initialized = Provider();
    trace.push('after');
  `,
    parse,
    (name) => (name.endsWith(":first") ? first : second),
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from ['"]forge-start:flight-functions['"];?/g, ""),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const __forgeRegisterFlightFile = registerFlightFileFunction;
    ${provider}
    const values = await Promise.all(initialized.map((action) => action(4)));
    const results = [];
    for (const id of [${JSON.stringify(first)} + ':forge-state', ${JSON.stringify(second)}]) {
      const response = await dispatchFlightServerFunction(new Request('https://example.test/action', {
        method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'text/plain', 'x-forge-flight-action': 'forge:file#' + id }, body: '[4]'
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ trace, values, results }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    trace: string[];
    values: number[];
    results: { status: number; body: string }[];
  };
  expect(result.trace).toEqual(["before", "provider", "after"]);
  expect(result.values).toEqual([5, 8]);
  expect(result.results.map(({ status }) => status)).toEqual([200, 200]);
  expect(await Promise.all(result.results.map(({ body }) => decodeFlightResult(body)))).toEqual([
    5, 8,
  ]);
});

test("dispatches exported module-initialized providers with stateful and other named actions", async () => {
  const first = "0123456789abcdef01234567";
  const second = "abcdef0123456789abcdef01";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    import { statefulFlightAction as markStateful } from 'forge-start:flight-functions';
    events.push('before');
    export function Provider() {
      async function first(value) { 'use server'; return value + 1; }
      async function second(value) { 'use server'; return value * 2; }
      events.push('provider');
      return [markStateful(first), second];
    }
    const initialized = Provider();
    events.push('after');
  `,
    parse,
    (name) => (name.endsWith(":first") ? first : second),
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents
      .replace(/import \{[^}]+\} from ['"]forge-start:flight-functions['"];?/g, "")
      .replace("export function Provider", "function Provider"),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const events = [];
    const __forgeRegisterFlightFile = (id, action, ...args) => {
      events.push('register:' + id);
      return registerFlightFileFunction(id, action, ...args);
    };
    const markStateful = (action) => {
      events.push('stateful');
      return statefulFlightAction(action);
    };
    events.push('dependency');
    const beforeModule = Provider();
    ${provider}
    const values = await Promise.all([...beforeModule, ...initialized].map((action) => action(4)));
    const results = [];
    for (const id of [${JSON.stringify(first)} + ':forge-state', ${JSON.stringify(second)}]) {
      const response = await dispatchFlightServerFunction(new Request('https://example.test/action', {
        method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'text/plain', 'x-forge-flight-action': 'forge:file#' + id }, body: '[4]'
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ events, values, results }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    events: string[];
    values: number[];
    results: { status: number; body: string }[];
  };
  expect(result.events).toEqual([
    "dependency",
    `register:${first}`,
    `register:${second}`,
    "provider",
    "stateful",
    "before",
    "provider",
    "stateful",
    "after",
    "stateful",
  ]);
  expect(result.values).toEqual([5, 8, 5, 8]);
  expect(result.results.map(({ status }) => status)).toEqual([200, 200]);
  expect(await Promise.all(result.results.map(({ body }) => decodeFlightResult(body)))).toEqual([
    5, 8,
  ]);
});

test("keeps exported providers fail-closed after registration fails", () => {
  const lowered = lower(`
    import { statefulFlightAction } from 'forge-start:flight-functions';
    export function Provider() {
      async function action() { 'use server'; return 1; }
      return statefulFlightAction(action);
    }
  `);
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents
      .replace(/import \{[^}]+\} from ['"]forge-start:flight-functions['"];?/g, "")
      .replace("export function Provider", "function Provider"),
  );
  const invoke = new Function(
    "__forgeRegisterFlightFile",
    "statefulFlightAction",
    `let first, second;
    try { Provider(); } catch (error) { first = error.message; }
    try { Provider(); } catch (error) { second = error.message; }
    return [first, second];
    ${code}`,
  ) as (register: () => never, stateful: (action: unknown) => unknown) => string[];
  let attempts = 0;
  expect(
    invoke(
      () => {
        attempts++;
        throw new Error("registration failed");
      },
      (action) => action,
    ),
  ).toEqual(["registration failed", "Forge Flight registration failed or is reentrant"]);
  expect(attempts).toBe(1);
});

test("rejects direct eval when exported stateful providers need guarded registration", () => {
  expect(() =>
    lower(`
      import { statefulFlightAction } from 'forge-start:flight-functions';
      eval('__forgeFlightRegistrationStatus = 2');
      export function Provider() {
        async function action() { 'use server'; return 1; }
        return statefulFlightAction(action);
      }
    `),
  ).toThrow("direct eval");
});

test("supports captured and stateful named actions in the same module", () => {
  const lowered = lower(`
    import { statefulFlightAction } from 'forge-start:flight-functions';
    function Provider(x) {
      async function captured() { 'use server'; return x; }
      return captured;
    }
    function Other() {
      async function stateful() { 'use server'; return 1; }
      return statefulFlightAction(stateful);
    }
  `);
  expect(lowered?.contents).toContain('"inline:Provider:captured"');
  expect(lowered?.contents).toContain('"inline:Other:stateful"');
});

test("dispatches stateful and other named actions returned together", async () => {
  const first = "0123456789abcdef01234567";
  const second = "abcdef0123456789abcdef01";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    import { statefulFlightAction } from 'forge-start:flight-functions';
    function Provider() {
      async function named(value) { 'use server'; return value + 1; }
      async function other(value) { 'use server'; return value * 2; }
      return [statefulFlightAction(named), other];
    }
  `,
    parse,
    (name) => (name.endsWith(":named") ? first : second),
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from ['"]forge-start:flight-functions['"];?/g, ""),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const __forgeRegisterFlightFile = registerFlightFileFunction;
    ${provider}
    const references = Provider();
    const values = await Promise.all(references.map((action) => action(4)));
    const results = [];
    for (const id of [${JSON.stringify(first)} + ':forge-state', ${JSON.stringify(second)}]) {
      const response = await dispatchFlightServerFunction(new Request('https://example.test/action', {
        method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'text/plain', 'x-forge-flight-action': 'forge:file#' + id }, body: '[4]'
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ values, results }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    values: number[];
    results: { status: number; body: string }[];
  };
  expect(result.values).toEqual([5, 8]);
  expect(result.results.map(({ status }) => status)).toEqual([200, 200]);
  expect(await Promise.all(result.results.map(({ body }) => decodeFlightResult(body)))).toEqual([
    5, 8,
  ]);
});

test("rejects captured named actions alongside exported hoisted functions", () => {
  expect(() =>
    lower(`
    export function Provider(x) {
      async function action() { 'use server'; return x; }
      return action;
    }
  `),
  ).toThrow("exported hoisted functions");
});

test("rejects colliding inline action targets", () => {
  expect(() =>
    lowerFlightServerFile(
      "src/actions.ts",
      `
      function Provider() {
        async function first() { 'use server'; return 1; }
        async function second() { 'use server'; return 2; }
        return [first, second];
      }
    `,
      parse,
      () => "same",
    ),
  ).toThrow("inline action identity is not unique");
});

test("renders and dispatches multiple lowered inline actions through Flight", async () => {
  const first = "0123456789abcdef01234567";
  const second = "abcdef0123456789abcdef01";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    const privateMarker = "private-server-source-marker";
    function Provider(offset: number) {
      async function plain(value: number) { 'use server'; return value * 2 + privateMarker.length - privateMarker.length; }
      async function add(value: number) { 'use server'; return offset + value; }
      return [plain, add];
    }
  `,
    parse,
    (name) => (name.endsWith(":plain") ? first : second),
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const __forgeRegisterFlightFile = registerFlightFileFunction;
    const __forgeBindFlightAction = bindFlightFileFunction;
    ${provider}
    const references = Provider(10);
    const flight = await new Response(renderToReadableStream(references, { onError: () => {} })).text();
    const results = [];
    for (const [id, body] of [[${JSON.stringify(first)}, '[4]'], [${JSON.stringify(second)}, '[10,4]']]) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#" + id }, body
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ flight, results }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    flight: string;
    results: { status: number; body: string }[];
  };
  expect(result.flight).toContain(first);
  expect(result.flight).toContain(second);
  expect(result.flight).not.toContain("private-server-source-marker");
  expect(result.results.map(({ status }) => status)).toEqual([200, 200]);
  expect(await Promise.all(result.results.map(({ body }) => decodeFlightResult(body)))).toEqual([
    8, 14,
  ]);
});

test("dispatches parenthesized inline arrows with comments after async", async () => {
  const id = "0123456789abcdef01234567";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    function Provider(offset) {
      const action = async /* comment */ (value) => { 'use server'; return offset + value; };
      return action;
    }
  `,
    parse,
    () => id,
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const __forgeRegisterFlightFile = registerFlightFileFunction;
    const __forgeBindFlightAction = bindFlightFileFunction;
    ${provider}
    const action = Provider(3);
    const value = await action(4);
    const response = await dispatchFlightServerFunction(new Request('https://example.test/action', {
      method: 'POST', headers: { origin: 'https://example.test', 'content-type': 'text/plain', 'x-forge-flight-action': 'forge:file#${id}' }, body: '[3,4]'
    }));
    console.log(JSON.stringify({ value, status: response.status, body: await response.text() }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { value: number; status: number; body: string };
  expect(result.value).toBe(7);
  expect(result.status).toBe(200);
  expect(await decodeFlightResult(result.body)).toBe(7);
});

test("rejects unparenthesized inline arrows even with comments after async", () => {
  expect(() =>
    lower(`
    function Provider() {
      const action = async /* comment */ value => { 'use server'; return value; };
      return action;
    }
  `),
  ).toThrow("inline arrow action parameters must be parenthesized");
});

test("renders and dispatches mixed inline arrow actions without changing initialization", async () => {
  const first = "0123456789abcdef01234567";
  const second = "abcdef0123456789abcdef01";
  const third = "fedcba9876543210fedcba98";
  const lowered = lowerFlightServerFile(
    "src/actions.ts",
    `
    const privateMarker = "private-arrow-server-source-marker";
    function Provider(offset: number) {
      let before;
      try { before = add; } catch (error) { before = error instanceof ReferenceError; }
      const bonus = 3;
      async function plain(value: number) { 'use server'; return value * 2; }
      const add = async (value: number) => { 'use server'; return offset + bonus + value + privateMarker.length - privateMarker.length; };
      const subtract = async (value: number) => { 'use server'; return value - 1; };
      return [before, plain, add, subtract];
    }
  `,
    parse,
    (name) => (name.endsWith(":plain") ? first : name.endsWith(":add") ? second : third),
  );
  const provider = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const child = spawnFlightScript(`${generated}
    const __forgeRegisterFlightFile = registerFlightFileFunction;
    const __forgeBindFlightAction = bindFlightFileFunction;
    ${provider}
    const [before, plain, add, subtract] = Provider(10);
    const distinct = add !== Provider(10)[2];
    const flight = await new Response(renderToReadableStream([plain, add, subtract], { onError: () => {} })).text();
    const results = [];
    for (const [id, body] of [[${JSON.stringify(first)}, '[4]'], [${JSON.stringify(second)}, '[10,3,4]'], [${JSON.stringify(third)}, '[4]']]) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#" + id }, body
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ before, distinct, flight, results }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    before: boolean;
    distinct: boolean;
    flight: string;
    results: { status: number; body: string }[];
  };
  expect(result.before).toBe(true);
  expect(result.distinct).toBe(true);
  expect(result.flight).toContain(first);
  expect(result.flight).toContain(second);
  expect(result.flight).toContain(third);
  expect(result.flight).not.toContain("private-arrow-server-source-marker");
  expect(result.results.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(await Promise.all(result.results.map(({ body }) => decodeFlightResult(body)))).toEqual([
    8, 17, 3,
  ]);
  const renderer = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "-e",
      `
    import React from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createFromReadableStream } from "react-server-dom-parcel/client.node";
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const [, action] = await createFromReadableStream(new Response(${JSON.stringify(result.flight)}).body);
    const html = await new Response(await renderToReadableStream(React.createElement("form", { action }))).text();
    console.log(JSON.stringify(html));
  `,
    ],
    { cwd: root, stdout: "pipe", stderr: "pipe" },
  );
  const [html, renderError, renderExit] = await Promise.all([
    new Response(renderer.stdout).text(),
    new Response(renderer.stderr).text(),
    renderer.exited,
  ]);
  expect({ renderExit, renderError }).toEqual({ renderExit: 0, renderError: "" });
  expect(JSON.parse(html)).toContain(second);
  expect(JSON.parse(html)).not.toContain("private-arrow-server-source-marker");
});

test("keeps zero-capture inline arrows distinct and initialized in declaration order", async () => {
  const lowered = lower(`
    function Provider() {
      const read = () => action;
      let before;
      try { read(); } catch (error) { before = error instanceof ReferenceError; }
      const action = async (value: number) => { 'use server'; return value * 2; };
      return [before, read(), action];
    }
  `);
  const registrations = new Map<string, (...args: number[]) => Promise<number>>();
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const Provider = new Function(
    "__forgeRegisterFlightFile",
    "__forgeBindFlightAction",
    `${code}\nreturn Provider;`,
  )(
    (name: string, action: (...args: number[]) => Promise<number>) =>
      registrations.set(name, action),
    (action: (...args: number[]) => Promise<number>) =>
      (...args: number[]) =>
        action(...args),
  ) as () => [boolean, (value: number) => Promise<number>, (value: number) => Promise<number>];
  const [before, read, action] = Provider();
  expect(before).toBe(true);
  expect(read).toBe(action);
  expect(Provider()[2]).not.toBe(action);
  expect(await action(4)).toBe(8);
  expect(await registrations.get("inline:Provider:action")!(4)).toBe(8);
});

test("initializes inline arrows when their provider runs during module evaluation", async () => {
  const lowered = lower(`
    function Provider(offset: number) {
      const action = async (value: number) => { 'use server'; return offset + value; };
      return action;
    }
    const initialized = Provider(10);
  `);
  const registered = new Set<(...args: number[]) => Promise<number>>();
  const code = new Bun.Transpiler({ loader: "ts" }).transformSync(
    lowered!.contents.replace(/import \{[^}]+\} from "forge-start:flight-functions";/g, ""),
  );
  const initialized = new Function(
    "__forgeRegisterFlightFile",
    "__forgeBindFlightAction",
    `${code}\nreturn initialized;`,
  )(
    (_name: string, action: (...args: number[]) => Promise<number>) => registered.add(action),
    (action: (...args: number[]) => Promise<number>, ...captures: number[]) => {
      if (!registered.has(action)) throw new Error("Action not registered");
      return (...args: number[]) => action(...captures, ...args);
    },
  ) as (value: number) => Promise<number>;
  expect(await initialized(4)).toBe(14);
});

test("preserves module directives before inline arrow registration", () => {
  const lowered = lower(`'use strict';
    function Provider() {
      const action = async () => { 'use server'; return 1; };
      return action;
    }
    export const value = 1;
  `);
  expect(lowered?.contents.trimStart().startsWith("'use strict';")).toBe(true);
  expect(lowered?.contents).toContain("inline:Provider:action");
});

test.each([
  "export function Provider() { const action = async () => { 'use server'; }; return action; }",
  "export default function Provider() { const action = async () => { 'use server'; }; return action; }",
  "function Provider() { const action = async () => { 'use server'; }; return action; } export { Provider };",
  "function Provider() { const action = async () => { 'use server'; }; return action; } export function invoke() { return Provider(); }",
  "function Provider() { const action = async () => { 'use server'; }; return action; } function invoke() { return Provider(); } export { invoke };",
])("rejects inline arrows in modules exposing hoisted functions: %s", (source) => {
  expect(() => lower(source)).toThrow("exported hoisted functions");
});

test.each([
  ["", "let secret = 1;", "", "", 'captures unsupported local binding "secret"'],
  ["", "", "const secret = 1;", "", 'captures unsupported local binding "secret"'],
  [
    "secret: number",
    "",
    "",
    "value = secret",
    'captures local binding "secret" in action parameters',
  ],
])(
  "rejects unsafe inline arrow captures: %s %s %s %s",
  (providerParams, before, after, params, reason) => {
    expect(() =>
      lower(`
    function Provider(${providerParams}) {
      ${before}
      const action = async (${params}) => { 'use server'; return secret; };
      ${after}
      return action;
    }
  `),
    ).toThrow(reason);
  },
);

test("rejects target collisions between named and arrow inline actions", () => {
  expect(() =>
    lowerFlightServerFile(
      "src/actions.ts",
      `
    function Provider() {
      async function first() { 'use server'; return 1; }
      const second = async () => { 'use server'; return 2; };
      return [first, second];
    }
  `,
      parse,
      () => "same",
    ),
  ).toThrow("inline action identity is not unique");
});

test.each([
  "let action = async () => { 'use server'; };",
  "const action = async value => { 'use server'; return value; };",
  "const action = async () => { 'use server'; }, other = 1;",
  "const action = async () => { 'use server'; return action; };",
  "const action = async () => { 'use server'; return this; };",
  "const action = async () => { 'use server'; return arguments; };",
  "const action = async () => { 'use server'; return eval('1'); };",
  "const action = async () => { 'use server'; }; eval('action');",
])("rejects unsupported inline arrow shape: %s", (declaration) => {
  expect(() => lower(`function Provider() { ${declaration} return action; }`)).toThrow(
    "unsupported inline Flight use server",
  );
});

test("binds shared object captures supported by the pinned Parcel text serializer", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    registerFlightFileFunction(name: string, fn: typeof action, captures: number): typeof action;
    bindFlightFileFunction(fn: typeof action, ...captures: unknown[]): () => Promise<unknown>;
  };
  async function action(first: unknown, second: unknown) {
    return first === second;
  }
  const shared = { nested: ["value", 1] };
  const bound = runtime.bindFlightFileFunction(
    runtime.registerFlightFileFunction("0123456789abcdef01234567", action, 2),
    shared,
    shared,
  );
  expect(await bound()).toBe(true);
  const encoded = await encodeReply([shared, shared]);
  expect(typeof encoded).toBe("string");
  expect(encoded).toContain('"$0:0"');
});

test("round-trips rich captures through the official Parcel reply codec", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const shared = { label: "shared" };
  const capture = {
    date: new Date("2024-01-02T03:04:05.000Z"),
    map: new Map([["key", shared]]),
    set: new Set([shared]),
    bytes: new Uint8Array([0, 127, 255]),
    shared,
  };
  const browser = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("browser", "virtual:tanstack-rsc-browser-decode");
  let callback: ((id: string, args: unknown[]) => Promise<unknown>) | undefined;
  let encoded: BodyInit | null | undefined;
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    browser.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    {
      encodeReply,
      setServerCallback(value: typeof callback) {
        callback = value;
      },
      createFromFetch() {
        return Promise.resolve(null);
      },
    },
    {},
    async (_url: string, init: RequestInit) => {
      encoded = init.body;
      return new Response("result", { headers: { "content-type": "text/x-component" } });
    },
    { pathname: "/" },
  );
  await callback!("forge:file#0123456789abcdef01234567", [capture, shared]);
  expect(typeof encoded).toBe("string");
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(value, shared) {
      return value.date instanceof Date && value.date.toISOString() === "2024-01-02T03:04:05.000Z" &&
        value.map instanceof Map && value.set instanceof Set && value.bytes instanceof Uint8Array &&
        value.bytes.join(",") === "0,127,255" && value.shared === shared &&
        value.map.get("key") === shared && value.set.has(shared) ? "rich identity preserved" : "lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 2);
    const shared = { label: "shared" };
    bindFlightFileFunction(action, { date: new Date("2024-01-02T03:04:05.000Z"), map: new Map([["key", shared]]), set: new Set([shared]), bytes: new Uint8Array([0, 127, 255]), shared }, shared);
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" }, body: ${JSON.stringify(encoded)}
    }));
    console.log(JSON.stringify({ status: response.status, body: await response.text() }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string };
  expect(result.status).toBe(200);
  expect(result.body).toContain("rich identity preserved");
});

test("round-trips a rich captured server reference in Chrome", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  const browserSource = `${modules.source("browser", "virtual:tanstack-rsc-browser-decode")}
    const action = await createFromFetch(fetch("/flight"));
    document.body.textContent = await action();`;
  const build = await Bun.build({
    entrypoints: ["flight-entry"],
    target: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "flight-entry",
        setup(builder) {
          builder.onResolve({ filter: /^flight-entry$/ }, () => ({
            path: "flight-entry",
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
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const setup = `${generated}
    async function action(value, shared) {
      return value.date instanceof Date && value.date.toISOString() === "2024-01-02T03:04:05.000Z" &&
        value.map instanceof Map && value.set instanceof Set && value.bytes instanceof Uint16Array &&
        value.bytes.join(",") === "1,65535" && value.bytes === value.bytesAgain && value.date === value.dateAgain && value.map === value.mapAgain && value.shared === shared &&
        value.map.get("key") === shared && value.set.has(shared) ? "rich identity preserved" : "identity lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 2);
    const shared = { label: "shared" };
    const date = new Date("2024-01-02T03:04:05.000Z"), map = new Map([["key", shared]]), bytes = new Uint16Array([1, 65535]);
    const bound = bindFlightFileFunction(action, { date, dateAgain: date, map, mapAgain: map, set: new Set([shared]), bytes, bytesAgain: bytes, shared }, shared);`;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/")
        return new Response('<script type="module" src="/browser.js"></script>', {
          headers: { "content-type": "text/html" },
        });
      if (path === "/browser.js")
        return new Response(browserCode, { headers: { "content-type": "text/javascript" } });
      if (path !== "/flight" && path !== "/action") return new Response(null, { status: 404 });
      const body = path === "/action" ? await request.text() : "";
      const script = `${setup}
        const response = ${path === "/flight" ? "new Response(renderToReadableStream(bound, { onError: () => {} }))" : `await dispatchFlightServerFunction(new Request("https://example.test/action", { method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" }, body: ${JSON.stringify(body)} }))`};
        console.log(JSON.stringify({ status: response.status, body: Buffer.from(await response.arrayBuffer()).toString("base64") }));`;
      const child = spawnFlightScript(script, { ...process.env, NODE_ENV: "production" });
      const [output, error, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      if (exitCode !== 0) return new Response(error, { status: 500 });
      const result = JSON.parse(output) as { status: number; body: string };
      return new Response(Uint8Array.from(Buffer.from(result.body, "base64")), {
        status: result.status,
        headers: { "content-type": "text/x-component" },
      });
    },
  });
  try {
    const browser = await chromium.launch({
      ...(globalThis.process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(server.url.href);
      await page
        .getByText("rich identity preserved", { exact: true })
        .waitFor({ timeout: 8_000 })
        .catch(async (cause) => {
          throw new Error(
            `Chrome Flight result: ${await page.locator("body").textContent()}; errors: ${errors.join("; ")}`,
            { cause },
          );
        });
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop(true);
  }
}, 25_000);

test("dispatches shared object captures through the pinned Parcel decoder", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const shared = { nested: ["value", 1] };
  const encoded = await encodeReply([shared, shared]);
  expect(typeof encoded).toBe("string");
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(first, second) {
      return first === second && first.nested[0] === "value" ? "identity preserved" : "identity lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 2);
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
      body: ${JSON.stringify(encoded)}
    }));
    console.log(JSON.stringify({ status: response.status, body: await response.text() }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string };
  expect(result.status).toBe(200);
  expect(result.body).toContain("identity preserved");
});

test("dispatches the maximum capture count alongside bounded ordinary arguments", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(...values) { return values.length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 32);
    bindFlightFileFunction(action, ...Array(32).fill(1));
    const results = [];
    for (const count of [1, 32, 33]) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body: JSON.stringify([...Array(32).fill(1), ...Array(count).fill("argument")])
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify(results));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const results = JSON.parse(output) as { status: number; body: string }[];
  expect(results.map((result) => result.status)).toEqual([200, 200, 400]);
  expect(results[0]!.body).toContain("33");
  expect(results[1]!.body).toContain("64");
});

test("round-trips Parcel numeric capture markers and ordinary negative zero without losing values", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const encoded = await encodeReply([
    { negativeZero: -0, nan: NaN, infinity: Infinity, negativeInfinity: -Infinity, bigint: 123n },
    -0,
    "$-0",
  ]);
  expect(typeof encoded).toBe("string");
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(value, negativeZero, text) {
      return Object.is(value.negativeZero, -0) && Number.isNaN(value.nan) &&
        value.infinity === Infinity && value.negativeInfinity === -Infinity && value.bigint === 123n &&
        Object.is(negativeZero, -0) && text === "$-0" ? "exact" : "lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    bindFlightFileFunction(action, { negativeZero: -0, nan: NaN, infinity: Infinity, negativeInfinity: -Infinity, bigint: 123n });
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
      body: ${JSON.stringify(encoded)}
    }));
    console.log(JSON.stringify({ status: response.status, body: await response.text() }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string };
  expect(result.status).toBe(200);
  expect(result.body).toContain("exact");
});

test("real Flight runtime rejects cyclic captures and oversized encoded arguments", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const atLimit = await encodeReply(["x".repeat(16_380)]);
  const overLimit = await encodeReply(["x".repeat(16_381)]);
  expect(typeof atLimit).toBe("string");
  expect(typeof overLimit).toBe("string");
  expect(new TextEncoder().encode(atLimit as string).length).toBe(16_384);
  expect(new TextEncoder().encode(overLimit as string).length).toBe(16_385);
  expect(atLimit).toBe(JSON.stringify(["x".repeat(16_380)]));
  expect(overLimit).toBe(JSON.stringify(["x".repeat(16_381)]));
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    let calls = 0;
    async function action(value) { calls++; return value.length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const cycle = {}; cycle.self = cycle;
    let cyclicRejected = false;
    try { bindFlightFileFunction(action, cycle); } catch { cyclicRejected = true; }
    const statuses = [];
    for (const length of [16_380, 16_381]) {
      const body = JSON.stringify(["x".repeat(length)]);
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body
      }));
      statuses.push(response.status);
      await response.body?.cancel();
    }
    console.log(JSON.stringify({ cyclicRejected, statuses, calls }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(JSON.parse(output)).toEqual({ cyclicRejected: true, statuses: [200, 413], calls: 1 });
});

test("bounds encoded captures before binding and leaves room for call arguments", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(capture, argument) { return capture.length + argument.length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const accepted = "x".repeat(16_380);
    const rejected = "x".repeat(16_381);
    bindFlightFileFunction(action, accepted);
    let oversizedRejected = false;
    try { bindFlightFileFunction(action, rejected); } catch { oversizedRejected = true; }
    const results = [];
    for (const length of [16_380, 16_381]) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body: JSON.stringify([accepted, "y".repeat(length)])
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ oversizedRejected, results }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    oversizedRejected: boolean;
    results: { status: number; body: string }[];
  };
  expect(result.oversizedRejected).toBe(true);
  expect(result.results.map((entry) => entry.status)).toEqual([200, 413]);
  expect(result.results[0]!.body).toContain("32760");
});

test("matches Parcel byte boundaries for escaped, multibyte, and shared captures", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    registerFlightFileFunction(
      name: string,
      fn: () => Promise<void>,
      captures: number,
    ): () => Promise<void>;
    bindFlightFileFunction(fn: () => Promise<void>, ...captures: unknown[]): unknown;
  };
  const action = runtime.registerFlightFileFunction("0123456789abcdef01234567", async () => {}, 1);
  const size = async (value: unknown) => {
    const encoded = await encodeReply([value]);
    if (typeof encoded !== "string") throw new Error("Expected Parcel text encoding");
    return new TextEncoder().encode(encoded).byteLength;
  };
  const shared = { value: "" };
  for (const value of [
    "é".repeat(8190),
    '"'.repeat(8190),
    "$" + "x".repeat(16_378),
    [shared, shared],
  ]) {
    if (Array.isArray(value)) {
      shared.value = "x".repeat(16_384 - (await size(value)));
    }
    expect(await size(value)).toBe(16_384);
    expect(() => runtime.bindFlightFileFunction(action, value)).not.toThrow();
    const oversized = Array.isArray(value) ? ((shared.value += "x"), value) : value + "x";
    expect(await size(oversized)).toBeGreaterThan(16_384);
    expect(() => runtime.bindFlightFileFunction(action, oversized)).toThrow(
      "compatible plain-data",
    );
  }
});

test("round-trips an ordinary $forge capture through a rendered action reference", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const setup = `${generated}
    async function action(value) {
      return value.$forge === "ordinary" && value.other === 1 && value.nested === value.again &&
        value.nested.$forge[0] === "Date" && value.nested.$forge[1] === "2024-01-02T03:04:05.000Z" &&
        !(value.nested instanceof Date) ? "preserved" : "lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);`;
  const render = spawnFlightScript(`${setup}
    const nested = { $forge: ["Date", "2024-01-02T03:04:05.000Z"] };
    const bound = bindFlightFileFunction(action, { $forge: "ordinary", other: 1, nested, again: nested });
    const stream = renderToReadableStream(bound, { onError: () => {} });
    console.log(JSON.stringify(Buffer.from(await new Response(stream).arrayBuffer()).toString("base64")));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(render.stdout).text(),
    new Response(render.stderr).text(),
    render.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const require = createRequire(join(root, "package.json"));
  const codec = require("react-server-dom-parcel/client.browser") as {
    setServerCallback(callback: (id: string, args: unknown[]) => Promise<unknown>): void;
    createFromReadableStream(stream: ReadableStream<Uint8Array>): Promise<() => Promise<unknown>>;
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  let encoded: BodyInit | null | undefined;
  const browser = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("browser", "virtual:tanstack-rsc-browser-decode");
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    browser.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    { ...codec, createFromFetch: async () => null },
    {},
    async (_url: string, init: RequestInit) => {
      encoded = init.body;
      return new Response("result", { headers: { "content-type": "text/x-component" } });
    },
    { pathname: "/" },
  );
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const reference = await codec.createFromReadableStream(
      new Response(Uint8Array.from(Buffer.from(JSON.parse(output) as string, "base64"))).body!,
    );
    await reference();
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
  expect(typeof encoded).toBe("string");
  const dispatch = spawnFlightScript(`${setup}
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" }, body: ${JSON.stringify(encoded)}
    }));
    console.log(JSON.stringify({ status: response.status, body: await response.text() }));`);
  const [dispatchOutput, dispatchError, dispatchExit] = await Promise.all([
    new Response(dispatch.stdout).text(),
    new Response(dispatch.stderr).text(),
    dispatch.exited,
  ]);
  expect({ exitCode: dispatchExit, error: dispatchError }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(dispatchOutput) as { status: number; body: string };
  expect(result.status).toBe(200);
  expect(result.body).toContain("preserved");
});

test("round-trips Date captures at the logical depth limit", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [], actionEndpoint: "/action" });
  const generated = modules.source("rsc", "forge-start:flight-functions");
  const setup = `${generated}
    async function action(value) {
      let depth = 0;
      while (value && !(value instanceof Date)) { value = value.next; depth++; }
      return value instanceof Date && value.toISOString() === "2024-01-02T03:04:05.000Z" ? depth : -1;
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);`;
  const render = spawnFlightScript(`${setup}
    const references = [], rejected = [];
    for (const depth of [62, 63, 64, 65]) {
      let value = new Date("2024-01-02T03:04:05.000Z");
      for (let index = 0; index < depth; index++) value = { next: value };
      try { references.push(bindFlightFileFunction(action, value)); } catch { rejected.push(depth); }
    }
    const stream = renderToReadableStream(references, { onError: () => {} });
    console.log(JSON.stringify({ rejected, flight: Buffer.from(await new Response(stream).arrayBuffer()).toString("base64") }));`);
  const [output, error, exitCode] = await Promise.all([
    new Response(render.stdout).text(),
    new Response(render.stderr).text(),
    render.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const rendered = JSON.parse(output) as { rejected: number[]; flight: string };
  expect(rendered.rejected).toEqual([65]);
  const require = createRequire(join(root, "package.json"));
  const codec = require("react-server-dom-parcel/client.browser") as {
    setServerCallback(callback: (id: string, args: unknown[]) => Promise<unknown>): void;
    createFromReadableStream(
      stream: ReadableStream<Uint8Array>,
    ): Promise<Array<() => Promise<unknown>>>;
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const bodies: string[] = [];
  const browser = modules.source("browser", "virtual:tanstack-rsc-browser-decode");
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    browser.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    { ...codec, createFromFetch: async () => null },
    {},
    async (_url: string, init: RequestInit) => {
      if (typeof init.body !== "string") throw new Error("Expected Parcel text");
      bodies.push(init.body);
      return new Response("result", { headers: { "content-type": "text/x-component" } });
    },
    { pathname: "/" },
  );
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const references = await codec.createFromReadableStream(
      new Response(Uint8Array.from(Buffer.from(rendered.flight, "base64"))).body!,
    );
    for (const reference of references) await reference();
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
  const dispatchScript = `${setup}
    const results = [];
    for (const body of ${JSON.stringify(bodies)}) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" }, body
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    let tooDeep = { $forge: ["Date", "2024-01-02T03:04:05.000Z"] };
    for (let index = 0; index < 65; index++) tooDeep = { next: tooDeep };
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" }, body: JSON.stringify([tooDeep])
    }));
    results.push({ status: response.status, body: await response.text() });
    for (const shallowFirst of [true, false]) {
      const shared = { next: { next: "leaf" } };
      let deep = shallowFirst ? "$0:0:shallow" : shared;
      for (let index = 0; index < 62; index++) deep = { next: deep };
      const capture = shallowFirst ? { shallow: shared, deep } : { deep, shallow: "$0:0:deep" + ":next".repeat(62) };
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" }, body: JSON.stringify([capture])
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify(results));`;
  const dispatch = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-"], {
    cwd: root,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  dispatch.stdin.write(dispatchScript);
  dispatch.stdin.end();
  const [dispatchOutput, dispatchError, dispatchExit] = await Promise.all([
    new Response(dispatch.stdout).text(),
    new Response(dispatch.stderr).text(),
    dispatch.exited,
  ]);
  expect({ exitCode: dispatchExit, error: dispatchError }).toEqual({ exitCode: 0, error: "" });
  const results = JSON.parse(dispatchOutput) as { status: number; body: string }[];
  expect(results.map((result) => result.status)).toEqual([200, 200, 200, 400, 400, 400]);
  for (const [index, depth] of [62, 63, 64].entries())
    expect(results[index]!.body).toContain(String(depth));
});

test("renders and calls a captured reference through the pinned Parcel codecs", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(first, second) { return first === second; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 2);
    const shared = { nested: ["value", 1], negativeZero: -0, nan: NaN, infinity: Infinity, negativeInfinity: -Infinity, bigint: 123n,
      date: new Date("2024-01-02T03:04:05.000Z"), map: new Map([["key", 1]]), set: new Set(["value"]), bytes: new Uint16Array([1, 65535]) };
    const bound = bindFlightFileFunction(action, shared, shared);
    const stream = renderToReadableStream(bound, { onError: () => {} });
    console.log(JSON.stringify(Buffer.from(await new Response(stream).arrayBuffer()).toString("base64")));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const require = createRequire(join(root, "package.json"));
  const codec = require("react-server-dom-parcel/client.browser") as {
    setServerCallback(callback: (id: string, args: unknown[]) => unknown): void;
    createFromReadableStream(
      stream: ReadableStream<Uint8Array>,
    ): Promise<(...args: unknown[]) => Promise<unknown>>;
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  let received: unknown[] = [];
  codec.setServerCallback((_id, args) => {
    received = args;
    return Promise.resolve("called");
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const reference = await codec.createFromReadableStream(
      new Response(Uint8Array.from(Buffer.from(JSON.parse(output) as string, "base64"))).body!,
    );
    expect(await reference()).toBe("called");
    expect(received[0]).toBe(received[1]);
    expect(received[0]).toEqual({
      nested: ["value", 1],
      negativeZero: -0,
      nan: NaN,
      infinity: Infinity,
      negativeInfinity: -Infinity,
      bigint: 123n,
      date: { $forge: ["Date", "2024-01-02T03:04:05.000Z"] },
      map: { $forge: ["Map", [["key", 1]]] },
      set: { $forge: ["Set", ["value"]] },
      bytes: {
        $forge: ["Uint16Array", Array.from(new Uint8Array(new Uint16Array([1, 65535]).buffer))],
      },
    });
    expect(Object.is((received[0] as { negativeZero: number }).negativeZero, -0)).toBe(true);
    expect(typeof (await codec.encodeReply(received))).toBe("string");
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("generated browser callback posts Parcel text for shared captures", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("browser", "virtual:tanstack-rsc-browser-decode");
  let callback: ((id: string, args: unknown[]) => Promise<unknown>) | undefined;
  let posted: RequestInit | undefined;
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    {
      encodeReply,
      setServerCallback(value: typeof callback) {
        callback = value;
      },
      createFromFetch() {
        return Promise.resolve("decoded");
      },
    },
    {},
    async (_url: string, init: RequestInit) => {
      posted = init;
      return new Response("result", { headers: { "content-type": "text/x-component" } });
    },
    { pathname: "/" },
  );
  const shared = { nested: [1, "$value"] };
  expect(await callback!("forge:file#action", [shared, shared])).toBe("decoded");
  expect(posted?.body).toBe(await encodeReply([shared, shared]));
  expect(posted?.headers).toEqual({
    "content-type": "text/plain",
    "x-forge-flight-action": "forge:file#action",
  });
  expect(await callback!("forge:file#action", [new Map([["key", "value"]])])).toBe("decoded");
  expect(typeof posted?.body).toBe("string");
});

test("rejects conflicting provider owners while preserving the SSR Parcel loader", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const createProvider = new Function(
    "registerServerReference",
    "registerServerActions",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightServerFunction, registerFlightFileFunction, sealFlightServerFunctions, dispatchFlightServerFunction, dispatchRegisteredNativeForm };",
  ) as (
    register: (action: unknown) => unknown,
    manifest: (value: object) => void,
  ) => {
    registerFlightServerFunction(name: string, action: () => Promise<string>): void;
    registerFlightFileFunction(name: string, action: () => Promise<string>): void;
    sealFlightServerFunctions(): void;
    dispatchFlightServerFunction(request: Request): Promise<Response>;
    dispatchRegisteredNativeForm(
      request: Request,
    ): Promise<{ handled: boolean; response?: Response }>;
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  const loader = Object.assign((id: string) => ({ id }), {
    meta: { devServer: "existing" },
    load: async () => {},
    extendImportMap: () => {},
  });
  Object.defineProperty(globalThis, "parcelRequire", {
    value: loader,
    configurable: true,
    writable: true,
  });
  try {
    const manifests: object[] = [];
    const registerManifest = (manifest: object) => {
      manifests.push(manifest);
    };
    const first = createProvider((action) => action, registerManifest);
    first.registerFlightServerFunction("submit", async () => "first");
    first.sealFlightServerFunctions();
    const second = createProvider((action) => action, registerManifest);
    let secondCalls = 0;
    second.registerFlightServerFunction("submit", async () => {
      secondCalls++;
      return "second";
    });
    expect(() => second.sealFlightServerFunctions()).toThrow();
    const require = Reflect.get(globalThis, "parcelRequire") as typeof loader;
    expect(require("ssr:component")).toEqual({ id: "ssr:component" });
    expect(require("forge:action-other")).toEqual({ id: "forge:action-other" });
    expect(await Reflect.get(require("forge:action"), "submit")()).toBe("first");
    expect(require.meta).toBe(loader.meta);
    const action = await second.dispatchFlightServerFunction(
      new Request("https://example.test/action", {
        method: "POST",
        headers: {
          origin: "https://example.test",
          "content-type": "text/plain",
          "x-forge-flight-action": "forge:action#submit",
        },
        body: "[]",
      }),
    );
    expect(action.status).toBe(404);
    const fields = new FormData();
    fields.set("$ACTION_REF_1", "");
    fields.set("$ACTION_1:0", JSON.stringify({ id: "forge:action#submit", bound: "$@1" }));
    fields.set("$ACTION_1:1", "[2]");
    fields.set("$ACTION_KEY", "p/form");
    const form = await second.dispatchRegisteredNativeForm(
      new Request("https://example.test/form", {
        method: "POST",
        headers: { origin: "https://example.test" },
        body: fields,
      }),
    );
    expect(form.handled).toBe(true);
    expect(form.response?.status).toBe(400);
    expect(secondCalls).toBe(0);
    const third = createProvider((action) => action, registerManifest);
    third.registerFlightFileFunction("0123456789abcdef01234567", async () => "third");
    third.sealFlightServerFunctions();
    expect(Reflect.get(globalThis, "parcelRequire")).toBe(require);
    expect(await Reflect.get(require("forge:file"), "0123456789abcdef01234567")()).toBe("third");
    expect(manifests).toHaveLength(2);
    expect(manifests[0]).toBe(manifests[1]);
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("shares Parcel ownership with the generated SSR decoder in either initialization order", async () => {
  const modules = createTanStackFlightModules({ root, boundaries: [boundary] });
  const providerSource = modules.source("rsc", "forge-start:flight-functions");
  const ssrSource = modules.source("ssr", "virtual:tanstack-rsc-ssr-decode");
  const createProvider = new Function(
    "registerServerReference",
    "registerServerActions",
    providerSource.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightServerFunction, sealFlightServerFunctions };",
  ) as (
    register: (action: unknown) => unknown,
    manifest: () => void,
  ) => {
    registerFlightServerFunction(name: string, action: () => Promise<string>): void;
    sealFlightServerFunctions(): void;
  };
  const createDecoder = new Function(
    "codec",
    "AsyncLocalStorage",
    ssrSource
      .replace(/^import .*?;\n/gm, "")
      .replaceAll("import.meta.url", JSON.stringify("file:///test/server.mjs"))
      .replace("import(url)", 'Promise.resolve({ named: "loaded" })')
      .replaceAll("export ", ""),
  );
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  try {
    for (const providerFirst of [true, false]) {
      const loaded: string[] = [];
      const loader = Object.assign((id: string) => ({ id }), {
        meta: {},
        load: async (id: string) => {
          loaded.push(id);
        },
        extendImportMap: () => {},
      });
      Object.defineProperty(globalThis, "parcelRequire", {
        value: loader,
        configurable: true,
        writable: true,
      });
      const provider = createProvider(
        (action) => action,
        () => {},
      );
      provider.registerFlightServerFunction("submit", async () => "owner");
      if (providerFirst) provider.sealFlightServerFunctions();
      createDecoder({}, AsyncLocalStorage);
      if (!providerFirst) provider.sealFlightServerFunctions();
      const require = Reflect.get(globalThis, "parcelRequire") as typeof loader;
      expect(() => require("forge:counter")).toThrow("Flight reference not loaded");
      await require.load("forge:counter");
      expect(Reflect.get(require("forge:counter"), "named")).toBe("loaded");
      await require.load("ssr:ordinary");
      expect(loaded).toEqual(["ssr:ordinary"]);
      expect(require("forge:counter-other")).toEqual({ id: "forge:counter-other" });
      expect(Reflect.get(require("forge:action"), "submit")).toBeFunction();
      expect(require("ssr:ordinary")).toEqual({ id: "ssr:ordinary" });
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test.each([
  [undefined, "/form", false],
  ["a".repeat(32), "/form", false],
  [undefined, undefined, false],
  [undefined, "/form?view=all#section", false],
  [undefined, "/form?view=all#section", true],
])(
  "automatically dispatches official React forms from a sealed registry (generation: %s, permalink: %s, negative zero: %s)",
  async (generation, permalink, negativeZero) => {
    const actionNamespace = generation ? `forge:action:${generation}` : "forge:action";
    const generated = createTanStackFlightModules({ root, boundaries: [], generation }).source(
      "rsc",
      "forge-start:flight-functions",
    );
    const render = `
    import React, { useActionState } from "react";
    import { renderToReadableStream } from "react-dom/server";
    import { createServerReference } from "react-server-dom-parcel/client.node";
    globalThis.parcelRequire = Object.assign(() => ({}), { meta: {} });
    const action = createServerReference(${JSON.stringify(actionNamespace)}, "second");
    function Form() {
      const [state, submit] = useActionState(action, ${negativeZero ? "-0" : "0"}${permalink === undefined ? "" : `, ${JSON.stringify(permalink)}`});
      return React.createElement("form", { action: submit },
        React.createElement("input", { name: "amount", value: "3", readOnly: true }),
        React.createElement("output", null, state));
    }
    const stream = await renderToReadableStream(React.createElement(Form));
    console.log(JSON.stringify(await new Response(stream).text()));`;
    const renderer = Bun.spawn(["bun", "--no-env-file", "-e", render], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [html, renderError, renderExit] = await Promise.all([
      new Response(renderer.stdout).text(),
      new Response(renderer.stderr).text(),
      renderer.exited,
    ]);
    expect({ renderExit, renderError }).toEqual({ renderExit: 0, renderError: "" });
    const browser = await chromium.launch({
      ...(globalThis.process.platform === "linux"
        ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] }
        : { channel: "chrome" }),
      timeout: 10_000,
    });
    let fields: string;
    try {
      const page = await browser.newPage();
      await page.setContent(JSON.parse(html) as string);
      fields = JSON.stringify(
        await page
          .locator("form")
          .evaluate((form) => Array.from(new FormData(form as HTMLFormElement).entries())),
      );
    } finally {
      await browser.close();
    }
    const formKey = (JSON.parse(fields) as [string, string][]).find(
      ([name]) => name === "$ACTION_KEY",
    )?.[1];
    expect(formKey).toMatch(permalink === undefined ? /^k\d{19}$/ : /^p/);
    const script = `${generated}
    registerFlightServerFunction("first", async () => "wrong action");
    registerFlightServerFunction("second", async (previous, fields) => Object.is(previous, -0) ? "negative-zero" : previous + Number(fields.get("amount")));
    sealFlightServerFunctions();
    const ordinary = new FormData();
    ordinary.set("message", "ordinary");
    ordinary.set("$ACTION_KEY", "ordinary key");
    ordinary.set("upload", new File(["contents"], "ordinary.txt"));
    const request = new Request("https://example.test/form", { method: "POST", headers: { origin: "https://example.test" }, body: ordinary });
    const passthrough = await dispatchRegisteredNativeForm(request);
    const remaining = await request.formData();
    const keyOnly = new FormData();
    keyOnly.set("$ACTION_KEY", "alone");
    const keyRequest = new Request("https://example.test/form", { method: "POST", body: keyOnly });
    const keyResult = await dispatchRegisteredNativeForm(keyRequest);
    const remainingKey = (await keyRequest.formData()).get("$ACTION_KEY");
    const fields = new FormData();
    for (const [name, value] of ${fields.trim()}) if (name === "$ACTION_KEY") fields.append(name, value);
    for (const [name, value] of ${fields.trim()}) if (name !== "$ACTION_KEY") fields.append(name, value);
    const extra = new FormData();
    for (const [name, value] of fields) extra.append(name, value);
    extra.set("$ACTION_extra", "invalid");
    const extraResult = await dispatchRegisteredNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: extra
    }));
    const stale = new FormData();
    for (const [name, value] of fields) stale.append(name, name.endsWith(":0") ? value.replace(${JSON.stringify(actionNamespace)}, "forge:action:stale") : value);
    const staleResult = await dispatchRegisteredNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: stale
    }));
    const result = await dispatchRegisteredNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: fields
    }));
    console.log(JSON.stringify({ passthrough, remaining: remaining.get("message"), key: remaining.get("$ACTION_KEY"), file: await remaining.get("upload").text(), keyResult, remainingKey, extra: extraResult.response?.status, stale: staleResult.response?.status, result }));`;
    const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-"], {
      cwd: root,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    process.stdin.write(script);
    process.stdin.end();
    const [output, error, exitCode] = await Promise.all([
      new Response(process.stdout).text(),
      new Response(process.stderr).text(),
      process.exited,
    ]);
    expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
    expect(JSON.parse(output)).toEqual({
      passthrough: { handled: false },
      remaining: "ordinary",
      key: "ordinary key",
      file: "contents",
      keyResult: { handled: false },
      remainingKey: "alone",
      extra: 400,
      stale: 404,
      result: {
        handled: true,
        formState: [negativeZero ? "negative-zero" : 3, formKey, `${actionNamespace}#second`, 0],
      },
    });
  },
);

test("captured references remain unavailable to native form dispatch", async () => {
  const id = "forge:file#0123456789abcdef01234567";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const script = `${generated}
    const calls = [];
    async function action(capture, fields) { calls.push([capture, fields.get("message")]); }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    sealFlightServerFunctions();
    const response = await dispatchNativeForm(new Request("https://example.test/form", { method: "POST" }));
    const body = new FormData();
    body.set("$ACTION_REF_forge", "");
    body.set("$ACTION_forge:0", JSON.stringify({ id: ${JSON.stringify(id)}, bound: "$@1" }));
    body.set("$ACTION_forge:1", "[0]");
    body.set("$ACTION_KEY", "p/form");
    const nativeBody = new FormData();
    for (const [name, value] of body) nativeBody.append(name, value);
    const nativeMetadata = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: nativeBody,
    }));
    const registeredBody = new FormData();
    for (const [name, value] of body) registeredBody.append(name, value);
    const registeredResult = await dispatchRegisteredNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: registeredBody,
    }));
    const explicit = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": ${JSON.stringify(id)} }, body,
    }));
    const marked = new FormData();
    marked.set("0", '[0,"$K1"]');
    marked.set("$ACTION_FORGE_PROJECTION", "1");
    const crossOrigin = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://evil.test", "x-forge-flight-action": ${JSON.stringify(id)} }, body: marked,
    }));
    const enhanced = new FormData();
    enhanced.set("0", '[0,"$K1"]');
    enhanced.set("$ACTION_FORGE_PROJECTION", "1");
    enhanced.set("_1_message", "enhanced");
    const enhancedResult = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test", "x-forge-flight-action": ${JSON.stringify(id)} }, body: enhanced,
    }));
    console.log(JSON.stringify({ native: response.status, nativeMetadata: nativeMetadata.status, registered: registeredResult.response.status, explicit: explicit.status, crossOrigin: crossOrigin.status, enhanced: enhancedResult.status, calls }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    native: 404,
    nativeMetadata: 404,
    registered: 404,
    explicit: 400,
    crossOrigin: 403,
    enhanced: 200,
    calls: [[0, "enhanced"]],
  });
});

test("dispatches ordinary actions and native forms from the same registry", async () => {
  const id = "forge:action#submit";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const script = `${generated}
    registerFlightServerFunction("plain", async (value) => "action:" + value);
    registerFlightServerFunction("submit", async (previous, fields) => previous + Number(fields.get("amount")));
    const action = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:action#plain" },
      body: JSON.stringify(["ok"])
    }));
    const fields = new FormData();
    fields.set("amount", "3");
    fields.set("$ACTION_REF_forge", "");
    fields.set("$ACTION_forge:0", JSON.stringify({ id: ${JSON.stringify(id)}, bound: "$@1" }));
    fields.set("$ACTION_forge:1", JSON.stringify([2]));
    fields.set("$ACTION_KEY", "p/form");
    const form = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: fields
    }));
    console.log(JSON.stringify({ status: action.status, body: await action.text(), form }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string; form: unknown };
  expect(result.status).toBe(200);
  expect(result.body).toContain("action:ok");
  expect(result.form).toEqual([5, "p/form", id, 0]);
});

test("rejects malformed or unauthorized native form graphs before action invocation", async () => {
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", "forge:action#submit"]]),
  }).source("rsc", "forge-start:flight-functions");
  const script = `${generated}
    let calls = 0;
    registerFlightServerFunction("submit", async () => { calls++; return "called"; });
    sealFlightServerFunctions();
    const graph = await encodeFlightFormState(new Uint8Array([1, 2]));
    const results = {};
    for (const kind of ["registered", "configured"]) {
      const statuses = [];
      for (const variant of ["json", "shape", "unreachable", "cycle", "tag", "typed", "base64", "oversize", "binary", "duplicate", "extra", "origin", "id", "key"]) {
        const fields = new FormData();
        fields.set("$ACTION_REF_forge", "");
        fields.set("$ACTION_KEY", variant === "key" ? "invalid" : "p/form");
        fields.set("$ACTION_forge:0", JSON.stringify({ id: variant === "id" ? "forge:action#missing" : "forge:action#submit", bound: "$@1" }));
        const values = { json: "{", shape: "[]", unreachable: '[[0],[[0,[]]]]', cycle: '[[5,0],[[0,[[5,0]]]]]', tag: '[[5,0],[[1,[["$forge",[2,"bad"]]]]]]',
          typed: encodeProjectedFlightFormState({ $forge: ["Uint16Array", [1]] }),
          base64: encodeProjectedFlightFormState({ $forge: ["Blob", ["!", "text/plain"]] }),
          oversize: await encodeFlightFormState("x".repeat(33_000)) };
        fields.set("$ACTION_forge:forge-state-v1", variant === "binary" ? new File(["x"], "state") : values[variant] ?? graph);
        if (variant === "duplicate") fields.append("$ACTION_forge:forge-state-v1", graph);
        if (variant === "extra") fields.set("$ACTION_forge:1", "[0]");
        const request = new Request("https://example.test/form", { method: "POST", headers: { origin: variant === "origin" ? "https://other.test" : "https://example.test" }, body: fields });
        const result = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
        statuses.push((result.response ?? result).status ?? 200);
      }
      results[kind] = statuses;
    }
    console.log(JSON.stringify({ results, calls }));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(JSON.parse(output)).toEqual({
    results: {
      registered: [400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 403, 404, 400],
      configured: [400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 403, 400, 400],
    },
    calls: 0,
  });
});

test("validates native form state and opaque keys before invoking either dispatcher", async () => {
  const id = "forge:action#submit";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const script = `${generated}
    let calls = 0;
    const preBoundCalls = [];
    registerFlightServerFunction("submit", async (...args) => {
      calls++;
      if (args.length === 3) {
        preBoundCalls.push([args[0], args[1], [...args[2].entries()]]);
        return "pre-bound-result";
      }
      const previous = args[0];
      if (Object.is(previous, -0)) return "negative-zero";
      if (previous && Object.is(previous.nested, -0)) return "nested-negative-zero";
      if (typeof previous === "bigint" || (typeof previous === "number" && !Number.isFinite(previous))) return String(previous);
      return JSON.stringify(previous);
    });
    sealFlightServerFunctions();
    async function submit(kind, bound, key = "p/other?query=1#fragment", origin = "https://example.test", actionId = ${JSON.stringify(id)}, returnState = false) {
      const fields = new FormData();
      fields.set("amount", "3");
      fields.set("$ACTION_REF_forge", "");
      fields.set("$ACTION_forge:0", JSON.stringify({ id: actionId, bound: "$@1" }));
      fields.set("$ACTION_forge:1", bound);
      fields.set("$ACTION_KEY", key);
      const request = new Request("https://example.test/form", { method: "POST", headers: { origin }, body: fields });
      const result = kind === "registered" ? await dispatchRegisteredNativeForm(request) : await dispatchNativeForm(request);
      const state = kind === "registered" ? result.formState : result;
      return state instanceof Response ? state.status : result.response ? result.response.status : returnState ? state : state?.[0];
    }
    const results = {};
    for (const kind of ["registered", "configured"]) {
      const valid = [];
      for (const bound of ['[0]', '[-0]', '[{"nested":-0}]', '["$-0"]', '["$$-0"]', '[true]', '[null]', '["$Infinity"]', '["$-Infinity"]', '["$NaN"]', '["$n42"]', '["$n0"]', '["$n-42"]', '["$D2024-02-29T00:00:00.000Z"]', '[{}]', '[[]]']) valid.push(await submit(kind, bound));
      const preBound = await submit(kind, '[1,2]', undefined, undefined, undefined, true);
      const invalid = [];
      for (const bound of ['[1e400]', '["$@1"]', '[]', '[1,"$@1"]', '["$D2024-02-31T00:00:00.000Z"]', '["$n-0"]', '[{"nested":"$D2024-02-31T00:00:00.000Z"}]', '[{"nested":"$n-0"}]']) invalid.push(await submit(kind, bound));
      const keys = [];
      for (const key of ["", "ordinary", "k" + "1".repeat(33), "p" + "x".repeat(2048)]) keys.push(await submit(kind, '[0]', key));
      results[kind] = { valid, preBound, invalid, keys, crossOrigin: await submit(kind, '[0]', 'k1234567890123456789', 'https://other.test'), unknown: await submit(kind, '[0]', 'k1234567890123456789', 'https://example.test', 'forge:action#missing') };
    }
    console.log(JSON.stringify({ results, calls, preBoundCalls }));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-"], {
    cwd: root,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  process.stdin.write(script);
  process.stdin.end();
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const expected = {
    valid: [
      "0",
      "negative-zero",
      "nested-negative-zero",
      "negative-zero",
      '"$-0"',
      "true",
      "null",
      "Infinity",
      "-Infinity",
      "NaN",
      "42",
      "0",
      "-42",
      '"2024-02-29T00:00:00.000Z"',
      "{}",
      "[]",
    ],
    preBound: ["pre-bound-result", "p/other?query=1#fragment", id, 1],
    invalid: Array(8).fill(400),
    keys: Array(4).fill(400),
    crossOrigin: 403,
  };
  expect(JSON.parse(output)).toEqual({
    results: {
      registered: { ...expected, unknown: 404 },
      configured: { ...expected, unknown: 400 },
    },
    calls: 34,
    preBoundCalls: [
      [1, 2, [["amount", "3"]]],
      [1, 2, [["amount", "3"]]],
    ],
  });
});

test("aborts stalled action and form body reads even when cancellation stalls", async () => {
  const id = "forge:action#submit";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  let expire: (() => void) | undefined;
  let timerCleared = false;
  const runtime = new Function(
    "registerServerReference",
    "setTimeout",
    "clearTimeout",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightServerFunction, dispatchFlightServerFunction, dispatchNativeForm };",
  )(
    (fn: unknown) => fn,
    (callback: () => void, delay: number) => {
      expect(delay).toBe(10_000);
      expire = callback;
      return 42;
    },
    (timer: number) => {
      expect(timer).toBe(42);
      timerCleared = true;
    },
  ) as {
    registerFlightServerFunction(name: string, fn: () => Promise<void>): void;
    dispatchFlightServerFunction(request: Request): Promise<Response>;
    dispatchNativeForm(request: Request): Promise<Response>;
  };
  let calls = 0;
  runtime.registerFlightServerFunction("submit", async () => {
    calls++;
  });
  for (const kind of ["action", "form"]) {
    for (const reason of ["request", "timeout"]) {
      timerCleared = false;
      const controller = new AbortController();
      let canceled = false;
      let released = false;
      let finishRead: ((result: ReadableStreamReadResult<Uint8Array>) => void) | undefined;
      const request = {
        method: "POST",
        url: "https://example.test/form",
        signal: controller.signal,
        headers: new Headers({
          origin: "https://example.test",
          "content-type": kind === "form" ? "multipart/form-data; boundary=example" : "text/plain",
          "x-forge-flight-action": id,
        }),
        body: {
          getReader: () => ({
            read: () =>
              new Promise((resolve) => {
                finishRead = resolve;
              }),
            cancel: () => {
              canceled = true;
              return new Promise(() => {});
            },
            releaseLock: () => {
              released = true;
            },
          }),
        },
      } as unknown as Request;
      const response =
        kind === "form"
          ? runtime.dispatchNativeForm(request)
          : runtime.dispatchFlightServerFunction(request);
      if (reason === "request") controller.abort();
      else expire?.();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const status = await Promise.race([
        response.then((value) => value.status),
        new Promise<string>((resolve) => {
          timer = setTimeout(() => resolve("stalled"), 100);
        }),
      ]);
      clearTimeout(timer);
      finishRead?.({ done: true, value: undefined });
      await response;
      expect({ kind, reason, status, canceled, released, timerCleared }).toEqual({
        kind,
        reason,
        status: 408,
        canceled: true,
        released: true,
        timerCleared: true,
      });
    }
  }
  expect(calls).toBe(0);
});

test("enforces capture depth for shared graphs in either traversal order", () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const {
    projectFlightValues,
    restoreFlightValues,
    registerFlightFileFunction,
    bindFlightFileFunction,
  } = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { projectFlightValues, restoreFlightValues, registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    projectFlightValues(values: unknown[], allowViews?: boolean): unknown[];
    restoreFlightValues(values: unknown[]): unknown[];
    registerFlightFileFunction(
      name: string,
      fn: () => Promise<void>,
      captures: number,
    ): () => Promise<void>;
    bindFlightFileFunction(fn: () => Promise<void>, ...captures: unknown[]): unknown;
  };
  const action = registerFlightFileFunction("0123456789abcdef01234567", async () => {}, 1);
  for (const [allowViews, limit] of [
    [false, 64],
    [true, 260],
  ] as const) {
    for (const shallowFirst of [true, false]) {
      for (const shared of [
        { next: { next: "leaf" } },
        new Map([[{ next: "leaf" }, new Set(["leaf"])]]),
      ]) {
        for (const depth of [limit - 3, limit - 2]) {
          let deep: unknown = shared;
          for (let index = 0; index < depth; index++) deep = { next: deep };
          const capture = shallowFirst ? { shallow: shared, deep } : { deep, shallow: shared };
          if (depth === limit - 2) {
            expect(() => projectFlightValues([capture], allowViews)).toThrow(
              "capture graph exceeds limits",
            );
            if (!allowViews)
              expect(() => bindFlightFileFunction(action, capture)).toThrow(
                "capture graph exceeds limits",
              );
          } else {
            const [restored] = restoreFlightValues(projectFlightValues([capture], allowViews)) as [
              typeof capture,
            ];
            let nested: unknown = restored.deep;
            for (let index = 0; index < depth; index++) nested = (nested as { next: unknown }).next;
            expect(nested).toBe(restored.shallow);
            if (!allowViews) expect(() => bindFlightFileFunction(action, capture)).not.toThrow();
          }
        }
      }
    }
  }
  const shared = { next: { next: "leaf" } };
  let deep: unknown = shared;
  for (let index = 0; index < 63; index++) deep = { next: deep };
  for (const captures of [
    [shared, deep],
    [deep, shared],
  ]) {
    expect(() => projectFlightValues(captures)).toThrow("capture graph exceeds limits");
  }
  let diamond: unknown = "leaf";
  for (let index = 0; index < 60; index++) diamond = { left: diamond, right: diamond };
  expect(() => projectFlightValues([diamond])).not.toThrow();
  expect(() => projectFlightValues([Array(16_383).fill(0)])).not.toThrow();
  expect(() => projectFlightValues([Array(16_384).fill(0)])).toThrow(
    "capture graph exceeds limits",
  );
  const cycle: { next?: unknown } = {};
  cycle.next = new Map([["cycle", new Set([cycle])]]);
  expect(() => projectFlightValues([cycle])).toThrow("cyclic captures");
});

test("round-trips every runtime-supported standard typed array", () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const { projectFlightValues, restoreFlightValues } = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { projectFlightValues, restoreFlightValues };",
  )((fn: unknown) => fn) as {
    projectFlightValues(values: unknown[]): unknown[];
    restoreFlightValues(values: unknown[]): unknown[];
  };
  for (const name of [
    "Int8Array",
    "Uint8Array",
    "Uint8ClampedArray",
    "Int16Array",
    "Uint16Array",
    "Int32Array",
    "Uint32Array",
    "Float16Array",
    "Float32Array",
    "Float64Array",
    "BigInt64Array",
    "BigUint64Array",
  ]) {
    const constructor = Object.getOwnPropertyDescriptor(globalThis, name)?.value as
      | (new (buffer: ArrayBuffer) => ArrayBufferView)
      | undefined;
    if (!constructor) continue;
    const buffer = Uint8Array.from([0, 1, 2, 3, 252, 253, 254, 255]).buffer;
    const value = new constructor(buffer);
    const [restored, alias] = restoreFlightValues(projectFlightValues([value, value])) as [
      ArrayBufferView,
      ArrayBufferView,
    ];
    expect(restored).toBeInstanceOf(constructor);
    expect(alias).toBe(restored);
    expect(
      Array.from(new Uint8Array(restored.buffer, restored.byteOffset, restored.byteLength)),
    ).toEqual(Array.from(new Uint8Array(buffer)));
    expect(() => projectFlightValues([new constructor(new ArrayBuffer(16_384))])).not.toThrow();
    expect(() => projectFlightValues([new constructor(new ArrayBuffer(16_392))])).toThrow(
      "typed capture exceeds limits",
    );
  }
  const withoutFloat16 = new Function(
    "registerServerReference",
    "Float16Array",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { projectFlightValues, restoreFlightValues };",
  )((fn: unknown) => fn, undefined) as {
    projectFlightValues: typeof projectFlightValues;
    restoreFlightValues: typeof restoreFlightValues;
  };
  expect(() => withoutFloat16.projectFlightValues([new Uint8Array([1])])).not.toThrow();
  expect(() => withoutFloat16.restoreFlightValues([{ $forge: ["Float16Array", [0, 0]] }])).toThrow(
    "Invalid Flight typed array",
  );
});

test("rejects captures that cannot round-trip through the bounded projection", () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    registerFlightFileFunction(
      name: string,
      fn: () => Promise<void>,
      captures: number,
    ): () => Promise<void>;
    bindFlightFileFunction(fn: () => Promise<void>, ...captures: unknown[]): unknown;
  };
  const action = runtime.registerFlightFileFunction("0123456789abcdef01234567", async () => {}, 1);
  expect(() => runtime.bindFlightFileFunction(action)).toThrow("compatible plain-data");
  expect(() => runtime.bindFlightFileFunction(action, 1, 2)).toThrow("compatible plain-data");
  expect(() => runtime.bindFlightFileFunction(async () => {}, 1)).toThrow("compatible plain-data");
  const sparse = Array(1);
  Object.defineProperty(sparse, "extra", { value: "lost", enumerable: true });
  const cycle: { self?: unknown } = {};
  cycle.self = cycle;
  const getter = Object.defineProperty({}, "value", { enumerable: true, get: () => 1 });
  const buffer = new ArrayBuffer(4);
  for (const value of [
    undefined,
    10n ** 300n,
    Symbol("value"),
    () => {},
    new Date(NaN),
    new WeakMap(),
    Object.create(null),
    { value: undefined },
    { "a:b": 1 },
    { constructor: 1 },
    { [Symbol("value")]: 1 },
    getter,
    cycle,
    sparse,
    new Uint8Array(buffer, 1, 2),
    [new Uint8Array(buffer), new Int8Array(buffer)],
  ]) {
    expect(() => runtime.bindFlightFileFunction(action, value)).toThrow("compatible plain-data");
  }
  expect(() => runtime.bindFlightFileFunction(action, cycle)).toThrow("cyclic captures");
  expect(() =>
    runtime.bindFlightFileFunction(action, [new Uint8Array(buffer), new Int8Array(buffer)]),
  ).toThrow("shared typed-array buffers");
});

test("rejects untrusted Parcel tokens and non-capture object arguments", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const models = [
    '[{"x":1},"$0:0"]',
    '[{"x":1},"$$@1"]',
    '[{"x":1},"$@1"]',
    '[{"x":"$0:0"},null]',
    '[{"x":1},"$0:0:constructor"]',
    '[{"__proto__":{"polluted":true}},null]',
    '[{"constructor":{}},null]',
    '[{"x":1},{"not":"a scalar argument"}]',
    '[{"$forge":["Date","not-a-date"]},null]',
    '[{"$forge":["Map",[[1]]]},null]',
    '[{"$forge":["Set",{}]},null]',
    '[{"$forge":["Uint16Array",[1]]},null]',
    '[{"$forge":["Uint8Array",[256]]},null]',
    '[{"$forge":["constructor",[]]},null]',
    '[{"$forge":["Date","2024-01-02T03:04:05.000Z"],"extra":1},null]',
  ];
  const script = `${generated}
    async function action() { return "ok"; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const statuses = [];
    for (const body of ${JSON.stringify(models)}) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body
      }));
      statuses.push(response.status);
      await response.body?.cancel();
    }
    console.log(JSON.stringify(statuses));`;
  const process = spawnFlightScript(script);
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(JSON.parse(output)).toEqual([
    400, 200, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400, 400,
  ]);
});

test.each([
  ["let offset = 1;", "", 'captures unsupported local binding "offset"'],
  ["", "const offset = 1;", 'captures unsupported local binding "offset"'],
  ["const offset = 1; const early = add;", "", "referenced before its declaration"],
])(
  "rejects inline captures that cannot bind at the declaration: %s %s",
  (before, after, reason) => {
    expect(() =>
      lower(`
    function Provider() {
      ${before}
      async function add() { 'use server'; return offset; }
      ${after}
      return add;
    }
  `),
    ).toThrow(reason);
  },
);

test.each([
  ["return value;", "value = offset", 'captures local binding "offset" in action parameters'],
  [
    "return value; const offset = 1;",
    "value = offset",
    'captures local binding "offset" in action parameters',
  ],
  ["offset++;", "", "cannot hoist UpdateExpression"],
  ["return arguments;", "", "cannot hoist arguments"],
  ["return eval('offset');", "", "cannot hoist eval"],
])("fails closed on unsafe inline action body: %s (%s)", (body, params, reason) => {
  expect(() =>
    lower(`
    function Provider(offset: number) {
      async function add(${params}) { 'use server'; ${body} }
      return add;
    }
  `),
  ).toThrow(reason);
});

test("registers only direct value exports of a file-level use server module", () => {
  const lowered = lower(`
    // Leading comment
    'use server'
    export type Input = string;
    async function helper() {}
    export async function first(input: Input) { return input; }
    export async function second() {}
  `);
  expect(lowered?.contents).toContain('__forgeRegisterFlightFile("first", first)');
  expect(lowered?.contents).toContain('__forgeRegisterFlightFile("second", second)');
  expect(lowered?.contents).not.toContain('__forgeRegisterFlightFile("helper", helper)');
  expect(lowered?.contents).not.toContain('__forgeRegisterFlightFile("Input", Input)');
  expect(() => lower('export async function nested() { "use server"; }')).toThrow(
    "file-level directive",
  );
  expect(lower('"use server"\n+ other; export async function valid() {}')).toBeUndefined();
  expect(lower('const text = "use server"; export async function valid() {}')).toBeUndefined();
});

test("plans runtime export names around unique defining async bindings", () => {
  const lowered = lower(`
    'use strict';
    /* module directive */ "use server";
    const bait = /export async function unrelated/;
    export default async function (value: string) { return value; }
    export const save = (async <Value,>(value: Value) => value) satisfies Function;
    async function local() { return bait; }
    export { local as renamed, local as again, save as alias };
    export { type Input } from './types';
  `);
  expect([...lowered!.exports]).toEqual([
    ["default", "default"],
    ["save", "save"],
    ["renamed", "local"],
    ["again", "local"],
    ["alias", "save"],
  ]);
  expect(lowered?.contents.match(/__forgeRegisterFlightFile\(/g)).toHaveLength(3);
  expect(lowered?.contents).toContain('__forgeRegisterFlightFile("local", local)');
  expect(lowered?.contents).not.toContain('__forgeRegisterFlightFile("again",');
});

test.each([
  "export function sync() {}",
  "export const value = 42;",
  "export async function* generator() {}",
  "export let action = async () => {};",
  "const action = Promise.resolve; export { action };",
  'export { action } from "./other";',
  'export * from "./other";',
  'export async function action() {} export /* gap */ * /* gap */ from "./other";',
  "const fake = `export async function sync() {}`; export function sync() {}",
  'export async function action() { return "use server"; } export const invalid = 1;',
])("fails closed on unsupported use server exports: %s", (source) => {
  expect(() => lower(`"use server"; ${source}`)).toThrow("unsupported Flight use server export");
});

test("lowers a default arrow without colliding with escaped identifiers", () => {
  const lowered = lower(String.raw`"use server";
    const \u005f_forgeDefaultFlightFile = 12;
    const \u005f_forgeRegisterFlightFile = 30;
    export default (async () => __forgeDefaultFlightFile + __forgeRegisterFlightFile);
  `);
  expect(lowered?.exports.get("default")).toBe("default");
  expect(lowered?.contents).toContain(
    '__forgeRegisterFlightFile_("default", __forgeDefaultFlightFile_)',
  );
  expect(new Bun.Transpiler({ loader: "ts" }).scan(lowered!.contents).exports).toEqual(["default"]);
});

async function withIsolatedParcelRealm<T>(run: () => Promise<T>): Promise<T> {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    return await run();
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
}

test("isolates and restores a pre-existing Parcel loader", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  const loader = () => ({});
  const descriptor = { value: loader, configurable: true, writable: false, enumerable: true };
  Object.defineProperty(globalThis, "parcelRequire", descriptor);
  try {
    await withIsolatedParcelRealm(async () => {
      expect(Reflect.get(globalThis, "parcelRequire")).toBeUndefined();
      Object.defineProperty(globalThis, "parcelRequire", { value: () => ({}), configurable: true });
    });
    expect(Object.getOwnPropertyDescriptor(globalThis, "parcelRequire")).toEqual(descriptor);
    await expect(
      withIsolatedParcelRealm(async () => {
        expect(Reflect.get(globalThis, "parcelRequire")).toBeUndefined();
        throw new Error("realm failure");
      }),
    ).rejects.toThrow("realm failure");
    expect(Object.getOwnPropertyDescriptor(globalThis, "parcelRequire")).toEqual(descriptor);
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test.each(["browser", "ssr"] as const)(
  "shares forwarded Flight action reference identity in %s bundles",
  async (graph) => {
    const direct = join(root, "src/native-form-action.ts");
    const forward = join(root, "src/flight-provider.tsx");
    const id = "0123456789abcdef01234567";
    const modules = createTanStackFlightModules({
      root,
      boundaries: [],
      actionEndpoint: "/action",
      loadServerReferences: async (path) =>
        path === direct
          ? new Map([
              ["action", id],
              ["alias", id],
              ["other", "abcdef0123456789abcdef01"],
            ])
          : path === forward
            ? new Map([["forwarded", id]])
            : undefined,
    });
    const build = await Bun.build({
      entrypoints: ["flight-identity-entry"],
      target: "bun",
      ...(graph === "ssr" && { conditions: ["node", "server", "browser"] }),
      define: { "process.env.NODE_ENV": '"development"' },
      plugins: [
        {
          name: "identity-entry",
          setup(builder) {
            builder.onResolve({ filter: /^flight-identity-entry$/ }, () => ({
              path: "entry",
              namespace: "identity",
            }));
            builder.onLoad({ filter: /.*/, namespace: "identity" }, () => ({
              contents: `import { action, alias, other } from ${JSON.stringify(direct)};
            import { forwarded } from ${JSON.stringify(forward)};
            report(action, alias, forwarded, other);`,
              loader: "js",
              resolveDir: root,
            }));
          },
        },
        modules.plugin(graph),
      ],
    });
    expect(build.success).toBe(true);
    let references: Array<(value: string) => Promise<string>> = [];
    const generated = modules.source("rsc", "forge-start:flight-functions");
    await withIsolatedParcelRealm(async () => {
      new Function(
        "report",
        "require",
        "fetch",
        (await build.outputs[0]!.text()).replaceAll(
          "import.meta",
          '({ url: "file:///test/server.mjs", require })',
        ),
      )(
        (...values: typeof references) => {
          references = values;
        },
        createRequire(join(root, "package.json")),
        async (_url: string, init: RequestInit) => {
          const script = `${generated}
          registerFlightFileFunction(${JSON.stringify(id)}, async (value) => "called " + value);
          const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
            method: "POST", headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#${id}" }, body: ${JSON.stringify(init.body)}
          }));
          console.log(JSON.stringify({ status: response.status, body: Buffer.from(await response.arrayBuffer()).toString("base64") }));`;
          const child = spawnFlightScript(script);
          const [output, error, exitCode] = await Promise.all([
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
            child.exited,
          ]);
          expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
          const result = JSON.parse(output) as { status: number; body: string };
          return new Response(Uint8Array.from(Buffer.from(result.body, "base64")), {
            status: result.status,
            headers: { "content-type": "text/x-component" },
          });
        },
      );
      expect(references[0]).toBe(references[1]);
      expect(references[0]).toBe(references[2]);
      expect(references[0]).not.toBe(references[3]);
      if (graph === "browser") expect(await references[2]!("forwarded")).toBe("called forwarded");
    });
  },
);

test("generates graph-specific modules and stable Parcel references", () => {
  const modules = createTanStackFlightModules({ root, boundaries: [boundary] });
  expect(modules.source("rsc", "virtual:tanstack-rsc-runtime")).toContain(
    "react-server-dom-parcel/server.node",
  );
  expect(modules.source("browser", "virtual:tanstack-rsc-browser-decode")).toContain(
    "react-server-dom-parcel/client.browser",
  );
  expect(modules.source("ssr", "virtual:tanstack-rsc-ssr-decode")).toContain(
    "react-server-dom-parcel/client.node",
  );
  expect(modules.source("ssr", "#tanstack-start-plugin-adapters")).toContain(
    "/serialization/server",
  );
  expect(modules.source("browser", "virtual:tanstack-start-plugin-adapters/client")).toContain(
    "/serialization/client",
  );
  expect(modules.referenceSource(source)).toContain(
    'createClientReference("forge:counter", "default", ["forge:counter"])',
  );
  expect(() => modules.source("browser", "virtual:tanstack-rsc-runtime")).toThrow("browser graph");
  expect(() => modules.source("rsc", "#tanstack-start-plugin-adapters")).toThrow("rsc graph");
});

test("rejects ambiguous boundaries and paths outside the owned root", () => {
  expect(() => createTanStackFlightModules({ root, boundaries: [boundary, boundary] })).toThrow(
    "Duplicate",
  );
  expect(() =>
    createTanStackFlightModules({
      root,
      boundaries: [{ ...boundary, source: join(root, "..", "counter.tsx") }],
    }),
  ).toThrow("outside");
  expect(() =>
    createTanStackFlightModules({
      root,
      boundaries: [{ ...boundary, artifact: "../counter.mjs" }],
    }),
  ).toThrow("artifact");
});
