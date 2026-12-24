import "./shell.css";
import { createRootRoute, Link, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Link to="/alpha">Alpha</Link><Link to="/beta">Beta</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
