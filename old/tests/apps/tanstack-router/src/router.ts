/// <reference path="./virtual-route-tree.d.ts" />
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { routeTree } from "virtual:tanstack-route-tree";

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, history });
}
