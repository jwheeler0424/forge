import type {} from "@designersimage/forge/flight-functions";
import {
  existingExport,
  registerFlightServerFunction,
  statefulFlightAction,
} from "forge-start:flight-functions";

declare module "forge-start:flight-functions" {
  export const existingExport: unique symbol;
}

const action = registerFlightServerFunction(
  "merge",
  async (previous: number, _payload: FormData) => previous + 1,
);
const wrapped: typeof action = statefulFlightAction(action);
void existingExport;
void wrapped;
