
      import { createServerFn } from "@tanstack/react-start";
      import { guard } from "./guard";
      export const action = createServerFn().middleware([guard]).handler(() => "private-action");
    