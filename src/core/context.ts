export interface ForgeContextOptions {
  root?: string;
  env?: Record<string, string | undefined>;
  cacheDir?: string;
}

export interface ForgeContext {
  root: string;
  env: Record<string, string | undefined>;
  cacheDir: string;
  logger: {
    info(message: string): void;
    warn(message: string): void;
    error(message: string): void;
  };
  fs: {
    readText(path: string): Promise<string>;
    writeText(path: string, content: string): Promise<number>;
  };
}

export function createForgeContext(options: ForgeContextOptions = {}): ForgeContext {
  const root = options.root ?? import.meta.dir;
  const cacheDir = options.cacheDir ?? `${root}/.forge/cache`;

  return {
    root,
    env: options.env ?? Bun.env,
    cacheDir,
    logger: {
      info(message) {
        console.log(message);
      },
      warn(message) {
        console.warn(message);
      },
      error(message) {
        console.error(message);
      },
    },
    fs: {
      async readText(path) {
        return Bun.file(path).text();
      },
      async writeText(path, content) {
        return Bun.write(path, content);
      },
    },
  };
}
