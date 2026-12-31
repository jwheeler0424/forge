import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
       const value = createServerOnlyFn(() => "private-environment-value");
       export const action = createServerFn().handler(() => value());