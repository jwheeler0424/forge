import "./tla-left.mjs";
import "./tla-right.mjs";
import { started, completed } from "./tla-barrier.mjs";
export function observe() {
  return { started, completed };
}
