import { decodeAction, decodeFormState, decodeReply, registerServerActions, registerServerReference, renderToReadableStream } from "react-server-dom-parcel/server.node"; import { types as flightNodeTypes } from "node:util";
    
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
}
const actions = new Map();
const registered = new WeakMap();
const asyncPrototype = Object.getPrototypeOf(async function () {});
const scalar = (value) => value === null || typeof value === "boolean" ||
  typeof value === "string" || Number.isFinite(value);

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
          !/^[ -~]*$/.test(mime) || mime !== mime.toLowerCase() ||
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
        if (!Array.isArray(args) || args.length !== 1) throw new Error("Flight form action requires one bound state");
        await encodeFlightFormState([args[0], "p", id, 0]);
        const graph = await encodeFlightFormState(args[0]);
        if (new TextEncoder().encode(graph).byteLength > 32_768) throw new Error("Flight form state exceeds form limits");
        const data = new FormData();
        data.set("$ACTION_forge:0", JSON.stringify({ id, bound: "$@1" }));
        data.set("$ACTION_forge:forge-state-v1", graph);
        record.value = { name: "$ACTION_REF_forge", method: "POST", encType: "multipart/form-data", data };
        record.status = "fulfilled";
      }).catch(error => { record.error = error; record.status = "rejected"; });
    }
    if (record.status === "pending") throw record.promise;
    if (record.status === "rejected") throw record.error;
    return record.value;
  };
}
async function validateProgressiveFlightState(state, output = false) {
  if (output) {
    const encoded = await encodeFlightFormState(state[0]);
    if (new TextEncoder().encode(encoded).byteLength > 32_768) {
      projectFlightValues([state], false, () => { throw new Error("Binary values are not supported in progressive form state"); }, true);
    }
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
  const wire = JSON.stringify([encode(projected), nodes]).replaceAll("<", "\\u003c").replaceAll(String.fromCharCode(0x2028), "\\u2028").replaceAll(String.fromCharCode(0x2029), "\\u2029");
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
    if (type === 4 && item.length === 2 && typeof value === "string" && /^(?:0|-?[1-9]\d{0,299})$/.test(value)) return BigInt(value);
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
}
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
      ["$-0", "$NaN", "$Infinity", "$-Infinity"].includes(value) || /^\$n(?:0|[1-9][0-9]{0,299}|-[1-9][0-9]{0,298})$/.test(value)));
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
export function registerFlightServerFunction(name, fn) {
  if (typeof name !== "string" || !/^[\w-]{1,64}$/.test(name)) {
    throw new Error("Forge Flight requires a unique top-level async Server Function registration");
  }
  return register("forge:action:0123456789abcdef0123456789abcdef", name, fn);
}
export function registerFlightFileFunction(name, fn, captures = 0) {
  if (typeof name !== "string" || !/^[a-f0-9]{24}$/.test(name)) {
    throw new Error("Forge Flight requires a valid file Server Function target");
  }
  return register("forge:file:0123456789abcdef0123456789abcdef", name, fn, captures);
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

const forms = new Map([]);
const formLimit = 65_536;
const formError = (status) => new Response(null, { status, headers: { "cache-control": "no-store" } });
const validFormKey = (key) => typeof key === "string" && key.length <= 2048 && (key.startsWith("p") || /^k\d{1,32}$/.test(key));
async function decodeFlightFormGraph(metadata, prefix, reference, key, id, direct = false) {
  const graph = metadata.get(prefix + "forge-state-v1");
  if (typeof graph !== "string" || new TextEncoder().encode(graph).byteLength > 32_768 || metadata.size !== (direct ? 3 : 4) ||
      !metadata.has(reference) || metadata.has("$ACTION_KEY") === direct || !metadata.has(prefix + "0")) throw new Error("Invalid form graph metadata");
  const previous = decodeFlightFormState(JSON.parse(graph), false);
  if (direct) {
    const bound = [previous];
    await encodeFlightFormState(bound);
    return bound;
  }
  await encodeFlightFormState([previous, key, id, 0]);
  return previous;
}
async function decodeFormBound(metadata, prefix, key, id, direct = false) {
  const parts = new FormData();
  const models = new Map();
  for (const [name, value] of metadata) {
    if (!name.startsWith(prefix)) continue;
    const part = name.slice(prefix.length);
    if (!/^(?:0|[1-9]\d{0,4})$/.test(part)) throw new Error("Invalid form part");
    parts.append(part, value);
    if (typeof value === "string") models.set(part, JSON.parse(value));
    else if (part === "0" || value.size > 16_384) throw new Error("Invalid form binary");
  }
  const root = models.get("1");
  if (!Array.isArray(root) || (direct ? root.length > 32 : root.length !== 1)) throw new Error("Invalid form state");
  if (!direct && root[0] === "$undefined" && [...parts.keys()].some(part => part !== "0" && part !== "1")) throw new Error("Invalid form state");
  const active = new Set();
  const complete = new Set();
  let count = 0;
  function visit(value, path, depth) {
    if (++count > 16_384 || depth > 260) throw new Error("Invalid form graph");
    if (typeof value === "string" && value.startsWith("$") && !value.startsWith("$$")) {
      if (value === "$undefined" && (direct || (path === "$1:0" && root[0] === value))) return;
      if (["$-0", "$NaN", "$Infinity", "$-Infinity"].includes(value)) return;
      if (/^\$n(?:0|-?[1-9]\d{0,299})$/.test(value)) return;
      if (/^\$D(?:\d{4}|[+-]\d{6})-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) {
        const date = new Date(value.slice(2));
        if (Number.isFinite(date.getTime()) && date.toISOString() === value.slice(2)) return;
        throw new Error("Invalid form date");
      }
      const match = /^\$([QWBOoULlSsGgMm]?)([0-9a-f]{1,5})(:.*)?$/s.exec(value);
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
  let marker = "forge-undefined";
  const serialized = JSON.stringify([...models.values()]);
  while (serialized.includes(marker)) marker += "_";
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
  if (direct) {
    projectFlightValues([bound], false, () => { throw new Error("Binary values are not supported in bound forms"); }, true);
    await encodeFlightFormState(bound);
    return bound;
  }
  await validateProgressiveFlightState([bound[0], key, id, 0]);
  return bound[0];
}
async function inspectFlightForm(request, boundary) {
  const reader = request.clone().body.getReader();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 10_000);
  const abort = AbortSignal.any([request.signal, timeout.signal]);
  const bytes = new Uint8Array(formLimit);
  const decoder = new TextDecoder("latin1");
  const marker = "\r\n--" + boundary;
  let buffer = "\r\n";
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
          if (!buffer.startsWith("\r\n")) { state = "body"; continue; }
          buffer = buffer.slice(2);
          state = "headers";
        } else if (state === "headers") {
          const end = buffer.indexOf("\r\n\r\n");
          if (end < 0) {
            break;
          }
          if (!recognized && /(?:^|\r\n)content-disposition:\s*form-data\s*;[^\r\n]*\bname=(?:"\$ACTION_(?:ID_[^"\r\n]+|REF_[\w-]{1,64})"|\$ACTION_(?:ID_[^\s;\r\n]+|REF_[\w-]{1,64})(?=[\s;\r\n]|$))/i.test(buffer.slice(0, end))) {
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
  const match = /^multipart\/form-data\s*;\s*boundary=(?:"([\w'+.()-]{1,70})"|([\w'+.()-]{1,70}))$/i.exec(type);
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
  if (length !== null && (!/^\d+$/.test(length) || Number(length) !== body.bytes.byteLength)) return fail(400);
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
  if (!reference || !/^\$ACTION_REF_[\w-]{1,64}$/.test(reference) || metadata.get(reference) !== "") return fail(400);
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
    graph = metadata.has(prefix + "forge-state-v1");
    if (graph) {
      previous = await decodeFlightFormGraph(metadata, prefix, reference, key, id, boundDirect);
      action = entry.action;
    } else {
      previous = await decodeFormBound(metadata, prefix, key, id, boundDirect);
      if (boundDirect) action = entry.action;
      else {
        fields.set(reference, "");
        fields.set("$ACTION_KEY", key);
        for (const [name, value] of metadata) if (name.startsWith(prefix)) fields.set(name, value);
        action = await decodeAction(fields);
      }
    }
    if (typeof action !== "function") return fail(400);
  } catch { return fail(400); }
  try {
    request.signal.throwIfAborted();
    if (boundDirect) {
      await action(...previous, fields);
      return { handled: true, direct: true };
    }
    const result = graph ? await action(previous, fields) : await action();
    const state = graph ? [result, key, id, 0] : await decodeFormState(result, fields);
    if (!state || state[2] !== id || state[3] !== 0) return fail(400);
    await validateProgressiveFlightState(state, true);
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
  if (!/^multipart\/form-data\s*;\s*boundary=(?:"[\w'+.()-]{1,70}"|[\w'+.()-]{1,70})$/i.test(type) || !request.body) return formError(415);
  const length = request.headers.get("content-length");
  if (length !== null && !/^\d+$/.test(length)) return formError(400);
  if (length !== null && Number(length) > formLimit) return formError(413);
  const body = await readFlightBody(request, formLimit);
  if (body.status) return formError(body.status);
  let submitted;
  try {
    if (length !== null && Number(length) !== body.bytes.byteLength) return formError(400);
    submitted = await new Response(body.bytes, { headers: { "content-type": type } }).formData();
  } catch { return formError(400); }
  if (actionId === id || submitted.has("$ACTION_FORGE_PROJECTION") || submitted.has("$ACTION_FORGE_ARGUMENTS")) {
    const headers = new Headers(request.headers);
    headers.set("x-forge-flight-action", id);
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
  if (metadata.has("$ACTION_ID_" + id)) {
    if (metadata.size !== 1 || metadata.get("$ACTION_ID_" + id) !== "") return formError(400);
    try {
      request.signal.throwIfAborted();
      await action(fields);
      return { direct: true };
    } catch { return formError(500); }
  }
  if (!reference || !/^\$ACTION_REF_[\w-]{1,64}$/.test(reference) || metadata.get(reference) !== "") return formError(400);
  const key = metadata.get("$ACTION_KEY");
  const boundDirect = !metadata.has("$ACTION_KEY");
  if (!boundDirect && !validFormKey(key)) return formError(400);
  const prefix = "$ACTION_" + reference.slice(12) + ":";
  let previous;
  let state;
  let graph = false;
  try {
    const model = JSON.parse(metadata.get(prefix + "0"));
    if (!model || Object.keys(model).length !== 2 || model.id !== id || model.bound !== "$@1") return formError(400);
    if ([...metadata.keys()].some(name => name !== reference && name !== "$ACTION_KEY" && !name.startsWith(prefix))) return formError(400);
    graph = metadata.has(prefix + "forge-state-v1");
    if (graph) {
      previous = await decodeFlightFormGraph(metadata, prefix, reference, key, id, boundDirect);
      state = [null, key, id, 0];
    } else {
      previous = await decodeFormBound(metadata, prefix, key, id, boundDirect);
      if (!boundDirect) {
        const safeMetadata = new FormData();
        safeMetadata.set(reference, "");
        safeMetadata.set("$ACTION_KEY", key);
        for (const [name, value] of metadata) if (name.startsWith(prefix)) safeMetadata.set(name, value);
        state = await decodeFormState(null, safeMetadata);
      }
    }
    if (!boundDirect && (!state || state[2] !== id || state[3] !== 0)) return formError(400);
  } catch { return formError(400); }
  try {
    request.signal.throwIfAborted();
    if (boundDirect) {
      await action(...previous, fields);
      return { direct: true };
    }
    const result = await action(previous, fields);
    state[0] = result;
    await validateProgressiveFlightState(state, true);
    return state;
  } catch { return formError(500); }
}

export async function dispatchFlightServerFunction(request) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const id = request.headers.get("x-forge-flight-action");
  const entry = actions.get(id);
  if (!entry || !ownsFlightAction(id)) return new Response(null, { status: 404 });
  const { action, captures } = entry;
  const type = request.headers.get("content-type") ?? "";
  const multipart = /^multipart\/form-data\s*;\s*boundary=(?:"[\w'+.()-]{1,70}"|[\w'+.()-]{1,70})$/i.test(type);
  if ((type !== "text/plain" && !multipart) || !request.body) return new Response(null, { status: 415 });
  let args;
  let projectedForm;
  let projectedArgs;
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
  } catch { return new Response(null, { status: 400 }); }
  try {
    request.signal.throwIfAborted();
    let result = await action(...args);
    let encoded;
    if (projectedForm) {
      try {
        result = snapshotFlightResult(result);
        encoded = await encodeFlightFormState(result);
      }
      catch (error) { if (error instanceof InvalidFlightFileName) throw error; }
    }
    const stream = renderToReadableStream(encoded === undefined ? result : encoded, { signal: request.signal, onError: () => {} });
    return new Response(stream, { headers: { "content-type": "text/x-component", "cache-control": "no-store",
      ...(encoded === undefined ? {} : { "x-forge-flight-form-state": "1" }) } });
  } catch { return new Response(null, { status: 500, headers: { "cache-control": "no-store" } }); }
}
      let calls = 0;
      registerFlightServerFunction("submit", async () => { calls++; });
      sealFlightServerFunctions();
      const encoder = new TextEncoder();
      const id = "forge:action:0123456789abcdef0123456789abcdef#submit";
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
      console.log(JSON.stringify({ foreign, crossOrigin, crossSite, badLength, oversized, stalled: stalled.response?.status, valid, longValid, calls }));