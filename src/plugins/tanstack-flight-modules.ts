import { createRequire } from "node:module";
import { isAbsolute, relative, resolve, sep } from "node:path";

type FlightGraph = "browser" | "ssr" | "rsc";

export interface FlightBoundary {
  id: string;
  source: string;
  exports: readonly string[];
  artifact: string;
  deps?: { js: readonly string[]; css: readonly string[] };
}

const runtimeId = "virtual:tanstack-rsc-runtime";
const browserId = "virtual:tanstack-rsc-browser-decode";
const ssrId = "virtual:tanstack-rsc-ssr-decode";
const hmrId = "virtual:tanstack-rsc-hmr";
const adapterId = "#tanstack-start-plugin-adapters";
const clientAdapterId = "virtual:tanstack-start-plugin-adapters/client";
const serverAdapterId = "virtual:tanstack-start-plugin-adapters/server";
const publicRscId = "@tanstack/react-start/rsc";
const functionsId = "forge-start:flight-functions";
const virtualIds = new Set([
  runtimeId,
  browserId,
  ssrId,
  hmrId,
  adapterId,
  clientAdapterId,
  serverAdapterId,
  functionsId,
]);
const namespace = "forge-tanstack-flight";
const parcel = "react-server-dom-parcel";
const literal = JSON.stringify;
const sharedParcelLoader = `
function sharedFlightParcel() {
  const key = Symbol.for("forge.flight.server-owners");
  const previous = globalThis.parcelRequire;
  if (previous?.[key]) return previous[key];
  if (previous !== undefined && typeof previous !== "function") throw new Error("Forge Flight requires a callable Parcel loader");
  const owners = new Map();
  const entries = new Map();
  const manifest = Object.create(null);
  const fallback = previous ?? Object.assign(() => { throw new Error("Unknown Parcel module"); }, {
    meta: {}, load: async () => { throw new Error("Unknown Parcel module"); },
    extendImportMap: (map) => { if (Object.keys(map).length) throw new Error("Flight does not accept a wire import map"); },
  });
  let shared;
  const hook = new Proxy(fallback, {
    apply(target, receiver, args) {
      const owner = owners.get(args[0]);
      if (owner) return owner;
      const entry = entries.get(args[0]);
      return entry ? entry.require() : Reflect.apply(target, receiver, args);
    },
    get(target, property) {
      if (property === key) return shared;
      if (property === "load") return (token, ...args) => {
        const entry = entries.get(token);
        return entry ? entry.load() : Reflect.apply(Reflect.get(target, property, target), target, [token, ...args]);
      };
      return Reflect.get(target, property, target);
    },
  });
  shared = { owners, entries, manifest, hook };
  globalThis.parcelRequire = hook;
  return shared;
}`;
const captureProjection = `
const flightTypes = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, ...(typeof Float16Array === "function" ? { Float16Array } : {}), Float32Array, Float64Array, BigInt64Array, BigUint64Array };
const formGraphLimit = 131_072;
class InvalidFlightFileName extends Error {}
function intrinsicFlightPrototype(prototype, name) {
  if (!prototype) return false;
  const constructor = Object.getOwnPropertyDescriptor(prototype, "constructor")?.value;
  return typeof constructor === "function" && Object.getOwnPropertyDescriptor(constructor, "prototype")?.value === prototype &&
    Function.prototype.toString.call(constructor) === "function " + name + "() { [native code] }";
}
function projectFlightValues(values, allowViews = false, projectBlob, rejectBinary = false, depthLimit = allowViews ? 260 : 64) {
  const seen = new WeakMap();
  const heights = new WeakMap();
  const active = new WeakSet();
  const buffers = new WeakSet();
  let count = 0;
  function project(value, depth) {
    if (++count > 16_384 || depth > depthLimit) throw new Error("Forge Flight capture graph exceeds limits");
    if (projectBlob && (typeof value === "function" || typeof value === "symbol")) throw new Error("Invalid Flight form state");
    if (projectBlob && value === undefined) return { $forge: ["Undefined", null] };
    if (value === null || typeof value !== "object") return value;
    if (active.has(value)) throw new Error("Forge Flight does not support cyclic captures");
    if (seen.has(value)) {
      if (depth + heights.get(value) > depthLimit) throw new Error("Forge Flight capture graph exceeds limits");
      return seen.get(value);
    }
    active.add(value);
    let height = 0;
    function child(item) {
      const result = project(item, depth + 1);
      height = Math.max(height, 1 + (item !== null && typeof item === "object" ? heights.get(item) : 0));
      return result;
    }
    const prototype = Object.getPrototypeOf(value);
    const type = Object.keys(flightTypes).find(name => prototype === flightTypes[name].prototype);
    let result;
    if (rejectBinary && type) throw new Error("Binary values are not supported in progressive form state");
    if (projectBlob && (prototype === Blob.prototype || prototype === File.prototype)) {
      result = projectBlob(value);
      seen.set(value, result);
    } else if (prototype === Date.prototype || prototype === Map.prototype || prototype === Set.prototype || type) {
      if (type && value.byteLength > 16_384) throw new Error("Forge Flight typed capture exceeds limits");
      if ((!type && Reflect.ownKeys(value).length) || (type && Reflect.ownKeys(value).length !== value.length)) throw new Error("Forge Flight does not support custom properties on captured values");
      result = { $forge: [] };
      seen.set(value, result);
      if (prototype === Date.prototype) {
        if (!Number.isFinite(value.getTime())) throw new Error("Forge Flight does not support invalid dates");
        result.$forge = ["Date", value.toISOString()];
      } else if (prototype === Map.prototype) {
        result.$forge = ["Map", Array.from(value, ([key, item]) => [child(key), child(item)])];
      } else if (prototype === Set.prototype) {
        result.$forge = ["Set", Array.from(value, item => child(item))];
      } else {
        if (value.byteLength > 16_384 || Object.getPrototypeOf(value.buffer) !== ArrayBuffer.prototype) throw new Error("Forge Flight typed capture exceeds limits");
        if (!allowViews && (value.byteOffset !== 0 || value.byteLength !== value.buffer.byteLength)) throw new Error("Forge Flight does not support partial typed-array views");
        if (!allowViews && buffers.has(value.buffer)) throw new Error("Forge Flight does not support shared typed-array buffers");
        buffers.add(value.buffer);
        result.$forge = [type, Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))];
      }
    } else {
      const array = Array.isArray(value);
      const localPrototype = array ? Array.prototype : Object.prototype;
      const foreignPrototype = projectBlob && prototype && (array
        ? Array.isArray(prototype) && intrinsicFlightPrototype(prototype, "Array") && intrinsicFlightPrototype(Object.getPrototypeOf(prototype), "Object")
        : Object.getPrototypeOf(prototype) === null && intrinsicFlightPrototype(prototype, "Object"));
      if (prototype !== localPrototype && !foreignPrototype) throw new Error("Forge Flight does not support this capture type");
      const keys = Reflect.ownKeys(value);
      if (array && (keys.length !== value.length + 1 || keys[keys.length - 1] !== "length")) throw new Error("Forge Flight does not support sparse captures");
      const escaped = !allowViews && !array && Object.hasOwn(value, "$forge");
      result = escaped ? { $forge: ["Object", []] } : array ? [] : {};
      seen.set(value, result);
      for (const key of keys) {
        if (array && key === "length") continue;
        if (typeof key !== "string" || key.includes(":") || ["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Forge Flight does not support this capture key");
        const property = Object.getOwnPropertyDescriptor(value, key);
        if (!property || !property.enumerable || !("value" in property)) throw new Error("Forge Flight does not support capture accessors");
        if (escaped) result.$forge[1].push([key, child(property.value)]);
        else result[key] = child(property.value);
      }
    }
    active.delete(value);
    heights.set(value, height);
    return result;
  }
  return values.map(value => project(value, 0));
}
function restoreFlightValues(values, allowBlobs = false, legacyFileNames = false) {
  const seen = new WeakMap();
  let binarySize = 0;
  function restore(value) {
    if (!value || typeof value !== "object") return value;
    if (seen.has(value)) return seen.get(value);
    if (!Array.isArray(value) && Object.hasOwn(value, "$forge")) {
      const tag = value.$forge;
      if (Object.keys(value).length !== 1 || !Array.isArray(tag) || tag.length !== 2 || typeof tag[0] !== "string") throw new Error("Invalid Flight capture tag");
      const [type, payload] = tag;
      let result;
      if (type === "Object") {
        if (!Array.isArray(payload)) throw new Error("Invalid Flight object");
        result = {};
        seen.set(value, result);
        for (const item of payload) {
          if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== "string" || item[0].includes(":") || ["__proto__", "constructor", "prototype"].includes(item[0]) || Object.hasOwn(result, item[0])) throw new Error("Invalid Flight object entry");
          result[item[0]] = restore(item[1]);
        }
      } else if (allowBlobs && type === "Undefined" && payload === null) {
        result = undefined;
      } else if (type === "Date") {
        if (typeof payload !== "string") throw new Error("Invalid Flight date");
        result = new Date(payload);
        if (!Number.isFinite(result.getTime()) || result.toISOString() !== payload) throw new Error("Invalid Flight date");
      } else if (type === "Map" || type === "Set") {
        if (!Array.isArray(payload)) throw new Error("Invalid Flight collection");
        result = type === "Map" ? new Map() : new Set();
        seen.set(value, result);
        for (const item of payload) {
          if (type === "Map") {
            if (!Array.isArray(item) || item.length !== 2) throw new Error("Invalid Flight map entry");
            result.set(restore(item[0]), restore(item[1]));
          } else result.add(restore(item));
        }
      } else if (allowBlobs && (type === "Blob" || type === "File")) {
        if (!Array.isArray(payload) || payload.length !== (type === "File" ? 4 : 2)) throw new Error("Invalid Flight form binary");
        const [base64, mime, name, lastModified] = payload;
        if (type === "File" && (typeof name !== "string" || (!legacyFileNames && !name.isWellFormed()))) throw new Error("Invalid Flight form binary");
        if (typeof base64 !== "string" || base64.length > 21_848 || typeof mime !== "string" || mime.length > 256 ||
          !/^[\x20-\x7e]*$/.test(mime) || mime !== mime.toLowerCase() ||
            (type === "File" && (typeof name !== "string" || name.length > 256 || !Number.isSafeInteger(lastModified)))) throw new Error("Invalid Flight form binary");
        const binary = atob(base64);
        if (btoa(binary) !== base64) throw new Error("Invalid Flight form binary");
        const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
        binarySize += bytes.length;
        if (bytes.length > 16_384 || binarySize > 65_536) throw new Error("Invalid Flight form binary");
        result = type === "File" ? new File([bytes], name, { type: mime, lastModified }) : new Blob([bytes], { type: mime });
        if (type === "File" && !legacyFileNames && result.name !== name) throw new Error("Invalid Flight form binary");
      } else {
        const constructor = Object.hasOwn(flightTypes, type) ? flightTypes[type] : undefined;
        if (!constructor || !Array.isArray(payload) || payload.length > 16_384 || payload.length % constructor.BYTES_PER_ELEMENT || !payload.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) throw new Error("Invalid Flight typed array");
        result = new constructor(Uint8Array.from(payload).buffer);
      }
      seen.set(value, result);
      return result;
    }
    const result = Array.isArray(value) ? [] : {};
    seen.set(value, result);
    for (const [key, item] of Object.entries(value)) result[key] = restore(item);
    return result;
  }
  return values.map(restore);
}
async function projectFlightFormValue(value, depthLimit = 64) {
  const pending = [];
  let binarySize = 0;
  const [projected] = projectFlightValues([value], false, blob => {
    if (Reflect.ownKeys(blob).some(key => typeof key === "string" ||
      Object.getOwnPropertyDescriptor(blob, key)?.enumerable)) throw new Error("Invalid Flight form binary");
    const file = typeof blob.name === "string";
    if (file && !blob.name.isWellFormed()) throw new InvalidFlightFileName("Invalid Flight File name");
    binarySize += blob.size;
    if (blob.size > 16_384 || binarySize > 65_536 || blob.type.length > 256 ||
        (file && (blob.name.length > 256 || !Number.isSafeInteger(blob.lastModified)))) throw new Error("Invalid Flight form binary");
    const tag = [file ? "File" : "Blob", null];
    pending.push({ blob, file, tag });
    return { $forge: tag };
  }, false, depthLimit);
  await Promise.all(pending.map(async ({ blob, file, tag }) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    tag[1] = [btoa(String.fromCharCode(...bytes)), blob.type, ...(file ? [blob.name, blob.lastModified] : [])];
  }));
  return projected;
}
async function encodeFlightFormState(value) {
  return encodeProjectedFlightFormState(await projectFlightFormValue(value));
}
function createFlightFormActionEncoder() {
  const records = new WeakMap();
  return (id, bound) => {
    if (typeof id !== "string" || id.length > 256 || !bound || (typeof bound !== "object" && typeof bound !== "function")) throw new Error("Invalid Flight form action");
    let actions = records.get(bound);
    if (!actions) records.set(bound, actions = new Map());
    let record = actions.get(id);
    if (!record) {
      record = { status: "pending" };
      actions.set(id, record);
      record.promise = Promise.resolve(bound).then(async args => {
        if (!Array.isArray(args) || !args.length || args.length > 32) throw new Error("Invalid Flight form action arguments");
        if (args.length === 1) await encodeFlightFormState([args[0], "p", id, 0]);
        const graph = await encodeFlightFormState(args.length === 1 ? args[0] : args);
        if (new TextEncoder().encode(graph).byteLength > 32_768) throw new Error("Flight form state exceeds form limits");
        const data = new FormData();
        data.set("$ACTION_forge:0", JSON.stringify({ id, bound: "$@1" }));
        data.set("$ACTION_forge:" + (args.length === 1 ? "forge-state-v1" : "forge-args-v1"), graph);
        record.value = { name: "$ACTION_REF_forge", method: "POST", encType: "multipart/form-data", data };
        record.status = "fulfilled";
      }).catch(error => { record.error = error; record.status = "rejected"; });
    }
    if (record.status === "pending") throw record.promise;
    if (record.status === "rejected") throw record.error;
    return record.value;
  };
}
async function validateProgressiveFlightState(state, output = false, bound = [state[0]], submittedFields = new FormData()) {
  if (output) {
    const encoded = await encodeFlightFormState(bound.length === 1 ? bound[0] : bound);
    let parts;
    if (new TextEncoder().encode(encoded).byteLength > 32_768) {
      projectFlightValues([bound], false, () => { throw new Error("Binary values are not supported in progressive form state"); }, true);
      const body = await encodeNativeFlightReply({ id: state[2], bound: Promise.resolve(bound) });
      parts = typeof body === "string" ? [["0", body]] : [...body];
    } else {
      parts = [["0", JSON.stringify({ id: state[2], bound: "$@1" })], [bound.length === 1 ? "forge-state-v1" : "forge-args-v1", encoded]];
    }
    const fields = new FormData();
    const prefix = "f".repeat(64);
    fields.set("$ACTION_REF_" + prefix, "");
    fields.set("$ACTION_KEY", state[1]);
    for (const [name, value] of parts) {
      const field = "$ACTION_" + prefix + ":" + name;
      if (field.length > 256) throw new Error("Flight form state exceeds form limits");
      fields.append(field, value);
    }
    for (const [name, value] of submittedFields) fields.append(name, value);
    if ([...fields].length > 128) throw new Error("Flight form state exceeds form limits");
    const request = new Request("https://example.invalid/", { method: "POST", body: fields });
    const reserve = Math.max(1024, 70 * (parts.length + 3));
    if ((await request.arrayBuffer()).byteLength > 65_536 - reserve) throw new Error("Flight form state exceeds form limits");
  } else projectFlightValues([state], false, () => { throw new Error("Binary values are not supported in progressive form state"); }, true);
  await encodeFlightFormState(state);
}
function encodeProjectedFlightFormState(projected) {
  const seen = new WeakMap();
  const nodes = [];
  const text = flightFormTextBudget();
  function encode(item) {
    if (item === null) return [0];
    if (typeof item === "boolean") return [1, item];
    if (typeof item === "string") return [2, text(item)];
    if (typeof item === "number") return [3, Object.is(item, -0) ? "-0" : String(item)];
    if (typeof item === "bigint" && String(item).length <= 300) return [4, String(item)];
    if (!item || typeof item !== "object") throw new Error("Invalid Flight form state");
    if (seen.has(item)) return [5, seen.get(item)];
    const index = nodes.length;
    seen.set(item, index);
    nodes.push(null);
    nodes[index] = Array.isArray(item)
      ? [0, item.map(encode)]
      : [1, Object.keys(item).map(key => [text(key), encode(item[key])])];
    return [5, index];
  }
  const wire = JSON.stringify([encode(projected), nodes]).replaceAll("<", "\\\\u003c").replaceAll(String.fromCharCode(0x2028), "\\\\u2028").replaceAll(String.fromCharCode(0x2029), "\\\\u2029");
  if (new TextEncoder().encode(wire).byteLength > formGraphLimit) throw new Error("Flight form state exceeds limits");
  return wire;
}
function flightFormTextBudget() {
  let size = 0;
  return value => {
    size += value.length;
    if (size > formGraphLimit) throw new Error("Flight form state exceeds limits");
    return value;
  };
}
function decodeFlightFormState(wire, legacyFileNames = true) {
  if (!Array.isArray(wire) || wire.length !== 2 || !Array.isArray(wire[1]) || wire[1].length > 16_384) throw new Error("Invalid Flight form state");
  const nodes = wire[1];
  const decoded = new Map();
  const active = new Set();
  const text = flightFormTextBudget();
  let count = 0;
  function decode(item, depth) {
    if (++count > 65_536 || depth > 260 || !Array.isArray(item)) throw new Error("Invalid Flight form state");
    const [type, value] = item;
    if (type === 0 && item.length === 1) return null;
    if (type === 1 && item.length === 2 && typeof value === "boolean") return value;
    if (type === 2 && item.length === 2 && typeof value === "string") return text(value);
    if (type === 3 && item.length === 2 && typeof value === "string" && ["-0", "NaN", "Infinity", "-Infinity", String(Number(value))].includes(value)) return value === "-0" ? -0 : Number(value);
    if (type === 4 && item.length === 2 && typeof value === "string" && /^(?:0|-?[1-9]\\d{0,299})$/.test(value)) return BigInt(value);
    if (type !== 5 || item.length !== 2 || !Number.isInteger(value) || value < 0 || value >= nodes.length || active.has(value)) throw new Error("Invalid Flight form state");
    if (decoded.has(value)) return decoded.get(value);
    const node = nodes[value];
    if (!Array.isArray(node) || node.length !== 2 || ![0, 1].includes(node[0]) || !Array.isArray(node[1])) throw new Error("Invalid Flight form state");
    const result = node[0] === 0 ? [] : {};
    decoded.set(value, result);
    active.add(value);
    for (const entry of node[1]) {
      if (node[0] === 0) result.push(decode(entry, depth + 1));
      else {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || entry[0].includes(":") || ["__proto__", "constructor", "prototype"].includes(entry[0]) || Object.hasOwn(result, entry[0])) throw new Error("Invalid Flight form state");
        result[text(entry[0])] = decode(entry[1], depth + 1);
      }
    }
    active.delete(value);
    return result;
  }
  const projected = decode(wire[0], 0);
  if (decoded.size !== nodes.length) throw new Error("Invalid Flight form state");
  encodeProjectedFlightFormState(projected);
  const restored = restoreFlightValues([projected], true, legacyFileNames);
  projectFlightValues(restored, false, () => null);
  return restored[0];
}`;

