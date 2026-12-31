
        import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
        import "../app.css";
        export const Route = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Outlet /><Scripts /></body></html> });