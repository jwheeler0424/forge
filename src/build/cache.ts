import { Buffer } from "node:buffer";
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

export class HttpRemoteCache implements RemoteCacheDriver {
  constructor(
    private readonly origin: string,
    private readonly timeoutMs = 10_000,
    private readonly bearerToken?: string,
    private readonly retries = 0,
  ) {}

  private async request(key: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.bearerToken) headers.set("authorization", `Bearer ${this.bearerToken}`);
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const response = await fetch(`${this.origin}/${encodeURIComponent(key)}`, {
          ...init,
          headers,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (response.ok || response.status < 500 || attempt === this.retries) return response;
      } catch (error) {
        lastError = error;
        if (attempt === this.retries) throw error;
      }
    }
    if (lastError) throw lastError;
    throw new Error("Remote cache request failed");
  }

  async head(key: string): Promise<boolean> {
    const response = await this.request(key, { method: "HEAD" });
    return response.ok;
  }

  async get(key: string): Promise<Uint8Array | undefined> {
    const response = await this.request(key, { method: "GET" });
    if (!response.ok) return undefined;
    return new Uint8Array(await response.arrayBuffer());
  }

  async put(key: string, archive: Uint8Array): Promise<void> {
    const response = await this.request(key, {
      method: "PUT",
      body: Uint8Array.from(archive).buffer,
      headers: { "content-type": "application/octet-stream" },
    });
    if (!response.ok) throw new Error(`Remote cache PUT failed with status ${response.status}`);
  }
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
  platform?: string;
  architecture?: string;
}

export class ContentCache {
  constructor(
    private readonly directory: string,
    private readonly remote?: RemoteCacheDriver,
  ) {}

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
        platform: input.platform ?? process.platform,
        architecture: input.architecture ?? process.arch,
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
    if (this.remote) {
      const archive = new TextEncoder().encode(JSON.stringify({ files }));
      await this.remote.put(key, archive);
    }
    return true;
  }

  async restore(key: string): Promise<Record<string, string> | undefined> {
    if (this.remote) {
      const remote = await this.remote.get(key);
      if (remote) {
        const marker = new TextDecoder().decode(remote);
        try {
          const metadata = JSON.parse(marker);
          if (
            metadata &&
            typeof metadata === "object" &&
            "files" in metadata &&
            typeof metadata.files === "object"
          )
            return metadata.files as Record<string, string>;
        } catch {}
      }
    }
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

  async saveBinary(key: string, files: Record<string, Uint8Array>): Promise<boolean> {
    const target = `${this.directory}/${key}`;
    await Bun.write(
      `${target}/.forge-cache.json`,
      JSON.stringify({ key, createdAt: Date.now(), binary: true }),
    );
    for (const [path, content] of Object.entries(files)) {
      await Bun.write(`${target}/${path}`, content);
    }
    if (this.remote) {
      const encoded = Object.fromEntries(
        Object.entries(files).map(([path, content]) => [
          path,
          Buffer.from(content).toString("base64"),
        ]),
      );
      await this.remote.put(
        key,
        new TextEncoder().encode(JSON.stringify({ binary: true, files: encoded })),
      );
    }
    return true;
  }

  async restoreBinary(key: string): Promise<Record<string, Uint8Array> | undefined> {
    if (this.remote) {
      const remote = await this.remote.get(key);
      if (remote) {
        try {
          const metadata = JSON.parse(new TextDecoder().decode(remote));
          if (
            metadata &&
            typeof metadata === "object" &&
            metadata.binary === true &&
            metadata.files &&
            typeof metadata.files === "object"
          ) {
            const files: Record<string, Uint8Array> = {};
            for (const [path, encoded] of Object.entries(metadata.files)) {
              if (typeof encoded === "string") {
                files[path] = new Uint8Array(Buffer.from(encoded, "base64"));
              }
            }
            return files;
          }
        } catch {}
      }
    }
    const target = `${this.directory}/${key}`;
    const marker = Bun.file(`${target}/.forge-cache.json`);
    if (!(await marker.exists())) return undefined;
    const markerText = await marker.text();
    let metadata: unknown;
    try {
      metadata = JSON.parse(markerText);
    } catch {
      return undefined;
    }
    if (
      !metadata ||
      typeof metadata !== "object" ||
      !("binary" in metadata) ||
      metadata.binary !== true
    )
      return undefined;
    const glob = new Bun.Glob("**/*");
    const files: Record<string, Uint8Array> = {};
    for await (const file of glob.scan({ cwd: target, onlyFiles: true })) {
      const normalized = file.replaceAll("\\", "/");
      if (normalized === ".forge-cache.json") continue;
      files[normalized] = new Uint8Array(await Bun.file(`${target}/${file}`).arrayBuffer());
    }
    return files;
  }

  async clear(key: string): Promise<void> {
    await rm(`${this.directory}/${key}`, { recursive: true, force: true });
  }
}