interface SyntaxNode {
  type: string;
  start: number;
  end: number;
  name?: string;
  value?: string | SyntaxNode;
  id?: SyntaxNode | null;
  init?: SyntaxNode | null;
  declaration?: SyntaxNode | null;
  declarations?: SyntaxNode[];
  specifiers?: SyntaxNode[];
  attributes?: SyntaxNode[];
  properties?: SyntaxNode[];
  elements?: (SyntaxNode | null)[];
  argument?: SyntaxNode;
  key?: SyntaxNode;
  expression?: SyntaxNode;
  expressions?: SyntaxNode[];
  local?: SyntaxNode;
  exported?: SyntaxNode;
  source?: SyntaxNode | null;
  imported?: SyntaxNode;
  callee?: SyntaxNode;
  object?: SyntaxNode;
  property?: SyntaxNode;
  computed?: boolean;
  operator?: string;
  arguments?: SyntaxNode[];
  kind?: string;
  exportKind?: string;
  async?: boolean;
  generator?: boolean;
  declare?: boolean;
  body?: SyntaxNode | SyntaxNode[];
  left?: SyntaxNode;
  right?: SyntaxNode;
  params?: SyntaxNode[];
  typeParameters?: SyntaxNode;
}

interface ScopePath {
  node: SyntaxNode;
  parentPath?: ScopePath;
  scope: {
    getBinding(name: string):
      | {
          path: ScopePath;
          scope: { path: ScopePath };
          constant: boolean;
          kind: string;
          referencePaths: ScopePath[];
          constantViolations: ScopePath[];
        }
      | undefined;
  };
  traverse(visitors: ScopeVisitors): void;
}

type ScopeVisitors = Record<string, (path: ScopePath) => void>;
type FlightTraverse = (ast: unknown, visitors: ScopeVisitors) => void;

type FlightParser = (
  code: string,
  options: {
    sourceType: "module";
    sourceFilename: string;
    plugins: string[];
    createParenthesizedExpressions: true;
    tokens: true;
  },
) => {
  program: { directives: SyntaxNode[]; body: SyntaxNode[] };
  tokens: { start: number; end: number; value?: unknown; type: { label?: string } }[];
};

export function loadFlightParser(root: string): FlightParser & { loadScope: () => FlightTraverse } {
  try {
    const app = createRequire(resolve(root, "package.json"));
    const start = createRequire(app.resolve("@tanstack/react-start/package.json"));
    const routerUtils = createRequire(start.resolve("@tanstack/router-utils"));
    const { parse } = routerUtils("@babel/parser") as { parse: FlightParser };
    return Object.assign((...args: Parameters<FlightParser>) => parse(...args), {
      loadScope() {
        const dce = createRequire(routerUtils.resolve("babel-dead-code-elimination"));
        return (dce("@babel/traverse") as { default: FlightTraverse }).default;
      },
    });
  } catch (cause) {
    throw new Error(
      "Forge TanStack Start: Flight use server requires the installed TanStack Babel parser",
      { cause },
    );
  }
}

function asyncFunction(node: SyntaxNode | null | undefined): boolean {
  while (
    node &&
    [
      "ParenthesizedExpression",
      "TSAsExpression",
      "TSSatisfiesExpression",
      "TSTypeAssertion",
      "TSNonNullExpression",
    ].includes(node.type)
  )
    node = node.expression;
  return (
    !!node?.async &&
    !node.generator &&
    ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)
  );
}

function isDirective(node: SyntaxNode, value: string) {
  return node.type === "Directive" && typeof node.value === "object" && node.value.value === value;
}

function hasNestedServerDirective(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasNestedServerDirective);
  if (!value || typeof value !== "object" || !("type" in value)) return false;
  return (
    isDirective(value as SyntaxNode, "use server") ||
    Object.values(value).some(hasNestedServerDirective)
  );
}

