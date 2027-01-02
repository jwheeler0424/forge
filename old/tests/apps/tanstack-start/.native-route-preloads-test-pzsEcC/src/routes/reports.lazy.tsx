import { createLazyFileRoute } from "@tanstack/react-router";
    
    export const Route = createLazyFileRoute("/reports")({ component: () => <h1 className="forge-reports">Forge lazy reports</h1> });