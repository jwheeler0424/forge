import { expect, test } from "bun:test";
import { ContentCache } from "../src/build/cache.ts";
import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { planWorkspaceTasks } from "../src/graph/workspace-task-plan.ts";

const packages = [
  { name: "@repo/app", root: "/app", dependencies: ["bridge", "relay", "external"] },
  { name: "bridge", root: "/bridge", dependencies: ["lib", "relay"] },
  { name: "relay", root: "/relay", dependencies: ["bridge", "lib"] },
  { name: "lib", root: "/lib", dependencies: ["base"] },
  { name: "base", root: "/base", dependencies: [] },
  { name: "other", root: "/other", dependencies: [] },
];

const scripts = new Map([
  ["@repo/app", { build: "build-app", "prepare:assets": "prepare-app" }],
  ["lib", { build: "build-lib", compile: "compile-lib" }],
  ["base", { build: "build-base", compile: "compile-base" }],
  ["other", { build: "build-other" }],
]);

test("preserves legacy same-task edges unless dependsOn is explicitly empty", () => {
  const options = { packages, scripts, task: "build" };
  const legacy = planWorkspaceTasks(options);
  expect(legacy.map(({ name, dependsOn }) => [name, dependsOn])).toEqual([
    ["@repo/app", ["lib:build"]],
    ["lib", ["base:build"]],
    ["base", []],
    ["other", []],
  ]);
  expect(legacy[0]?.cache).toBe(true);

  const independent = planWorkspaceTasks({ ...options, tasks: { build: { dependsOn: [] } } });
  expect(independent.map(({ dependsOn }) => dependsOn)).toEqual([[], [], [], []]);
});

test("expands a selected package's local and caret prerequisites for the runner", async () => {
  const nodes = planWorkspaceTasks({
    packages,
    scripts,
    task: "build",
    targetPackage: "@repo/app",
    tasks: {
      build: { dependsOn: ["prepare:assets", "^compile", "^compile"], cache: false },
      "prepare:assets": {
        cache: false,
        persistent: true,
        inputs: ["src/**"],
        outputs: ["dist/**"],
      },
      compile: { cache: false },
    },
  });
  expect(nodes.map(({ name, task, dependsOn }) => [`${name}:${task}`, dependsOn])).toEqual([
    ["@repo/app:build", ["@repo/app:prepare:assets", "lib:compile"]],
    ["@repo/app:prepare:assets", []],
    ["lib:compile", ["base:compile"]],
    ["base:compile", []],
  ]);
  expect(nodes[1]).toMatchObject({
    root: "/app",
    cache: false,
    persistent: true,
    inputs: ["src/**"],
    outputs: ["dist/**"],
  });

  const executed: string[] = [];
  const runner = new WorkspaceTaskRunner({
    root: ".",
    cache: new ContentCache(".unused-plan-cache"),
  });
  await runner.run(nodes, ({ name, task }) => {
    executed.push(`${name}:${task}`);
  });
  expect(executed).toEqual([
    "@repo/app:prepare:assets",
    "base:compile",
    "lib:compile",
    "@repo/app:build",
  ]);
});

test.each(["", "^", "^^build", "lib#build", "@repo/lib:build", "^build*", " build"])(
  "diagnoses unsupported dependency %j in the owning rule",
  (dependency) => {
    expect(() =>
      planWorkspaceTasks({
        packages,
        scripts,
        task: "build",
        tasks: { build: { dependsOn: [dependency] } },
      }),
    ).toThrow(`Unsupported dependency ${JSON.stringify(dependency)} in tasks.build.dependsOn[0]`);
  },
);

test("supports comma-separated exact and glob package filters", () => {
  const nodes = planWorkspaceTasks({
    packages,
    scripts,
    task: "build",
    targetPackage: "@repo/*,lib",
  });
  expect(nodes.map(({ name }) => name)).toEqual(["@repo/app", "lib", "base"]);
});

test("distinguishes missing local scripts, absent caret scripts, and exact package targets", () => {
  const options = { packages, scripts, task: "build", targetPackage: "@repo/app" };
  expect(() =>
    planWorkspaceTasks({ ...options, tasks: { build: { dependsOn: ["missing"] } } }),
  ).toThrow('Workspace task @repo/app:build requires missing script "missing"');
  const nodes = planWorkspaceTasks({ ...options, tasks: { build: { dependsOn: ["^missing"] } } });
  expect(nodes[0]?.dependsOn).toEqual([]);
  expect(() => planWorkspaceTasks({ ...options, targetPackage: "app" })).toThrow(
    'Unknown workspace package: "app"',
  );
  expect(planWorkspaceTasks({ ...options, targetPackage: "bridge" })).toEqual([]);
});