function lowerInlineFlightAction(
  file: string,
  contents: string,
  ast: ReturnType<FlightParser>,
  loadScope: (() => FlightTraverse) | undefined,
  targetId: (name: string) => string,
) {
  const reject = (reason: string): never => {
    throw new Error(
      `Forge TanStack Start: unsupported inline Flight use server in ${file}: ${reason}`,
    );
  };
  const traverse = loadScope?.() ?? reject("AST scope analysis is unavailable");
  const names = new Set(
    ast.tokens
      .filter(({ type }) => ["name", "jsxName"].includes(type.label ?? ""))
      .map(({ value }) => value),
  );
  const unique = (base: string) => {
    while (names.has(base)) base += "_";
    names.add(base);
    return base;
  };
  const register = unique("__forgeRegisterFlightFile");
  const bind = unique("__forgeBindFlightAction");
  const edits: { start: number; end: number; text: string }[] = [];
  const declarations: { definition: string; registration: string; stateful: string }[] = [];
  const arrowDeclarations: string[] = [];
  const namedOwners = new Set<number>();
  const targets = new Set<string>();
  let needsBind = false;
  let exportedHoistedFunction = false;
  let capturedNamedAction = false;
  const directEvals: ScopePath[] = [];
  const checkedStatefulCalls = new Set<SyntaxNode>();
  const checkStatefulCalls: (() => void)[] = [];
  const resolveStaticValue = (
    node: SyntaxNode | null | undefined,
    scope: ScopePath,
    seen: Set<ScopePath>,
  ): { node: SyntaxNode; scope: ScopePath } | undefined => {
    while (
      node &&
      [
        "ParenthesizedExpression",
        "TSAsExpression",
        "TSSatisfiesExpression",
        "TSTypeAssertion",
        "TSNonNullExpression",
      ].includes(node.type)
    )
      node = node.expression;
    if (!node) return;
    if (node.type === "Identifier" && node.name) {
      const binding = scope.scope.getBinding(node.name);
      if (!binding || !binding.constant || seen.has(binding.path)) return;
      seen.add(binding.path);
      if (binding.path.node.type === "VariableDeclarator")
        return resolveStaticValue(binding.path.node.init, binding.path, seen);
      if (binding.path.node.type === "FunctionDeclaration")
        return { node: binding.path.node, scope: binding.path };
      return;
    }
    if (node.type === "MemberExpression" || node.type === "OptionalMemberExpression") {
      const name = node.computed
        ? node.property?.type === "StringLiteral"
          ? node.property.value
          : undefined
        : node.property?.name;
      if (typeof name !== "string") return;
      const object = resolveStaticValue(node.object, scope, seen);
      if (object?.node.type !== "ObjectExpression") return;
      for (const property of [...(object.node.properties ?? [])].reverse()) {
        if (property.type !== "ObjectProperty" || property.computed) return;
        const key = property.key?.name ?? property.key?.value;
        if (key === name && property.value && typeof property.value === "object")
          return resolveStaticValue(property.value, object.scope, seen);
      }
      return;
    }
    return { node, scope };
  };
  const containsInlineAction = (
    node: SyntaxNode | null | undefined,
    scope: ScopePath,
    seen: Set<ScopePath>,
  ): boolean => {
    while (
      node &&
      [
        "ParenthesizedExpression",
        "TSAsExpression",
        "TSSatisfiesExpression",
        "TSTypeAssertion",
        "TSNonNullExpression",
      ].includes(node.type)
    )
      node = node.expression;
    if (!node) return false;
    if (
      ["FunctionDeclaration", "ArrowFunctionExpression"].includes(node.type) &&
      hasNestedServerDirective(node)
    )
      return true;
    if (node.type === "Identifier" && node.name) {
      const binding = scope.scope.getBinding(node.name);
      if (!binding || !binding.constant || seen.has(binding.path)) return false;
      seen.add(binding.path);
      if (binding.path.node.type === "FunctionDeclaration")
        return hasNestedServerDirective(binding.path.node);
      return (
        binding.path.node.type === "VariableDeclarator" &&
        containsInlineAction(binding.path.node.init, binding.path, seen)
      );
    }
    if (node.type === "ObjectExpression")
      return (node.properties ?? []).some((property) =>
        property.type === "SpreadElement"
          ? containsInlineAction(property.argument, scope, seen)
          : property.type === "ObjectProperty" &&
            typeof property.value === "object" &&
            containsInlineAction(property.value, scope, seen),
      );
    if (node.type === "ArrayExpression")
      return (node.elements ?? []).some((element) => containsInlineAction(element, scope, seen));
    if (node.type === "SpreadElement") return containsInlineAction(node.argument, scope, seen);
    if (node.type === "MemberExpression" || node.type === "OptionalMemberExpression") {
      const value = resolveStaticValue(node, scope, new Set(seen));
      return !!value && containsInlineAction(value.node, value.scope, seen);
    }
    return false;
  };
  traverse(ast, {
    "ExportNamedDeclaration|ExportDefaultDeclaration"(path) {
      const declaration = path.node.declaration;
      if (declaration?.type === "FunctionDeclaration") exportedHoistedFunction = true;
      const names = [
        ...(declaration?.type === "Identifier" ? [declaration] : []),
        ...(!path.node.source
          ? (path.node.specifiers ?? []).map((specifier) => specifier.local)
          : []),
      ];
      if (
        names.some(
          (name) =>
            name?.name &&
            path.scope.getBinding(name.name)?.path.node.type === "FunctionDeclaration",
        )
      )
        exportedHoistedFunction = true;
    },
    CallExpression(path) {
      let callee = path.node.callee;
      while (
        callee &&
        [
          "ParenthesizedExpression",
          "TSAsExpression",
          "TSSatisfiesExpression",
          "TSTypeAssertion",
          "TSNonNullExpression",
        ].includes(callee.type)
      )
        callee = callee.expression;
      if (callee?.type === "Identifier" && callee.name === "eval" && !path.scope.getBinding("eval"))
        directEvals.push(path);
    },
  });
  traverse(ast, {
    "TSEnumDeclaration|TSModuleDeclaration|TSImportEqualsDeclaration"() {
      reject("TypeScript runtime scopes are not supported");
    },
    Directive(path) {
      if (!isDirective(path.node, "use server")) return;
      const body = path.parentPath;
      const action = body?.parentPath;
      const arrow = action?.node.type === "ArrowFunctionExpression";
      const declarator = arrow ? action?.parentPath : undefined;
      const variable = declarator?.parentPath;
      const ownerBody = arrow ? variable?.parentPath : action?.parentPath;
      const owner = ownerBody?.parentPath;
      const ownerParent = owner?.parentPath;
      const module = ownerParent?.node.type.startsWith("Export")
        ? ownerParent.parentPath
        : ownerParent;
      if (
        !action ||
        (action.node.type !== "FunctionDeclaration" && !arrow) ||
        !asyncFunction(action.node) ||
        (arrow &&
          (declarator?.node.type !== "VariableDeclarator" ||
            declarator.node.init !== action.node ||
            variable?.node.type !== "VariableDeclaration" ||
            variable.node.kind !== "const" ||
            variable.node.declarations?.length !== 1)) ||
        !owner ||
        owner.node.type !== "FunctionDeclaration" ||
        module?.node.type !== "Program" ||
        owner.node.body !== ownerBody?.node ||
        body?.node !== action.node.body
      )
        return reject(
          "expected a file-level directive or a named async declaration directly inside a top-level provider function",
        );
      const actionName = arrow ? declarator?.node.id : action.node.id;
      const ownerName = owner.node.id?.name;
      if (!actionName?.name || !ownerName || !/^[A-Z]/.test(ownerName)) {
        return reject("expected a named provider component and action function");
      }
      const declarationBinding = owner.scope.getBinding(actionName.name);
      if (
        !declarationBinding ||
        declarationBinding.path !== (arrow ? declarator : action) ||
        !declarationBinding.constant
      ) {
        return reject("expected a unique, unmodified action binding");
      }
      const hoisted = unique("__forgeInlineFlightAction");

      const captures = new Set<string>();
      action.traverse({
        ReferencedIdentifier(reference) {
          const name = reference.node.name!;
          if (name === "eval" || name === "arguments") reject(`cannot hoist ${name}`);
          const binding = reference.scope.getBinding(name);
          if (!binding || binding.scope.path.node.type === "Program") return;
          const { start, end } = binding.scope.path.node;
          if (start < action.node.start || end > action.node.end) {
            if (reference.node.start < body.node.start) {
              reject(`captures local binding ${literal(name)} in action parameters`);
            }
            let capturedBinding: typeof binding | undefined = binding;
            const seenBindings = new Set<ScopePath>();
            while (capturedBinding && !seenBindings.has(capturedBinding.path)) {
              seenBindings.add(capturedBinding.path);
              if (
                capturedBinding.path.node.type === "FunctionDeclaration" &&
                hasNestedServerDirective(capturedBinding.path.node)
              )
                reject(`captures inline action ${literal(name)}`);
              if (capturedBinding.path.node.type !== "VariableDeclarator") break;
              let initializer = capturedBinding.path.node.init;
              while (
                initializer &&
                [
                  "ParenthesizedExpression",
                  "TSAsExpression",
                  "TSSatisfiesExpression",
                  "TSTypeAssertion",
                  "TSNonNullExpression",
                ].includes(initializer.type)
              )
                initializer = initializer.expression;
              if (
                initializer?.type === "ArrowFunctionExpression" &&
                hasNestedServerDirective(initializer)
              )
                reject(`captures inline action ${literal(name)}`);
              if (
                initializer &&
                ["ArrowFunctionExpression", "FunctionExpression", "ClassExpression"].includes(
                  initializer.type,
                )
              )
                reject(`captures unsupported local binding ${literal(name)}`);
              if (
                !capturedBinding.constant ||
                initializer?.type !== "Identifier" ||
                !initializer.name
              )
                break;
              capturedBinding = capturedBinding.path.scope.getBinding(initializer.name);
            }
            if (
              binding.path.node.type === "VariableDeclarator" &&
              containsInlineAction(binding.path.node.init, binding.path, new Set())
            )
              reject(`captures inline action ${literal(name)}`);
            const declaration = binding.path.parentPath;
            if (
              !binding.constant ||
              binding.scope.path !== owner ||
              (binding.kind !== "param" &&
                (binding.kind !== "const" ||
                  declaration?.parentPath !== ownerBody ||
                  declaration.node.end > action.node.start))
            )
              reject(`captures unsupported local binding ${literal(name)}`);
            captures.add(name);
          }
        },
        "ThisExpression|Super|MetaProperty|JSXElement|JSXFragment|AssignmentExpression|UpdateExpression"(
          reference,
        ) {
          reject(`cannot hoist ${reference.node.type}`);
        },
        "ForInStatement|ForOfStatement"(reference) {
          if (reference.node.left?.type !== "VariableDeclaration")
            reject("cannot hoist loop assignment");
        },
      });
      const { start, end } = action.node;
      const count = captures.size;
      if (
        directEvals.some(
          (call) =>
            call.scope.getBinding(actionName.name!) === declarationBinding ||
            [...captures].some(
              (name) => call.scope.getBinding(name) === owner.scope.getBinding(name),
            ),
        )
      )
        return reject(`${count ? "captured " : "inline "}action is exposed to direct eval`);
      const targetName = targetId(`inline:${ownerName}:${actionName.name}`);
      if (targets.has(targetName)) return reject("inline action identity is not unique");
      targets.add(targetName);
      const target = literal(targetName);
      const unwrap = (node: SyntaxNode | null | undefined): SyntaxNode | null | undefined => {
        while (
          node &&
          [
            "ParenthesizedExpression",
            "TSAsExpression",
            "TSSatisfiesExpression",
            "TSTypeAssertion",
            "TSNonNullExpression",
          ].includes(node.type)
        )
          node = node.expression;
        return node;
      };
      const propertyName = (node: SyntaxNode): string | undefined => {
        const key = ["ObjectProperty", "ObjectMethod", "ClassMethod"].includes(node.type)
          ? node.key
          : node.property;
        if (node.computed) return key?.type === "StringLiteral" ? String(key.value) : undefined;
        return key?.type === "Identifier"
          ? key.name
          : key?.type === "StringLiteral"
            ? String(key.value)
            : undefined;
      };
      const objectReferencesSafe = (
        binding: NonNullable<ReturnType<ScopePath["scope"]["getBinding"]>>,
        name: string,
        ownProperties: Set<string>,
        evalRisk: { value: boolean },
        seen = new Set<ScopePath>(),
      ): boolean => {
        if (seen.has(binding.path) || !binding.constant || binding.kind !== "const") return false;
        seen.add(binding.path);
        if (
          directEvals.some(
            (call) => call.scope.getBinding(binding.path.node.id?.name ?? "") === binding,
          )
        )
          evalRisk.value = true;
        for (const reference of binding.referencePaths) {
          let expression = reference;
          while (expression.parentPath && unwrap(expression.parentPath.node) === reference.node)
            expression = expression.parentPath;
          const parent = expression.parentPath;
          if (
            parent?.node.type === "VariableDeclarator" &&
            parent.node.init === expression.node &&
            parent.node.id?.type === "ObjectPattern"
          ) {
            if (
              !parent.node.id.properties?.every(
                (property) =>
                  property.type === "ObjectProperty" &&
                  ownProperties.has(propertyName(property) ?? ""),
              )
            )
              return false;
            continue;
          }
          if (
            parent?.node.type === "VariableDeclarator" &&
            parent.node.init === expression.node &&
            parent.node.id?.type === "Identifier" &&
            parent.node.id.name
          ) {
            const alias = parent.scope.getBinding(parent.node.id.name);
            if (!alias || !objectReferencesSafe(alias, name, ownProperties, evalRisk, seen))
              return false;
            continue;
          }
          if (
            !parent ||
            !["MemberExpression", "OptionalMemberExpression"].includes(parent.node.type) ||
            parent.node.object !== expression.node ||
            !ownProperties.has(propertyName(parent.node) ?? "")
          )
            return false;
          const otherProperty = propertyName(parent.node) !== name;
          let member = parent;
          while (
            member.parentPath &&
            (unwrap(member.parentPath.node) === member.node ||
              [
                "ObjectProperty",
                "ObjectPattern",
                "ArrayPattern",
                "RestElement",
                "AssignmentPattern",
              ].includes(member.parentPath.node.type))
          )
            member = member.parentPath;
          const use = member.parentPath;
          if (
            (["AssignmentExpression", "ForInStatement", "ForOfStatement"].includes(
              use?.node.type ?? "",
            ) &&
              use?.node.left === member.node) ||
            use?.node.type === "UpdateExpression" ||
            (use?.node.type === "UnaryExpression" && use.node.operator === "delete") ||
            (otherProperty &&
              ((["CallExpression", "OptionalCallExpression"].includes(use?.node.type ?? "") &&
                use?.node.callee === member.node) ||
                use?.node.type === "TaggedTemplateExpression"))
          )
            return false;
        }
        return true;
      };
      const objectProperty = (
        path: ScopePath,
        object: SyntaxNode | null | undefined,
        name: string,
        seen = new Set<ScopePath>(),
        evalRisk = { value: false },
      ):
        | {
            path: ScopePath;
            value: SyntaxNode;
            evalRisk: boolean;
            safe: boolean;
            ownProperties: Set<string>;
          }
        | undefined => {
        object = unwrap(object);
        if (object?.type === "Identifier" && object.name) {
          const binding = path.scope.getBinding(object.name);
          if (
            !binding ||
            seen.has(binding.path) ||
            !binding.constant ||
            binding.kind !== "const" ||
            binding.path.node.type !== "VariableDeclarator"
          )
            return;
          seen.add(binding.path);
          const property = objectProperty(
            binding.path,
            binding.path.node.init,
            name,
            seen,
            evalRisk,
          );
          if (!property) return;
          const safe = objectReferencesSafe(binding, name, property.ownProperties, evalRisk);
          return { ...property, evalRisk: evalRisk.value, safe: property.safe && safe };
        }
        if (object?.type !== "ObjectExpression" || !object.properties?.length) return;
        const properties = object.properties;
        const getter = properties.find(
          (property) =>
            property.type === "ObjectMethod" &&
            property.kind === "get" &&
            propertyName(property) === name,
        );
        if (getter)
          return {
            path,
            value: getter,
            evalRisk: evalRisk.value,
            safe: false,
            ownProperties: new Set(
              properties.map(propertyName).filter((key): key is string => !!key),
            ),
          };
        if (
          properties.some(
            (property) =>
              !["ObjectProperty", "ObjectMethod"].includes(property.type) ||
              (property.type === "ObjectMethod" && property.kind !== "get") ||
              !propertyName(property),
          )
        )
          return;
        const matching = properties.filter((property) => propertyName(property) === name);
        if (
          matching.length !== 1 ||
          (matching[0]!.type === "ObjectProperty" && typeof matching[0]!.value !== "object")
        )
          return;
        const ownProperties = new Set(
          properties
            .filter((property) => property.computed || propertyName(property) !== "__proto__")
            .map((property) => propertyName(property)!),
        );
        return {
          path,
          value:
            matching[0]!.type === "ObjectMethod"
              ? matching[0]!
              : (matching[0]!.value as SyntaxNode),
          evalRisk: evalRisk.value,
          safe: true,
          ownProperties,
        };
      };
      const classGetter = (
        path: ScopePath,
        object: SyntaxNode | null | undefined,
        name: string,
        seen = new Set<ScopePath>(),
      ): boolean => {
        object = unwrap(object);
        if (object?.type === "Identifier" && object.name) {
          const binding = path.scope.getBinding(object.name);
          if (!binding || seen.has(binding.path)) return false;
          seen.add(binding.path);
          if (binding.path.node.type === "VariableDeclarator")
            return classGetter(binding.path, binding.path.node.init, name, seen);
          if (binding.path.node.type !== "ClassDeclaration") return false;
          object = binding.path.node;
        } else if (object?.type === "NewExpression") {
          return classGetter(path, object.callee, name, seen);
        }
        if (!object || !["ClassDeclaration", "ClassExpression"].includes(object.type)) return false;
        const body = object.body;
        return (
          !!body &&
          !Array.isArray(body) &&
          Array.isArray(body.body) &&
          body.body.some(
            (method) =>
              method.type === "ClassMethod" &&
              method.kind === "get" &&
              propertyName(method) === name,
          )
        );
      };
      const getterCallee = (
        path: ScopePath,
        callee: SyntaxNode | null | undefined,
        seen = new Set<ScopePath>(),
      ): boolean => {
        callee = unwrap(callee);
        if (callee?.type === "Identifier" && callee.name) {
          const binding = path.scope.getBinding(callee.name);
          if (!binding || seen.has(binding.path) || binding.path.node.type !== "VariableDeclarator")
            return false;
          seen.add(binding.path);
          const pattern = binding.path.node.id;
          if (pattern?.type === "ObjectPattern") {
            const selected = pattern.properties?.find(
              (property) =>
                property.type === "ObjectProperty" &&
                typeof property.value === "object" &&
                (property.value.type === "Identifier"
                  ? property.value.name === callee!.name
                  : property.value.type === "AssignmentPattern" &&
                    property.value.left?.name === callee!.name),
            );
            const name = selected && propertyName(selected);
            const property = name
              ? objectProperty(binding.path, binding.path.node.init, name)
              : undefined;
            return (
              (property?.value.type === "ObjectMethod" && property.value.kind === "get") ||
              (!!name && classGetter(binding.path, binding.path.node.init, name))
            );
          }
          return getterCallee(binding.path, binding.path.node.init, seen);
        }
        if (!callee || !["MemberExpression", "OptionalMemberExpression"].includes(callee.type))
          return false;
        const name = propertyName(callee);
        const property = name ? objectProperty(path, callee.object, name) : undefined;
        return (
          (property?.value.type === "ObjectMethod" && property.value.kind === "get") ||
          (!!name && classGetter(path, callee.object, name))
        );
      };
      const assignedHelpers: {
        binding: NonNullable<ReturnType<ScopePath["scope"]["getBinding"]>>;
        name: string | undefined;
        helper: string;
      }[] = [];
      const originalBinding = (
        binding: ReturnType<ScopePath["scope"]["getBinding"]>,
      ): ReturnType<ScopePath["scope"]["getBinding"]> => {
        const seen = new Set<ScopePath>();
        while (binding && !seen.has(binding.path)) {
          seen.add(binding.path);
          const init = unwrap(binding.path.node.init);
          if (
            !binding.constant ||
            binding.kind !== "const" ||
            init?.type !== "Identifier" ||
            !init.name
          )
            break;
          const next = binding.path.scope.getBinding(init.name);
          if (!next) break;
          binding = next;
        }
        return binding;
      };
      const statefulCallee = (
        path: ScopePath,
        callee: SyntaxNode | null | undefined,
        seen = new Set<ScopePath>(),
      ): { name: string; safe: boolean; evalRisk?: boolean } | undefined => {
        callee = unwrap(callee);
        if (callee?.type === "ObjectMethod" && callee.kind === "get") {
          let helper: { name: string; safe: boolean } | undefined;
          path.traverse({
            ObjectMethod(method) {
              if (method.node !== callee) return;
              method.traverse({
                ReferencedIdentifier(reference) {
                  helper ??= statefulCallee(reference, reference.node, new Set(seen));
                },
                "MemberExpression|OptionalMemberExpression"(reference) {
                  helper ??= statefulCallee(reference, reference.node, new Set(seen));
                },
              });
            },
          });
          return helper && { name: helper.name, safe: false };
        }
        if (callee && ["CallExpression", "OptionalCallExpression"].includes(callee.type)) {
          const method = unwrap(callee.callee);
          if (
            method &&
            ["MemberExpression", "OptionalMemberExpression"].includes(method.type) &&
            propertyName(method) === "bind"
          ) {
            const imported = statefulCallee(path, method.object, seen);
            if (imported) return { name: imported.name, safe: false };
          }
        }
        if (callee?.type === "SequenceExpression") {
          const last = callee.expressions?.at(-1);
          const imported = statefulCallee(path, last, seen);
          if (imported) return { name: imported.name, safe: false };
          return;
        }
        if (callee?.type === "Identifier" && callee.name) {
          const binding = path.scope.getBinding(callee.name);
          if (!binding || seen.has(binding.path)) return;
          seen.add(binding.path);
          if (
            binding.path.node.type === "ImportSpecifier" &&
            (binding.path.node.imported?.name ?? binding.path.node.imported?.value) ===
              "statefulFlightAction" &&
            binding.path.parentPath?.node.source?.value === functionsId &&
            binding.path.node.local?.name
          )
            return { name: binding.path.node.local.name, safe: true };
          if (binding.path.node.type !== "VariableDeclarator") return;
          const pattern = binding.path.node.id;
          const selected =
            pattern?.type === "ObjectPattern"
              ? pattern.properties?.find(
                  (property) =>
                    property.type === "ObjectProperty" &&
                    typeof property.value === "object" &&
                    ((property.value.type === "Identifier" &&
                      property.value.name === callee.name) ||
                      (property.value.type === "AssignmentPattern" &&
                        property.value.left?.name === callee.name)),
                )
              : undefined;
          const selectedName = selected && propertyName(selected);
          const initializer = unwrap(binding.path.node.init);
          const namespaceBinding =
            initializer?.type === "Identifier" && initializer.name
              ? binding.path.scope.getBinding(initializer.name)
              : undefined;
          if (
            selectedName === "statefulFlightAction" &&
            namespaceBinding?.path.node.type === "ImportNamespaceSpecifier" &&
            namespaceBinding.path.parentPath?.node.source?.value === functionsId &&
            namespaceBinding.path.node.local?.name
          )
            return {
              name: `${namespaceBinding.path.node.local.name}.statefulFlightAction`,
              safe:
                typeof selected?.value === "object" &&
                selected.value.type === "Identifier" &&
                binding.constant &&
                binding.kind === "const",
            };
          const property =
            selectedName === undefined
              ? undefined
              : objectProperty(binding.path, binding.path.node.init, selectedName);
          let imported = property
            ? statefulCallee(property.path, property.value, new Set(seen))
            : pattern?.type === "ObjectPattern"
              ? undefined
              : statefulCallee(binding.path, binding.path.node.init, seen);
          if (
            !imported &&
            typeof selected?.value === "object" &&
            selected.value.type === "AssignmentPattern"
          ) {
            const fallback = statefulCallee(binding.path, selected.value.right, seen);
            if (fallback) imported = { name: fallback.name, safe: false };
          }
          if (imported && property?.evalRisk)
            reject("stateful inline action object is exposed to direct eval");
          if (imported)
            return {
              name: imported.name,
              safe:
                imported.safe &&
                (property?.safe ?? true) &&
                binding.constant &&
                binding.kind === "const" &&
                (pattern?.type !== "ObjectPattern" || !!property),
            };
          return;
        }
        if (!callee || !["MemberExpression", "OptionalMemberExpression"].includes(callee.type))
          return;
        const name = propertyName(callee);
        if (!name) return;
        if (name === "call" || name === "apply" || name === "bind") {
          const imported = statefulCallee(path, callee.object, seen);
          if (imported) return { name: imported.name, safe: false };
        }
        const binding =
          callee.object?.type === "Identifier" && callee.object.name
            ? path.scope.getBinding(callee.object.name)
            : undefined;
        if (
          name === "statefulFlightAction" &&
          binding?.path.node.type === "ImportNamespaceSpecifier" &&
          binding.path.parentPath?.node.source?.value === functionsId &&
          binding.path.node.local?.name
        )
          return { name: `${binding.path.node.local.name}.statefulFlightAction`, safe: true };
        const property = objectProperty(path, callee.object, name);
        if (property) {
          const imported = statefulCallee(property.path, property.value, seen);
          if (imported && property.evalRisk)
            reject("stateful inline action object is exposed to direct eval");
          if (imported) return { name: imported.name, safe: imported.safe && property.safe };
        }
        if (binding) {
          const assigned = assignedHelpers.find(
            (entry) =>
              originalBinding(entry.binding) === originalBinding(binding) &&
              (entry.name === undefined || entry.name === name),
          );
          if (assigned) {
            return {
              name: assigned.helper,
              safe: false,
              evalRisk: directEvals.some(
                (call) =>
                  call.scope.getBinding(callee.object!.name!) === binding ||
                  call.scope.getBinding(assigned.binding.path.node.id?.name ?? "") ===
                    assigned.binding,
              ),
            };
          }
        }
      };
      owner.traverse({
        AssignmentExpression(assignment) {
          const helper = statefulCallee(assignment, assignment.node.right);
          if (!helper) return;
          let assigned = unwrap(assignment.node.left);
          if (
            !assigned ||
            !["MemberExpression", "OptionalMemberExpression"].includes(assigned.type)
          )
            return;
          const name = propertyName(assigned);
          while (
            assigned &&
            ["MemberExpression", "OptionalMemberExpression"].includes(assigned.type)
          )
            assigned = unwrap(assigned.object);
          if (assigned?.type !== "Identifier" || !assigned.name) return;
          const binding = assignment.scope.getBinding(assigned.name);
          if (binding) assignedHelpers.push({ binding, name, helper: helper.name });
        },
      });
      let providerReturnsStatefulAction = true;
      let providerReturns = 0;
      owner.traverse({
        ReturnStatement(statement) {
          let parent = statement.parentPath;
          while (parent && parent !== owner && !parent.node.type.includes("Function"))
            parent = parent.parentPath;
          if (parent !== owner) return;
          providerReturns++;
          const value = unwrap(statement.node.argument);
          const helper =
            value?.type === "CallExpression" && statefulCallee(statement, value.callee);
          const argument = value?.arguments?.length === 1 && unwrap(value.arguments[0]);
          if (
            !helper ||
            !helper.safe ||
            !argument ||
            argument.type !== "Identifier" ||
            !argument.name ||
            statement.scope.getBinding(argument.name) !== declarationBinding
          )
            providerReturnsStatefulAction = false;
        },
      });
      providerReturnsStatefulAction &&= providerReturns > 0 && count === 0;
      let escapedHelper = false;
      const unprovenHelperCallee = (
        path: ScopePath,
        callee: SyntaxNode | null | undefined,
        seen = new Set<ScopePath>(),
      ): boolean => {
        callee = unwrap(callee);
        if (escapedHelper) return true;
        if (statefulCallee(path, callee)) return true;
        if (callee && ["CallExpression", "OptionalCallExpression"].includes(callee.type)) {
          if (statefulCallee(path, callee.callee)) return false;
          return unprovenHelperCallee(path, callee.callee, seen);
        }
        if (callee && ["MemberExpression", "OptionalMemberExpression"].includes(callee.type)) {
          const object = unwrap(callee.object);
          if (object && ["CallExpression", "OptionalCallExpression"].includes(object.type))
            return unprovenHelperCallee(path, object, seen);
          const name = propertyName(callee);
          const property = name && objectProperty(path, object, name);
          return !!property && unprovenHelperCallee(property.path, property.value, seen);
        }
        if (callee?.type !== "Identifier" || !callee.name) {
          if (!callee) return false;
          let found = false;
          const expression = callee;
          path.traverse({
            ReferencedIdentifier(reference) {
              if (
                providerReturnsStatefulAction &&
                reference.parentPath?.node.type === "CallExpression" &&
                reference.parentPath.node.callee === reference.node &&
                reference.node.name &&
                reference.scope.getBinding(reference.node.name)?.path === owner
              )
                return;
              if (
                reference.node.start >= expression.start &&
                reference.node.end <= expression.end &&
                unprovenHelperCallee(reference, reference.node, seen)
              )
                found = true;
            },
            "MemberExpression|OptionalMemberExpression"(reference) {
              if (
                reference.node.start >= expression.start &&
                reference.node.end <= expression.end &&
                statefulCallee(reference, reference.node)
              )
                found = true;
            },
          });
          return found;
        }
        const binding = path.scope.getBinding(callee.name);
        if (!binding || seen.has(binding.path)) return false;
        seen.add(binding.path);
        let found = binding.constantViolations.some(
          (violation) =>
            violation.node.type === "AssignmentExpression" &&
            unprovenHelperCallee(violation, violation.node.right, new Set(seen)),
        );
        binding.path.traverse({
          ReferencedIdentifier(reference) {
            if (
              statefulCallee(reference, reference.node) ||
              unprovenHelperCallee(reference, reference.node, seen)
            )
              found = true;
          },
          "MemberExpression|OptionalMemberExpression"(reference) {
            if (statefulCallee(reference, reference.node)) found = true;
          },
        });
        return found;
      };
      module.traverse({
        "CallExpression|OptionalCallExpression"(call) {
          if (escapedHelper || statefulCallee(call, call.node.callee)) return;
          if (call.node.arguments?.some((argument) => unprovenHelperCallee(call, argument)))
            escapedHelper = true;
        },
      });
      if (escapedHelper)
        reject("inline action helper escapes analysis; call statefulFlightAction directly");
      let statefulImport: string | undefined;
      const references = declarationBinding.referencePaths.map((reference) => ({
        reference,
        safe: true,
      }));
      const seenReferences = new Set<ScopePath>();
      for (const { reference, safe } of references) {
        if (seenReferences.has(reference)) continue;
        seenReferences.add(reference);
        let expression = reference;
        while (expression.parentPath && unwrap(expression.parentPath.node) === reference.node)
          expression = expression.parentPath;
        let stored = expression;
        while (
          stored.parentPath &&
          (unwrap(stored.parentPath.node) === stored.node ||
            ["ObjectProperty", "ObjectExpression", "ArrayExpression", "SpreadElement"].includes(
              stored.parentPath.node.type,
            ))
        )
          stored = stored.parentPath;
        const declarator = stored.parentPath;
        if (
          declarator?.node.type === "VariableDeclarator" &&
          declarator.node.init === stored.node &&
          ["ObjectPattern", "ArrayPattern"].includes(declarator.node.id?.type ?? "")
        ) {
          const patternNames = (pattern: SyntaxNode | null | undefined): string[] => {
            if (!pattern) return [];
            if (pattern.type === "Identifier") return pattern.name ? [pattern.name] : [];
            if (pattern.type === "ObjectProperty")
              return typeof pattern.value === "object" ? patternNames(pattern.value) : [];
            if (pattern.type === "AssignmentPattern") return patternNames(pattern.left);
            if (pattern.type === "RestElement") return patternNames(pattern.argument);
            return [...(pattern.properties ?? []), ...(pattern.elements ?? [])].flatMap(
              patternNames,
            );
          };
          for (const name of patternNames(declarator.node.id)) {
            const alias: ReturnType<ScopePath["scope"]["getBinding"]> =
              declarator.scope.getBinding(name);
            if (!alias || alias.path !== declarator) continue;
            if (directEvals.some((call) => call.scope.getBinding(name) === alias))
              reject("inline action alias is exposed to direct eval");
            references.push(
              ...alias.referencePaths.map((reference) => ({ reference, safe: false })),
            );
          }
        }
        if (
          declarator?.node.type === "VariableDeclarator" &&
          declarator.node.init === stored.node &&
          declarator.node.id?.type === "Identifier" &&
          declarator.node.id.name
        ) {
          const alias = declarator.scope.getBinding(declarator.node.id.name);
          if (alias?.path === declarator)
            references.push(
              ...alias.referencePaths.map((reference) => ({
                reference,
                safe: safe && stored === expression && alias.constant && alias.kind === "const",
              })),
            );
          if (
            alias &&
            directEvals.some((call) => call.scope.getBinding(declarator.node.id!.name!) === alias)
          )
            reject("inline action alias is exposed to direct eval");
        }
        if (
          declarator?.node.type === "AssignmentExpression" &&
          declarator.node.right === stored.node &&
          declarator.node.left?.type === "Identifier" &&
          declarator.node.left.name
        ) {
          const alias = declarator.scope.getBinding(declarator.node.left.name);
          if (
            alias &&
            directEvals.some((call) => call.scope.getBinding(declarator.node.left!.name!) === alias)
          )
            reject("inline action alias is exposed to direct eval");
          if (alias)
            references.push(
              ...alias.referencePaths.map((reference) => ({ reference, safe: false })),
            );
        }
        if (
          declarator?.node.type === "AssignmentExpression" &&
          declarator.node.right === stored.node
        ) {
          let assigned = unwrap(declarator.node.left);
          while (
            assigned &&
            ["MemberExpression", "OptionalMemberExpression"].includes(assigned.type)
          )
            assigned = unwrap(assigned.object);
          if (assigned?.type === "Identifier" && assigned.name) {
            const alias = declarator.scope.getBinding(assigned.name);
            if (!alias && directEvals.length)
              reject("inline action alias is exposed to direct eval");
            if (
              alias &&
              directEvals.some((call) => call.scope.getBinding(assigned!.name!) === alias)
            )
              reject("inline action alias is exposed to direct eval");
            if (alias)
              references.push(
                ...alias.referencePaths.map((reference) => ({ reference, safe: false })),
              );
          } else if (assigned && directEvals.length) {
            reject("inline action alias is exposed to direct eval");
          }
        }
        for (
          let ancestor = expression.parentPath;
          ancestor && ancestor !== owner;
          ancestor = ancestor.parentPath
        ) {
          if (!["CallExpression", "OptionalCallExpression"].includes(ancestor.node.type)) continue;
          if (getterCallee(ancestor, ancestor.node.callee))
            reject(
              "inline action helper through a getter cannot be proven safe; call the helper directly",
            );
          const imported = statefulCallee(ancestor, ancestor.node.callee);
          if (!imported) {
            if (unprovenHelperCallee(ancestor, ancestor.node.callee))
              reject(
                "inline action helper cannot be proven safe; call statefulFlightAction directly",
              );
            continue;
          }
          if (imported.evalRisk) reject("stateful inline action helper is exposed to direct eval");
          if (!safe || !imported.safe)
            reject(
              "stateful inline action requires a direct helper call and unmodified const aliases",
            );
          if (
            ancestor.node.arguments?.length !== 1 ||
            unwrap(ancestor.node.arguments[0]) !== reference.node
          )
            reject("stateful inline action requires a direct action reference, without wrappers");
          if (count) reject("stateful inline actions cannot capture local bindings");
          statefulImport = imported.name;
          checkedStatefulCalls.add(ancestor.node);
        }
      }
      checkStatefulCalls.push(() =>
        owner.traverse({
          "CallExpression|OptionalCallExpression"(call) {
            if (checkedStatefulCalls.has(call.node)) return;
            const imported = statefulCallee(call, call.node.callee);
            if (!imported) return;
            const callee = unwrap(call.node.callee);
            const bindingHelper =
              callee &&
              ["MemberExpression", "OptionalMemberExpression"].includes(callee.type) &&
              propertyName(callee) === "bind";
            if (bindingHelper && call.node.arguments?.length === 1) return;
            const indirect =
              callee &&
              ["MemberExpression", "OptionalMemberExpression"].includes(callee.type) &&
              (propertyName(callee) === "call" || propertyName(callee) === "bind");
            let argument =
              indirect && call.node.arguments?.length === 2
                ? unwrap(call.node.arguments[1])
                : call.node.arguments?.length === 1 && unwrap(call.node.arguments[0]);
            let argumentPath = call;
            const seen = new Set<ScopePath>();
            while (argument && argument.type === "Identifier" && argument.name) {
              const binding = argumentPath.scope.getBinding(argument.name);
              if (!binding || seen.has(binding.path)) break;
              if (binding.scope.path.node.type === "Program") return;
              if (
                !binding.constant ||
                binding.kind !== "const" ||
                binding.path.node.type !== "VariableDeclarator"
              )
                break;
              seen.add(binding.path);
              argumentPath = binding.path;
              argument = unwrap(binding.path.node.init);
            }
            if (
              argument &&
              ["MemberExpression", "OptionalMemberExpression"].includes(argument.type) &&
              propertyName(argument) &&
              argument.object?.type === "Identifier" &&
              argument.object.name &&
              argumentPath.scope.getBinding(argument.object.name)?.path.node.type ===
                "ImportNamespaceSpecifier"
            )
              return;
            if (imported.evalRisk)
              reject("stateful inline action helper is exposed to direct eval");
            reject(
              "stateful inline action identity is ambiguous; pass an unmodified action directly",
            );
          },
        }),
      );
      if (arrow) {
        if (statefulImport) return reject("stateful inline arrow actions are not supported");
        if (count > 32) return reject("too many captured arguments");
        const parameter = ast.tokens.find(
          ({ start, type }) =>
            start >= (action.node.typeParameters?.end ?? action.node.start + 5) && !!type.label,
        );
        if (parameter?.type.label !== "(")
          return reject("inline arrow action parameters must be parenthesized");
        const prefix = [...captures].join(", ");
        const declaration =
          `const ${hoisted} = ` +
          contents.slice(start, parameter.end) +
          prefix +
          (count && action.node.params?.length ? ", " : "") +
          contents.slice(parameter.end, path.node.start) +
          contents.slice(path.node.end, end) +
          ";";
        needsBind = true;
        edits.push({ start, end, text: `${bind}(${hoisted}${count ? `, ${prefix}` : ""})` });
        arrowDeclarations.push(`${declaration}\n${register}(${target}, ${hoisted}, ${count});`);
        return;
      }
      if (count) {
        if (count > 32) return reject("too many captured arguments");
        if (declarationBinding.referencePaths.some((reference) => reference.node.start < start)) {
          return reject("captured action is referenced before its declaration");
        }
        if (
          declarationBinding.referencePaths.some((reference) => {
            let ancestor = reference.parentPath;
            while (ancestor && ancestor !== owner) {
              if (
                [
                  "FunctionDeclaration",
                  "FunctionExpression",
                  "ArrowFunctionExpression",
                  "ObjectMethod",
                  "ClassMethod",
                  "ClassPrivateMethod",
                ].includes(ancestor.node.type)
              )
                return true;
              ancestor = ancestor.parentPath;
            }
            return false;
          })
        )
          return reject("captured action is referenced from a nested function");
        const parameter = ast.tokens.find(
          ({ start, type }) =>
            start >= (action.node.typeParameters?.end ?? actionName.end) && type.label === "(",
        )!.end;
        const prefix = [...captures].join(", ");
        const declaration =
          contents.slice(start, actionName.start) +
          hoisted +
          contents.slice(actionName.end, parameter) +
          prefix +
          (action.node.params?.length ? ", " : "") +
          contents.slice(parameter, path.node.start) +
          contents.slice(path.node.end, end);
        needsBind = true;
        capturedNamedAction = true;
        edits.push({
          start,
          end,
          text: `const ${actionName.name} = ${bind}(${hoisted}, ${prefix});`,
        });
        declarations.push({
          definition: declaration,
          registration: `${register}(${target}, ${hoisted}, ${count});`,
          stateful: "",
        });
        return;
      }
      const declaration =
        contents.slice(start, actionName.start) +
        hoisted +
        contents.slice(actionName.end, path.node.start) +
        contents.slice(path.node.end, end);
      const first = (ownerBody.node.body as SyntaxNode[])[0]!.start;
      namedOwners.add(first);
      edits.push({ start, end, text: "" });
      edits.push({ start: first, end: first, text: `var ${actionName.name} = ${hoisted};\n` });
      declarations.push({
        definition: declaration,
        registration: `${register}(${target}, ${hoisted});`,
        stateful: statefulImport ? `\n${statefulImport}(${hoisted});` : "",
      });
    },
  });
  for (const check of checkStatefulCalls) check();
  if (!declarations.length && !arrowDeclarations.length)
    return reject("no supported action declaration found");
  const runtimeImport =
    `import { registerFlightFileFunction as ${register}` +
    `${needsBind ? `, bindFlightFileFunction as ${bind}` : ""} } from ${literal(functionsId)};\n`;
  let earlyRegistration = false;
  if (
    arrowDeclarations.length ||
    capturedNamedAction ||
    declarations.some(({ stateful }) => stateful)
  ) {
    if (exportedHoistedFunction && (arrowDeclarations.length || capturedNamedAction))
      return reject(
        "inline actions requiring early registration cannot coexist with exported hoisted functions",
      );
    const first = ast.program.body[0]!.start;
    let earlyDeclarations: string[];
    if (exportedHoistedFunction) {
      if (directEvals.length)
        return reject("guarded inline registration is exposed to direct eval");
      const ensure = unique("__forgeEnsureFlightRegistration");
      const status = unique("__forgeFlightRegistrationStatus");
      earlyDeclarations = [
        ...declarations.map(({ definition }) => definition),
        `var ${status};\nfunction ${ensure}() {\n` +
          `if (${status} === 2) return;\n` +
          `if (${status}) throw new Error("Forge Flight registration failed or is reentrant");\n` +
          `${status} = 1;\n` +
          declarations.map(({ registration }) => registration).join("\n") +
          `\n${status} = 2;\n}\n${ensure}();`,
      ];
      for (const owner of namedOwners)
        edits.push({ start: owner, end: owner, text: `${ensure}();\n` });
    } else {
      earlyDeclarations = declarations.map(
        ({ definition, registration }) => `${definition}\n${registration}`,
      );
    }
    for (const declaration of declarations) {
      declaration.definition = "";
      declaration.registration = "";
    }
    edits.push({
      start: first,
      end: first,
      text: `\n${runtimeImport}${arrowDeclarations.concat(earlyDeclarations).join("\n")}\n`,
    });
    earlyRegistration = true;
  }
  let transformed = contents;
  for (const edit of edits.sort(
    (left, right) => right.start - left.start || right.end - left.end,
  )) {
    transformed = transformed.slice(0, edit.start) + edit.text + transformed.slice(edit.end);
  }
  transformed +=
    `\n${earlyRegistration ? "" : runtimeImport}` +
    declarations
      .map(({ definition, registration, stateful }) =>
        [definition, registration + stateful].filter(Boolean).join("\n"),
      )
      .join("\n");
  return {
    kind: "inline" as const,
    exports: new Map<string, string>(),
    forwards: new Map<string, { source: string; name: string }>(),
    contents: transformed,
  };
}

