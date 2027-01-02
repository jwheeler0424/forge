import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  planLazyRouteCss,
  planStandaloneLazyRouteCss,
  type Stylesheet,
} from "../src/plugins/lazy-route-css";

function stylesheet(href: string, text: string) {
  return { href, text, bytes: new TextEncoder().encode(text) };
}

function icon(fill: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${fill}"/></svg>`;
}

test.each(["shared-first", "shared-last", "different-shared-source"])(
  "uses source ownership and cascade order for ordinary Bun CSS: %s",
  async (variant) => {
    const root = await mkdtemp(join(tmpdir(), "forge-standalone-css-"));
    try {
      const sources = {
        "client.ts": `import "./shell.css";
          export const alpha = () => import("./alpha.ts");
          export const beta = () => import("./beta.ts");`,
        "alpha.ts": 'import "./common.css"; import "./alpha.css"; export const alpha = 1;',
        "beta.ts":
          variant === "shared-last"
            ? 'import "./beta.css"; import "./common.css"; export const beta = 2;'
            : `import "./${variant === "different-shared-source" ? "copy" : "common"}.css";
            import "./beta.css"; export const beta = 2;`,
        "shell.css": ".card{--marker:shell}",
        "common.css": ".card{--marker:common}",
        "alpha.css": ".card:where(.alpha){--marker:alpha}",
        "beta.css": ".card:where(.beta){--marker:beta}",
        ...(variant === "different-shared-source" ? { "copy.css": ".card{--marker:common}" } : {}),
      };
      await Promise.all(
        Object.entries(sources).map(([name, text]) => Bun.write(join(root, name), text)),
      );
      const make = async (dir: string, entries: string[]) => {
        const outdir = join(root, dir);
        const build = await Bun.build({
          root,
          outdir,
          entrypoints: entries.map((entry) => join(root, entry)),
          target: "browser",
          splitting: true,
          metafile: true,
          minify: { whitespace: true },
        });
        if (!build.metafile) throw new Error("Missing Bun metafile");
        const sheets = new Map<string, ReturnType<typeof stylesheet>>();
        for (const artifact of build.outputs.filter(({ path }) => path.endsWith(".css"))) {
          const path = relative(outdir, artifact.path).replaceAll("\\", "/");
          sheets.set(`./${path}`, stylesheet(`/${dir}/${path}`, await artifact.text()));
        }
        return { metafile: build.metafile, sheets };
      };
      const native = await make("native", ["client.ts"]);
      const standalone = await make(
        "standalone",
        Object.keys(sources).filter((name) => name.endsWith(".css")),
      );
      const outputs = native.metafile.outputs;
      const routes = new Map(
        ["alpha", "beta"].map((id) => {
          const output = Object.keys(outputs).find(
            (key) => key.endsWith(".js") && basename(outputs[key]!.entryPoint ?? "") === `${id}.ts`,
          );
          if (!output) throw new Error(`Missing lazy chunk for ${id}`);
          return [id, output];
        }),
      );
      const original = native.sheets.get(outputs["./client.js"]!.cssBundle!)!;
      const reference = (id: string) =>
        native.sheets.get(outputs[routes.get(id)!]!.cssBundle!)!.text.trimEnd();
      if (variant === "shared-last") {
        expect(reference("beta")).toBe(sources["beta.css"] + sources["common.css"]);
      } else {
        expect(reference("beta")).toBe(sources["common.css"] + sources["beta.css"]);
      }
      const plan = planStandaloneLazyRouteCss(native, standalone, "./client.js", routes);
      if (variant !== "shared-first") {
        expect(plan).toBeUndefined();
        return;
      }
      expect(plan?.eager).toEqual(["/standalone/shell.css"]);
      for (const id of routes.keys()) {
        const links = plan?.byRoute.get(id);
        expect(links).toEqual(["/standalone/common.css", `/standalone/${id}.css`]);
        const css = [...(plan?.eager ?? []), ...(links ?? [])].map((href) =>
          [...standalone.sheets.values()].find((sheet) => sheet.href === href)!.text.trimEnd(),
        );
        expect(css).toEqual([
          sources["shell.css"],
          sources["common.css"],
          id === "alpha" ? sources["alpha.css"] : sources["beta.css"],
        ]);
        expect(css.slice(1).join("")).toBe(reference(id));
        const sibling = id === "alpha" ? sources["beta.css"] : sources["alpha.css"];
        expect(original.text.trimEnd().replace(sibling, "")).toBe(css.join(""));
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("declines splits that change URL bases or stylesheet-local directives", () => {
  const shell = stylesheet("/shell.css", ".shell{color:black}");
  for (const prefix of [
    '.shared{background:url("./icon.svg")}',
    ".shared{background:url()}",
    ".shared{background:url(#icon)}",
    ".shared{background:url(//cdn.example/icon.svg)}",
    ".shared{background:u\\72l(./icon.svg)}",
    ".shared{/* comment */color:red}",
    ".shared{--marker:caf\u00e9}",
    "@layer reset, theme;.shared{color:red}",
    '@import "/assets/other.css";.shared{color:red}',
    '@namespace svg "http://www.w3.org/2000/svg";.shared{color:red}',
    '.shared{background:image-set("./icon.svg" 1x)}',
    '.shared{background:url("/assets/shared/icon.svg")}',
  ]) {
    const shared = stylesheet("/shared/common.css", prefix);
    const routes = new Map(
      ["alpha", "beta"].map((route) => {
        const suffix = `.${route}{color:blue}`;
        return [
          route,
          {
            reference: stylesheet(`/${route}/full.css`, prefix + suffix),
            exclusive: stylesheet(`/${route}/unique.css`, suffix),
          },
        ];
      }),
    );
    expect(planLazyRouteCss(shell, shared, routes)).toBeUndefined();
  }
});

test("declines byte-identical splits inside an unfinished CSS rule", () => {
  const shell = stylesheet("/shell.css", ".shell{color:black}");
  const shared = stylesheet("/shared/common.css", "@media screen{.shared{color:red}");
  const routes = new Map(
    ["alpha", "beta"].map((route) => {
      const text = `.${route}{color:blue}}`;
      return [
        route,
        {
          reference: stylesheet(`/${route}/full.css`, shared.text + text),
          exclusive: stylesheet(`/${route}/unique.css`, text),
        },
      ];
    }),
  );
  expect(planLazyRouteCss(shell, shared, routes)).toBeUndefined();
});

const sources = {
  "client.ts": `import "./shell.css";
    export const alpha = () => import("./alpha.ts");
    export const beta = () => import("./beta.ts");`,
  "shell.css": ".shell { --marker: shell; }",
  "alpha.ts": `import "./shared.css";
    import styles from "./alpha.module.css";
    import "./alpha.css";
    export const className = styles.button;`,
  "beta.ts": `import "./shared.css";
    import styles from "./beta.module.css";
    import "./beta.css";
    export const className = styles.button;`,
  "alpha.css": `@import "./alpha-import.css" layer(route) supports(display: grid) screen;
    .order:where(.alpha) { --marker: alpha-last; background-image: url(./alpha/icon.svg); }`,
  "beta.css":
    ".order:where(.beta) { --marker: beta-last; background-image: url(./beta/icon.svg); }",
  "shared.css":
    ".order { --marker: shared-first; } .shared { background-image: url(./shared/icon.svg); }",
  "alpha/icon.svg": icon("red"),
  "beta/icon.svg": icon("blue"),
  "shared/icon.svg": icon("green"),
  "alpha-import.css": ".alpha.imported { --import-marker: alpha-import; }",
  "alpha.module.css": '.button { composes: base from "./base.module.css"; color: red; }',
  "beta.module.css": '.button { composes: base from "./base.module.css"; color: blue; }',
  "base.module.css": ".base { display: grid; }",
  "shared.ts": 'import "./shared.css"; import "./base.module.css";',
  "alpha.html": '<script type="module" src="./alpha.ts"></script>',
  "beta.html": '<script type="module" src="./beta.ts"></script>',
};

interface Build {
  build: Bun.BuildOutput;
  assets: ReadonlyMap<string, Uint8Array>;
}

async function entryArtifact({ build, assets }: Build, outdir: string, entry: string) {
  const outputs = build.metafile?.outputs ?? {};
  const match = Object.entries(outputs).find(
    ([, output]) => output.entryPoint && basename(output.entryPoint) === entry && output.cssBundle,
  );
  if (!match) throw new Error(`Missing CSS-bearing JS output for ${entry}`);
  const [jsPath, output] = match;
  const css = build.outputs.find(
    (artifact) => artifact.path === resolve(outdir, output.cssBundle ?? ""),
  );
  const js = build.outputs.find((artifact) => artifact.path === resolve(outdir, jsPath));
  if (!css || !js) {
    throw new Error(
      `Expected ${jsPath} and ${output.cssBundle}; emitted ${build.outputs
        .map((artifact) => `${artifact.path} (${artifact.kind}/${artifact.loader})`)
        .join(", ")}`,
    );
  }
  return {
    js,
    jsPath,
    imports: output.imports,
    css: {
      href: `/${basename(outdir)}/${relative(outdir, css.path).replaceAll("\\", "/")}`,
      text: await css.text(),
      bytes: new Uint8Array(await css.arrayBuffer()),
      assets,
    },
  };
}

async function checkChromeNavigation(
  native: Build,
  entry: string,
  routeChunks: ReadonlyMap<string, string>,
  sheets: readonly Stylesheet[],
  assets: ReadonlyMap<string, Uint8Array>,
  byRoute: ReadonlyMap<string, readonly string[]>,
  routeClasses: ReadonlyMap<string, string>,
) {
  const [eager, ...lazy] = sheets;
  if (!eager) throw new Error("Missing eager CSS");
  const alphaChunk = routeChunks.get("alpha");
  const betaChunk = routeChunks.get("beta");
  if (!alphaChunk || !betaChunk) throw new Error("Missing original lazy chunks");
  const requests: string[] = [];
  const styles = new Map(sheets.map((sheet) => [sheet.href, Buffer.from(sheet.bytes)]));
  const scripts = new Map(
    native.build.outputs
      .filter((item) => item.path.endsWith(".js"))
      .map((item) => [`/native/${basename(item.path)}`, item]),
  );
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      requests.push(path);
      if (path === "/" || routeClasses.has(path.slice(1))) {
        const route = path.slice(1);
        const matchedSheets = byRoute.get(route) ?? [];
        return new Response(
          `<!doctype html>
      <link rel="stylesheet" href="${eager.href}">
      ${matchedSheets.map((href) => `<link rel="stylesheet" href="${href}" data-route-style>`).join("")}
      <nav><a href="/alpha">Alpha</a> <a href="/beta">Beta</a> <a href="/">Home</a></nav>
      <main class="shell"><div id="page" class="${route ? `order imported ${route} ${routeClasses.get(route)}` : ""}">${route ? `<div class="shared">${route}</div>` : "home"}</div></main>
      <script type="module">
        import { alpha, beta } from ${JSON.stringify(entry)};
        const loaders = { alpha, beta };
        const css = ${JSON.stringify(Object.fromEntries(byRoute))};
        const links = new Map([...document.querySelectorAll('link[data-route-style]')]
          .map(link => [link.getAttribute('href'), link]));
        let active = [...links.keys()];
        async function render(route) {
          const next = css[route] ?? [];
          const [module] = await Promise.all([
            loaders[route]?.(),
            ...next.map((href) => {
              if (links.has(href)) return;
              const link = document.createElement('link');
              link.rel = 'stylesheet';
              link.media = 'not all';
              link.href = href;
              links.set(href, link);
              return new Promise((resolve, reject) => {
                link.onload = resolve;
                link.onerror = () => reject(new Error('Failed to load ' + href));
                document.head.append(link);
              });
            }),
          ]);
          for (const href of active) if (!next.includes(href)) {
            links.get(href).remove();
            links.delete(href);
          }
          for (const href of next) links.get(href).media = 'all';
          active = next;
          const page = document.querySelector('#page');
          page.className = module ? 'order imported ' + route + ' ' + module.className : '';
          page.innerHTML = module ? '<div class="shared">' + route + '</div>' : 'home';
        }
        document.querySelector('nav').addEventListener('click', (event) => {
          event.preventDefault();
          history.pushState(null, '', event.target.pathname);
          window.transition = render(location.pathname.slice(1));
        });
        window.addEventListener('popstate', () => {
          window.transition = render(location.pathname.slice(1));
        });
      </script>`,
          { headers: { "content-type": "text/html" } },
        );
      }
      const css = styles.get(path);
      if (css !== undefined) return new Response(css, { headers: { "content-type": "text/css" } });
      const script = scripts.get(path);
      if (script) return new Response(script, { headers: { "content-type": "text/javascript" } });
      const image = assets.get(path);
      if (image)
        return new Response(Buffer.from(image), { headers: { "content-type": "image/svg+xml" } });
      return new Response(null, { status: 404 });
    },
  });
  try {
    await using view = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await view.navigate(server.url.href);
    expect(
      await view.evaluate(
        "getComputedStyle(document.querySelector('main')).getPropertyValue('--marker').trim()",
      ),
    ).toBe("shell");
    expect(await view.evaluate("document.querySelector('#page').textContent")).toBe("home");
    expect(requests.filter((path) => path.endsWith(".css"))).toEqual([eager.href]);
    expect(requests).not.toContain(alphaChunk);
    expect(requests).not.toContain(betaChunk);
    expect(requests.some((path) => path.startsWith("/assets/"))).toBe(false);

    const click = async (path: string) => {
      await view.click(`nav a[href="${path}"]`);
      await view.evaluate("window.transition");
      expect(await view.evaluate("location.pathname")).toBe(path);
    };
    for (const [route, color] of [
      ["alpha", "rgb(255, 0, 0)"],
      ["beta", "rgb(0, 0, 255)"],
    ] as const) {
      await click(`/${route}`);
      expect(
        await view.evaluate(`(() => {
        const page = document.querySelector('#page');
        const style = getComputedStyle(page);
        return [page.textContent, style.color, style.display, style.getPropertyValue('--marker').trim(),
          style.getPropertyValue('--import-marker').trim(), new URL(style.backgroundImage.slice(5, -2)).pathname,
          new URL(getComputedStyle(page.firstElementChild).backgroundImage.slice(5, -2)).pathname,
          [...document.querySelectorAll('link[rel=stylesheet]')].map(link => new URL(link.href).pathname)];
      })()`),
      ).toEqual([
        route,
        color,
        "grid",
        `${route}-last`,
        route === "alpha" ? "alpha-import" : "",
        `/assets/${route}/icon.svg`,
        "/assets/shared/icon.svg",
        [eager.href, ...(byRoute.get(route) ?? [])],
      ]);
      expect(requests).toContain(route === "alpha" ? alphaChunk : betaChunk);
      expect(
        await view.evaluate(`new Promise(resolve => {
        const start = performance.now();
        function checkAssets() {
          const paths = [${JSON.stringify(`/assets/${route}/icon.svg`)}, '/assets/shared/icon.svg'];
          if (paths.every(path => performance.getEntriesByName(location.origin + path)
              .some(entry => entry.responseStatus === 200))) return resolve(true);
          if (performance.now() - start > 2000) return resolve(false);
          requestAnimationFrame(checkAssets);
        }
        checkAssets();
      })`),
      ).toBe(true);
      if (route === "alpha") {
        expect(requests).not.toContain(betaChunk);
        expect(requests).not.toContain("/assets/beta/icon.svg");
        for (const href of byRoute.get("beta") ?? []) {
          if (!byRoute.get("alpha")?.includes(href)) expect(requests).not.toContain(href);
        }
      }
    }
    await click("/");
    expect(await view.evaluate("document.querySelector('#page').textContent")).toBe("home");
    expect(await view.evaluate("document.querySelectorAll('link[rel=stylesheet]').length")).toBe(1);
    expect(requests.filter((path) => path.endsWith(".css")).sort()).toEqual(
      [eager, ...lazy].map((sheet) => sheet.href).sort(),
    );
    expect(requests.filter((path) => path === "/")).toHaveLength(1);

    if (byRoute.size) {
      await view.navigate(new URL("/alpha", server.url).href);
      expect(
        await view.evaluate(`(() => {
        const page = document.querySelector('#page');
        const style = getComputedStyle(page);
        return [page.textContent, style.color, style.getPropertyValue('--marker').trim(),
          [...document.querySelectorAll('link[rel=stylesheet]')].map(link => new URL(link.href).pathname)];
      })()`),
      ).toEqual([
        "alpha",
        "rgb(255, 0, 0)",
        "alpha-last",
        [eager.href, ...(byRoute.get("alpha") ?? [])],
      ]);
      await click("/beta");
      expect(
        await view.evaluate(
          "[...document.querySelectorAll('link[rel=stylesheet]')].map(link => new URL(link.href).pathname)",
        ),
      ).toEqual([eager.href, ...(byRoute.get("beta") ?? [])]);
      await click("/");
      expect(await view.evaluate("document.querySelectorAll('link[rel=stylesheet]').length")).toBe(
        1,
      );
      await view.evaluate(`new Promise(resolve => {
        addEventListener('popstate', () => resolve(window.transition), { once: true });
        history.back();
      })`);
      expect(await view.evaluate("document.querySelector('#page').textContent")).toBe("beta");
      expect(
        await view.evaluate(
          "[...document.querySelectorAll('link[rel=stylesheet]')].map(link => new URL(link.href).pathname)",
        ),
      ).toEqual([eager.href, ...(byRoute.get("beta") ?? [])]);
    }
  } finally {
    await server.stop(true);
  }
}

test("keeps Bun's original lazy JS while factoring a verified shared CSS prefix", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-lazy-css-"));
  try {
    await Promise.all(
      Object.entries(sources).map(([name, text]) => Bun.write(join(root, name), text)),
    );
    const make = async (
      name: string,
      entrypoints: string[],
      files?: Record<string, string>,
    ): Promise<Build> => {
      const assets = new Map<string, Uint8Array>();
      const build = await Bun.build({
        root,
        entrypoints: entrypoints.map((entry) => join(root, entry)),
        outdir: join(root, name),
        target: "browser",
        splitting: true,
        metafile: true,
        minify: { whitespace: true },
        files,
        naming: { entry: "[name]-[hash].[ext]" },
        plugins: [
          {
            name: "prototype-asset-rebasing",
            setup(builder) {
              builder.onResolve({ filter: /\/icon\.svg$/ }, async (args) => {
                if (args.kind !== "url-token") return;
                const path = resolve(dirname(args.importer), args.path);
                const local = relative(root, path).replaceAll("\\", "/");
                if (!/^(?:alpha|beta|shared)\/icon\.svg$/.test(local)) return;
                const url = `/assets/${local}`;
                assets.set(url, await Bun.file(path).bytes());
                return { path: url, external: true };
              });
            },
          },
        ],
      });
      return { build, assets };
    };
    const native = await make("native", ["client.ts"]);
    const eager = await entryArtifact(native, join(root, "native"), "client.ts");
    expect(eager.css.text).toContain("alpha-last");
    expect(eager.css.text).toContain("beta-last");
    const reference = await make("reference", ["alpha.ts", "beta.ts"]);
    const shared = await make("shared", ["shared.ts"]);
    const unique = await make("unique", ["client.ts", "alpha.ts", "beta.ts"], {
      [join(root, "client.ts")]: 'import "./shell.css";',
      [join(root, "shared.css")]: "",
      [join(root, "base.module.css")]: ".base {}",
    });
    const shell = (await entryArtifact(unique, join(root, "unique"), "client.ts")).css;
    const common = (await entryArtifact(shared, join(root, "shared"), "shared.ts")).css;
    const routes = new Map<string, { reference: typeof common; exclusive: typeof common }>();
    const routeChunks = new Map<string, string>();
    const routeClasses = new Map<string, string>();
    for (const route of ["alpha", "beta"]) {
      const original = await entryArtifact(native, join(root, "native"), `${route}.ts`);
      const full = await entryArtifact(reference, join(root, "reference"), `${route}.ts`);
      const exclusive = await entryArtifact(unique, join(root, "unique"), `${route}.ts`);
      expect(eager.imports).toContainEqual({ path: original.jsPath, kind: "dynamic-import" });
      routeChunks.set(route, `/native/${basename(original.js.path)}`);
      expect(original.css.text).toBe(full.css.text);
      const { className } = await import(pathToFileURL(original.js.path).href);
      routeClasses.set(route, className);
      const [baseClass, routeClass] = (className as string).split(" ");
      expect(common.text).toContain(`.${baseClass}{display:grid}`);
      expect(exclusive.css.text).toContain(`.${routeClass}{color:`);
      expect(exclusive.css.text).not.toContain(baseClass);
      expect(exclusive.css.text).not.toContain("shared-first");
      expect(exclusive.css.text).toContain(`${route}-last`);
      expect(exclusive.css.text).toContain(`/assets/${route}/icon.svg`);
      expect(exclusive.css.text).not.toContain(route === "alpha" ? "beta-last" : "alpha-last");
      routes.set(route, { reference: full.css, exclusive: exclusive.css });
    }
    const alpha = routes.get("alpha")!;
    const beta = routes.get("beta")!;
    expect(alpha.exclusive.text).toContain("@media screen{@supports (display:grid){@layer route{");
    expect(alpha.exclusive.text.indexOf("alpha-import")).toBeLessThan(
      alpha.exclusive.text.indexOf("alpha-last"),
    );
    expect(shell.text.trim()).toBe(".shell{--marker:shell}");
    const plan = planLazyRouteCss(shell, common, routes);
    expect(plan).toEqual({
      eager: [shell.href],
      byRoute: new Map([
        ["alpha", [common.href, alpha.exclusive.href]],
        ["beta", [common.href, beta.exclusive.href]],
      ]),
      assets: new Map([
        ["/assets/shared/icon.svg", new TextEncoder().encode(sources["shared/icon.svg"])],
        ["/assets/alpha/icon.svg", new TextEncoder().encode(sources["alpha/icon.svg"])],
        ["/assets/beta/icon.svg", new TextEncoder().encode(sources["beta/icon.svg"])],
      ]),
    });
    const staleAssets = new Map(alpha.exclusive.assets).set(
      "/assets/alpha/icon.svg",
      new Uint8Array([0]),
    );
    const stale = new Map(routes).set("alpha", {
      ...alpha,
      exclusive: { ...alpha.exclusive, assets: staleAssets },
    });
    expect(planLazyRouteCss(shell, common, stale)).toBeUndefined();
    const reorderedBuild = await make("reordered", ["beta.ts"], {
      [join(root, "beta.ts")]: `import styles from "./beta.module.css";
        import "./beta.css";
        import "./shared.css";
        export const className = styles.button;`,
    });
    const reorderedCss = (await entryArtifact(reorderedBuild, join(root, "reordered"), "beta.ts"))
      .css;
    expect(reorderedCss.text.indexOf("beta-last")).toBeLessThan(
      reorderedCss.text.indexOf("shared-first"),
    );
    const reordered = new Map(routes).set("beta", { ...beta, reference: reorderedCss });
    const rejected = planLazyRouteCss(shell, common, reordered);
    expect(rejected).toBeUndefined();

    if (!plan) throw new Error("Expected a proven split");
    const entry = `/native/${basename(eager.js.path)}`;
    await checkChromeNavigation(
      native,
      entry,
      routeChunks,
      [shell, common, alpha.exclusive, beta.exclusive],
      plan.assets,
      plan.byRoute,
      routeClasses,
    );
    if (!rejected) {
      await checkChromeNavigation(
        native,
        entry,
        routeChunks,
        [eager.css],
        native.assets,
        new Map(),
        routeClasses,
      );
    }

    await Bun.write(join(root, "client.ts"), 'import "./shell.css";');
    const cli = Bun.spawnSync({
      cmd: [
        process.execPath,
        "build",
        "./client.ts",
        "./alpha.html",
        "./beta.html",
        "--splitting",
        "--css-chunking",
        "--outdir=./cli",
        "--metafile=./cli/meta.json",
      ],
      cwd: root,
    });
    expect(cli.stderr.toString()).toBe("");
    expect(cli.exitCode).toBe(0);
    const meta = await Bun.file(join(root, "cli/meta.json")).json();
    for (const route of ["alpha", "beta"]) {
      const outputs: Bun.BuildMetafile["outputs"] = meta.outputs;
      const css = Object.values(outputs).find(
        (output) => output.entryPoint === `${route}.html` && output.cssBundle,
      )?.cssBundle;
      const artifact = css && outputs[css];
      if (!artifact) throw new Error(`Missing CLI CSS for ${route}`);
      expect(Object.keys(artifact.inputs)).toContain("shared.css");
      expect(Object.keys(artifact.inputs)).toContain("base.module.css");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 20_000);
