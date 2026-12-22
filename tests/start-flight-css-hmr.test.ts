import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ordinaryStartAssetPrefix,
  ordinaryStartStylesheetUpdate,
  startFlightStylesheetUpdate,
} from "../src/dev/start-flight-css.ts";

async function update(replacements: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-css-hmr-"));
  const generations = ["a", "b"].map((id) => ({
    directory: join(root, id),
    flightDevPrefix: `/_forge/start/dev-${id.repeat(32)}/`,
  }));
  const [current, next] = generations as [
    (typeof generations)[number],
    (typeof generations)[number],
  ];
  try {
    for (const generation of generations) {
      await Bun.write(join(generation.directory, "server.mjs"), "export default {};");
      for (const [file, css] of Object.entries(replacements)) {
        await Bun.write(
          join(generation.directory, "public", generation.flightDevPrefix.slice(1), file),
          generation === next ? css : ".probe { color: red; }",
        );
      }
    }
    return await startFlightStylesheetUpdate(["changed.css"], current, next);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}

test("Flight CSS HMR does not publish a stylesheet that Bun rejects", async () => {
  await expect(update({ "app.css": ".probe { color red; background: blue }" })).rejects.toThrow(
    /Unexpected token: red/,
  );
});

test("Flight CSS HMR accepts Bun recovery of a missing closing brace", async () => {
  expect(await update({ "app.css": ".probe { color: blue" })).toEqual({
    from: `/_forge/start/dev-${"a".repeat(32)}/app.css`,
    to: `/_forge/start/dev-${"b".repeat(32)}/app.css`,
  });
});

test("Flight CSS HMR parses published CSS without resolving browser URLs on disk", async () => {
  expect(
    await update({
      "app.css": '@import "/shared.css"; .probe { background: url("/logo.png"); }',
    }),
  ).toEqual({
    from: `/_forge/start/dev-${"a".repeat(32)}/app.css`,
    to: `/_forge/start/dev-${"b".repeat(32)}/app.css`,
  });
});

test("Flight CSS HMR returns one transaction for multiple changed outputs", async () => {
  expect(
    await update({
      "app.css": ".probe { color: blue; }",
      "shared.css": ".probe { color: green; }",
    }),
  ).toEqual({
    replacements: ["app.css", "shared.css"].map((name) => ({
      from: `/_forge/start/dev-${"a".repeat(32)}/${name}`,
      to: `/_forge/start/dev-${"b".repeat(32)}/${name}`,
    })),
  });
});

test("ordinary Start pairs hashed styles by reference order, not asset table order", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-start-css-hmr-"));
  const href = (name: string) => ordinaryStartAssetPrefix + name;
  const write = async (id: string, names: string[], script: string) => {
    const directory = join(root, id);
    const urls = names.map(href);
    const table = [...urls].sort().map((url) => [url, "text/css"]);
    await Bun.write(
      join(directory, "server.mjs"),
      `var assets = new Map(${JSON.stringify(table)});
const shell = ${JSON.stringify(urls)};
${script}`,
    );
    for (const name of names) {
      await Bun.write(join(directory, "public", href(name).slice(1)), `.probe { color: ${id}; }`);
    }
    return { directory };
  };
  try {
    const previous = await write("red", ["client-a.css", "chunk-z.css"], "export default 1;");
    const next = await write("blue", ["client-z.css", "chunk-a.css"], "export default 1;");
    const replacements = [
      { from: href("client-a.css"), to: href("client-z.css") },
      { from: href("chunk-z.css"), to: href("chunk-a.css") },
    ];
    expect(await ordinaryStartStylesheetUpdate(["shell.css", "chunk.css"], previous, next)).toEqual(
      { replacements },
    );
    expect(
      await ordinaryStartStylesheetUpdate(["shell.css", "main.tsx"], previous, next),
    ).toBeUndefined();
    const executable = await write("green", ["client-z.css", "chunk-a.css"], "export default 2;");
    expect(
      await ordinaryStartStylesheetUpdate(["shell.css"], previous, executable),
    ).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
});
