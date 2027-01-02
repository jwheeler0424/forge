
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "\n    globalThis.__forgeSharedReads = [];\n    globalThis.__forgeSharedValue = true;\n    Object.defineProperty(globalThis, \"__forgeSharedChoice\", { configurable: true, get() { globalThis.__forgeSharedReads.push(globalThis.__forgeSharedValue); return globalThis.__forgeSharedValue; } });\n  " }}/></head><body><Outlet/><Scripts/></body></html> });
    