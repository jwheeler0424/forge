
      import { createServerFn } from "@tanstack/react-start";
      export const first = createServerFn().handler(() => "forge-multiple-first-private");
      export const second = createServerFn().handler(() => "forge-multiple-second-private");
    