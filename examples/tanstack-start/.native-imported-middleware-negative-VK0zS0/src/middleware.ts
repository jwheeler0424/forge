import { createMiddleware } from "@tanstack/react-start";
      export let guard = createMiddleware({ type: "function" }).client(({ next }) => next());
      guard = createMiddleware({ type: "function" }).client(({ next }) => next());