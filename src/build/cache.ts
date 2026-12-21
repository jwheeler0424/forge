import { rm } from "node:fs/promises";

function hasherForBytes(bytes: ArrayBuffer): string {
  const hash = new Bun.CryptoHasher("sha256");
  hash.update(bytes);
  return hash.digest("hex");
}

export interface RemoteCacheConfig {
  protocol: "s3" | "r2" | "b2" | "http";
  endpoint?: string;
  bucket?: string;
  tokenEnv?: string;
}

export interface RemoteCacheDriver {
  head(key: string): Promise<boolean>;
  get(key: string): Promise<Uint8Array | undefined>;
  put(key: string, archive: Uint8Array): Promise<void>;
}

export interface CacheKeyInput {
  task: string;
  inputs: readonly string[];
  env?: Record<string, string | undefined>;
  toolVersion?: string;
}

export class ContentCache {
  constructor(private readonly directory: string) {}

  async computeKey(input: CacheKeyInput): Promise<string> {
    const hasher = new Bun.CryptoHasher("sha256");
    const resolvedInputs: string[] = [];
    for (const path of [...input.inputs].sort()) {
      const file = Bun.file(path);
      if (await file.exists()) {
        resolvedInputs.push(`${path}:${hasherForBytes(await file.arrayBuffer())}`);
      } else {
        resolvedInputs.push(path);
      }
    }

    hasher.update(
      JSON.stringify({
        task: input.task,
        inputs: resolvedInputs,
        env: Object.entries(input.env ?? {}).sort(([left], [right]) => left.localeCompare(right)),
        toolVersion: input.toolVersion ?? Bun.version,
      }),
    );
    return hasher.digest("hex");
  }

  async save(key: string, files: Record<string, string>): Promise<boolean> {
    const target = `${this.directory}/${key}`;
    await Bun.write(`${target}/.forge-cache.json`, JSON.stringify({ key, createdAt: Date.now() }));
    for (const [path, content] of Object.entries(files)) {
      await Bun.write(`${target}/${path}`, content);
    }
    return true;
  }

  async restore(key: string): Promise<Record<string, string> | undefined> {
    const target = `${this.directory}/${key}`;
    const glob = new Bun.Glob("**/*");
    const files: Record<string, string> = {};
    try {
      for await (const file of glob.scan({ cwd: target, onlyFiles: true })) {
        const normalized = file.replaceAll("\\", "/");
        if (normalized === ".forge-cache.json") continue;
        files[normalized] = await Bun.file(`${target}/${file}`).text();
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("ENOENT")) return undefined;
      throw error;
    }
    const marker = Bun.file(`${target}/.forge-cache.json`);
    if (await marker.exists()) return files;
    return undefined;
  }

  async clear(key: string): Promise<void> {
    await rm(`${this.directory}/${key}`, { recursive: true, force: true });
  }
}
