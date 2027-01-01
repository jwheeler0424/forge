import { expect, test } from "bun:test";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";

test("Flight accepts dotted, $param, .js and .jsx source names", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-source-names-"));
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    await Promise.all([
      Bun.write(
        join(root, "src/actions/count.$step.v2.js"),
        '"use server";\nexport async function add(value) { return value + 35; }\n',
      ),
      Bun.write(
        join(root, "src/actions/forward.$id.js"),
        '"use server";\nexport { add } from "./count.$step.v2.js";\n',
      ),
      Bun.write(
        join(root, "src/ui/card.$id.v1.jsx"),
        `"use client";
        import { useState } from "react";
        import { add } from "../actions/forward.$id.js";
        export function Card() {
          const [count, setCount] = useState(7);
          return <button onClick={async () => setCount(await add(count))}>Card: {count}</button>;
        }`,
      ),
      Bun.write(
        join(root, "src/flight.$provider.v2.jsx"),
        `import { renderServerComponent } from "@tanstack/react-start/rsc";
        import { Card } from "./ui/card.$id.v1.jsx";
        export const renderFlight = () => renderServerComponent(<Card />);`,
      ),
    ]);
    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      flight: { entry: "src/flight.$provider.v2.jsx" },
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: handler.fetch.bind(handler),
    });
    try {
      const browser = await chromium.launch({
        ...(process.platform === "linux"
          ? {
              executablePath: "/usr/bin/chromium",
              args: ["--no-sandbox", "--disable-dev-shm-usage"],
            }
          : { channel: "chrome" }),
        timeout: 10_000,
      });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(8_000);
        await page.goto(server.url.href);
        await page.getByRole("button", { name: "Card: 7", exact: true }).click();
        await page.getByRole("button", { name: "Card: 42", exact: true }).waitFor();
      } finally {
        await browser.close();
      }
    } finally {
      await server.stop(true);
    }
    for (const entry of ["src/.hidden.tsx", "src/../escape.tsx", "../escape.tsx"])
      await expect(buildTanStackStart({ root, outdir: "dist", flight: { entry } })).rejects.toThrow(
        "invalid Flight source",
      );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
