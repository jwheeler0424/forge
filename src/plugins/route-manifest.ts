export class FrameworkRouteManifest {
  constructor(private readonly root: string) {}

  async generate(directory: string, extensions: readonly string[]): Promise<string[]> {
    const base = `${this.root}/${directory}`;
    const patterns = extensions.map((extension) => `${directory}/**/*${extension}`);
    const routes: string[] = [];

    for (const pattern of patterns) {
      const glob = new Bun.Glob(pattern);
      for await (const file of glob.scan({ cwd: this.root, absolute: false, onlyFiles: true })) {
        const normalized = file.replaceAll("\\", "/");
        const relative = normalized.slice(directory.length + 1);
        const withoutExtension = relative.replace(/\.(tsx?|jsx?|mts|cts)$/i, "");
        const segments = withoutExtension.split("/").filter((segment) => segment.length > 0);
        if (segments.at(-1) === "index" || segments.at(-1) === "page") segments.pop();

        const route = segments
          .map((segment) => segment.replace(/^\[(?:\.\.\.)?(.+)\]$/, ":$1"))
          .join("/");
        routes.push(route ? `/${route}` : "/");
      }
    }

    if (routes.length === 0) {
      const fallback = await Bun.file(base).exists();
      if (!fallback) return [];
    }

    return [...new Set(routes)].sort();
  }

  virtualEntry(pluginName: string, routes: readonly string[]): string {
    return `export const forgePlugin = ${JSON.stringify(pluginName)};\nexport const forgeRoutes = ${JSON.stringify([...routes])};\n`;
  }
}
