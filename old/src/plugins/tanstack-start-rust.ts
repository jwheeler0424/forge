const abi = "FORGE_START_COMPILER 1";
const unstablePredicateDiagnostic =
  "Unstable middleware predicate would be evaluated more than once; use a predicate built from boolean constants or move the decision into middleware callbacks";
const sharedDynamicImportDiagnostic =
  "shared dynamic middleware cannot use runtime imports until their module graph is proven safe; remove the import or move the decision into middleware callbacks";

export class SharedDynamicMiddlewareImportError extends Error {}
export class UnsupportedRustStartLoweringError extends Error {}

export type StartFramework = "react" | "vue" | "solid";

export function parseRustStartSelectorFrame(file: string, source: string, output: string) {
  const invalid = () => new Error(`Invalid Forge Rust selector frame for ${file}`);
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const sourceBytes = Buffer.from(source);
  const bytes = Buffer.from(output);
  if (decoder.decode(sourceBytes) !== source || decoder.decode(bytes) !== output) throw invalid();
  const prefix = Buffer.from("FORGE_START_SELECTOR 1\n");
  if (!bytes.subarray(0, prefix.length).equals(prefix)) throw invalid();
  let offset = prefix.length;
  const line = (count: number) => {
    const end = bytes.indexOf(10, offset);
    if (end < 0 || end - offset > 100) throw invalid();
    const text = bytes.subarray(offset, end).toString("latin1");
    if (!new RegExp(`^\\d+(?: \\d+){${count - 1}}$`).test(text)) throw invalid();
    const values = text.split(" ").map(Number);
    if (values.some((value) => !Number.isSafeInteger(value))) throw invalid();
    offset = end + 1;
    return values;
  };
  const [specifierLength, importedLength, bindingLength, count] = line(4) as [
    number,
    number,
    number,
    number,
  ];
  if (!specifierLength || !importedLength || !bindingLength || !count || count > sourceBytes.length)
    throw invalid();
  const spans: [number, number][] = [];
  for (let index = 0; index < count + 5; index++) {
    const [start, end] = line(2) as [number, number];
    if (start >= end || end > sourceBytes.length) throw invalid();
    try {
      decoder.decode(sourceBytes.subarray(start, end));
    } catch {
      throw invalid();
    }
    spans.push([start, end]);
  }
  const field = (length: number) => {
    if (length > bytes.length - offset) throw invalid();
    const value = decoder.decode(bytes.subarray(offset, offset + length));
    offset += length;
    return value;
  };
  const specifier = field(specifierLength);
  const importedName = field(importedLength);
  const binding = field(bindingLength);
  if (offset !== bytes.length) throw invalid();
  const [importSpan, moduleSpan, importedSpan, specifierSpan, bindingSpan, ...selectors] = spans;
  if (!importSpan || !moduleSpan || !importedSpan || !specifierSpan || !bindingSpan)
    throw invalid();
  const contains = (outer: [number, number], inner: [number, number]) =>
    outer[0] <= inner[0] && inner[1] <= outer[1];
  const slice = (span: [number, number]) => decoder.decode(sourceBytes.subarray(...span));
  const moduleLiteral = slice(moduleSpan);
  if (
    !contains(importSpan, moduleSpan) ||
    !contains(importSpan, specifierSpan) ||
    !contains(specifierSpan, importedSpan) ||
    !contains(specifierSpan, bindingSpan) ||
    slice(importedSpan) !== importedName ||
    slice(bindingSpan) !== binding ||
    !(moduleLiteral === `'${specifier}'` || moduleLiteral === `"${specifier}"`) ||
    selectors.some((span) => span[0] < importSpan[1] || slice(span) !== binding)
  )
    throw invalid();
  selectors.sort((left, right) => left[0] - right[0]);
  if (selectors.some((span, index) => index > 0 && span[0] < selectors[index - 1]![1]))
    throw invalid();
  return { specifier, importedName, binding };
}

