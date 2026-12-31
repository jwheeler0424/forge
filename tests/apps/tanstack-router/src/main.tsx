import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { createAppRouter } from "./router.ts";

const root = document.getElementById("app");
if (!root) throw new Error("Missing Router app mount");
createRoot(root).render(createElement(RouterProvider, { router: createAppRouter() }));
