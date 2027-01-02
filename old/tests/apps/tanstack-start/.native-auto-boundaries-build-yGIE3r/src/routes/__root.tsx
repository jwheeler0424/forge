import { useEffect } from "react";
import { createRootRoute, Link, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Ready /><span id="boundary-probe" className="boundary">Probe</span><Link to="/" preload={false}>Home</Link><Link to="/cases/$case" params={{case: "error"}} preload={false}>Error</Link><Link to="/cases/$case" params={{case: "missing"}} preload={false}>Missing</Link><Link to="/cases/$case" params={{case: "pending"}} preload={false}>Pending</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}

function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }