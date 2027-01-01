import { beforeAll, expect, test } from "bun:test";
import { basename, join } from "node:path";

import { buildProject } from "../../../src/build/bundler.ts";
import { ForgePluginHost } from "../../../src/core/plugin-host.ts";
import { tanstackRouterPlugin } from "../../../src/plugins/tanstack-router.ts";

const root = import.meta.dir;
let createAppRouter: typeof import("./src/router.ts").createAppRouter;

function verifyDependencies() {
  for (const name of ["@tanstack/react-router", "react", "react-dom"]) {
    try {
      Bun.resolveSync(name, root);
    } catch (cause) {
      throw new Error(
        `TanStack Router conformance needs the example's declared ${name} dependency`,
        { cause },
      );
    }
  }
}

function pluginHost() {
  const host = new ForgePluginHost();
  host.register(tanstackRouterPlugin);
  return host;
}

test("Forge's split production build loads the reports component through a dynamic import", async () => {
  verifyDependencies();
  const result = await buildProject({
    root,
    outdir: join(root, "dist"),
    write: false,
    entrypoints: [join(root, "index.html")],
    target: "browser",
    development: false,
    splitting: true,
    pluginHost: pluginHost(),
  });
  expect(result.success).toBe(true);
  const html = result.outputs.find((output) => output.type.startsWith("text/html"));
  expect(html).toBeDefined();
  const entryScripts: string[] = [];
  const document = new HTMLRewriter()
    .on('script[type="module"][src]', {
      element(element) {
        entryScripts.push(basename(element.getAttribute("src")!));
      },
    })
    .transform(await html!.text());
  expect(document).toContain('id="app"');
  expect(entryScripts).not.toHaveLength(0);

  const scanner = new Bun.Transpiler({ loader: "js" });
  const modules = new Map(
    await Promise.all(
      result.outputs
        .filter((output) => output.type.includes("javascript"))
        .map(async (output) => {
          const source = await output.text();
          return [basename(output.path), { source, imports: scanner.scanImports(source) }] as const;
        }),
    ),
  );
  const eager = new Set<string>();
  const dynamic = new Set<string>();
  const pending = [...entryScripts];
  for (const name of pending) {
    if (eager.has(name)) continue;
    eager.add(name);
    const module = modules.get(name);
    expect(module).toBeDefined();
    expect(module?.source).not.toContain("Dashboard reports");
    for (const dependency of module?.imports ?? []) {
      const target = basename(dependency.path);
      if (dependency.kind === "dynamic-import") dynamic.add(target);
      else if (dependency.kind === "import-statement") pending.push(target);
    }
  }
  expect(
    [...dynamic].some(
      (name) => !eager.has(name) && modules.get(name)?.source.includes("Dashboard reports"),
    ),
  ).toBe(true);
});

beforeAll(async () => {
  verifyDependencies();
  const result = await buildProject({
    root,
    outdir: join(root, "dist"),
    write: false,
    entrypoints: [join(root, "src/router.ts")],
    target: "bun",
    pluginHost: pluginHost(),
  });
  expect(result.success).toBe(true);
  ({ createAppRouter } = await import(
    `data:text/javascript,${encodeURIComponent(await result.outputs[0]!.text())}`
  ));
});

test.each([
  ["/", ["__root__", "/"], "success", undefined],
  ["/posts/first", ["__root__", "/posts/$postId"], "success", "First post"],
  ["/posts/missing", ["__root__", "/posts/$postId"], "notFound", undefined],
  ["/reports", ["__root__", "/_dashboard", "/_dashboard/reports"], "success", "Reports"],
  ["/missing-route", ["__root__"], "success", undefined],
] as const)("real Router resolves matches for %s", async (path, routeIds, status, title) => {
  const { createMemoryHistory } = await import("@tanstack/react-router");
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  await router.load();
  expect(router.state.matches.map((match: { routeId: string }) => match.routeId)).toEqual([
    ...routeIds,
  ]);
  expect(router.state.matches.at(-1)?.status).toBe(status);
  if (title) expect(router.state.matches.at(-1)?.loaderData).toEqual({ title });
});

test("real Router navigates, recovers from not-found with Back, and loads lazy reports", async () => {
  const { createMemoryHistory } = await import("@tanstack/react-router");
  const history = createMemoryHistory({ initialEntries: ["/"] });
  const router = createAppRouter(history);
  let historyLoad = router.load();
  const unsubscribe = history.subscribe(() => {
    historyLoad = router.load();
  });
  try {
    await historyLoad;
    expect(router.state.location.pathname).toBe("/");

    history.push("/posts/first");
    await historyLoad;
    expect(router.state.location.pathname).toBe("/posts/first");
    expect(router.state.matches.at(-1)).toMatchObject({
      status: "success",
      loaderData: { title: "First post" },
    });

    history.push("/posts/missing");
    await historyLoad;
    expect(router.state.location.pathname).toBe("/posts/missing");
    expect(router.state.matches.at(-1)?.status).toBe("notFound");

    history.back();
    await historyLoad;
    expect(router.state.location.pathname).toBe("/posts/first");
    expect(router.state.matches.at(-1)).toMatchObject({
      status: "success",
      loaderData: { title: "First post" },
    });

    history.push("/reports");
    await historyLoad;
    expect(router.state.location.pathname).toBe("/reports");
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: "/_dashboard/reports",
      status: "success",
      loaderData: { title: "Reports" },
    });
  } finally {
    unsubscribe();
  }
});
