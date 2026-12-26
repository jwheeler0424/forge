import { createMiddleware } from "@tanstack/react-start";
      export const layer = createMiddleware({ type: "function" }).client(({ next }) => next());