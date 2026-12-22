import { expect, test } from "bun:test";
import { join } from "node:path";
import {
  createTanStackFlightModules,
  loadFlightParser,
  lowerFlightServerFile,
} from "../../src/plugins/tanstack-flight-modules";

const root = import.meta.dir;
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