export function lowerFlightServerFile(
  file: string,
  contents: string,
  parse: FlightParser & { loadScope?: () => FlightTraverse },
  targetId: (name: string) => string,
) {
  if (!contents.includes("use server")) return;
  const ast = parse(contents, {
    sourceType: "module",
    sourceFilename: file,
    plugins: [
      ...(/\.[cm]?tsx?$/.test(file) ? ["typescript"] : []),
      ...(/\.[jt]sx$/.test(file) ? ["jsx"] : []),
    ],
    createParenthesizedExpressions: true,
    tokens: true,
  });
  const { program, tokens } = ast;
  const fileServer = program.directives.some((node) => isDirective(node, "use server"));
  const client = program.directives.some((node) => isDirective(node, "use client"));
  if (hasNestedServerDirective(program.body)) {
    if (fileServer || client) {
      throw new Error(
        `Forge TanStack Start: inline Flight use server requires a provider module: ${file}`,
      );
    }
    return lowerInlineFlightAction(file, contents, ast, parse.loadScope, targetId);
  }
  if (!fileServer) return;
  if (client) {
    throw new Error(
      `Forge TanStack Start: Flight module cannot use both use client and use server: ${file}`,
    );
  }
  const unsupported = (reason: string): never => {
    throw new Error(
      `Forge TanStack Start: unsupported Flight use server export in ${file}: ${reason}`,
    );
  };
  const identifierNames = new Set(
    tokens.filter(({ type }) => type.label === "name").map(({ value }) => value),
  );
  const unique = (name: string) => {
    while (identifierNames.has(name) || bindings.has(name)) name += "_";
    return name;
  };
  const bindings = new Set<string>();
  const exposed = new Map<string, string>();
  const forwards = new Map<string, { source: string; name: string }>();
  let defaultBinding: string | undefined;
  const edits: { start: number; end: number; text: string }[] = [];
  const define = (declaration: SyntaxNode, exported: boolean) => {
    if (
      declaration.type === "TSInterfaceDeclaration" ||
      declaration.type === "TSTypeAliasDeclaration"
    )
      return;
    if (
      declaration.type === "FunctionDeclaration" &&
      declaration.id?.name &&
      asyncFunction(declaration)
    ) {
      bindings.add(declaration.id.name);
      if (exported) exposed.set(declaration.id.name, declaration.id.name);
      return;
    }
    if (
      declaration.type === "VariableDeclaration" &&
      declaration.kind === "const" &&
      !declaration.declare
    ) {
      for (const { id, init } of declaration.declarations ?? []) {
        if (id?.type === "Identifier" && id.name && asyncFunction(init)) {
          bindings.add(id.name);
          if (exported) exposed.set(id.name, id.name);
        } else if (exported) unsupported("expected a const initialized with an async function");
      }
      return;
    }
    if (exported) unsupported("expected a top-level async function or const async initializer");
  };
  for (const statement of program.body) {
    if (statement.exportKind === "type") continue;
    if (statement.type === "ExportAllDeclaration")
      unsupported("wildcard exports are not supported");
    if (
      statement.type === "TSExportAssignment" ||
      statement.type === "TSNamespaceExportDeclaration"
    ) {
      unsupported("expected an ES module action export");
    }
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.declaration) define(statement.declaration, true);
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.exportKind === "type") continue;
        const name = specifier.local?.name ?? unsupported("expected an explicit named export");
        const exported =
          specifier.exported?.name ?? unsupported("expected an identifier export name");
        if (statement.source) {
          if (statement.attributes?.length)
            unsupported("forwarding exports cannot have import attributes");
          const source = statement.source.value;
          if (
            typeof source !== "string" ||
            !/^(?:\.\.?\/)+(?:(?!\.)[\w.$-]+\/)*(?!\.)[\w.$-]+\.[jt]sx?$/.test(source)
          ) {
            unsupported("forwarding exports require an explicit relative script source");
          } else {
            forwards.set(exported, { source, name });
          }
        } else {
          exposed.set(exported, name);
        }
      }
    } else if (statement.type === "ExportDefaultDeclaration" && statement.declaration) {
      const declaration = statement.declaration;
      if (declaration.type === "TSInterfaceDeclaration") continue;
      if (!asyncFunction(declaration)) unsupported("default export must be an async function");
      const name =
        (declaration.type === "FunctionDeclaration" && declaration.id?.name) ||
        unique("__forgeDefaultFlightFile");
      bindings.add(name);
      defaultBinding = name;
      exposed.set("default", name);
      if (declaration.type === "FunctionDeclaration") {
        if (!declaration.id) {
          const keyword = tokens.find(
            ({ start, type }) => start >= declaration.start && type.label === "function",
          )!;
          edits.push({ start: keyword.end, end: keyword.end, text: ` ${name}` });
        }
      } else {
        edits.push({
          start: statement.start,
          end: declaration.start,
          text: `const { default: ${name} } = { default: `,
        });
        edits.push({
          start: declaration.end,
          end: declaration.end,
          text: ` }; export default ${name};`,
        });
      }
    } else {
      define(statement, false);
    }
  }
  if (!exposed.size && !forwards.size) unsupported("expected at least one runtime action export");
  const targets = new Map<string, string>();
  for (const [name, local] of exposed) {
    if (!bindings.has(local))
      unsupported(`${name} must refer to a top-level async function or const async initializer`);
    if (!targets.has(local))
      targets.set(local, targetId(local === defaultBinding ? "default" : local));
  }
  let transformed = contents;
  for (const { start, end, text } of edits.reverse()) {
    transformed = transformed.slice(0, start) + text + transformed.slice(end);
  }
  const binding = unique("__forgeRegisterFlightFile");
  return {
    kind: "file" as const,
    exports: new Map([...exposed].map(([name, local]) => [name, targets.get(local)!])),
    forwards,
    contents: targets.size
      ? `${transformed}\nimport { registerFlightFileFunction as ${binding} } from ${literal(functionsId)};\n${[...targets].map(([local, id]) => `${binding}(${literal(id)}, ${local});`).join("\n")}`
      : transformed,
  };
}

