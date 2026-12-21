import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

type Transform = (
  path: string,
  source: string,
  options: {
    reactCompiler: { target: "19" };
    jsx: { runtime: "automatic" };
  },
) => Promise<{ code: string; errors?: { message: string; severity?: string }[] }>;

export async function loadReactCompiler(root: string) {
  root = resolve(root);
  let entry: string;
  try {
    entry = Bun.resolveSync("oxc-transform-react", root);
  } catch (cause) {
    throw new Error(
      "reactCompiler requires oxc-transform-react in the app; install it with bun add -d oxc-transform-react",
      { cause },
    );
  }
  const { transform } = (await import(pathToFileURL(entry).href)) as { transform?: Transform };
  if (typeof transform !== "function")
    throw new Error("oxc-transform-react does not export transform");

  return async (path: string, source: string): Promise<string> => {
    const local = relative(root, path);
    if (
      isAbsolute(local) ||
      local === ".." ||
      local.startsWith(`..${sep}`) ||
      local.split(sep).includes("node_modules") ||
      !/\.[jt]sx?$/.test(local)
    )
      return source;
    const result = await transform(path, source, {
      reactCompiler: { target: "19" },
      jsx: { runtime: "automatic" },
    });
    const errors = result.errors?.filter((diagnostic) => diagnostic.severity !== "Warning");
    if (errors?.length)
      throw new Error(
        `React Compiler (${local}): ${errors.map(({ message }) => message).join("\n")}`,
      );
    return result.code;
  };
}
