import { useEffect } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Ready />
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}

function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }