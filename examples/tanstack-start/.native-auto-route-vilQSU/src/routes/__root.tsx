import { useEffect } from "react";
import { sameComponent } from "../identity";
import { createRootRoute, Link, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Ready /><span id="identity">{String(sameComponent())}</span><Link to="/reports" preload={false}>Reports</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}

function Ready() {
  useEffect(() => { document.body.dataset.ready = 'true'; }, []);
  return null;
}