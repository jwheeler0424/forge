import { createFileRoute } from "@tanstack/react-router";
const value = (globalThis.__forgeMultiBindingEffect = (globalThis.__forgeMultiBindingEffect ?? 0) + 1), View = () => <h1>unsafe-multi-binding-proof:{value}</h1>;
export const Route = createFileRoute("/unsafe")({ component: View });