export function flightReferenceSource(id: string, names: readonly string[]) {
  const token = `forge:${id}`;
  if (
    !names.length ||
    new Set(names).size !== names.length ||
    names.some((name) => !/^[$\w]+$/.test(name) || /^\d/.test(name))
  ) {
    throw new Error(`Invalid Flight export list: ${id}`);
  }
  return `import { createClientReference } from "${parcel}/server.node";\n${names
    .map(
      (name, index) =>
        `const ref${index} = createClientReference(${literal(token)}, ${literal(name)}, [${literal(token)}]); export { ref${index} as ${name} };`,
    )
    .join("\n")}`;
}

export const browserStylesheetLoader = `const forgeStylesheets = new Map();
function forgeLoadStylesheet(href) {
  if (forgeStylesheets.has(href)) return forgeStylesheets.get(href);
  const url = new URL(href, location.href).href;
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find(link => link.href === url);
  const link = existing ? existing.cloneNode(false) : document.createElement("link");
  const ready = new Promise((resolve, reject) => {
    link.addEventListener("load", () => { existing?.remove(); resolve(); }, { once: true });
    link.addEventListener("error", () => {
      forgeStylesheets.delete(href);
      link.remove();
      reject(new Error("Start stylesheet failed: " + href));
    }, { once: true });
  });
  forgeStylesheets.set(href, ready);
  link.rel = "stylesheet";
  const styleNonces = new Set([...document.querySelectorAll('style[nonce], link[rel="stylesheet"][nonce]')].map(style => style.nonce).filter(Boolean));
  const nonce = existing ? existing.nonce : (styleNonces.size === 1 ? [...styleNonces][0] : undefined);
  if (nonce) link.nonce = nonce;
  link.href = href;
  if (existing) existing.after(link); else document.head.append(link);
  return ready;
}`;

