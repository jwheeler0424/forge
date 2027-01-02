import { right, readLeft } from "./cycle-right.mjs";
export const left = "left";
export function observe() {
  return { left, right, roundTrip: readLeft() };
}
