import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { startProof } from "./proof";

test("encodes production Flight and renders its client reference in Node SSR", async () => {
  const proof = await startProof();
  try {
    const flight = await fetch(new URL("/flight", proof.url));
    expect(flight.headers.get("content-type")).toBe("text/x-component");
    const wire = await flight.text();
    expect(wire).toContain(':I["forge:counter","Counter",["forge:counter"]]');
    expect(wire).toContain(':I["forge:counter","default",["forge:counter"]]');
    expect(wire).not.toMatch(/^[a-f\d]+:D/m);

    const page = await fetch(proof.url);
    expect(page.status).toBe(200);
    const html = (await page.text()).replaceAll("<!-- -->", "");
    expect(html).toContain("Server Flight 19.3.1");
    expect(html).toContain("Node SSR 19.3.1");
    expect(html).toContain('<button type="button">Count: 7</button>');
    expect(html).toContain("Default client export");
  } finally {
    await proof.stop();
  }
}, 30_000);

test("Chrome hydrates both Flight references, handles a click, and rejects an unknown token", async () => {
  const proof = await startProof();
  try {
    const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(10_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      const response = await page.goto(proof.url.href);
      expect(response?.status()).toBe(200);
      await page.locator('#root[data-hydrated="true"]').waitFor();
      await page.getByRole("heading", { name: "Server Flight 19.3.1" }).waitFor();
      await page.getByText("Default client export", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Count: 7", exact: true }).click();
      await page.getByRole("button", { name: "Count: 8", exact: true }).waitFor();

      const rejected = await page.evaluate(async (entry) => {
        const { decodeFlight } = await import(entry);
        try {
          await decodeFlight("/unknown");
          return null;
        } catch (error) {
          return String(error);
        }
      }, "/assets/browser.mjs");
      expect(rejected).toContain("Unknown Flight browser reference: /not-allowed.js");
      expect(proof.requests.get("/flight")).toBe(1);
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
