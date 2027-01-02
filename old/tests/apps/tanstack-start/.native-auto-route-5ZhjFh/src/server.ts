import start from "@tanstack/react-start/server-entry";

export default {
  fetch(request: Request) {
    if (new URL(request.url).pathname === "/api/runtime") {
      return Response.json({ runtime: "forge-start-server-only" });
    }
    return start.fetch(request);
  },
};
