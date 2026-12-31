
        import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
        import "../app.css";
        export const Route = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Link to="/">Home</Link><Link to="/reports">Reports</Link><Outlet /><Scripts /></body></html> });