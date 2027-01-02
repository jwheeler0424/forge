import { buildTanStackStart } from "../../../src/plugins/tanstack-start.ts";

const { serverEntry, clientEntry } = await buildTanStackStart({
  root: import.meta.dir,
  outdir: "dist",
});
console.log(`Built ${serverEntry}\nBuilt ${clientEntry}`);
