import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startFlightStylesheetUpdate } from "../src/dev/start-flight-css.ts";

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

test("Flight CSS HMR leaves multiple changed outputs to reload", async () => {
  expect(
    await update({
      "app.css": ".probe { color: blue; }",
      "shared.css": ".probe { color: green; }",
    }),
  ).toBeUndefined();
});
