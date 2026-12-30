import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ModuleGraph } from "../src/graph/module-graph.ts";
import { SingletonAnalyzer } from "../src/graph/singleton-analyzer.ts";
import { HotSwapRegistry } from "../src/dev/hot-swap.ts";
import { HmrHub } from "../src/dev/hmr-hub.ts";
import { classifyWatcherEvent, ForgeDevServer } from "../src/dev/server.ts";

describe("Phase 3 graph and hot-swap", () => {
  test("classifies create change delete and rename watcher events precisely", () => {
    expect(classifyWatcherEvent("change", true)).toBe("change");
    expect(classifyWatcherEvent("rename", true)).toBe("create-or-rename");
    expect(classifyWatcherEvent("rename", false)).toBe("delete-or-rename");
  });

  test("builds reverse closures and reports reverse dependents", () => {
    const graph = new ModuleGraph();
    graph.addEdge("src/routes/user.ts", "src/components/user-card.ts");
    graph.addEdge("src/app.ts", "src/routes/user.ts");

    expect(graph.reverseImporters("src/components/user-card.ts")).toEqual([
      "src/routes/user.ts",
      "src/app.ts",
    ]);
  });

  test("classifies singleton reachability as restart and pure route edits as hot-swap", () => {
    const graph = new ModuleGraph();
    graph.addEdge("src/app.ts", "src/routes/user.ts");
    graph.addEdge("src/routes/user.ts", "src/db/pool.ts");

    const analyzer = new SingletonAnalyzer(graph, {
      inferFromGraph: true,
      forceRestart: ["forge.config.ts"],
      forceHotSwap: [],
      singletonPatterns: ["pool"],
    });

    expect(analyzer.classify(["src/routes/user.ts"])).toBe("restart");
    expect(analyzer.classify(["src/routes/pure.ts"])).toBe("hot-swap");
  });

  test("forceRestart overrides hot-swap and forceHotSwap overrides singleton patterns", () => {
    const graph = new ModuleGraph();
    graph.addEdge("src/app.ts", "src/db/pool.ts");

    const analyzer = new SingletonAnalyzer(graph, {
      inferFromGraph: true,
      forceRestart: ["forge.config.ts"],
      forceHotSwap: ["src/routes/safe.ts"],
      singletonPatterns: ["pool"],
    });

    expect(analyzer.classify(["forge.config.ts"])).toBe("restart");
    expect(analyzer.classify(["src/routes/safe.ts"])).toBe("hot-swap");
  });

  test("hot-swap generations drain old handlers before becoming inactive", async () => {
    const registry = new HotSwapRegistry<{ value: number }>();
    registry.activate("src/routes/user.ts", { value: 1 });

    const first = registry.acquire("src/routes/user.ts");
    registry.activate("src/routes/user.ts", { value: 2 });

    expect(registry.oldGenerationCount("src/routes/user.ts")).toBe(1);
    registry.release("src/routes/user.ts", first);

    expect(registry.current("src/routes/user.ts")?.value).toBe(2);
    expect(registry.oldGenerationCount("src/routes/user.ts")).toBe(0);
  });

  test("starts and stops the Bun dev server on an ephemeral port", async () => {
    const dir = await mkdtemp(join(tmpdir(), "forge-phase3-"));
    const server = new ForgeDevServer({
      config: { server: { host: "127.0.0.1", port: 0 } },
      root: dir,
    });

    try {
      const started = await server.start();
      expect(started.port).toBeGreaterThan(0);
      await expect(fetch(new URL("/_hmr", started.url))).resolves.toBeInstanceOf(Response);
      await server.stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("HMR hub tracks subscribers and broadcasts text payloads", () => {
    const hub = new HmrHub();
    const sent: unknown[] = [];

    hub.addClient("one", (payload) => sent.push(payload));
    hub.broadcast({ type: "update", paths: ["src/routes/user.ts"] });

    expect(sent).toEqual([{ type: "update", paths: ["src/routes/user.ts"] }]);
  });
});
