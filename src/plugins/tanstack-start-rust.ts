const abi = "FORGE_START_COMPILER 1";

export type StartFramework = "react" | "vue" | "solid";

export async function lowerRustStartFunctions(
  executable: string,
  file: string,
  source: string,
  framework: StartFramework = "react",
) {
  if (Buffer.byteLength(source) > 4_194_304)
    throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${file}`);
  const { output, code } = await invokeRustStartCompiler(
    executable,
    ["lower-many-v1", file.endsWith(".tsx") ? "tsx" : "ts", file, "--framework", framework],
    { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code !== 0) throw new Error(`Forge Rust compiler could not lower ${file} (exit ${code})`);

  const bytes = Buffer.from(output);
  const invalid = () => new Error(`Invalid Forge Rust lowering frame for ${file}`);
  const prefix = Buffer.from("FORGE_START_LOWER_MANY 1\n");
  if (!bytes.subarray(0, prefix.length).equals(prefix)) throw invalid();
  let offset = prefix.length;
  const readLengths = (count: number) => {
    const end = bytes.indexOf(10, offset);
    if (end < 0 || end - offset > 100) throw invalid();
    if (bytes.subarray(offset, end).some((byte) => byte > 127)) throw invalid();
    const line = bytes.subarray(offset, end).toString("ascii");
    if (!new RegExp(`^\\d+(?: \\d+){${count - 1}}$`).test(line)) throw invalid();
    const lengths = line.split(" ").map(Number);
    if (lengths.some((length) => !Number.isSafeInteger(length) || length < 1)) throw invalid();
    offset = end + 1;
    return lengths;
  };
  const readField = (length: number) => {
    if (length > bytes.length - offset) throw invalid();
    const field = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(offset, offset + length),
    );
    offset += length;
    return field;
  };
  const [browserLength, ssrLength, count] = readLengths(3) as [number, number, number];
  if (count > bytes.length) throw invalid();
  const browser = readField(browserLength);
  const ssr = readField(ssrLength);
  const providers: { binding: string; id: string; exportName: string; code: string }[] = [];
  const bindings = new Set<string>();
  const ids = new Set<string>();
  for (let index = 0; index < count; index++) {
    const [bindingLength, idLength, exportLength, codeLength] = readLengths(4) as [
      number,
      number,
      number,
      number,
    ];
    const binding = readField(bindingLength);
    const id = readField(idLength);
    const exportName = readField(exportLength);
    const providerCode = readField(codeLength);
    const expectedId = Buffer.from(count === 1 ? file : `${file}\0${binding}`).toString(
      "base64url",
    );
    if (id !== expectedId || bindings.has(binding) || ids.has(id)) throw invalid();
    bindings.add(binding);
    ids.add(id);
    providers.push({ binding, id, exportName, code: providerCode });
  }
  if (offset !== bytes.length) throw invalid();
  return { browser, ssr, providers };
}

export async function lowerRustStartFunction(
  executable: string,
  file: string,
  id: string,
  source: string,
  framework: StartFramework = "react",
) {
  if (Buffer.byteLength(source) > 4_194_304)
    throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${file}`);
  const { output, code } = await invokeRustStartCompiler(
    executable,
    ["lower-v1", file.endsWith(".tsx") ? "tsx" : "ts", id, file, "--framework", framework],
    { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code !== 0)
    throw new Error(
      `Forge Rust compiler could not lower ${file}; expected an isolated server function module (exit ${code})`,
    );
  const header = /^FORGE_START_LOWER 1\n(\d+) (\d+) (\d+) (\d+)\n/.exec(output);
  if (!header) throw new Error(`Invalid Forge Rust lowering output for ${file}`);
  const body = Buffer.from(output.slice(header[0].length));
  const lengths = header.slice(1).map(Number);
  if (
    lengths.some((length) => !Number.isSafeInteger(length) || length < 1) ||
    lengths.reduce((sum, length) => sum + length, 0) !== body.length
  ) {
    throw new Error(`Invalid Forge Rust lowering frame for ${file}`);
  }
  let offset = 0;
  const fields = lengths.map((length) => {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      body.subarray(offset, offset + length),
    );
    offset += length;
    return text;
  });
  return { browser: fields[0]!, ssr: fields[1]!, exportName: fields[2]!, provider: fields[3]! };
}

