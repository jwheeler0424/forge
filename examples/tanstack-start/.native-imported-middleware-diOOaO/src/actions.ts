
      import { createServerFn } from "@tanstack/react-start";
      import { guard as layer } from "middleware-condition-fixture/guard";
      export const action = createServerFn({ method: "POST" }).middleware([layer]).handler(({ context }) => context.trace + "private-action");
    