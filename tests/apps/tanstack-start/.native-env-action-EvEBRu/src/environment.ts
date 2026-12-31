
      import { createIsomorphicFn } from "@tanstack/react-start";
      export const environment = createIsomorphicFn().client(() => "browser-branch").server(() => "server-branch-private");
    