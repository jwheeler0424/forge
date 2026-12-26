import { createMiddleware } from "@tanstack/react-start";
      const makeGuard = () => createMiddleware({ type: "function" }).client(({ next }) => next());
      export const guard = makeGuard();