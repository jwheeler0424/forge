import { describe, expect, test } from "bun:test";

import { FORGE_VERSION } from "../src/index.ts";

describe("Phase 0 package contract", () => {
  test("exports the package version", () => {
    expect(FORGE_VERSION).toBe("0.7.0");
  });
});
