import { basename } from "node:path";
import { local } from "./local-external.mjs";
export function observe() {
  return { local, builtin: basename("fixture.txt") };
}
