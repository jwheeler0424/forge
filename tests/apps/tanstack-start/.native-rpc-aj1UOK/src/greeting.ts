
      import { createServerFn } from "@tanstack/react-start";
      export const readGreeting = createServerFn().handler(() => globalThis.forgeStartFixtureGreeting ?? "hello");
    