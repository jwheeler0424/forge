import { expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkspaceSourceAdmission } from "../src/plugins/workspace-source-admission.ts";

async function fixture(workspaces: string[] | { packages: string[] }) {
  const root = await mkdtemp(join(tmpdir(), "forge-workspace-source-"));
  const app = join(root, "apps", "web");
  const member = join(root, "packages", "shared");
  const foreign = join(root, "other", "foreign");
  const packageName = "@fixture/shared";
  const linked = join(app, "node_modules", packageName);
  const foreignLink = join(app, "node_modules", "foreign");
  const files = {
    "package.json": JSON.stringify({ workspaces }),
    "apps/web/package.json": JSON.stringify({ name: "web" }),
    "apps/web/src/app.ts": `export { shared } from "${packageName}/public";`,
    "apps/web/node_modules/installed/index.ts": "export const installed = true;",
    "packages/shared/package.json": JSON.stringify({
      name: packageName,
      exports: { "./public": "./src/index.ts" },
    }),
    "packages/shared/src/index.ts": "export const shared = true;",
    "packages/shared/src/unexported.ts": "export const unexported = true;",
    "other/foreign/package.json": JSON.stringify({ name: "foreign" }),
    "other/foreign/index.ts": "export const foreign = true;",
  };
  try {
    await Promise.all(
      Object.entries(files).map(([file, source]) => Bun.write(join(root, file), source)),
    );
    await mkdir(join(app, "node_modules", "@fixture"), { recursive: true });
    await symlink(member, linked, "junction");
    await symlink(foreign, foreignLink, "junction");
    return { root, app, member, foreign, packageName, linked, foreignLink };
  } catch (error) {
    await rm(root, { force: true, recursive: true });
    throw error;
  }
}

test("Bun-resolved workspace exports and their canonical paths share a package-relative identity", async () => {
  const { root, app, linked, member, packageName } = await fixture(["apps/*", "packages/*"]);
  try {
    const admit = await createWorkspaceSourceAdmission(app);
    const resolved = Bun.resolveSync(`${packageName}/public`, app);
    const path = await realpath(join(member, "src/index.ts"));
    const expected = {
      kind: "workspace",
      file: "node_modules/@fixture/shared/src/index.ts",
      path,
    } as const;
    expect(await admit(resolved)).toEqual(expected);
    expect(await admit(path)).toEqual(expected);
    expect(await admit(join(linked, "src/index.ts"))).toEqual(expected);
    expect(() => Bun.resolveSync(`${packageName}/src/unexported`, app)).toThrow();
    expect(await admit(join(member, "src"))).toBeUndefined();
    expect(await admit(join(member, "src/missing.ts"))).toBeUndefined();

    const seen: string[] = [];
    const build = await Bun.build({
      entrypoints: [join(app, "src/app.ts")],
      plugins: [
        {
          name: "observe-workspace-source",
          setup(builder) {
            builder.onLoad({ filter: /\.ts$/ }, async ({ path }) => {
              const source = await admit(path);
              if (source?.kind === "workspace") seen.push(source.file);
              return undefined;
            });
          },
        },
      ],
    });
    expect(build.success).toBe(true);
    expect(seen).toEqual([expected.file]);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test("workspace exclusions apply to globs but not to explicitly listed directories", async () => {
  const { root, app, member, linked } = await fixture([
    "apps/*",
    "!packages/shared/**",
    "packages/*",
  ]);
  try {
    const admit = await createWorkspaceSourceAdmission(app);
    expect(await admit(join(member, "src/index.ts"))).toBeUndefined();
    expect(await admit(join(linked, "src/index.ts"))).toBeUndefined();

    await Bun.write(
      join(root, "package.json"),
      JSON.stringify({
        workspaces: ["apps/*", "!packages/shared/**", "./packages/shared/"],
      }),
    );
    const admitExplicit = await createWorkspaceSourceAdmission(app);
    expect(await admitExplicit(join(member, "src/index.ts"))).toMatchObject({ kind: "workspace" });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test("admission requires declared canonical membership without changing ordinary Start identities", async () => {
  const { root, app, foreign, foreignLink } = await fixture({
    packages: ["apps/web", "packages/shared"],
  });
  try {
    const admit = await createWorkspaceSourceAdmission(app);
    const appFile = join(app, "src/app.ts");
    const installed = join(app, "node_modules/installed/index.ts");
    expect(await admit(appFile)).toEqual({
      kind: "app",
      file: "src/app.ts",
      path: await realpath(appFile),
    });
    expect(await admit(installed)).toEqual({
      kind: "installed",
      file: "node_modules/installed/index.ts",
      path: await realpath(installed),
    });
    expect(await admit(join(foreign, "index.ts"))).toBeUndefined();
    expect(await admit(join(foreignLink, "index.ts"))).toBeUndefined();
    expect(await admit(join(root, "packages/shared/src/index.ts"))).toMatchObject({
      kind: "workspace",
    });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
