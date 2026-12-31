
    import { createServerFn } from "@tanstack/react-start";
    import { greeting } from "./first/greeting.server";
    export const greet = createServerFn().handler(() => greeting);
  