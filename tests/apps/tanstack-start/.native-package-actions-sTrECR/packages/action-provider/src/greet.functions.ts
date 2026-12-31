
        import { createServerFn } from "@tanstack/react-start";
        import { packageGreeting } from "./greeting.server";
        export const greet = createServerFn().handler(() => packageGreeting());
      