export async function analyzeRustStartSelector(
  executable: string,
  file: string,
  source: string,
  framework: StartFramework,
) {
  const input = `FORGE_START_SELECTOR_INPUT 1\n${Buffer.byteLength(source)}\n${source}`;
  if (Buffer.byteLength(input) > 4_194_304)
    throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${file}`);
  const { output, code } = await invokeRustStartCompiler(
    executable,
    ["selector-v1", /\.[jt]sx$/.test(file) ? "tsx" : "ts", "--framework", framework],
    { input, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code !== 0) throw new Error(`Forge Rust compiler could not prove selector in ${file}`);
  return parseRustStartSelectorFrame(file, source, output);
}

export async function lowerRustStartFunctions(
  executable: string,
  file: string,
  source: string,
  framework: StartFramework = "react",
  projectedImport?: string,
  projectedMode: "single" | "shared" = "single",
  browserSelectorSource?: string,
  serverSelectorSource?: string,
) {
  const input =
    browserSelectorSource === undefined
      ? source
      : serverSelectorSource === undefined
        ? `FORGE_START_SELECTOR_LOWER_INPUT 1\n${Buffer.byteLength(source)} ${Buffer.byteLength(browserSelectorSource)}\n${source}${browserSelectorSource}`
        : `FORGE_START_SELECTOR_LOWER_INPUT 1\n${Buffer.byteLength(source)} ${Buffer.byteLength(browserSelectorSource)} ${Buffer.byteLength(serverSelectorSource)}\n${source}${browserSelectorSource}${serverSelectorSource}`;
  if (Buffer.byteLength(input) > 4_194_304)
    throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${file}`);
  if (
    browserSelectorSource !== undefined &&
    (Buffer.from(source).toString("utf8") !== source ||
      Buffer.from(browserSelectorSource).toString("utf8") !== browserSelectorSource ||
      (serverSelectorSource !== undefined &&
        Buffer.from(serverSelectorSource).toString("utf8") !== serverSelectorSource))
  )
    throw new Error(`Invalid UTF-8 selector input for ${file}`);
  const { output, code } = await invokeRustStartCompiler(
    executable,
    [
      browserSelectorSource !== undefined
        ? "lower-selector-v1"
        : projectedImport
          ? projectedMode === "shared"
            ? "lower-many-imported-v1"
            : "lower-imported-v1"
          : "lower-many-v1",
      /\.[jt]sx$/.test(file) ? "tsx" : "ts",
      file,
      ...(projectedImport ? [projectedImport] : []),
      "--framework",
      framework,
    ],
    { input, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code === 6)
    throw new SharedDynamicMiddlewareImportError(
      `Forge Rust compiler could not lower ${file} (exit ${code}): ${sharedDynamicImportDiagnostic}`,
    );
  if (code === 1 && output.length === 0)
    throw new UnsupportedRustStartLoweringError(
      `Forge Rust compiler could not lower ${file} (exit ${code})`,
    );
  if (code !== 0 && code !== 1)
    throw new Error(
      `Forge Rust compiler could not lower ${file} (exit ${code})${code === 5 ? `: ${unstablePredicateDiagnostic}` : ""}`,
    );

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

export function lowerRustStartSelector(
  executable: string,
  file: string,
  source: string,
  browserSource: string,
  serverSourceOrFramework: string | StartFramework,
  frameworkArg?: StartFramework,
) {
  const serverSource = typeof frameworkArg === "string" ? serverSourceOrFramework : undefined;
  const framework =
    typeof frameworkArg === "string" ? frameworkArg : (serverSourceOrFramework as StartFramework);
  return lowerRustStartFunctions(
    executable,
    file,
    source,
    framework,
    undefined,
    "single",
    browserSource,
    serverSource,
  );
}

export async function projectRustStartMiddleware(
  executable: string,
  file: string,
  source: string,
  name: string,
  framework: StartFramework,
) {
  if (Buffer.byteLength(source) > 4_194_304)
    throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${file}`);
  const { output, code } = await invokeRustStartCompiler(
    executable,
    ["middleware-v1", /\.[jt]sx$/.test(file) ? "tsx" : "ts", name, "--framework", framework],
    { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  const header = /^FORGE_START_MIDDLEWARE 1\n(\d+)\n/.exec(output);
  if (code !== 0 || !header)
    throw new Error(`Forge Rust compiler could not project middleware ${name} in ${file}`);
  const contents = output.slice(header[0].length);
  if (Buffer.byteLength(contents) !== Number(header[1]))
    throw new Error(`Invalid Forge Rust middleware frame for ${file}`);
  return contents;
}

export async function planRustStartMiddlewareGraph(
  executable: string,
  modules: readonly {
    id: string;
    source: string;
    resolutions: readonly { specifier: string; target: string; literals: readonly string[] }[];
  }[],
  entry: string,
  name: string,
  framework: StartFramework,
) {
  const size = (value: string) => Buffer.byteLength(value);
  let input = `FORGE_START_GRAPH_INPUT 1\n${modules.length} ${size(entry)} ${size(name)}\n${entry}${name}`;
  for (const module of modules) {
    input += `${size(module.id)} ${size(module.source)} ${/\.[jt]sx$/.test(module.id) ? 1 : 0} ${module.resolutions.length}\n${module.id}${module.source}`;
    for (const edge of module.resolutions) {
      input += `${size(edge.specifier)} ${size(edge.target)}\n${edge.specifier}${edge.target}`;
    }
  }
  if (size(input) > 4_194_304) throw new Error("Forge Rust middleware graph exceeds 4 MiB");
  const { output, stderr, code } = await invokeRustStartCompiler(
    executable,
    ["graph-v1", "ts", "--framework", framework],
    { input, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code !== 0) {
    const detail = stderr.trim();
    throw new Error(
      `Forge Rust compiler could not project middleware ${name} in ${entry}${detail ? `: ${detail}` : ""}`,
    );
  }
  const bytes = Buffer.from(output);
  const prefix = Buffer.from("FORGE_START_GRAPH 1\n");
  const invalid = () => new Error(`Invalid Forge Rust middleware graph frame for ${entry}`);
  if (!bytes.subarray(0, prefix.length).equals(prefix)) throw invalid();
  let offset = prefix.length;
  const lengths = (count: number) => {
    const end = bytes.indexOf(10, offset);
    if (end < 0 || end - offset > 100) throw invalid();
    const line = bytes.subarray(offset, end).toString("latin1");
    if (!new RegExp(`^\\d+(?: \\d+){${count - 1}}$`).test(line)) throw invalid();
    const values = line.split(" ").map(Number);
    if (values.some((value) => !Number.isSafeInteger(value))) throw invalid();
    offset = end + 1;
    return values;
  };
  const field = (length: number) => {
    if (length > bytes.length - offset) throw invalid();
    const value = bytes.subarray(offset, offset + length);
    offset += length;
    return value;
  };
  const text = (value: Uint8Array) =>
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(value);
  const [count] = lengths(1) as [number];
  if (count < 1 || count > modules.length) throw invalid();
  const inputs = new Map(modules.map((module) => [module.id, module]));
  const projected = new Map<string, string>();
  for (let index = 0; index < count; index++) {
    const [idLength, codeLength, edgeCount] = lengths(3) as [number, number, number];
    const id = text(field(idLength));
    const source = field(codeLength);
    const original = inputs.get(id);
    if (!original || projected.has(id) || edgeCount > 16_384 || edgeCount > source.length)
      throw invalid();
    const edits: { start: number; end: number; target: string }[] = [];
    for (let edge = 0; edge < edgeCount; edge++) {
      const [start, end, targetLength] = lengths(3) as [number, number, number];
      const target = text(field(targetLength));
      if (start >= end || end > source.length || !inputs.has(target)) throw invalid();
      const literal = text(source.subarray(start, end));
      if (
        !original.resolutions.some(
          (resolution) => resolution.target === target && resolution.literals.includes(literal),
        )
      )
        throw invalid();
      edits.push({ start, end, target });
    }
    edits.sort((left, right) => left.start - right.start);
    let position = 0;
    const parts: Buffer[] = [];
    for (const edit of edits) {
      if (edit.start < position) throw invalid();
      parts.push(source.subarray(position, edit.start), Buffer.from(JSON.stringify(edit.target)));
      position = edit.end;
    }
    parts.push(source.subarray(position));
    projected.set(id, text(Buffer.concat(parts)));
  }
  if (offset !== bytes.length || !projected.has(entry)) throw invalid();
  return projected;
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
    ["lower-v1", /\.[jt]sx$/.test(file) ? "tsx" : "ts", id, file, "--framework", framework],
    { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code !== 0)
    throw new Error(
      `Forge Rust compiler could not lower ${file}; expected an isolated server function module (exit ${code})${code === 5 ? `: ${unstablePredicateDiagnostic}` : ""}`,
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
): Promise<{ output: string; stderr: string; code: number }> {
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
      stderr: "pipe",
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
    const stderr = new Response(child.stderr).text();
    const [text, code] = await Promise.race([Promise.all([output, exited]), timeout]);
    return { output: text, stderr: await stderr, code };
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
