import { expect, test } from "bun:test";
import { createFlightBrowserReferences } from "../src/plugins/flight-browser-references";

const moduleUrl = "data:text/javascript,export default 42;export const named = 'flight'";

test("preloads a manifest module once and exposes its native ESM namespace synchronously", async () => {
  const parcelRequire = createFlightBrowserReferences({ widget: moduleUrl, alias: moduleUrl });

  expect(() => parcelRequire("widget")).toThrow("not loaded");
  const pending = parcelRequire.load("widget");
  expect(parcelRequire.load("widget")).toBe(pending);
  expect(parcelRequire.load("alias")).toBe(pending);
  expect(() => parcelRequire("widget")).toThrow("not loaded");

  await pending;
  const namespace = await import(moduleUrl);
  expect(parcelRequire("widget")).toBe(namespace);
  expect(parcelRequire("alias")).toBe(namespace);
  expect(parcelRequire("widget").default).toBe(42);
  expect(parcelRequire("widget").named).toBe("flight");
  expect(parcelRequire.load("widget")).toBe(pending);
});

test("rejects unknown tokens and does not let the stream extend the manifest", async () => {
  const manifest = { widget: moduleUrl };
  const parcelRequire = createFlightBrowserReferences(manifest);
  Object.assign(manifest, { addedLater: moduleUrl });

  for (const token of ["constructor", "__proto__", moduleUrl, "addedLater"]) {
    expect(() => parcelRequire(token)).toThrow("Unknown Flight browser reference");
    await expect(parcelRequire.load(token)).rejects.toThrow("Unknown Flight browser reference");
  }
  parcelRequire.extendImportMap({});
  expect(() => parcelRequire.extendImportMap({ injected: moduleUrl })).toThrow("import map");
  await expect(parcelRequire.load("injected")).rejects.toThrow("Unknown Flight browser reference");
});

test("shares a failed native import without exposing a partial namespace", async () => {
  const parcelRequire = createFlightBrowserReferences({
    broken: "data:text/javascript,throw new Error('module failed')",
  });
  const pending = parcelRequire.load("broken");

  await expect(pending).rejects.toThrow("module failed");
  expect(parcelRequire.load("broken")).toBe(pending);
  expect(() => parcelRequire("broken")).toThrow("not loaded");
});
