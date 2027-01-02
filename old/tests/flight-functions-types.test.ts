import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const fixtures = join(import.meta.dir, "fixtures", "flight-functions");
const reactTypes = join(root, "tests", "apps", "tanstack-router", "node_modules", "@types");

function check(file: string, module: string, resolution: string, extra: string[] = []) {
  const result = Bun.spawnSync({
    cmd: [
      process.execPath,
      "check",
      "--no-script",
      "--noEmit",
      "--strict",
      "--target",
      "esnext",
      "--module",
      module,
      "--moduleResolution",
      resolution,
      ...extra,
      join(fixtures, file),
    ],
    cwd: root,
    stderr: "pipe",
  });
  expect(result.exitCode, result.stdout.toString() + result.stderr.toString()).toBe(0);
}

test("Flight function declarations support bundler and NodeNext consumers", () => {
  check("consumer.ts", "esnext", "bundler");
  check("consumer.ts", "nodenext", "nodenext");
  check("merge-consumer.ts", "esnext", "bundler");
  check("merge-consumer.ts", "nodenext", "nodenext");
});

test.skipIf(!existsSync(join(reactTypes, "react", "index.d.ts")))(
  "Flight function declarations work with React useActionState",
  () => {
    const options = ["--jsx", "preserve", "--types", "react", "--typeRoots", reactTypes];
    check("react-consumer.tsx", "esnext", "bundler", options);
    check("react-consumer.tsx", "nodenext", "nodenext", options);
  },
);

test("Flight function augmentation is included in the package without a runtime export", () => {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  expect(manifest.exports["./flight-functions"]).toEqual({
    types: "./src/flight-functions.d.ts",
  });
  const result = Bun.spawnSync({
    cmd: [process.execPath, "pm", "pack", "--dry-run"],
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = result.stdout.toString() + result.stderr.toString();
  expect(result.exitCode, output).toBe(0);
  expect(output).toContain("src/flight-functions.d.ts");
  expect(output).toContain("src/flight-functions-virtual.d.ts");
  const runtime = Bun.spawnSync({
    cmd: [process.execPath, "-e", 'import "@designersimage/forge/flight-functions"'],
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(runtime.exitCode).not.toBe(0);
  expect(runtime.stderr.toString()).toContain(
    "Cannot find module '@designersimage/forge/flight-functions'",
  );
}, 60_000);
