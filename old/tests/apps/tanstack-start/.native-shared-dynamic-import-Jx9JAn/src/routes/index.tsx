import { createFileRoute } from "@tanstack/react-router";
       import { first } from "../actions"; export const Route = createFileRoute("/")({ loader: () => first(), component: () => null });