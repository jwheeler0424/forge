import { expect, spyOn, test } from "bun:test";
import {
  createRustStartAnalyzer,
  invokeRustStartCompiler,
  lowerRustStartFunction,
  lowerRustStartFunctions,
} from "../src/plugins/tanstack-start-rust.ts";

function expectTerminated(child: unknown) {
  if (!child || typeof child !== "object" || !("exitCode" in child) || !("signalCode" in child)) {
    throw new Error("Expected a spawned child");
  }
  expect(
    typeof child.signalCode === "string" ||
      (typeof child.exitCode === "number" && child.exitCode !== 0),
  ).toBe(true);
}

test.each(["react", "vue", "solid"] as const)(
  "reads the unchanged lower-many frame for %s",
  async (framework) => {
    const file = "src/actions/café.functions.tsx";
    const entries = ["first", "second"].map((binding) => ({
      binding,
      id: Buffer.from(`${file}\0${binding}`).toString("base64url"),
      exportName: binding,
      code: `export const ${binding} = "café";`,
    }));
    const browser = "browser café";
    const ssr = "ssr café";
    const frame = `FORGE_START_LOWER_MANY 1\n${Buffer.byteLength(browser)} ${Buffer.byteLength(ssr)} ${entries.length}\n${browser}${ssr}${entries
      .map((entry) => {
        const fields = [entry.binding, entry.id, entry.exportName, entry.code];
        return `${fields.map((field) => Buffer.byteLength(field)).join(" ")}\n${fields.join("")}`;
      })
      .join("")}`;
    const realSpawn = Bun.spawn;
    const spawn = spyOn(Bun, "spawn").mockImplementation(() =>
      realSpawn([process.execPath, "-e", `process.stdout.write(${JSON.stringify(frame)})`], {
        stdout: "pipe",
      }),
    );
    try {
      expect(
        await lowerRustStartFunctions("fixture-compiler", file, "source café", framework),
      ).toEqual({
        browser,
        ssr,
        providers: entries,
      });
      expect(spawn.mock.calls[0]?.[0]).toEqual([
        "fixture-compiler",
        "lower-many-v1",
        "tsx",
        file,
        "--framework",
        framework,
      ]);
    } finally {
      spawn.mockRestore();
    }
  },
);

test("rejects malformed, duplicate, and incorrectly identified provider frames", async () => {
  const file = "src/actions/example.functions.ts";
  const entry = (
    binding: string,
    id = Buffer.from(`${file}\0${binding}`).toString("base64url"),
  ) => {
    const fields = [binding, id, binding, "code"];
    return `${fields.map((field) => Buffer.byteLength(field)).join(" ")}\n${fields.join("")}`;
  };
  const header = "FORGE_START_LOWER_MANY 1\n1 1 2\nbs";
  const valid = `${header}${entry("first")}${entry("second")}`;
  const frames = [
    `${header}${entry("first")}${entry("first")}`,
    `${header}${entry("first")}${entry("second", "wrong")}`,
    valid.slice(0, -1),
    `${valid}extra`,
    "FORGE_START_LOWER_MANY 1\n1 1 999999999999999999999\nbs",
    "FORGE_START_LOWER_MANY 1\n1 1 0\nbs",
    "FORGE_START_LOWER_MANY 1\n1 1 1\nbs1 1 1 1\naébc",
  ];
  const realSpawn = Bun.spawn;
  const spawn = spyOn(Bun, "spawn").mockImplementation(() => {
    const frame = frames.shift();
    return realSpawn([process.execPath, "-e", `process.stdout.write(${JSON.stringify(frame)})`], {
      stdout: "pipe",
    });
  });
  try {
    for (let index = 0; index < 7; index++) {
      await expect(lowerRustStartFunctions("fixture-compiler", file, "source")).rejects.toThrow();
    }
  } finally {
    spawn.mockRestore();
  }
});

test("preserves single-action legacy IDs and rejects invalid UTF-8 or a leading BOM", async () => {
  const file = "src/actions/single.ts";
  const id = Buffer.from(file).toString("base64url");
  const fields = ["action", id, "action", "code"];
  const valid = `FORGE_START_LOWER_MANY 1\n1 1 1\nbs${fields.map((field) => Buffer.byteLength(field)).join(" ")}\n${fields.join("")}`;
  const frames = [
    Buffer.from(valid),
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(valid)]),
    Buffer.from([0xff]),
  ];
  const realSpawn = Bun.spawn;
  const spawn = spyOn(Bun, "spawn").mockImplementation(() => {
    const frame = frames.shift()!;
    return realSpawn(
      [
        process.execPath,
        "-e",
        `process.stdout.write(Buffer.from(${JSON.stringify(frame.toString("base64"))}, "base64"))`,
      ],
      {
        stdout: "pipe",
      },
    );
  });
  try {
    expect(await lowerRustStartFunctions("fixture-compiler", file, "source")).toEqual({
      browser: "b",
      ssr: "s",
      providers: [{ binding: "action", id, exportName: "action", code: "code" }],
    });
    await expect(lowerRustStartFunctions("fixture-compiler", file, "source")).rejects.toThrow();
    await expect(lowerRustStartFunctions("fixture-compiler", file, "source")).rejects.toThrow();
  } finally {
    spawn.mockRestore();
  }
});

