
      import { createIsomorphicFn } from "@tanstack/vue-start";
      export const environment = createIsomorphicFn().client(() => "browser-branch").server(() => "server-branch-private");
    