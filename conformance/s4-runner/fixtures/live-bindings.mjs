import { count, increment } from "./counter.mjs";
import * as counter from "./counter.mjs";
export function observe() {
  const before = count;
  increment();
  return { before, imported: count, namespace: counter.count };
}
