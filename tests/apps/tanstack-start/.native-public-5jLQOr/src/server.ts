
        import handler from "@tanstack/react-start/server-entry";
        import manual from "./manual.pdf?url";
        export default { fetch: (request) => new URL(request.url).pathname === "/manual-url" ? new Response(manual) : handler.fetch(request) };
      