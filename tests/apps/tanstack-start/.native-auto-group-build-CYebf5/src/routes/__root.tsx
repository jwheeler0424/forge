import { useEffect } from "react";
import { createRootRoute, Link, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Ready /><Link to="/" preload={false}>Home</Link><Link to="/reports" preload={false}>Reports</Link><Link to="/reports" search={{ fail: true }} preload={false}>Fail</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}

function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }