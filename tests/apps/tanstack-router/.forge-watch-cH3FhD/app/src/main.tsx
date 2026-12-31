
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { createRouter, RouterProvider } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      createRoot(document.getElementById("app")!).render(<RouterProvider router={createRouter({ routeTree })} />);
    