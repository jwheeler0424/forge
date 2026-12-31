import { useEffect } from "react";
import { createRootRoute, Link, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Ready /><p id="current-style" className="local-report">Current</p><Link to="/reports" preload="intent">Reports</Link><Link to="/effects" preload={false}>Effects</Link><Link to="/unsafe" preload={false}>Unsafe</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}

function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }