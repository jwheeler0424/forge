import { expect, spyOn, test } from "bun:test";
import { mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { validateForgeConfig } from "../../../src/config/schema.ts";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

const rustCompiler = join(
  import.meta.dir,
  "../../../crates/forge-start-compiler/target/debug",
  `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
);

async function fixture(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(import.meta.dir, ".native-discovery-"));
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `
      import { createRouter } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
    `,
    );
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("native action discovery lowers only direct conventional modules in the opted-in directory", async () => {
  await fixture(async (root) => {
    for (const [file, name, value] of [
      ["src/actions/first.functions.ts", "first", "forge-first-provider"],
      ["src/actions/second.functions.tsx", "second", "forge-second-provider"],
      ["src/unlisted.functions.ts", "unlisted", "forge-unlisted-provider"],
      ["src/actions/nested/hidden.functions.ts", "hidden", "forge-nested-provider"],
      ["src/actions/private.ts", "privateAction", "forge-private-provider"],
    ]) {
      await Bun.write(
        join(root, file!),
        `
        import { createServerFn } from "@tanstack/react-start";
        export const ${name} = createServerFn().handler(() => ${JSON.stringify(value)});
      `,
      );
    }
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      import { first } from "../actions/first.functions";
      import { second } from "../actions/second.functions";
      export const Route = createFileRoute("/")({
        loader: async () => [await first(), await second()],
        component: () => <button onClick={() => Promise.all([first(), second()])}>{Route.useLoaderData().join(" ")}</button>,
      });
    `,
    );
    await Bun.write(
      join(root, "forge.config.ts"),
      `
      import { tanstackStartPlugin } from "../../../../src/plugins/tanstack-start.ts";
      export default {
        plugins: [tanstackStartPlugin],
        tanstackStart: { rustCompiler: ${JSON.stringify(rustCompiler)}, serverFunctionDirectory: "src/actions" },
      };
    `,
    );
    const build = Bun.spawnSync(
      [process.execPath, join(import.meta.dir, "../../../bin/forge.ts"), "build"],
      {
        cwd: root,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(build.stderr.toString()).toBe("");
    expect(build.exitCode).toBe(0);
    const serverEntry = join(root, "dist/server.mjs");
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(await response.text()).toContain("forge-first-provider forge-second-provider");
    const server = await Bun.file(serverEntry).text();
    for (const marker of ["unlisted", "nested", "private"]) {
      expect(server).not.toContain(`forge-${marker}-provider`);
    }
    const browser = await Promise.all(
      (
        await Array.fromAsync(new Bun.Glob("*.js").scan(join(root, "dist/public/_forge/start")))
      ).map((file) => Bun.file(join(root, "dist/public/_forge/start", file)).text()),
    );
    for (const file of ["first.functions.ts", "second.functions.tsx"]) {
      expect(browser.join("\n")).toContain(
        Buffer.from(`src/actions/${file}`).toString("base64url"),
      );
    }
    expect(browser.join("\n")).not.toContain("forge-first-provider");
    expect(browser.join("\n")).not.toContain("forge-second-provider");
  });
});

