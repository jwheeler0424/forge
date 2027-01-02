
      import { createServerFn } from "@tanstack/vue-start";
      import { format } from "./private.server";
      export const action = createServerFn({ method: "POST" }).validator((data: string) => data.trim()).handler(({ data }) => format(data));
    