export function createTanStackFlightModules({
  root,
  boundaries,
  assetBase = "/assets/",
  publicRender = false,
  publicComposite = false,
  tanstackRscDir,
  actionEndpoint,
  loadServerReferences,
  nativeForms,
  refresh,
  generation,
}: {
  root: string;
  boundaries: readonly FlightBoundary[];
  assetBase?: string;
  publicRender?: boolean;
  publicComposite?: boolean;
  tanstackRscDir?: string;
  actionEndpoint?: string;
  loadServerReferences?: (path: string) => Promise<ReadonlyMap<string, string> | undefined>;
  nativeForms?: ReadonlyMap<string, string>;
  refresh?: boolean;
  generation?: string;
}) {
  root = resolve(root);
  if (!/^\/(?:[\w-]+\/)*$/.test(assetBase)) throw new Error("Invalid Flight asset base");
  const fileNamespace = generation ? `forge:file:${generation}` : "forge:file";
  const actionNamespace = generation ? `forge:action:${generation}` : "forge:action";
  const references = new Map<string, string>();
  const entries = new Map<
    string,
    { artifact: string; browser: string; deps: { js: readonly string[]; css: readonly string[] } }
  >();
  const artifacts = new Set<string>();
  for (const boundary of boundaries) {
    const path = resolve(root, boundary.source);
    const within = relative(root, path);
    if (!within || within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) {
      throw new Error(`Flight boundary is outside the root: ${path}`);
    }
    const token = `forge:${boundary.id}`;
    if (!/^[\w-]+$/.test(boundary.id))
      throw new Error(`Invalid Flight boundary ID: ${boundary.id}`);
    const artifact = boundary.artifact;
    if (!/^[\w-]+\.m?js$/.test(artifact)) throw new Error(`Invalid Flight artifact: ${artifact}`);
    if (references.has(path) || entries.has(token) || artifacts.has(artifact.toLowerCase())) {
      throw new Error(`Duplicate Flight boundary or artifact: ${boundary.id}`);
    }
    references.set(path, flightReferenceSource(boundary.id, boundary.exports));
    const browser = assetBase + artifact;
    const deps = {
      js: [...new Set([browser, ...(boundary.deps?.js ?? [])])],
      css: [...new Set(boundary.deps?.css ?? [])],
    };
    if (
      [...deps.js, ...deps.css].some(
        (href) =>
          !href.startsWith(assetBase) || !/^\/(?:[\w-]+\/)*[\w.-]+\.(?:m?js|css)$/.test(href),
      )
    ) {
      throw new Error(`Invalid Flight asset dependency: ${boundary.id}`);
    }
    entries.set(token, { artifact, browser, deps });
    artifacts.add(artifact.toLowerCase());
  }

  function decoder(isSsr: boolean): string {
    const manifest = [...entries]
      .map(
        ([token, entry]) => `[${literal(token)}, {
      url: ${isSsr ? `new URL(${literal(`./${entry.artifact}`)}, import.meta.url).href` : literal(entry.browser)},
      deps: ${literal(entry.deps)}
    }]`,
      )
      .join(",\n");
    return `import * as codec from "${parcel}/client.${isSsr ? "node" : "browser"}";
${
  isSsr
    ? `import { AsyncLocalStorage } from "node:async_hooks";
import { types as flightNodeTypes } from "node:util";
${sharedParcelLoader}
const seenByDecode = new AsyncLocalStorage();
let onClientReference;
export function setOnClientReference(callback) { onClientReference = callback; }`
    : ""
}
const entries = new Map([${manifest}]);
const pending = new Map();
const loaded = new Map();
${isSsr ? "" : browserStylesheetLoader}
function resolve(token) {
  const entry = entries.get(token);
  if (!entry) throw new Error("Unknown Flight reference: " + token);
  return entry;
}
function requireModule(token) {
  resolve(token);
  const namespace = loaded.get(token);
  if (!namespace) throw new Error("Flight reference not loaded: " + token);
  return namespace;
}
const hook = Object.assign(requireModule, {
  async load(token) {
    const { url, deps } = resolve(token);
    ${
      isSsr
        ? `const seen = seenByDecode.getStore();
    if (seen && !seen.has(token)) {
      seen.add(token);
      onClientReference?.({ id: token, deps: { js: [...deps.js], css: [...deps.css] } });
    }`
        : ""
    }
    if (!pending.has(token)) pending.set(token, ${isSsr ? "import(url)" : "Promise.all([import(url), ...deps.css.map(forgeLoadStylesheet)]).then(([value]) => value)"}.then((value) => { loaded.set(token, value); })${isSsr ? "" : ".catch((error) => { pending.delete(token); throw error; })"});
    await pending.get(token);
  },
  extendImportMap(map) {
    if (Object.keys(map).length) throw new Error("Flight does not accept a wire import map");
  },
  meta: {},
});
${
  isSsr
    ? `const shared = sharedFlightParcel();
for (const token of entries.keys()) {
  if (shared.owners.has(token) || shared.entries.has(token)) throw new Error("Flight Parcel namespace already owned: " + token);
}
for (const token of entries.keys()) shared.entries.set(token, { require: () => requireModule(token), load: () => hook.load(token) });`
    : `if (globalThis.parcelRequire !== undefined) throw new Error("Flight requires an isolated Parcel decoder realm");
globalThis.parcelRequire = hook;`
}
${
  !isSsr && refresh
    ? `
globalThis.__forgeFlightRefreshBoundary = (prefix, token, previous) => {
  if (prefix !== ${literal(assetBase)} || globalThis.parcelRequire !== hook || !previous) return;
  const entry = entries.get(token);
  const current = loaded.get(token);
  if (!entry || entry.deps.css.length || !current) return;
  const [name, ...other] = Object.keys(current);
  if (other.length || current[name] !== previous) return;
  return (namespace) => {
    if (loaded.get(token) !== current || Object.keys(namespace).length !== 1 || !(name in namespace)) return false;
    loaded.set(token, namespace);
    return true;
  };
};`
    : ""
}
${
  !isSsr && actionEndpoint
    ? `${nativeForms?.size ? `const forms = new Map(${literal([...nativeForms])});` : ""}
  codec.setServerCallback(async (id, args) => {
  const form = args.at(-1) instanceof FormData;
  const projectedForm = form && args.length === 2;
  const projectedArgs = form && args.length > 2;
  const fileAction = id.startsWith(${literal(fileNamespace + "#")});
  let values;
  if (projectedForm || projectedArgs) {
    const projected = await projectFlightFormValue(projectedForm ? args[0] : args.slice(0, -1), fileAction ? 260 : 64);
    encodeProjectedFlightFormState(projected);
    values = [projected];
  } else values = projectFlightValues(form ? args.slice(0, -1) : args, true);
  if (form) {
    const fields = new FormData();
    for (const [name, value] of args.at(-1)) if (!name.startsWith("$ACTION_")) fields.append(name, value);
    values = [...values, fields];
  }
  const body = await codec.encodeReply(values);
  if (typeof body !== "string" && !form) throw new Error("Forge Flight only supports text-encoded Server Function arguments");
  if (projectedForm) {
    if (typeof body === "string") throw new Error("Forge Flight requires multipart form encoding");
    body.append("$ACTION_FORGE_PROJECTION", "1");
  }
  if (projectedArgs) {
    if (typeof body === "string") throw new Error("Forge Flight requires multipart form encoding");
    body.append("$ACTION_FORGE_ARGUMENTS", "1");
  }
  const response = await fetch(${nativeForms?.size ? `form && (forms.get(location.pathname) === id || forms.get(location.pathname) + ":forge-state" === id) ? location.pathname : ${literal(actionEndpoint)}` : literal(actionEndpoint)}, {
    method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error",
    headers: { ...(typeof body === "string" ? { "content-type": "text/plain" } : {}), "x-forge-flight-action": id }, body,
  });
  if (!response.ok || response.headers.get("content-type") !== "text/x-component") {
    throw new Error("Forge Flight Server Function request failed: " + response.status);
  }
  const result = await codec.createFromFetch(Promise.resolve(response));
  return (projectedForm || projectedArgs) && response.headers.get("x-forge-flight-form-state") === "1"
    ? decodeFlightFormState(JSON.parse(result)) : result;
});`
    : ""
}
export function createFromReadableStream(stream, options) {
  return ${
    isSsr
      ? `seenByDecode.run(new Set(), () => codec.createFromReadableStream(stream, ${
          actionEndpoint
            ? `globalThis.Bun?.peek && options?.encodeFormAction === undefined
    ? Object.defineProperty(Object.create(options == null ? null : Object(options)), "encodeFormAction", { value: hybridFlightFormEncoder, writable: true, enumerable: true, configurable: true })
    : options`
            : "options"
        }))`
      : "codec.createFromReadableStream(stream, options)"
  };
}
${isSsr ? "" : "export function createFromFetch(response, options) { return codec.createFromFetch(response, options); }"}
${actionEndpoint ? captureProjection + "\nexport { createFlightFormActionEncoder, encodeFlightFormState, decodeFlightFormState };" : ""}
${
  isSsr && actionEndpoint
    ? `
let formEncoderSequence = 0;
const graphFormEncoder = createFlightFormActionEncoder();
const hybridRecords = new WeakMap();
function canInspectFlightGraph(root) {
  const seen = new WeakSet();
  let count = 0;
  function visit(value, depth) {
    if (++count > 16_384 || depth > 64) return false;
    if (!value || typeof value !== "object") return true;
    if (flightNodeTypes.isProxy(value)) return false;
    if (seen.has(value)) return true;
    seen.add(value);
    const prototype = Object.getPrototypeOf(value);
    if (prototype && flightNodeTypes.isProxy(prototype)) return false;
    if (Array.isArray(value) && prototype && prototype !== Array.prototype) {
      const parent = Object.getPrototypeOf(prototype);
      if (parent && flightNodeTypes.isProxy(parent)) return false;
    }
    if (prototype === Map.prototype) {
      for (const [key, item] of Map.prototype.entries.call(value)) if (!visit(key, depth + 1) || !visit(item, depth + 1)) return false;
      return true;
    }
    if (prototype === Set.prototype) {
      for (const item of Set.prototype.values.call(value)) if (!visit(item, depth + 1)) return false;
      return true;
    }
    if (prototype === Date.prototype || prototype === Blob.prototype || prototype === File.prototype ||
        Object.values(flightTypes).some(type => prototype === type.prototype)) return true;
    const keys = Reflect.ownKeys(value);
    if (keys.length > 16_385 - count) return false;
    for (const key of keys) {
      if (key === "length" && Array.isArray(value)) continue;
      const property = Object.getOwnPropertyDescriptor(value, key);
      if (!property || !("value" in property) || !visit(property.value, depth + 1)) return false;
    }
    return true;
  }
  try { return visit(root, 0); } catch { return false; }
}
function hybridFlightFormEncoder(id, bound) {
  const status = Bun.peek.status(bound);
  if (status === "pending") throw bound;
  if (status === "rejected") throw Bun.peek(bound);
  const args = Bun.peek(bound);
  if (!Array.isArray(args)) throw new Error("Invalid Flight form action");
  if (!args.length) return { name: "$ACTION_ID_" + id, method: "POST", encType: "multipart/form-data", data: null };
  if (args.length <= 32 && canInspectFlightGraph(args.length === 1 ? args[0] : args)) {
    try {
      const result = graphFormEncoder(id, bound);
      const prefix = "f" + (formEncoderSequence++).toString(36);
      const data = new FormData();
      for (const [name, value] of result.data) data.append(name.replace("$ACTION_forge:", "$ACTION_" + prefix + ":"), value);
      return { ...result, name: "$ACTION_REF_" + prefix, data };
    } catch (error) {
      if (error instanceof Promise) throw error;
    }
  }
  let actions = hybridRecords.get(bound);
  if (!actions) hybridRecords.set(bound, actions = new Map());
  let record = actions.get(id);
  if (!record) {
    record = {};
    actions.set(id, record);
  }
  if (!record.promise) {
    record.status = "pending";
    record.promise = codec.encodeReply({ id, bound }).then(body => {
      record.value = typeof body === "string" ? [["0", body]] : [...body];
      record.status = "fulfilled";
    }, error => { record.error = error; record.status = "rejected"; });
  }
  if (record.status === "pending") throw record.promise;
  if (record.status === "rejected") throw record.error;
  const prefix = "f" + (formEncoderSequence++).toString(36);
  const data = new FormData();
  for (const [name, value] of record.value) data.append("$ACTION_" + prefix + ":" + name, value);
  return { name: "$ACTION_REF_" + prefix, method: "POST", encType: "multipart/form-data", data };
}`
    : ""
}`;
  }

  function source(graph: FlightGraph, id: string): string {
    if (graph === "rsc" && id === functionsId) {
      return `import { decodeAction, decodeFormState, decodeReply, registerServerActions, registerServerReference, renderToReadableStream } from "${parcel}/server.node"; import { types as flightNodeTypes } from "node:util"; import { encodeReply as encodeNativeFlightReply } from "${parcel}/client.node";
    ${sharedParcelLoader}
const actions = new Map();
const registered = new WeakMap();
const asyncPrototype = Object.getPrototypeOf(async function () {});
const scalar = (value) => value === null || typeof value === "boolean" ||
  typeof value === "string" || Number.isFinite(value);
${captureProjection}
export { createFlightFormActionEncoder, encodeFlightFormState, decodeFlightFormState };
function snapshotFlightResult(root) {
  const seen = new WeakMap();
  const buffers = new WeakMap();
  const formKeys = new Set(Reflect.ownKeys(new FormData()));
  const blobTemplate = new Blob();
  const fileTemplate = new File([], "");
  const blobKeys = new Set(Reflect.ownKeys(blobTemplate));
  const fileKeys = new Set(Reflect.ownKeys(fileTemplate));
  const fileStateKey = [...fileKeys].find(key => {
    const state = Object.getOwnPropertyDescriptor(fileTemplate, key).value;
    return state && typeof state === "object" && Object.hasOwn(state, "name") && Object.hasOwn(state, "lastModified");
  });
  const fileName = Object.getOwnPropertyDescriptor(File.prototype, "name").get;
  const fileModified = Object.getOwnPropertyDescriptor(File.prototype, "lastModified").get;
  const blobType = Object.getOwnPropertyDescriptor(Blob.prototype, "type").get;
  const blobSize = Object.getOwnPropertyDescriptor(Blob.prototype, "size").get;
  const typedPrototype = Object.getPrototypeOf(Uint8Array.prototype);
  let count = 0;
  let textSize = 0;
  let binarySize = 0;
  function addBinary(size) {
    binarySize += size;
    if (binarySize > 65_536) throw new Error("Flight result exceeds inspection limits");
  }
  function copy(value, depth) {
    if (++count > 16_384 || depth > 64) throw new Error("Flight result exceeds inspection limits");
    if (typeof value === "string") {
      textSize += value.length;
      if (textSize > formGraphLimit) throw new Error("Flight result exceeds inspection limits");
    }
    if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
    if (typeof value === "function" || flightNodeTypes.isProxy(value)) throw new Error("Cannot safely inspect Flight result");
    if (seen.has(value)) return seen.get(value);
    function checkOwnKeys(allowed, template) {
      const keys = Reflect.ownKeys(value);
      if (keys.length !== allowed.size) throw new Error("Cannot safely inspect Flight result");
      for (const key of keys) {
        if (!allowed.has(key)) throw new Error("Cannot safely inspect Flight result");
        const property = Object.getOwnPropertyDescriptor(value, key);
        if (!property || !("value" in property) || flightNodeTypes.isProxy(property.value)) throw new Error("Cannot safely inspect Flight result");
        if (template) {
          const expected = Object.getOwnPropertyDescriptor(template, key);
          if (!expected || typeof property.value !== typeof expected.value) throw new Error("Cannot safely inspect Flight result");
          if (key === fileStateKey) {
            const state = property.value;
            if (!state || typeof state !== "object") throw new Error("Cannot safely inspect Flight result");
            const name = Object.getOwnPropertyDescriptor(state, "name");
            const modified = Object.getOwnPropertyDescriptor(state, "lastModified");
            if (!name || !("value" in name) || typeof name.value !== "string" || !modified || !("value" in modified) || typeof modified.value !== "number") throw new Error("Cannot safely inspect Flight result");
          } else if (property.value && typeof property.value === "object" &&
            (Object.getPrototypeOf(property.value) !== Object.getPrototypeOf(expected.value) || Reflect.ownKeys(property.value).length)) throw new Error("Cannot safely inspect Flight result");
        }
      }
    }
    const prototype = Object.getPrototypeOf(value);
    let result;
    if (prototype === File.prototype || prototype === Blob.prototype) {
      const template = prototype === File.prototype ? fileTemplate : blobTemplate;
      checkOwnKeys(prototype === File.prototype ? fileKeys : blobKeys, template);
      const name = prototype === File.prototype ? fileName.call(value) : undefined;
      if (typeof name === "string" && !name.isWellFormed()) throw new InvalidFlightFileName("Invalid Flight File name");
      if (typeof name === "string") copy(name, depth + 1);
      addBinary(blobSize.call(value));
      result = typeof name === "string"
        ? new File([value], name, { type: blobType.call(value), lastModified: fileModified.call(value) })
        : new Blob([value], { type: blobType.call(value) });
    } else if (prototype === FormData.prototype) {
      checkOwnKeys(formKeys);
      result = new FormData();
      seen.set(value, result);
      for (const [key, item] of FormData.prototype.entries.call(value)) {
        FormData.prototype.append.call(result, copy(key, depth + 1), copy(item, depth + 1));
      }
    } else if (prototype === Map.prototype || prototype === Set.prototype) {
      checkOwnKeys(new Set());
      result = prototype === Map.prototype ? new Map() : new Set();
      seen.set(value, result);
      if (prototype === Map.prototype) {
        for (const [key, item] of Map.prototype.entries.call(value)) {
          Map.prototype.set.call(result, copy(key, depth + 1), copy(item, depth + 1));
        }
      } else for (const item of Set.prototype.values.call(value)) Set.prototype.add.call(result, copy(item, depth + 1));
    } else if (prototype === Date.prototype) {
      checkOwnKeys(new Set());
      result = new Date(Date.prototype.getTime.call(value));
    } else if (Object.values(flightTypes).some(type => prototype === type.prototype)) {
      const byteLength = Object.getOwnPropertyDescriptor(typedPrototype, "byteLength").get.call(value);
      if (byteLength > 16_384) throw new Error("Flight result exceeds inspection limits");
      const keys = Reflect.ownKeys(value);
      const length = Object.getOwnPropertyDescriptor(typedPrototype, "length").get.call(value);
      if (keys.length !== length) throw new Error("Cannot safely inspect Flight result");
      const buffer = Object.getOwnPropertyDescriptor(typedPrototype, "buffer").get.call(value);
      if (Object.getPrototypeOf(buffer) !== ArrayBuffer.prototype || Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength").get.call(buffer) > 65_536) throw new Error("Flight result exceeds inspection limits");
      if (!buffers.has(buffer)) {
        addBinary(Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "byteLength").get.call(buffer));
        buffers.set(buffer, ArrayBuffer.prototype.slice.call(buffer, 0));
      }
      const offset = Object.getOwnPropertyDescriptor(typedPrototype, "byteOffset").get.call(value);
      const constructor = Object.values(flightTypes).find(type => prototype === type.prototype);
      result = new constructor(buffers.get(buffer), offset, length);
    } else if (prototype === Object.prototype || prototype === Array.prototype || prototype === null) {
      if (prototype === Array.prototype && Object.getOwnPropertyDescriptor(value, "length").value > 16_384) throw new Error("Flight result exceeds inspection limits");
      const keys = Reflect.ownKeys(value);
      if (keys.length > 16_384 - count) throw new Error("Flight result exceeds inspection limits");
      result = prototype === Array.prototype ? [] : Object.create(prototype);
      seen.set(value, result);
      for (const key of keys) {
        const property = Object.getOwnPropertyDescriptor(value, key);
        if (!property || !("value" in property) || typeof key !== "string") throw new Error("Cannot safely inspect Flight result");
        copy(key, depth + 1);
        Object.defineProperty(result, key, { ...property, value: copy(property.value, depth + 1) });
      }
    } else throw new Error("Cannot safely inspect Flight result");
    seen.set(value, result);
    return result;
  }
  return copy(root, 0);
}
function compatibleCaptures(values) {
  const active = new WeakSet();
  const complete = new WeakSet();
  function visit(value, depth) {
    if (typeof value === "number") return true;
    if (typeof value === "bigint") return String(value).length <= 300;
    if (scalar(value)) return true;
    if (!value || typeof value !== "object" || depth > 260 || active.has(value)) return false;
    if (complete.has(value)) return true;
    const array = Array.isArray(value);
    if (Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)) return false;
    active.add(value);
    const keys = Reflect.ownKeys(value);
    if (array && (keys.length !== value.length + 1 || keys[keys.length - 1] !== "length")) return false;
    for (const key of keys) {
      if (array && key === "length") continue;
      if (typeof key !== "string" || key.includes(":") || key === "__proto__" || key === "constructor" || key === "prototype") return false;
      const property = Object.getOwnPropertyDescriptor(value, key);
      if (!property || !property.enumerable || !("value" in property) || !visit(property.value, depth + 1)) return false;
    }
    active.delete(value);
    complete.add(value);
    return true;
  }
  if (!values.every(value => visit(value, 0))) return false;
  const paths = new WeakMap([[values, "$0"]]);
  let root = true;
  const encoded = JSON.stringify(values, function (key, value) {
    if (value && typeof value === "object") {
      if (root) { root = false; return value; }
      const path = paths.get(value);
      if (path !== undefined) return path;
      paths.set(value, paths.get(this) + ":" + key);
      return value;
    }
    if (typeof value === "string") return value.startsWith("$") ? "$" + value : value;
    if (typeof value === "bigint") return "$n" + value;
    if (typeof value === "number") {
      if (Object.is(value, -0)) return "$-0";
      if (!Number.isFinite(value)) return "$" + value;
    }
    return value;
  });
  return new TextEncoder().encode(encoded).byteLength <= 16_384;
}
function compatibleModel(model, captures) {
  if (!Array.isArray(model) || model.length < captures || model.length > captures + 32) return false;
  const completed = new Set();
  function visit(value, path, depth) {
    if (typeof value === "string") {
      return !value.startsWith("$") || value.startsWith("$$") || completed.has(value) ||
        ["$-0", "$NaN", "$Infinity", "$-Infinity"].includes(value) ||
        (value.startsWith("$n") && /^(?:0|[1-9][0-9]{0,299}|-[1-9][0-9]{0,298})$/.test(value.slice(2)));
    }
    if (scalar(value)) return true;
    if (!value || typeof value !== "object" || depth > 260) return false;
    for (const [key, child] of Object.entries(value)) {
      if (key.includes(":") || key === "__proto__" || key === "constructor" || key === "prototype" ||
          !visit(child, path + ":" + key, depth + 1)) return false;
    }
    completed.add(path);
    return true;
  }
  return model.every((value, index) => index < captures
    ? visit(value, "$0:" + index, 0)
    : scalar(value) && (typeof value !== "string" || !value.startsWith("$") || value.startsWith("$$") ||
      ["$-0", "$NaN", "$Infinity", "$-Infinity"].includes(value) || /^\\$n(?:0|[1-9][0-9]{0,299}|-[1-9][0-9]{0,298})$/.test(value)));
}
let sealed = false;
let ownedNamespaces;
let sharedOwners;
function register(moduleId, name, fn, captures = 0) {
  const id = moduleId + "#" + name;
  if (sealed || actions.has(id) ||
      typeof fn !== "function" || Object.getPrototypeOf(fn) !== asyncPrototype || registered.has(fn)) {
    throw new Error("Forge Flight requires a unique top-level async Server Function registration");
  }
  actions.set(id, { action: registerServerReference(fn, moduleId, name), captures });
  registered.set(fn, { captures, moduleId, name });
  return fn;
}
export function statefulFlightAction(fn) {
  const entry = registered.get(fn);
  if (!entry || entry.captures) throw new Error("Forge Flight requires a registered action without captures");
  if (!entry.stateful) {
    if (sealed) throw new Error("Forge Flight stateful actions must be registered before sealing");
    entry.stateful = registerServerReference(async (...args) => fn(...args), entry.moduleId, entry.name + ":forge-state");
    actions.set(entry.moduleId + "#" + entry.name + ":forge-state", { action: entry.stateful, captures: 0, stateful: true });
  }
  return entry.stateful;
}
export function registerFlightServerFunction(name, fn) {
  if (typeof name !== "string" || !/^[\\w-]{1,64}$/.test(name)) {
    throw new Error("Forge Flight requires a unique top-level async Server Function registration");
  }
  return register(${literal(actionNamespace)}, name, fn);
}
export function registerFlightFileFunction(name, fn, captures = 0) {
  if (typeof name !== "string" || !/^[a-f0-9]{24}$/.test(name)) {
    throw new Error("Forge Flight requires a valid file Server Function target");
  }
  return register(${literal(fileNamespace)}, name, fn, captures);
}
export function bindFlightFileFunction(fn, ...captures) {
  const entry = registered.get(fn);
  if (!entry || entry.captures !== captures.length) {
    throw new Error("Forge Flight only supports compatible plain-data or supported rich inline action captures");
  }
  let projected;
  try { projected = projectFlightValues(captures); }
  catch (cause) { throw new Error("Forge Flight only supports compatible plain-data or supported rich inline action captures: " + cause.message); }
  if (!compatibleCaptures(projected)) {
    throw new Error("Forge Flight only supports compatible plain-data or supported rich inline action captures");
  }
  const reference = registerServerReference(async (...args) => fn(...captures, ...args.slice(captures.length)), entry.moduleId, entry.name);
  return reference.bind(null, ...projected);
}
export function sealFlightServerFunctions() {
  if (sealed) return;
  const shared = sharedFlightParcel();
  const namespaces = new Map();
  for (const [id, entry] of actions) {
    const index = id.lastIndexOf("#");
    const namespace = id.slice(0, index);
    if (!namespaces.has(namespace)) namespaces.set(namespace, Object.create(null));
    namespaces.get(namespace)[id.slice(index + 1)] = entry.action;
  }
  for (const namespace of namespaces.keys()) {
    if (shared.owners.has(namespace) || shared.entries.has(namespace)) throw new Error("Forge Flight server namespace already owned: " + namespace);
  }
  for (const [namespace, exports] of namespaces) {
    shared.owners.set(namespace, exports);
    shared.manifest[namespace] = [];
  }
  registerServerActions(shared.manifest);
  ownedNamespaces = namespaces;
  sharedOwners = shared;
  sealed = true;
}
function ownsFlightAction(id) {
  const current = globalThis.parcelRequire;
  const shared = current?.[Symbol.for("forge.flight.server-owners")];
  if (!shared) return !sealed;
  const namespace = typeof id === "string" ? id.slice(0, id.lastIndexOf("#")) : "";
  return sealed && shared === sharedOwners && current === shared.hook &&
    shared.owners.get(namespace) === ownedNamespaces.get(namespace) && ownedNamespaces.has(namespace);
}
async function readFlightBody(request, limit) {
  const reader = request.body.getReader();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 10_000);
  const abort = AbortSignal.any([request.signal, timeout.signal]);
  let rejectRead;
  const cancel = () => {
    void reader.cancel().catch(() => {});
    rejectRead?.(abort.reason);
  };
  abort.addEventListener("abort", cancel, { once: true });
  try {
    if (abort.aborted) { cancel(); return { status: 408 }; }
    const bytes = new Uint8Array(limit);
    let size = 0;
    for (;;) {
      const { done, value } = await new Promise((resolve, reject) => {
        rejectRead = reject;
        reader.read().then(resolve, reject);
      });
      rejectRead = undefined;
      abort.throwIfAborted();
      if (done) return { bytes: bytes.subarray(0, size) };
      if (size + value.byteLength > limit) {
        bytes.set(value.subarray(0, limit - size), size);
        cancel();
        return { status: 413, bytes };
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } catch { return { status: abort.aborted ? 408 : 400 }; }
  finally {
    rejectRead = undefined;
    clearTimeout(timer);
    abort.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
${`
const forms = new Map(${literal([...(nativeForms ?? [])])});
const formLimit = 65_536;
const formError = (status) => new Response(null, { status, headers: { "cache-control": "no-store" } });
const validFormKey = (key) => typeof key === "string" && key.length <= 2048 && (key.startsWith("p") || /^k\\d{1,32}$/.test(key));
async function decodeFlightFormGraph(metadata, prefix, reference, key, id, direct = false) {
  const multiple = metadata.has(prefix + "forge-args-v1");
  const graph = metadata.get(prefix + (multiple ? "forge-args-v1" : "forge-state-v1"));
  if (typeof graph !== "string" || new TextEncoder().encode(graph).byteLength > 32_768 || metadata.size !== (direct ? 3 : 4) ||
      !metadata.has(reference) || metadata.has("$ACTION_KEY") === direct || !metadata.has(prefix + "0")) throw new Error("Invalid form graph metadata");
  const previous = decodeFlightFormState(JSON.parse(graph), false);
  if (multiple && (!Array.isArray(previous) || previous.length < 2 || previous.length > 32)) throw new Error("Invalid form graph arguments");
  const bound = multiple ? previous : [previous];
  await encodeFlightFormState(bound);
  if (!direct) await encodeFlightFormState([bound[bound.length - 1], key, id, bound.length - 1]);
  return bound;
}
async function decodeFormBound(metadata, prefix, key, id, direct = false) {
  const parts = new FormData();
  const models = new Map();
  for (const [name, value] of metadata) {
    if (!name.startsWith(prefix)) continue;
    const part = name.slice(prefix.length);
    if (!/^(?:0|[1-9]\\d{0,4})$/.test(part)) throw new Error("Invalid form part");
    parts.append(part, value);
    if (typeof value === "string") models.set(part, JSON.parse(value));
    else if (part === "0" || value.size > 16_384) throw new Error("Invalid form binary");
  }
  const root = models.get("1");
  if (!Array.isArray(root) || root.length > 32 || (!direct && root.length === 0)) throw new Error("Invalid form state");
  if (!direct && root.length === 1 && root[0] === "$undefined" && [...parts.keys()].some(part => part !== "0" && part !== "1")) throw new Error("Invalid form state");
  const active = new Set();
  const complete = new Set();
  let count = 0;
  function visit(value, path, depth) {
    if (++count > 16_384 || depth > 260) throw new Error("Invalid form graph");
    if (typeof value === "string" && value.startsWith("$") && !value.startsWith("$$")) {
      if (value === "$undefined" && (direct || path.includes(":"))) return;
      if (["$-0", "$NaN", "$Infinity", "$-Infinity"].includes(value)) return;
      if (/^\\$n(?:0|-?[1-9]\\d{0,299})$/.test(value)) return;
      if (/^\\$D(?:\\d{4}|[+-]\\d{6})-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z$/.test(value)) {
        const date = new Date(value.slice(2));
        if (Number.isFinite(date.getTime()) && date.toISOString() === value.slice(2)) return;
        throw new Error("Invalid form date");
      }
      const match = /^\\$([QWBOoULlSsGgMm]?)([0-9a-f]{1,5})(:.*)?$/s.exec(value);
      if (!match) throw new Error("Invalid form reference");
      const part = String(parseInt(match[2], 16));
      if (part === "0" || !parts.has(part)) throw new Error("Invalid form reference");
      const binary = "BOoULlSsGgMm".includes(match[1]) && match[1] !== "";
      if (binary) {
        throw new Error("Binary values are not supported in progressive form state");
      }
      if (!models.has(part) || (match[1] && match[3])) throw new Error("Invalid form reference");
      let target = models.get(part);
      let targetPath = "$" + part;
      for (const key of match[3] ? match[3].slice(1).split(":") : []) {
        if (!target || typeof target !== "object" || !Object.hasOwn(target, key)) throw new Error("Invalid form path");
        target = target[key];
        targetPath += ":" + key;
      }
      visit(target, targetPath, depth + 1);
      return;
    }
    if (scalar(value)) return;
    if (!value || typeof value !== "object" || active.has(path)) throw new Error("Invalid form graph");
    if (complete.has(path)) return;
    active.add(path);
    for (const [key, child] of Object.entries(value)) {
      if (key.includes(":") || ["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Invalid form key");
      visit(child, path + ":" + key, depth + 1);
    }
    active.delete(path);
    complete.add(path);
  }
  for (const [part, model] of models) if (part !== "0") visit(model, "$" + part, 0);
  const serialized = JSON.stringify([...models.values()]);
  const markers = new Set(serialized.match(/forge-undefined[0-9]+;/g) ?? []);
  let markerIndex = 0;
  while (markers.has("forge-undefined" + markerIndex + ";")) markerIndex++;
  const marker = "forge-undefined" + markerIndex + ";";
  function preserveUndefined(value) {
    if (value === "$undefined") return marker;
    if (Object.is(value, -0)) return "$-0";
    if (value && typeof value === "object") {
      for (const key of Object.keys(value)) value[key] = preserveUndefined(value[key]);
    }
    return value;
  }
  for (const [part, model] of models) if (part !== "0") parts.set(part, JSON.stringify(preserveUndefined(model)));
  parts.set("0", '["$@1"]');
  const decoded = await decodeReply(parts);
  const bound = await decoded[0];
  if (!Array.isArray(bound) || bound.length !== root.length) throw new Error("Invalid form state");
  const restored = new WeakSet();
  function restoreUndefined(value) {
    if (value === marker) return undefined;
    if (!value || typeof value !== "object" || restored.has(value)) return value;
    restored.add(value);
    if (value instanceof Map) {
      const entries = [...value];
      value.clear();
      for (const [key, item] of entries) value.set(restoreUndefined(key), restoreUndefined(item));
    } else if (value instanceof Set) {
      const entries = [...value];
      value.clear();
      for (const item of entries) value.add(restoreUndefined(item));
    } else if (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) {
      for (const key of Object.keys(value)) value[key] = restoreUndefined(value[key]);
    }
    return value;
  }
  restoreUndefined(bound);
  projectFlightValues([bound], false, () => { throw new Error("Binary values are not supported in bound forms"); }, true);
  await encodeFlightFormState(bound);
  if (!direct) await validateProgressiveFlightState([bound[bound.length - 1], key, id, bound.length - 1]);
  return bound;
}
async function inspectFlightForm(request, boundary) {
  const reader = request.clone().body.getReader();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 10_000);
  const abort = AbortSignal.any([request.signal, timeout.signal]);
  const bytes = new Uint8Array(formLimit);
  const decoder = new TextDecoder("latin1");
  const marker = "\\r\\n--" + boundary;
  let buffer = "\\r\\n";
  let state = "body";
  let size = 0;
  let recognized = false;
  let rejectRead;
  const cancel = () => { void reader.cancel().catch(() => {}); rejectRead?.(abort.reason); };
  abort.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      abort.throwIfAborted();
      const { done, value } = await new Promise((resolve, reject) => {
        rejectRead = reject;
        reader.read().then(resolve, reject);
      });
      rejectRead = undefined;
      if (done) return recognized ? { bytes: bytes.subarray(0, size) } : {};
      const inspected = value.subarray(0, formLimit - size);
      bytes.set(inspected, size);
      size += inspected.byteLength;
      buffer += decoder.decode(inspected, { stream: true });
      for (;;) {
        if (state === "body") {
          const index = buffer.indexOf(marker);
          if (index < 0) { buffer = buffer.slice(-marker.length); break; }
          buffer = buffer.slice(index + marker.length);
          state = "boundary";
        } else if (state === "boundary") {
          if (buffer.length < 2) break;
          if (buffer.startsWith("--")) { buffer = ""; state = "end"; break; }
          if (!buffer.startsWith("\\r\\n")) { state = "body"; continue; }
          buffer = buffer.slice(2);
          state = "headers";
        } else if (state === "headers") {
          const end = buffer.indexOf("\\r\\n\\r\\n");
          if (end < 0) {
            break;
          }
          if (!recognized && /(?:^|\\r\\n)content-disposition:\\s*form-data\\s*;[^\\r\\n]*\\bname=(?:"\\$ACTION_(?:ID_[^"\\r\\n]+|REF_[\\w-]{1,64})"|\\$ACTION_(?:ID_[^\\s;\\r\\n]+|REF_[\\w-]{1,64})(?=[\\s;\\r\\n]|$))/i.test(buffer.slice(0, end))) {
            recognized = true;
          }
          buffer = buffer.slice(end + 4);
          state = "body";
        } else { buffer = ""; break; }
      }
      if (value.byteLength > inspected.byteLength) return recognized ? { status: 413 } : {};
      if (size === formLimit && !recognized) return {};
    }
  } catch { return recognized ? { status: abort.aborted ? 408 : 400 } : {}; }
  finally {
    clearTimeout(timer);
    abort.removeEventListener("abort", cancel);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function dispatchRegisteredNativeForm(request) {
  const type = request.headers.get("content-type") ?? "";
  const match = /^multipart\\/form-data\\s*;\\s*boundary=(?:"([\\w'+.()-]{1,70})"|([\\w'+.()-]{1,70}))$/i.exec(type);
  if (request.method !== "POST" || !match || !request.body) return { handled: false };
  const body = await inspectFlightForm(request, match[1] ?? match[2]);
  if (body.status) return { handled: true, response: formError(body.status) };
  if (!body.bytes) return { handled: false };
  let submitted;
  try { submitted = await new Response(body.bytes, { headers: { "content-type": type } }).formData(); }
  catch { return { handled: true, response: formError(400) }; }
  const metadata = new Map();
  const fields = new FormData();
  let reference;
  let count = 0;
  let invalid = false;
  for (const [name, value] of submitted) {
    if (++count > 128 || name.length > 256) invalid = true;
    if (!name.startsWith("$ACTION_")) { fields.append(name, value); continue; }
    if (metadata.has(name)) invalid = true;
    metadata.set(name, value);
    if (name.startsWith("$ACTION_REF_") && !reference) reference = name;
  }
  if (!metadata.size) return { handled: false };
  if (invalid) return { handled: true, response: formError(400) };
  const fail = (status) => ({ handled: true, response: formError(status) });
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site") return fail(403);
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\\d+$/.test(length) || Number(length) !== body.bytes.byteLength)) return fail(400);
  if (!sealed || globalThis.parcelRequire !== sharedOwners.hook) return fail(400);
  const direct = [...metadata.keys()].find(name => name.startsWith("$ACTION_ID_"));
  if (direct) {
    if (metadata.size !== 1 || metadata.get(direct) !== "") return fail(400);
    const id = direct.slice(11);
    const entry = actions.get(id);
    if (!entry || entry.captures || !ownsFlightAction(id)) return fail(404);
    fields.set(direct, "");
    let action;
    try { action = await decodeAction(fields); }
    catch { return fail(400); }
    if (typeof action !== "function") return fail(400);
    try {
      request.signal.throwIfAborted();
      await action();
      return { handled: true, direct: true };
    } catch { return fail(500); }
  }
  if (!reference || !/^\\$ACTION_REF_[\\w-]{1,64}$/.test(reference) || metadata.get(reference) !== "") return fail(400);
  const key = metadata.get("$ACTION_KEY");
  const boundDirect = !metadata.has("$ACTION_KEY");
  if (!boundDirect && !validFormKey(key)) return fail(400);
  const prefix = "$ACTION_" + reference.slice(12) + ":";
  let action;
  let id;
  let graph = false;
  let previous;
  try {
    const model = JSON.parse(metadata.get(prefix + "0"));
    if (!model || Object.keys(model).length !== 2 || typeof model.id !== "string" || model.bound !== "$@1") return fail(400);
    if ([...metadata.keys()].some(name => name !== reference && name !== "$ACTION_KEY" && !name.startsWith(prefix))) return fail(400);
    id = model.id;
    const entry = actions.get(model.id);
    if (!entry || entry.captures || !ownsFlightAction(id)) return fail(404);
    graph = metadata.has(prefix + "forge-state-v1") || metadata.has(prefix + "forge-args-v1");
    if (graph) {
      previous = await decodeFlightFormGraph(metadata, prefix, reference, key, id, boundDirect);
      action = entry.action;
    } else {
      previous = await decodeFormBound(metadata, prefix, key, id, boundDirect);
      action = entry.action;
    }
    if (typeof action !== "function") return fail(400);
  } catch { return fail(400); }
  try {
    request.signal.throwIfAborted();
    if (boundDirect) {
      await action(...previous, fields);
      return { handled: true, direct: true };
    }
    const prebound = snapshotFlightResult(previous.slice(0, -1));
    const submittedFields = snapshotFlightResult(fields);
    const result = await action(...previous, fields);
    const state = [result, key, id, previous.length - 1];
    await validateProgressiveFlightState(state, true, [...prebound, result], submittedFields);
    return { handled: true, formState: state };
  } catch { return fail(500); }
}
export async function dispatchNativeForm(request) {
  if (request.method !== "POST") return formError(405);
  const url = new URL(request.url);
  const id = forms.get(url.pathname);
  const entry = actions.get(id);
  if (!entry || !ownsFlightAction(id) || (entry.captures && request.headers.get("x-forge-flight-action") !== id)) return formError(404);
  const { action } = entry;
  if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site") return formError(403);
  const actionId = request.headers.get("x-forge-flight-action");
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\\/form-data\\s*;\\s*boundary=(?:"[\\w'+.()-]{1,70}"|[\\w'+.()-]{1,70})$/i.test(type) || !request.body) return formError(415);
  const length = request.headers.get("content-length");
  if (length !== null && !/^\\d+$/.test(length)) return formError(400);
  if (length !== null && Number(length) > formLimit) return formError(413);
  const body = await readFlightBody(request, formLimit);
  if (body.status) return formError(body.status);
  let submitted;
  try {
    if (length !== null && Number(length) !== body.bytes.byteLength) return formError(400);
    submitted = await new Response(body.bytes, { headers: { "content-type": type } }).formData();
  } catch { return formError(400); }
  if (actionId === id || actionId === id + ":forge-state" || submitted.has("$ACTION_FORGE_PROJECTION") || submitted.has("$ACTION_FORGE_ARGUMENTS")) {
    const headers = new Headers(request.headers);
    headers.set("x-forge-flight-action", actionId === id + ":forge-state" ? actionId : id);
    return dispatchFlightServerFunction(new Request(request.url, {
      method: "POST", headers, body: body.bytes, signal: request.signal,
    }));
  }
  if (entry.captures) return formError(404);
  let reference;
  let count = 0;
  const metadata = new Map();
  const fields = new FormData();
  for (const [name, value] of submitted) {
    if (++count > 128 || name.length > 256) return formError(400);
    if (!name.startsWith("$ACTION_")) { fields.append(name, value); continue; }
    if (metadata.has(name)) return formError(400);
    metadata.set(name, value);
    if (name.startsWith("$ACTION_REF_") && !reference) reference = name;
  }
  const direct = metadata.has("$ACTION_ID_" + id) ? "$ACTION_ID_" + id : "$ACTION_ID_" + id + ":forge-state";
  if (metadata.has(direct) && actions.has(direct.slice(11))) {
    if (metadata.size !== 1 || metadata.get(direct) !== "") return formError(400);
    try {
      request.signal.throwIfAborted();
      await action(fields);
      return { direct: true };
    } catch { return formError(500); }
  }
  if (!reference || !/^\\$ACTION_REF_[\\w-]{1,64}$/.test(reference) || metadata.get(reference) !== "") return formError(400);
  const key = metadata.get("$ACTION_KEY");
  const boundDirect = !metadata.has("$ACTION_KEY");
  if (!boundDirect && !validFormKey(key)) return formError(400);
  const prefix = "$ACTION_" + reference.slice(12) + ":";
  let previous;
  let state;
  let graph = false;
  try {
    const model = JSON.parse(metadata.get(prefix + "0"));
    if (!model || Object.keys(model).length !== 2 || (model.id !== id && model.id !== id + ":forge-state") || !actions.has(model.id) || model.bound !== "$@1") return formError(400);
    if ([...metadata.keys()].some(name => name !== reference && name !== "$ACTION_KEY" && !name.startsWith(prefix))) return formError(400);
    graph = metadata.has(prefix + "forge-state-v1") || metadata.has(prefix + "forge-args-v1");
    if (graph) {
      previous = await decodeFlightFormGraph(metadata, prefix, reference, key, model.id, boundDirect);
      state = [null, key, model.id, previous.length - 1];
    } else {
      previous = await decodeFormBound(metadata, prefix, key, model.id, boundDirect);
      if (!boundDirect) {
        const safeMetadata = new FormData();
        safeMetadata.set(reference, "");
        safeMetadata.set("$ACTION_KEY", key);
        for (const [name, value] of metadata) if (name.startsWith(prefix)) safeMetadata.set(name, value);
        state = await decodeFormState(null, safeMetadata);
      }
    }
    if (!boundDirect && (!state || state[2] !== model.id || state[3] !== previous.length - 1)) return formError(400);
  } catch { return formError(400); }
  try {
    request.signal.throwIfAborted();
    if (boundDirect) {
      await action(...previous, fields);
      return { direct: true };
    }
    const prebound = snapshotFlightResult(previous.slice(0, -1));
    const submittedFields = snapshotFlightResult(fields);
    const result = await action(...previous, fields);
    state[0] = result;
    await validateProgressiveFlightState(state, true, [...prebound, result], submittedFields);
    return state;
  } catch { return formError(500); }
}
`}
export async function dispatchFlightServerFunction(request) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const id = request.headers.get("x-forge-flight-action");
  const entry = actions.get(id);
  if (!entry || !ownsFlightAction(id)) return new Response(null, { status: 404 });
  const { action, captures } = entry;
  const type = request.headers.get("content-type") ?? "";
  const multipart = /^multipart\\/form-data\\s*;\\s*boundary=(?:"[\\w'+.()-]{1,70}"|[\\w'+.()-]{1,70})$/i.test(type);
  if ((type !== "text/plain" && !multipart) || !request.body) return new Response(null, { status: 415 });
  let args;
  let projectedForm;
  let projectedArgs;
  let prebound;
  let submittedFields;
  try {
    const read = await readFlightBody(request, multipart ? formLimit : captures ? 32_767 : 16_384);
    if (read.status) return new Response(null, { status: read.status });
    const body = multipart
      ? await new Response(read.bytes, { headers: { "content-type": type } }).formData()
      : new TextDecoder("utf-8", { fatal: true }).decode(read.bytes);
    let model;
    if (multipart) {
      const root = body.get("0");
      if (typeof root !== "string" || body.getAll("0").length !== 1) return new Response(null, { status: 400 });
      model = JSON.parse(root);
      if (!Array.isArray(model) || model.at(-1) !== "$K1") return new Response(null, { status: 400 });
      const projection = body.getAll("$ACTION_FORGE_PROJECTION");
      if (projection.length > 1 || (projection.length && projection[0] !== "1")) return new Response(null, { status: 400 });
      projectedForm = projection.length === 1;
      const argumentsProjection = body.getAll("$ACTION_FORGE_ARGUMENTS");
      if (argumentsProjection.length > 1 || (argumentsProjection.length && argumentsProjection[0] !== "1") || (projectedForm && argumentsProjection.length)) return new Response(null, { status: 400 });
      projectedArgs = argumentsProjection.length === 1;
      if (projectedForm && captures > 1) return new Response(null, { status: 400 });
      let count = 0;
      for (const [name] of body) {
        if (++count > 128 || (name !== "0" && name !== "$ACTION_FORGE_PROJECTION" && name !== "$ACTION_FORGE_ARGUMENTS" && (!name.startsWith("_1_") || name.slice(3).startsWith("$ACTION_") || name.length > 259))) return new Response(null, { status: 400 });
      }
    } else model = JSON.parse(body);
    const ordinaryModel = multipart ? model.slice(0, -1) : model;
    if (captures && !projectedForm && !projectedArgs && Array.isArray(model)) {
      const encoder = new TextEncoder();
      if (encoder.encode(JSON.stringify(ordinaryModel.slice(0, captures))).byteLength > 16_384 ||
          encoder.encode(JSON.stringify(ordinaryModel.slice(captures))).byteLength > 16_384) {
        return new Response(null, { status: 413 });
      }
    }
    if ((projectedForm || projectedArgs) && ordinaryModel.length !== 1) return new Response(null, { status: 400 });
    if (multipart && ordinaryModel.length > captures + 32) return new Response(null, { status: 400 });
    if (!compatibleModel(ordinaryModel, multipart ? ordinaryModel.length : captures)) {
      return new Response(null, { status: 400 });
    }
    args = await decodeReply(body);
    if (projectedArgs) {
      const values = restoreFlightValues([args[0]], true)[0];
      if (!Array.isArray(values) || values.length < 2 || values.length < captures || values.length > captures + 32) return new Response(null, { status: 400 });
      if (captures && (!compatibleCaptures(values.slice(0, captures)) ||
        !compatibleCaptures(args[0].slice(captures)))) return new Response(null, { status: 413 });
      await encodeFlightFormState(values);
      if (entry.stateful) prebound = restoreFlightValues([args[0]], true)[0].slice(0, -1);
      args = [...values, args[1]];
    }
    const projectedCount = projectedForm ? 1 : captures;
    args = [...restoreFlightValues(args.slice(0, projectedCount), projectedForm), ...args.slice(projectedCount)];
    if (projectedForm && captures) {
      if (!compatibleCaptures(args.slice(0, captures))) return new Response(null, { status: 400 });
      args = [...restoreFlightValues(args.slice(0, captures)), ...args.slice(captures)];
      projectedForm = false;
    } else if (projectedForm) await encodeFlightFormState(args[0]);
    if (captures) projectFlightValues(args.slice(0, captures));
    if (multipart && !projectedForm && !projectedArgs) projectFlightValues(args.slice(0, -1), true);
    if (entry.stateful && (projectedForm || projectedArgs)) submittedFields = snapshotFlightResult(args.at(-1));
  } catch { return new Response(null, { status: 400 }); }
  try {
    request.signal.throwIfAborted();
    let result = await action(...args);
    let encoded;
    if (projectedForm || (projectedArgs && entry.stateful)) {
      try {
        result = snapshotFlightResult(result);
        encoded = await encodeFlightFormState(result);
        if (entry.stateful) {
          const bound = [...(prebound ?? []), result];
          await validateProgressiveFlightState([result, "p", id, bound.length - 1], true, bound, submittedFields);
          const projected = await projectFlightFormValue(bound.length === 1 ? result : bound);
          class FlightFormData extends FormData { toJSON() { return this; } }
          const fields = new FlightFormData();
          for (const [name, value] of submittedFields) fields.append(name, value);
          const body = await encodeNativeFlightReply([projected, fields]);
          if (typeof body === "string") throw new Error("Flight form state requires multipart encoding");
          body.append(bound.length === 1 ? "$ACTION_FORGE_PROJECTION" : "$ACTION_FORGE_ARGUMENTS", "1");
          const next = new Request("https://example.invalid/", { method: "POST", body });
          // Only current fields can be budgeted; future fields may differ. Failure here follows the action and never retries it.
          if ((await next.arrayBuffer()).byteLength > formLimit - 1024) throw new Error("Flight form state exceeds form limits");
        }
      }
      catch (error) { if (entry.stateful || error instanceof InvalidFlightFileName) throw error; }
    }
    const stream = renderToReadableStream(encoded === undefined ? result : encoded, { signal: request.signal, onError: () => {} });
    return new Response(stream, { headers: { "content-type": "text/x-component", "cache-control": "no-store",
      ...(encoded === undefined ? {} : { "x-forge-flight-form-state": "1" }) } });
  } catch { return new Response(null, { status: 500, headers: { "cache-control": "no-store" } }); }
}`;
    }
    if (id === publicRscId && tanstackRscDir && (graph === "rsc" || publicComposite)) {
      const leaf = (name: string) => literal(resolve(tanstackRscDir, `${name}.js`));
      return graph === "rsc"
        ? `export { renderServerComponent } from ${leaf("renderServerComponent")};${
            publicComposite
              ? `
      export { createCompositeComponent } from ${leaf("createCompositeComponent")};`
              : ""
          }`
        : `export { CompositeComponent } from ${leaf("CompositeComponent")};`;
    }
    if (graph === "rsc" && id === runtimeId) {
      return `${
        publicRender
          ? `import { AsyncLocalStorage } from "node:async_hooks";
import { renderToReadableStream as encode } from "${parcel}/server.node";
const renderSignal = new AsyncLocalStorage();
export function runWithFlightSignal(signal, render) { return renderSignal.run(signal, render); }
export function renderToReadableStream(node, options) {
  const signal = renderSignal.getStore();
  return encode(node, signal ? { ...options, signal } : options);
}
`
          : `export { renderToReadableStream } from "${parcel}/server.node";`
      }
export { createTemporaryReferenceSet, decodeReply } from "${parcel}/server.node";
const unsupported = () => { throw new Error("Forge Flight does not support RSC-side decoding or React server actions"); };
export { unsupported as createFromReadableStream, unsupported as loadServerAction, unsupported as decodeAction, unsupported as decodeFormState };`;
    }
    if (graph === "browser" && id === browserId) return decoder(false);
    if (graph === "ssr" && id === ssrId) return decoder(true);
    if (graph === "browser" && id === hmrId) return "export function setupRscHmr() {}";
    if (
      (graph === "browser" && (id === adapterId || id === clientAdapterId)) ||
      (graph === "ssr" && (id === adapterId || id === serverAdapterId))
    ) {
      return `import { rscSerializationAdapter } from "@tanstack/react-start/rsc/serialization/${graph === "browser" ? "client" : "server"}";
export const pluginSerializationAdapters = rscSerializationAdapter();
export const hasPluginAdapters = true;`;
    }
    throw new Error(`Unexpected Flight module ${id} in the ${graph} graph`);
  }

  function referenceSource(path: string): string | undefined {
    return references.get(resolve(root, path));
  }

  function plugin(graph: FlightGraph): Bun.BunPlugin {
    return {
      name: `${namespace}-${graph}`,
      setup(builder) {
        if (graph !== "rsc" && loadServerReferences) {
          const actionNamespace = `${namespace}-action`;
          builder.onResolve({ filter: /^forge-flight-action:/ }, ({ path }) => ({
            path: path.slice("forge-flight-action:".length),
            namespace: actionNamespace,
          }));
          builder.onLoad({ filter: /.*/, namespace: actionNamespace }, ({ path }) => ({
            contents: `import { createServerReference } from "${parcel}/client.${graph === "browser" ? "browser" : "node"}";
${graph === "browser" ? `import "${browserId}";` : ""}
${graph === "ssr" ? `${sharedParcelLoader}\nsharedFlightParcel();` : ""}
export const reference = createServerReference(${literal(fileNamespace)}, ${literal(path)});`,
            loader: "js",
            resolveDir: root,
          }));
          builder.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async ({ path }) => {
            const exports = await loadServerReferences(path);
            if (!exports) return;
            const refs = new Map<string, string>();
            const statements: string[] = [];
            for (const [name, id] of exports) {
              let binding = refs.get(id);
              if (!binding) {
                binding = `ref${refs.size}`;
                refs.set(id, binding);
                statements.push(
                  `import { reference as ${binding} } from ${literal(`forge-flight-action:${id}`)};`,
                );
              }
              statements.push(`export { ${binding} as ${name} };`);
            }
            return { contents: statements.join("\n"), loader: "js", resolveDir: root };
          });
        }
        if (graph === "rsc")
          builder.onResolve({ filter: /^forge-start:flight-functions$/ }, ({ path }) => ({
            path,
            namespace,
          }));
        if (tanstackRscDir && (graph === "rsc" || publicComposite)) {
          builder.onResolve({ filter: /^@tanstack\/react-start\/rsc$/ }, ({ path }) => ({
            path,
            namespace,
          }));
        }
        builder.onResolve(
          {
            filter:
              /^(?:virtual:tanstack-(?:rsc-|start-plugin-adapters\/)|#tanstack-start-plugin-adapters$)/,
          },
          ({ path }) => {
            if (virtualIds.has(path)) return { path, namespace };
          },
        );
        if (graph === "rsc") {
          builder.onResolve(
            { filter: /.*/, namespace: "file" },
            ({ path, importer, resolveDir }) => {
              if (!importer) return;
              let resolved: string;
              try {
                resolved = Bun.resolveSync(path, resolveDir || root);
              } catch {
                return;
              }
              if (references.has(resolved)) return { path: resolved, namespace };
            },
          );
        }
        builder.onLoad({ filter: /.*/, namespace }, ({ path }) => ({
          contents: referenceSource(path) ?? source(graph, path),
          resolveDir: root,
          loader: "js",
        }));
      },
    };
  }

  return { source, referenceSource, plugin };
}
