
      import { createServerFn } from "@tanstack/react-start";
      export const greet = createServerFn({ method: "POST" }).validator((input: unknown) => {
        if (typeof input !== "string" || !input.trim()) throw new Error("forge-private-validator");
        return input.trim().toLowerCase();
      }).handler(({ data }) => {
        globalThis.forgeStartFixtureGreeting = data;
        return globalThis.forgeStartFixtureGreeting;
      });
    