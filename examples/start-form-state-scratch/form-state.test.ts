import { test } from "bun:test";

test("Forge custom Start callback preserves POST form state across Router hydration", async () => {
  await import("./run");
}, 60_000);
