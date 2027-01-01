import { expect, test } from "bun:test";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";
import config from "./forge.config";

test("Flight rejects custom Start middleware and provider request helpers", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-flight-delegated-"));
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((file) =>
        cp(join(import.meta.dir, file), join(root, file), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    await Promise.all([
      Bun.write(
        join(root, "src/start.ts"),
        `
        import { createMiddleware, createStart } from "@tanstack/react-start";
        const globalMiddleware = createMiddleware().server(({ next }) => next());
        export const startInstance = createStart(() => ({ requestMiddleware: [globalMiddleware] }));
      `,
      ),
      Bun.write(
        join(root, "src/delegated-action.ts"),
        `
        "use server";
        import { getRequest } from "@tanstack/react-start/server";
        export async function requestUrl() { return getRequest().url; }
      `,
      ),
      Bun.write(
        join(root, "counter.tsx"),
        `
        "use client";
        import { requestUrl } from "./src/delegated-action";
        export function Counter() { return <button onClick={() => requestUrl()}>Run</button>; }
        export default function Caption() { return null; }
      `,
      ),
    ]);
    await expect(
      buildTanStackStart({ root, outdir: "middleware", flight: config.tanstackStart.flight }),
    ).rejects.toThrow("Flight requires default Start middleware and entries");
    await rm(join(root, "src/start.ts"));
    await expect(
      buildTanStackStart({ root, outdir: "request-helper", flight: config.tanstackStart.flight }),
    ).rejects.toThrow("unsupported Flight provider import @tanstack/react-start/server");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
