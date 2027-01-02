export type FlightBrowserReferenceManifest = Readonly<Record<string, string>>;

type ModuleNamespace = Readonly<Record<string, unknown>>;

export interface FlightBrowserParcelRequire {
  (token: string): ModuleNamespace;
  load(token: string): Promise<void>;
  extendImportMap(importMap: Record<string, unknown>): void;
  readonly meta: { readonly devServer?: string };
}

/** Supplies Parcel 19.3.1's browser hook for Flight rows shaped as [token, exportName, [token]]. */
export function createFlightBrowserReferences(
  manifest: FlightBrowserReferenceManifest,
): FlightBrowserParcelRequire {
  const specifiers = new Map(Object.entries(manifest));
  const pending = new Map<string, Promise<void>>();
  const loaded = new Map<string, ModuleNamespace>();

  function resolve(token: string): string {
    const specifier = specifiers.get(token);
    if (specifier === undefined) {
      throw new Error(`Unknown Flight browser reference: ${token}`);
    }
    return specifier;
  }

  function requireModule(token: string): ModuleNamespace {
    const namespace = loaded.get(resolve(token));
    if (namespace === undefined) {
      throw new Error(`Flight browser reference not loaded: ${token}`);
    }
    return namespace;
  }

  function load(token: string): Promise<void> {
    let specifier: string;
    try {
      specifier = resolve(token);
    } catch (error) {
      return Promise.reject(error);
    }
    let promise = pending.get(specifier);
    if (!promise) {
      promise = import(specifier).then((namespace) => {
        loaded.set(specifier, namespace);
      });
      pending.set(specifier, promise);
    }
    return promise;
  }

  return Object.assign(requireModule, {
    load,
    extendImportMap(importMap: Record<string, unknown>) {
      if (Object.keys(importMap).length > 0) {
        throw new Error("Flight browser references do not accept a wire import map");
      }
    },
    meta: {},
  });
}
