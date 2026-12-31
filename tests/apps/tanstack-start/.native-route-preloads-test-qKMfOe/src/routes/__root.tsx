import "../global.css";
import { createRootRoute, Link, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

export const Route = createRootRoute({ component: Root });

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body><Link to="/reports">Reports</Link>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
