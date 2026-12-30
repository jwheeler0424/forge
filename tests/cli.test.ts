import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";

import { describe, expect, test } from "bun:test";

import { main, mainAsync } from "../bin/forge.ts";
import { validateForgeConfig } from "../src/config/schema.ts";

describe("Forge CLI", () => {
  test("prints the version", () => {
    expect(main(["--version"])).toBe(0);
  });

  test("rejects unknown commands", () => {
    expect(main(["unknown-command"])).toBe(1);
  });

  test("graph command dispatches rather than showing a placeholder", async () => {
    const output: unknown[] = [];
    const original = console.log;
    console.log = (...values: unknown[]) => output.push(...values);
    try {
      expect(await mainAsync(["graph"])).toBe(0);
    } finally {
      console.log = original;
    }
    expect(output.join(" ")).not.toContain("not implemented");
  });

  test("runs workspace task names through the task runner", async () => {
    const dir = join(tmpdir(), `forge-run-${crypto.randomUUID()}`);
    await Bun.write(`${dir}/package.json`, JSON.stringify({ workspaces: ["packages/*"] }));
    await Bun.write(
      `${dir}/forge.json`,
      JSON.stringify({
        mode: "production",
        tasks: { build: { dependsOn: ["^build"], cache: true } },
      }),
    );
    await Bun.write(
      `${dir}/packages/a/package.json`,
      JSON.stringify({ name: "a", scripts: { build: 'bun -e \'Bun.write("a.txt", "built")\'' } }),
    );
    await Bun.write(
      `${dir}/packages/b/package.json`,
      JSON.stringify({
        name: "b",
        scripts: { build: 'bun -e \'Bun.write("b.txt", "built")\'' },
        dependencies: { a: "*" },
      }),
    );

    expect(await mainAsync(["run", "build", "--config", `${dir}/forge.json`])).toBe(0);
  });

  test("run supports filter and dry-run", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-filter-"));
    try {
      await Bun.write(join(root, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }));
      await Bun.write(
        join(root, "forge.json"),
        JSON.stringify({ tasks: { build: { cache: false } } }),
      );
      await Bun.write(
        join(root, "packages/a/package.json"),
        JSON.stringify({
          name: "@repo/a",
          scripts: { build: "bun -e 'throw new Error(\"should not run\")'" },
        }),
      );
      await Bun.write(
        join(root, "packages/b/package.json"),
        JSON.stringify({
          name: "@repo/b",
          scripts: { build: "bun -e 'throw new Error(\"should not run\")'" },
        }),
      );
      expect(
        await mainAsync([
          "run",
          "build",
          "--filter",
          "@repo/b",
          "--dry-run",
          "--config",
          join(root, "forge.json"),
        ]),
      ).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("runs check-types through workspace dependencies without that script", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-check-types-"));
    try {
      await Bun.write(join(root, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }));
      const config = join(root, "forge.json");
      await Bun.write(config, JSON.stringify({ tasks: { "check-types": { cache: false } } }));
      const packages = [
        {
          name: "app",
          dependencies: { bridge: "*" },
          scripts: { "check-types": "bun run check.ts" },
        },
        { name: "bridge", dependencies: { types: "*" } },
        { name: "types", scripts: { "check-types": "bun run check.ts" } },
      ];
      for (const pkg of packages) {
        await Bun.write(join(root, "packages", pkg.name, "package.json"), JSON.stringify(pkg));
      }
      await Bun.write(join(root, "packages/types/check.ts"), 'await Bun.write("checked", "ok");');
      await Bun.write(
        join(root, "packages/app/check.ts"),
        'if (!(await Bun.file("../types/checked").exists())) throw new Error("Types not checked");\nawait Bun.write("checked", "ok");',
      );

      expect(await mainAsync(["run", "check-types", "--config", config])).toBe(0);
      expect(await Bun.file(join(root, "packages/app/checked")).exists()).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("delegates framework lifecycle commands to project scripts", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-framework-"));
    try {
      const config = join(root, "forge.json");
      const scripts = {
        "app:build": "bun run build.ts",
        "app:dev": "bun run build.ts",
        "app:start": "bun run build.ts",
      };
      await Bun.write(
        join(root, "package.json"),
        JSON.stringify({
          dependencies: { "@tanstack/react-start": "*" },
          scripts,
        }),
      );
      await Bun.write(
        config,
        JSON.stringify({
          frameworkScripts: { build: "app:build", dev: "app:dev", start: "app:start" },
        }),
      );
      await Bun.write(
        join(root, "build.ts"),
        'await Bun.write("invoked", Bun.argv[2] ?? "");\nprocess.exitCode = Number(Bun.argv[3] ?? 0);',
      );

      for (const command of ["build", "dev", "start"]) {
        expect(await mainAsync([command, command, "7", "--config", config])).toBe(7);
        expect(await Bun.file(join(root, "invoked")).text()).toBe(command);
      }

      await Bun.write(
        config,
        JSON.stringify({
          frameworkScripts: { build: "app:build" },
          tanstackStart: { prerenderPaths: ["/"] },
        }),
      );
      expect(await mainAsync(["build", "--config", config])).toBe(1);
      expect(await Bun.file(join(root, "invoked")).text()).toBe("start");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("loads an explicit --config file", async () => {
    const dir = join(tmpdir(), `forge-cli-${crypto.randomUUID()}`);
    await Bun.write(`${dir}/entry.ts`, `export default { server: true };`);
    const path = `${dir}/forge.json`;
    await Bun.write(
      path,
      JSON.stringify({
        mode: "production",
        server: { port: 4321 },
        topology: {
          mode: "monolith",
          artifact: "bundle",
          services: {
            app: { workspace: ".", entry: "entry.ts", transport: "in-process", artifact: "bundle" },
          },
        },
      }),
    );

    expect(await mainAsync(["build", "--config", path])).toBe(0);
  });

  test("validates opt-in Start compiler configuration", () => {
    expect(validateForgeConfig({}).tanstackStart).toBeUndefined();
    const tanstackStart = {
      rustCompiler: "tools/compiler",
      serverFunctionModules: ["src/action.ts"],
    };
    expect(validateForgeConfig({ tanstackStart }).tanstackStart).toEqual(tanstackStart);
    expect(
      validateForgeConfig({ tanstackStart: { serverFunctionModules: [] } }).tanstackStart,
    ).toEqual({ serverFunctionModules: [] });

    for (const [options, key] of [
      [false, "tanstackStart"],
      [{ rustCompiler: " " }, "tanstackStart.rustCompiler"],
      [{ rustCompiler: 1 }, "tanstackStart.rustCompiler"],
      [{ serverFunctionModules: "src/action.ts" }, "tanstackStart.serverFunctionModules"],
      [{ serverFunctionModules: [""] }, "tanstackStart.serverFunctionModules.0"],
      [{ serverFunctionModules: [1] }, "tanstackStart.serverFunctionModules.0"],
      [{ serverFunctionModules: ["src/action.ts"] }, "tanstackStart.rustCompiler"],
    ] as const) {
      expect(() => validateForgeConfig({ tanstackStart: options }, "forge.json")).toThrow(
        `forge.json: ${key}:`,
      );
    }
  });

  test("forwards the configured Start compiler to native build and dev but not start", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-start-compiler-"));
    try {
      const config = join(root, "forge.config.ts");
      await Bun.write(
        config,
        `import { tanstackStartPlugin } from ${JSON.stringify(import.meta.resolve("../src/plugins/tanstack-start.ts"))};
        export default {
          plugins: [tanstackStartPlugin],
          server: { port: 0 },
          tanstackStart: { rustCompiler: "missing-compiler", serverFunctionModules: ["src/action.ts"] },
        };`,
      );

      const cli = [process.execPath, "--no-install", join(import.meta.dir, "../bin/forge.ts")];
      for (const command of ["build", "dev"]) {
        const child = Bun.spawn([...cli, command, "--config", config], { stderr: "pipe" });
        const stderr = await new Response(child.stderr).text();
        expect(await child.exited).toBe(1);
        expect(stderr).toContain(
          `Could not start the Forge Rust compiler: ${join(root, "missing-compiler")}`,
        );
      }

      await Bun.write(
        join(root, "dist/server.mjs"),
        'export default { fetch: () => new Response("emitted Start artifact") };',
      );
      const signal = AbortSignal.timeout(3000);
      const child = Bun.spawn([...cli, "start", "--config", config], { stdout: "pipe", signal });
      const reader = child.stdout.getReader();
      try {
        const { value } = await reader.read();
        const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
        if (!url) throw new Error("Forge Start did not report a listening URL");
        expect(await (await fetch(url, { signal })).text()).toBe("emitted Start artifact");
      } finally {
        child.kill();
        await reader.cancel();
        await child.exited;
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("composes imported plugins in a Forge-owned build", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-plugin-build-"));
    try {
      const config = join(root, "forge.config.ts");
      await Bun.write(
        join(root, "entry.ts"),
        'import result from "virtual:message"; console.log(result); export default () => new Response(result);',
      );
      await Bun.write(
        join(root, "plugins.ts"),
        `
        export const messages = () => ({
          name: "messages",
          onResolve: ({ id }) => id === "virtual:message" ? { id: "\\0message" } : null,
          onLoad: ({ id }) => id === "\\0message" ? { code: 'export default "initial";' } : null,
        });
        export const transform = (name, enforce, from, to) => ({
          name, enforce,
          onTransform: ({ id, code }) => id === "\\0message" ? code.replace(from, to) : null,
        });
      `,
      );
      await Bun.write(
        config,
        `
        import { messages, transform } from "./plugins.ts";
        export default {
          plugins: [transform("second", "post", "intermediate", "composed"), messages(),
            transform("first", "pre", "initial", "intermediate")],
          topology: { mode: "monolith", artifact: "bundle", services: {
            app: { workspace: ".", entry: "entry.ts" },
          } },
        };
      `,
      );

      expect(await mainAsync(["build", "--config", config])).toBe(0);
      const child = Bun.spawn([process.execPath, join(root, "dist/entry.js")], { stdout: "pipe" });
      expect((await new Response(child.stdout).text()).trim()).toBe("composed");
      expect(await child.exited).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("serves browser HTML and plugin-built assets through forge dev", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-browser-dev-"));
    const config = join(root, "forge.config.ts");
    await Bun.write(
      config,
      `export default {
      server: { html: "index.html", port: 0 },
      plugins: [{ name: "browser-message", onTransform({ id, code }) {
        return id.endsWith("main.ts") ? code.replace("before-transform", "after-transform") : null;
      } }],
    };`,
    );
    await Bun.write(
      join(root, "index.html"),
      '<h1>Forge browser app</h1><script type="module" src="./main.ts"></script>',
    );
    await Bun.write(join(root, "main.ts"), 'document.title = "before-transform";');
    const child = Bun.spawn([process.execPath, "./bin/forge.ts", "dev", "--config", config], {
      stdout: "pipe",
      stderr: "inherit",
    });
    const reader = child.stdout.getReader();
    let socket: WebSocket | undefined;
    try {
      const { value } = await reader.read();
      const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      expect(url).toBeDefined();
      const response = await fetch(url!);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain("Forge browser app");
      const script = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
      expect(script).toBeDefined();
      const asset = await fetch(new URL(script!, url));
      expect(asset.status).toBe(200);
      expect(await asset.text()).toContain("after-transform");
      expect((await fetch(new URL("/forge.config.ts", url))).status).toBe(404);
      const deepLink = new URL("/posts/first", url);
      const navigation = { headers: { Accept: "text/html" } };
      const deepPage = await fetch(deepLink, navigation);
      expect(deepPage.status).toBe(200);
      const deepScript = (await deepPage.text()).match(/<script[^>]+src="([^"]+)"/)?.[1];
      expect(deepScript).toBeDefined();
      expect((await fetch(new URL(deepScript!, deepLink))).status).toBe(200);
      expect((await fetch(new URL("/missing.js", url), navigation)).status).toBe(404);

      const socketUrl = new URL("/_hmr", url);
      socketUrl.protocol = "ws:";
      const connection = new WebSocket(socketUrl);
      socket = connection;
      const nextEvent = (type: "open" | "message") =>
        new Promise<Event>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 1500);
          connection.addEventListener(
            type,
            (event) => {
              clearTimeout(timer);
              resolve(event);
            },
            { once: true },
          );
        });
      await nextEvent("open");
      const failedBuild = nextEvent("message");
      await Bun.write(join(root, "main.ts"), "export const = ;");
      expect(JSON.parse(((await failedBuild) as MessageEvent).data).type).toBe("error");
      expect(await (await fetch(new URL(script!, url))).text()).toContain("after-transform");

      const rebuilt = nextEvent("message");
      await Bun.write(join(root, "main.ts"), 'document.title = "recovered";');
      const payload = JSON.parse(((await rebuilt) as MessageEvent).data);
      expect(payload.type).toBe("update");
      const nextHtml = await (await fetch(url!)).text();
      const nextScript = nextHtml.match(/<script[^>]+src="([^"]+)"/)?.[1];
      expect(await (await fetch(new URL(nextScript!, url))).text()).toContain("recovered");
    } finally {
      socket?.close();
      child.kill();
      await reader.cancel();
      await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  });

  test("requires an app-local React Compiler only when enabled", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-react-compiler-"));
    const config = join(root, "forge.json");
    const errors: string[] = [];
    const originalError = console.error;
    console.error = (message) => errors.push(String(message));
    try {
      await Bun.write(
        join(root, "index.html"),
        '<script type="module" src="./src/app.tsx"></script>',
      );
      await Bun.write(join(root, "src/app.tsx"), 'console.log("original source");');
      await Bun.write(
        config,
        JSON.stringify({ server: { html: "index.html" }, reactCompiler: true }),
      );
      expect(await mainAsync(["build", "--config", config])).toBe(1);
      expect(errors.join("\n")).toContain("oxc-transform-react");
      await Bun.write(
        config,
        JSON.stringify({ server: { html: "index.html" }, reactCompiler: false }),
      );
      expect(await mainAsync(["build", "--config", config])).toBe(0);
    } finally {
      console.error = originalError;
      await rm(root, { recursive: true, force: true });
    }
  });

  test("builds a browser HTML project without a service topology", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-browser-build-"));
    try {
      const config = join(root, "forge.json");
      await Bun.write(config, JSON.stringify({ server: { html: "index.html" } }));
      await Bun.write(join(root, "index.html"), '<script type="module" src="./main.ts"></script>');
      await Bun.write(join(root, "main.ts"), 'document.title = "production browser";');
      expect(await mainAsync(["build", "--config", config])).toBe(0);
      const html = await Bun.file(join(root, "dist/index.html")).text();
      const script = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
      expect(script).toBeDefined();
      expect(await Bun.file(join(root, "dist", script!)).text()).toContain("production browser");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("serves a native application through forge dev", async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-dev-app-"));
    const config = join(root, "forge.json");
    await Bun.write(config, JSON.stringify({ server: { entry: "app.ts", port: 0 } }));
    await Bun.write(
      join(root, "app.ts"),
      "export default { fetch: (request: Request) => new Response(new URL(request.url).pathname, { status: 201 }) };",
    );
    const child = Bun.spawn([process.execPath, "./bin/forge.ts", "dev", "--config", config], {
      stdout: "pipe",
      stderr: "inherit",
    });
    const reader = child.stdout.getReader();
    try {
      const { value } = await reader.read();
      expect(value).toBeDefined();
      const output = new TextDecoder().decode(value);
      const url = output.match(/http:\/\/\S+/)?.[0];
      expect(url).toBeDefined();
      const response = await fetch(new URL("/app-route", url));
      expect(response.status).toBe(201);
      expect(await response.text()).toBe("/app-route");
    } finally {
      child.kill();
      await reader.cancel();
      await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  });
});
