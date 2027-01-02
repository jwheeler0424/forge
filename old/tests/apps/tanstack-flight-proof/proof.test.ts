import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { startProof } from "./proof";

test("TanStack adapters consume real Flight in Node SSR and Chrome", async () => {
  const proof = await startProof();
  try {
    const flight = await fetch(new URL("/flight", proof.url));
    expect(flight.headers.get("content-type")).toBe("text/x-component");
    const wire = await flight.text();
    expect(wire).toContain(':I["forge:counter","Counter",["forge:counter"]]');
    expect(wire).toContain(':I["forge:counter","default",["forge:counter"]]');
    expect(wire).not.toMatch(/^[a-f\d]+:D/m);

    const pageResponse = await fetch(proof.url);
    expect(pageResponse.status).toBe(200);
    const html = (await pageResponse.text()).replaceAll("<!-- -->", "");
    expect(html).toContain("Server Flight 19.3.1");
    expect(html).toMatch(/<button\b[^>]*\btype="button"[^>]*>Count: 7<\/button>/);
    expect(html).toContain("Default client export");

    const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(5_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.goto(proof.url.href);
      await page
        .locator('button[data-hydrated="true"]')
        .waitFor()
        .catch((error) => {
          throw new Error(`Counter did not hydrate: ${errors.join("; ")}`, { cause: error });
        });
      await page.getByRole("button", { name: "Count: 7", exact: true }).click();
      await page.getByRole("button", { name: "Count: 8", exact: true }).waitFor();
      const rejected = await page.evaluate(async (entry) => {
        const { decodeFlight } = await import(entry);
        return Promise.all(
          ["/unknown", "/import-map"].map(async (url) => {
            try {
              await decodeFlight(url);
              return null;
            } catch (error) {
              return String(error);
            }
          }),
        );
      }, "/assets/browser.mjs");
      expect(rejected[0]).toContain("Unknown Flight reference: /not-allowed.js");
      expect(rejected[1]).toContain("Flight does not accept a wire import map");
      expect(proof.requests.get("/assets/counter.mjs")).toBe(1);
      expect(proof.requests.has("/not-allowed.js")).toBe(false);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  } finally {
    await proof.stop();
  }
}, 35_000);