test("multiple actions in one module run in production SSR and browser RPC", async () => {
  await fixture(async (root) => {
    const file = "src/actions/multiple.functions.ts";
    const ids = ["first", "second"].map((binding) =>
      Buffer.from(`${file}\0${binding}`).toString("base64url"),
    );
    await Bun.write(
      join(root, file),
      `
      import { createServerFn } from "@tanstack/react-start";
      export const first = createServerFn().handler(() => "forge-multiple-first-private");
      export const second = createServerFn().handler(() => "forge-multiple-second-private");
    `,
    );
    await Bun.write(
      join(root, "src/actions/aliases.ts"),
      'export { first as one, second as two } from "./multiple.functions";',
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { one, two } from "../actions/aliases";
      export const Route = createFileRoute("/")({
        loader: async () => [await one(), await two()],
        component: Page,
      });
      function Page() {
        const [result, setResult] = useState("waiting");
        const [hydrated, setHydrated] = useState(false);
        useEffect(() => setHydrated(true), []);
        return <><p>{Route.useLoaderData().join(" ")}</p><button id="first" data-hydrated={hydrated} onClick={async () => setResult(await one())}>First</button><button id="second" onClick={async () => setResult(await two())}>Second</button><output>{result}</output></>;
      }
    `,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionDirectory: "src/actions",
    });
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const requests: string[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        if (path.startsWith("/_serverFn/")) requests.push(path);
        return handler.fetch(request);
      },
    });
    let view: Bun.WebView | undefined;
    try {
      const response = await fetch(server.url);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(
        "forge-multiple-first-private forge-multiple-second-private",
      );
      expect(requests).toEqual([]);
      const browser = await Promise.all(
        (
          await Array.fromAsync(
            new Bun.Glob("**/*").scan({ cwd: join(root, "dist/public"), onlyFiles: true }),
          )
        ).map((asset) => Bun.file(join(root, "dist/public", asset)).bytes()),
      );
      const browserBytes = Buffer.concat(browser);
      for (const id of ids) expect(browserBytes.includes(Buffer.from(id))).toBe(true);
      expect(browserBytes.includes(Buffer.from("forge-multiple-first-private"))).toBe(false);
      expect(browserBytes.includes(Buffer.from("forge-multiple-second-private"))).toBe(false);

      view = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
      await view.navigate(server.url.href);
      await view.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("hydration timed out")); }, 5000);
        const interval = setInterval(() => {
          if (document.querySelector('[data-hydrated="true"]')) {
            clearTimeout(timeout); clearInterval(interval); resolve(true);
          }
        }, 20);
      })`);
      for (const [selector, value] of [
        ["#first", "forge-multiple-first-private"],
        ["#second", "forge-multiple-second-private"],
      ]) {
        await view.click(selector!);
        expect(
          await view.evaluate(`new Promise((resolve, reject) => {
          const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("action timed out")); }, 5000);
          const interval = setInterval(() => {
            if (document.querySelector("output").textContent === ${JSON.stringify(value)}) {
              clearTimeout(timeout); clearInterval(interval); resolve(document.querySelector("output").textContent);
            }
          }, 20);
        })`),
        ).toBe(value);
      }
      expect(requests).toEqual(ids.map((id) => `/_serverFn/${id}`));
    } finally {
      view?.close();
      await server.stop(true);
    }
  });
}, 20_000);

test("named reexports retain the defining action ID across runtime targets", async () => {
  await fixture(async (root) => {
    const file = "src/actions/greet.functions.ts";
    const id = Buffer.from(file).toString("base64url");
    await Bun.write(
      join(root, file),
      `
      import { createServerFn } from "@tanstack/react-start";
      export const greet = createServerFn().handler(() => "forge-reexport-private-provider");
    `,
    );
    await Bun.write(
      join(root, "src/actions/first.ts"),
      'export { greet as first } from "./greet.functions";',
    );
    await Bun.write(
      join(root, "src/actions/second.ts"),
      'export { first as selected } from "./first";',
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { selected } from "../actions/second";
      export const Route = createFileRoute("/")({
        loader: async () => await selected(),
        component: Page,
      });
      function Page() {
        const [result, setResult] = useState("waiting");
        const [hydrated, setHydrated] = useState(false);
        useEffect(() => setHydrated(true), []);
        return <><p>{Route.useLoaderData()}</p><button data-hydrated={hydrated} onClick={async () => setResult(await selected())}>Call</button><output>{result}</output></>;
      }
    `,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionDirectory: "src/actions",
    });
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("forge-reexport-private-provider");

    const server = await Bun.file(result.serverEntry).text();
    expect(server).toContain(id);
    expect(server).toContain("forge-reexport-private-provider");
    const browser = await Promise.all(
      (
        await Array.fromAsync(
          new Bun.Glob("**/*").scan({ cwd: join(root, "dist/public"), onlyFiles: true }),
        )
      ).map((asset) => Bun.file(join(root, "dist/public", asset)).bytes()),
    );
    const browserBytes = Buffer.concat(browser);
    expect(browserBytes.includes(Buffer.from(id))).toBe(true);
    expect(browserBytes.includes(Buffer.from("forge-reexport-private-provider"))).toBe(false);
    for (const alias of ["src/actions/first.ts", "src/actions/second.ts"]) {
      expect(browserBytes.includes(Buffer.from(Buffer.from(alias).toString("base64url")))).toBe(
        false,
      );
    }
    const requests: string[] = [];
    const serverRuntime = Bun.serve({
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        if (path.startsWith("/_serverFn/")) requests.push(path);
        return handler.fetch(request);
      },
    });
    let view: Bun.WebView | undefined;
    try {
      view = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
      await view.navigate(`http://localhost:${serverRuntime.port}`);
      await view.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("hydration timed out")); }, 5000);
        const interval = setInterval(() => {
          if (document.querySelector('[data-hydrated="true"]')) {
            clearTimeout(timeout); clearInterval(interval); resolve(true);
          }
        }, 20);
      })`);
      await view.click("button");
      expect(
        await view.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("action timed out")); }, 5000);
        const interval = setInterval(() => {
          const value = document.querySelector("output").textContent;
          if (value !== "waiting") { clearTimeout(timeout); clearInterval(interval); resolve(value); }
        }, 20);
      })`),
      ).toBe("forge-reexport-private-provider");
      expect(requests).toEqual([`/_serverFn/${id}`]);
    } finally {
      view?.close();
      await serverRuntime.stop(true);
    }
  });
}, 15_000);

