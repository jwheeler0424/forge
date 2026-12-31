
      import { createServerFn } from "@tanstack/react-start";
      import { saveGreeting } from "./greeting.server";
      function normalizeGreeting(input: unknown) {
        if (typeof input !== "string" || !input.trim()) throw new Error("forge-private-validator");
        return input.trim().toLowerCase();
      }
      export const greet = createServerFn({ method: "POST" }).validator(normalizeGreeting).handler(({ data }) => {
        return saveGreeting(data);
      });
    