test("passes stdin and args through and preserves UTF-8 output and a nonzero exit", async () => {
  const script = `
    const input = await Bun.stdin.text();
    process.stdout.write(Buffer.from([0xc3]));
    setTimeout(() => {
      process.stdout.write(Buffer.from([0xa9]));
      process.stdout.write(input + Bun.argv.slice(-2).join(":"));
      process.exitCode = 7;
    }, 25);
  `;
  const output = "\u00e9stdinleft arg:right";
  await expect(
    invokeRustStartCompiler(process.execPath, ["-e", script, "--", "left arg", "right"], {
      input: "stdin",
      maxStdoutBytes: Buffer.byteLength(output),
    }),
  ).resolves.toEqual({ output, stderr: "", code: 7 });
});

test("terminates and reaps a compiler that exceeds the stdout byte limit", async () => {
  const spawn = spyOn(Bun, "spawn");
  try {
    await expect(
      invokeRustStartCompiler(
        process.execPath,
        ["-e", 'process.stdout.write("\\u00e9\\u00e9"); setTimeout(() => {}, 4000)'],
        { maxStdoutBytes: 3, timeoutMs: 2000 },
      ),
    ).rejects.toThrow("stdout exceeds 3 bytes");
    expectTerminated(spawn.mock.results[0]?.value);
  } finally {
    spawn.mockRestore();
  }
});

test("terminates and reaps a silent compiler at the deadline", async () => {
  const spawn = spyOn(Bun, "spawn");
  try {
    await expect(
      invokeRustStartCompiler(process.execPath, ["-e", "setTimeout(() => {}, 4000)"], {
        maxStdoutBytes: 16,
        timeoutMs: 100,
      }),
    ).rejects.toThrow("timed out after 100 ms");
    expectTerminated(spawn.mock.results[0]?.value);
  } finally {
    spawn.mockRestore();
  }
});

test("keeps the existing ABI probe and analyzer command and output format", async () => {
  const realSpawn = Bun.spawn;
  const response = (output: string) =>
    realSpawn([process.execPath, "-e", `process.stdout.write(${JSON.stringify(output)})`], {
      stdout: "pipe",
    });
  const spawn = spyOn(Bun, "spawn")
    .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\n"))
    .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\nOK 1\n0 1 1 3 1 5 2\nbc\n"))
    .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\nOK 0\n"))
    .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\r\n"));
  try {
    const analyze = await createRustStartAnalyzer("fixture-compiler");
    expect(await analyze("entry.tsx", "abc()")).toEqual([
      { localName: "bc", importSpan: [0, 1], calleeSpan: [1, 3], callSpan: [1, 5] },
    ]);
    expect(await analyze("entry.ts", "")).toEqual([]);
    await expect(createRustStartAnalyzer("fixture-compiler")).rejects.toThrow(
      "Incompatible Forge Rust compiler ABI",
    );
    const commands = spawn.mock.calls.map(([args]) => args);
    expect(commands).toEqual([
      ["fixture-compiler", "--abi"],
      ["fixture-compiler", "tsx"],
      ["fixture-compiler", "ts"],
      ["fixture-compiler", "--abi"],
    ]);
  } finally {
    spawn.mockRestore();
  }
});

test("passes the framework to analysis and legacy lowering without changing their frames", async () => {
  const file = "src/action.tsx";
  const realSpawn = Bun.spawn;
  const response = (frame: string) =>
    realSpawn([process.execPath, "-e", `process.stdout.write(${JSON.stringify(frame)})`], {
      stdout: "pipe",
    });
  const spawn = spyOn(Bun, "spawn")
    .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\n"))
    .mockImplementationOnce(() => response("FORGE_START_COMPILER 1\nOK 0\n"))
    .mockImplementationOnce(() => response("FORGE_START_LOWER 1\n1 1 1 1\nbsep"));
  try {
    const analyze = await createRustStartAnalyzer("fixture-compiler", "vue");
    expect(await analyze(file, "source")).toEqual([]);
    expect(await lowerRustStartFunction("fixture-compiler", file, "id", "source", "solid")).toEqual(
      {
        browser: "b",
        ssr: "s",
        exportName: "e",
        provider: "p",
      },
    );
    expect(spawn.mock.calls.map(([args]) => args)).toEqual([
      ["fixture-compiler", "--abi"],
      ["fixture-compiler", "tsx", "--framework", "vue"],
      ["fixture-compiler", "lower-v1", "tsx", "id", file, "--framework", "solid"],
    ]);
  } finally {
    spawn.mockRestore();
  }
});