test("discovery configuration requires a non-empty directory and Rust compiler", () => {
  expect(() => validateForgeConfig({ tanstackStart: { serverFunctionDirectory: " " } })).toThrow(
    "tanstackStart.serverFunctionDirectory",
  );
  expect(() =>
    validateForgeConfig({ tanstackStart: { serverFunctionDirectory: "src/actions" } }),
  ).toThrow("tanstackStart.rustCompiler");
});

test("the CLI does not fall back from discovery to a non-native build", async () => {
  await fixture(async (root) => {
    await Bun.write(
      join(root, "forge.config.json"),
      JSON.stringify({ tanstackStart: { rustCompiler, serverFunctionDirectory: "src/actions" } }),
    );
    const build = Bun.spawnSync(
      [process.execPath, join(import.meta.dir, "../../../bin/forge.ts"), "build"],
      { cwd: root, stderr: "pipe", stdout: "pipe" },
    );
    expect(build.exitCode).toBe(1);
    expect(build.stderr.toString()).toContain("require the tanstackStartPlugin");
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
  });
});

test("discovery fails closed on empty, noncanonical, or invalid explicitly selected inputs", async () => {
  await fixture(async (root) => {
    const build = (options: {
      serverFunctionDirectory?: string;
      serverFunctionModules?: string[];
    }) => buildTanStackStart({ root, outdir: "dist", rustCompiler, ...options });
    await Bun.write(join(root, "src/actions/helper.ts"), "export const value = 42;");
    await symlink(join(root, "src/actions"), join(root, "src/linked-actions"), "junction");
    await expect(build({ serverFunctionDirectory: "src" })).rejects.toThrow(
      "dedicated action directory",
    );
    await expect(build({ serverFunctionDirectory: "src/linked-actions" })).rejects.toThrow(
      "non-symlink path",
    );
    await expect(build({ serverFunctionDirectory: "src/actions" })).rejects.toThrow(
      "no .functions.ts",
    );
    const module = "src/actions/invalid.functions.ts";
    await Bun.write(join(root, module), "export const value = 42;");
    await expect(build({ serverFunctionDirectory: "src/actions" })).rejects.toThrow(
      `no createServerFn declarations in ${module}`,
    );
    await expect(build({ serverFunctionModules: [module] })).rejects.toThrow(
      `no createServerFn declarations in ${module}`,
    );
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
  });
});

test("a malformed compiler response fails before publishing build artifacts", async () => {
  await fixture(async (root) => {
    const file = "src/actions/malformed.functions.ts";
    await Bun.write(join(root, file), "export const value = 42;");
    const realSpawn = Bun.spawn;
    const response = (text: string) =>
      realSpawn([process.execPath, "-e", `process.stdout.write(${JSON.stringify(text)})`], {
        stdout: "pipe",
      });
    const spawn = spyOn(Bun, "spawn")
      .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\n"))
      .mockImplementationOnce(() => response("unexpected"));
    try {
      await expect(
        buildTanStackStart({ root, outdir: "dist", rustCompiler, serverFunctionModules: [file] }),
      ).rejects.toThrow(`${file}:compiler exited with 0`);
      expect(await readdir(root)).not.toContain("dist");
    } finally {
      spawn.mockRestore();
    }
  });
});

test("an explicit conventional file opts in without scanning or changing middleware", async () => {
  await fixture(async (root) => {
    const file = "src/actions/explicit.functions.ts";
    await Bun.write(
      join(root, file),
      `
      import { createServerFn } from "@tanstack/react-start";
      export const action = createServerFn().handler(() => "forge-explicit-provider");
    `,
    );
    const ordinary = await buildTanStackStart({ root, outdir: "ordinary", rustCompiler });
    expect(await Bun.file(ordinary.serverEntry).text()).not.toContain("forge-explicit-provider");

    const options = { root, outdir: "dist", rustCompiler, serverFunctionModules: [file] };
    const explicit = await buildTanStackStart(options);
    expect(await Bun.file(explicit.serverEntry).text()).toContain("forge-explicit-provider");
    await expect(
      buildTanStackStart({ ...options, serverFunctionDirectory: "src/actions" }),
    ).rejects.toThrow("Invalid or duplicate Start server function module");

    await Bun.write(join(root, "src/start.ts"), "export const startInstance = undefined;");
    const custom = await buildTanStackStart({
      ...options,
      serverFunctionModules: [],
      serverFunctionDirectory: "src/actions",
    });
    expect(await Bun.file(custom.serverEntry).text()).toContain("forge-explicit-provider");
  });
});
