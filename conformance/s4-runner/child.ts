const [mode, fixture] = Bun.argv.slice(2);
const releases = new Map<number, () => void>();
let namespace: { observe(): unknown | Promise<unknown> };

function send(message: unknown) {
  process.send!(message);
}

process.on("message", async (message: unknown) => {
  if (typeof message !== "object" || message === null || !("type" in message)) return;
  if (message.type === "close") process.exit(0);
  if (!("id" in message) || typeof message.id !== "number") return;
  const id = message.id;
  if (message.type === "release") {
    releases.get(id)?.();
    releases.delete(id);
  }
  if (message.type === "request") {
    try {
      if ("hold" in message && message.hold === true) {
        const released = new Promise<void>((resolve) => releases.set(id, resolve));
        send({ type: "held", id });
        await released;
      }
      send({ type: "result", id, value: await namespace.observe() });
    } catch (error) {
      send({ type: "error", id, error: String(error) });
    }
  }
});

try {
  namespace = await import(new URL(`./fixtures/${fixture}.mjs`, import.meta.url).href);
  if (mode === "baseline") {
    send({ type: "ready", value: await namespace.observe() });
    process.exit(0);
  }
  send({ type: "ready" });
} catch (error) {
  send({ type: "error", error: String(error) });
  process.exit(1);
}
