
      import { createServerFn } from "@tanstack/react-start";
      import { layer } from "./layers";
      export const action = createServerFn({ method: "POST" }).middleware([layer]).handler(({ context }) => context.trace + "private-action");
    