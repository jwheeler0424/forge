import { expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

const rustCompiler = join(
  import.meta.dir,
  "../../../crates/forge-start-compiler/target/debug",
  `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
);

async function writePackage(directory: string, name: string, version: string, subpaths: string[]) {
  await Bun.write(
    join(directory, "package.json"),
    JSON.stringify({
      name: `@tanstack/${name}`,
      version,
      type: "module",
      exports: Object.fromEntries([
        ["./package.json", "./package.json"],
        ...subpaths.map((subpath) => [subpath, "./index.js"]),
      ]),
    }),
  );
  await Bun.write(join(directory, "index.js"), "export {};");
}

async function fixture(
  options: {
    startVersion?: string;
    nestedClientVersion?: string;
    handlerCoreVersion?: string;
    handlerClientVersion?: string;
    rpcClientVersion?: string;
    rpcExport?: boolean;
  },
  check: (root: string) => Promise<void>,
) {
  const root = await mkdtemp(join(tmpdir(), "forge-start-runtime-"));
  try {
    const scope = join(root, "node_modules/@tanstack");
    const start = join(scope, "react-start");
    const nestedScope = join(start, "node_modules/@tanstack");
    await Bun.write(join(root, "src/router.ts"), "export function getRouter() {}");
    await writePackage(start, "react-start", options.startVersion ?? "1.170.1", [
      ".",
      "./client",
      "./server",
      "./server-entry",
      ...(options.rpcExport === false ? [] : ["./client-rpc"]),
      "./ssr-rpc",
      "./server-rpc",
    ]);
    await writePackage(join(scope, "start-client-core"), "start-client-core", "1.170.40", [
      ".",
      "./client-rpc",
    ]);
    await writePackage(
      join(nestedScope, "start-client-core"),
      "start-client-core",
      options.nestedClientVersion ?? "1.170.40",
      [".", "./client-rpc"],
    );
    await writePackage(join(nestedScope, "start-server-core"), "start-server-core", "1.169.46", [
      ".",
      "./createServerRpc",
      "./createSsrRpc",
    ]);
    if (options.rpcClientVersion) {
      await writePackage(
        join(nestedScope, "start-server-core/node_modules/@tanstack/start-client-core"),
        "start-client-core",
        options.rpcClientVersion,
        [".", "./client-rpc"],
      );
    }
    const server = join(nestedScope, "react-start-server");
    await writePackage(server, "react-start-server", "1.167.53", ["."]);
    const handlerCore = join(server, "node_modules/@tanstack/start-server-core");
    await writePackage(handlerCore, "start-server-core", options.handlerCoreVersion ?? "1.169.46", [
      ".",
    ]);
    await writePackage(
      join(handlerCore, "node_modules/@tanstack/start-client-core"),
      "start-client-core",
      options.handlerClientVersion ?? "1.170.40",
      [".", "./client-rpc"],
    );
    await check(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function build(root: string, module = "outside.ts") {
  return buildTanStackStart({
    root,
    outdir: "dist",
    rustCompiler,
    serverFunctionModules: [module],
  });
}

test("rejects an unsupported Start version before accepting explicitly selected actions", async () => {
  await fixture({ startVersion: "1.170.2" }, async (root) => {
    await expect(build(root)).rejects.toThrow(/@tanstack\/react-start.*1\.170\.2.*1\.170\.1/);
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
  });
});

test("checks Start's actual nested client core instead of a matching app-level copy", async () => {
  await fixture({ nestedClientVersion: "1.170.41" }, async (root) => {
    await expect(build(root)).rejects.toThrow(
      /@tanstack\/start-client-core.*1\.170\.41.*1\.170\.40/,
    );
  });
});

test("rejects a matching runtime when a required RPC export is unavailable", async () => {
  await fixture({ rpcExport: false }, async (root) => {
    await expect(build(root)).rejects.toThrow(/cannot resolve @tanstack\/react-start\/client-rpc/);
  });
});

test("rejects a different server core used by the default request handler", async () => {
  await fixture({ handlerCoreVersion: "1.169.47" }, async (root) => {
    await expect(build(root)).rejects.toThrow(
      /@tanstack\/start-server-core.*1\.169\.47.*1\.169\.46/,
    );
  });
});

test("rejects a different client core used by the default request handler", async () => {
  await fixture({ handlerClientVersion: "1.170.41" }, async (root) => {
    await expect(build(root)).rejects.toThrow(
      /@tanstack\/start-client-core.*1\.170\.41.*1\.170\.40/,
    );
  });
});

test("rejects a different client core used by the RPC server core", async () => {
  await fixture({ rpcClientVersion: "1.170.41" }, async (root) => {
    await expect(build(root)).rejects.toThrow(
      /@tanstack\/start-client-core.*1\.170\.41.*1\.170\.40/,
    );
  });
});

test("rejects a selected caller that resolves a different React Start installation", async () => {
  await fixture({}, async (root) => {
    const file = "src/actions/greet.ts";
    await Bun.write(join(root, file), "export {};");
    await writePackage(
      join(root, "src/actions/node_modules/@tanstack/react-start"),
      "react-start",
      "1.170.1",
      [".", "./client-rpc", "./ssr-rpc"],
    );
    await expect(build(root, file)).rejects.toThrow(
      /@tanstack\/react-start.*different installation/,
    );
  });
});

test("rejects a provider whose server RPC resolves to a different installation", async () => {
  await fixture({}, async (root) => {
    const file = "src/actions/greet.ts";
    const actionDirectory = join(root, "src/actions");
    const nestedStart = join(actionDirectory, "node_modules/@tanstack/react-start");
    await Bun.write(join(root, file), "export {};");
    await Bun.write(
      join(nestedStart, "package.json"),
      JSON.stringify({
        name: "@tanstack/react-start",
        type: "module",
        exports: {
          ".": "./shared/index.js",
          "./client-rpc": "./shared/index.js",
          "./ssr-rpc": "./shared/index.js",
          "./server-rpc": "./server-rpc.js",
        },
      }),
    );
    await symlink(
      join(root, "node_modules/@tanstack/react-start"),
      join(nestedStart, "shared"),
      "junction",
    );
    await Bun.write(join(nestedStart, "server-rpc.js"), "export {};");
    for (const specifier of [
      "@tanstack/react-start",
      "@tanstack/react-start/client-rpc",
      "@tanstack/react-start/ssr-rpc",
    ]) {
      expect(Bun.resolveSync(specifier, actionDirectory)).toBe(Bun.resolveSync(specifier, root));
    }
    expect(Bun.resolveSync("@tanstack/react-start/server-rpc", actionDirectory)).not.toBe(
      Bun.resolveSync("@tanstack/react-start/server-rpc", root),
    );
    await expect(build(root, file)).rejects.toThrow(
      /@tanstack\/react-start\/server-rpc.*different installation/,
    );
  });
});

test("accepts the pinned tuple resolved from Start and retains module guards", async () => {
  await fixture({}, async (root) => {
    await expect(build(root)).rejects.toThrow("Invalid or duplicate Start server function module");
  });
});
