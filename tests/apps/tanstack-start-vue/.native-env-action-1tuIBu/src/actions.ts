
      import { createServerFn, createIsomorphicFn, createServerOnlyFn, createClientOnlyFn } from "@tanstack/vue-start";
      export const first = createServerFn({ method: "POST" }).handler(() => {
        try { createClientOnlyFn(() => "first-client-private")(); return "wrong-target"; }
        catch { return createServerOnlyFn(() => "first-server-private")(); }
      });
      export const second = createServerFn({ method: "POST" }).handler(() => createIsomorphicFn().client(() => "second-client-private").server(() => "second-server-private")());
    