export interface RustServerFunctionCall {
  localName: string;
  importSpan: [number, number];
  calleeSpan: [number, number];
  callSpan: [number, number];
}

export async function invokeRustStartCompiler(
  executable: string,
  args: readonly string[],
  {
    input = "",
    maxStdoutBytes,
    timeoutMs = 10_000,
  }: {
    input?: string;
    maxStdoutBytes: number;
    timeoutMs?: number;
  },
): Promise<{ output: string; code: number }> {
  if (!Number.isSafeInteger(maxStdoutBytes) || maxStdoutBytes < 0) {
    throw new RangeError("maxStdoutBytes must be a non-negative safe integer");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError("timeoutMs must be an integer between 1 and 2147483647");
  }

  let child;
  try {
    child = Bun.spawn([executable, ...args], {
      stdin: new Blob([input]),
      stdout: "pipe",
      stderr: "ignore",
    });
  } catch (cause) {
    throw new Error(`Could not start the Forge Rust compiler: ${executable}`, { cause });
  }

  const exited = child.exited;
  const reader = child.stdout.getReader();
  const output = (async () => {
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    let bytes = 0;
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxStdoutBytes) {
        throw new Error(
          `Forge Rust compiler stdout exceeds ${maxStdoutBytes} bytes: ${executable}`,
        );
      }
      text += decoder.decode(value, { stream: true });
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Forge Rust compiler timed out after ${timeoutMs} ms: ${executable}`));
    }, timeoutMs);
  });

  try {
    const [text, code] = await Promise.race([Promise.all([output, exited]), timeout]);
    return { output: text, code };
  } catch (error) {
    try {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    } finally {
      await Promise.allSettled([reader.cancel(), exited]);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function createRustStartAnalyzer(executable: string, framework?: StartFramework) {
  const probe = await invokeRustStartCompiler(executable, ["--abi"], { maxStdoutBytes: 4096 });
  if (probe.code !== 0 || probe.output !== `${abi}\n`) {
    throw new Error(`Incompatible Forge Rust compiler ABI: ${executable}`);
  }

  return async (file: string, source: string): Promise<RustServerFunctionCall[]> => {
    const bytes = Buffer.byteLength(source);
    if (bytes > 4_194_304) throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${file}`);
    const { output, code } = await invokeRustStartCompiler(
      executable,
      [/\.[jt]sx$/.test(file) ? "tsx" : "ts", ...(framework ? ["--framework", framework] : [])],
      {
        input: source,
        maxStdoutBytes: 96 * 1024 * 1024,
      },
    );
    if (code !== 0) throw new Error(`Forge Rust compiler could not analyze ${file} (exit ${code})`);
    const [version, status, ...rows] = output.split("\n");
    const count = /^OK (\d+)$/.exec(status ?? "")?.[1];
    if (
      version !== abi ||
      count === undefined ||
      rows.at(-1) !== "" ||
      rows.length !== 2 * Number(count) + 1
    ) {
      throw new Error(`Invalid Forge Rust compiler output for ${file}`);
    }
    const calls: RustServerFunctionCall[] = [];
    for (let index = 0; index + 1 < rows.length; index += 2) {
      const fields = rows[index]!;
      const localName = rows[index + 1]!;
      const [importStart, importEnd, calleeStart, calleeEnd, callStart, callEnd, nameLength] =
        fields.split(" ").map(Number) as [number, number, number, number, number, number, number];
      if (
        !/^\d+(?: \d+){6}$/.test(fields) ||
        Buffer.byteLength(localName) !== nameLength ||
        importStart >= importEnd ||
        importEnd > bytes ||
        callStart > calleeStart ||
        calleeStart >= calleeEnd ||
        calleeEnd > callEnd ||
        callEnd > bytes
      ) {
        throw new Error(`Invalid Forge Rust compiler span for ${file}`);
      }
      calls.push({
        localName,
        importSpan: [importStart, importEnd],
        calleeSpan: [calleeStart, calleeEnd],
        callSpan: [callStart, callEnd],
      });
    }
    return calls;
  };
}
