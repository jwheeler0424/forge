
      import { createServerFn, createIsomorphicFn } from "@tanstack/react-start";
      export const first = createServerFn({ method: "POST" }).handler(() => createIsomorphicFn().client(() => "first-client-private").server(() => "first-server-private")());
      export const second = createServerFn({ method: "POST" }).handler(() => createIsomorphicFn().client(() => "second-client-private").server(() => "second-server-private")());
    