import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { startRevisionProof } from "./provider-revision.scratch";

test("Chrome applies only an exact pinned provider revision", async () => {
  await using proof = await startRevisionProof();
  const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8_000);
    const errors: string[] = [];
    const requests: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => requests.push(`${request.method()} ${request.url()}`));
    await page.goto(proof.url.href);
    const heading = page.getByRole("heading");
    const counter = page.locator(".flight-counter");
    const action = page.getByRole("button", { name: "Run pinned action" });
    const revision = page.getByRole("button", { name: "Apply revision" });
    const status = page.locator("#revision-status");
    const assets = () =>
      page.evaluate(() => ({
        urls: [
          ...document.querySelectorAll<HTMLLinkElement | HTMLScriptElement>(
            'link[rel="stylesheet"], link[rel="modulepreload"], script[src]',
          ),
        ].map((element) => (element instanceof HTMLLinkElement ? element.href : element.src)),
        color: getComputedStyle(document.querySelector(".flight-counter")!).color,
      }));
    const runAction = async () => {
      const [response] = await Promise.all([
        page.waitForResponse((response) => response.request().method() === "POST"),
        action.click(),
      ]);
      expect(response.status()).toBe(200);
      return [response.url(), response.request().headers()["x-forge-flight-action"]];
    };

    await page.locator('.flight-counter[data-hydrated="true"]').waitFor();
    expect(await heading.textContent()).toBe("Start Flight");
    await counter.click();
    await page.getByRole("button", { name: "Count: 8" }).waitFor();
    const original = await counter.elementHandle();
    const originalAssets = await assets();
    expect(originalAssets.urls.some((url) => url.endsWith(".css"))).toBe(true);
    expect(originalAssets.urls.some((url) => url.endsWith(".js"))).toBe(true);
    const pinnedAction = await runAction();
    expect(pinnedAction).toEqual([
      proof.actionUrl.href,
      expect.stringMatching(/^forge:file:[a-f0-9]{32}#/),
    ]);
    await page.getByText("Action result: 42").waitFor();
    const requestStart = requests.length;

    for (const [id, code] of [
      ["missing", 404],
      ["malformed", 502],
      ["failed", 503],
    ] as const) {
      await page.getByRole("textbox", { name: "Revision" }).fill(id);
      await revision.click();
      await status.getByText(`Rejected: ${code}`).waitFor();
      expect(await heading.textContent()).toBe("Start Flight");
      expect(await counter.evaluate((node, before) => node === before, original)).toBe(true);
      expect(await counter.textContent()).toBe("Count: 8");
    }

    await page.getByRole("textbox", { name: "Revision" }).fill("heading");
    const [response] = await Promise.all([
      page.waitForResponse(proof.revisionUrl("heading")),
      revision.click(),
    ]);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("text/x-component");
    expect(response.headers()["cache-control"]).toBe("no-store");
    await page.getByRole("heading", { name: "Revised Flight" }).waitFor();
    await status.getByText("Applied").waitFor();
    expect(await counter.evaluate((node, before) => node === before, original)).toBe(true);
    expect(await counter.textContent()).toBe("Count: 8");
    expect(await assets()).toEqual(originalAssets);
    expect(requests.slice(requestStart)).toEqual(
      ["missing", "malformed", "failed", "heading"].map((id) => `GET ${proof.revisionUrl(id)}`),
    );
    expect(await runAction()).toEqual(pinnedAction);
    await page.getByText("Action result: 43").waitFor();
    expect(errors).toEqual([]);

    const exact = proof.revisionUrl("heading");
    const baseline = new URL(exact);
    baseline.search = "";
    const baselineResponse = await fetch(baseline);
    expect(baselineResponse.status).toBe(200);
    const baselineFlight = await baselineResponse.text();
    expect(baselineFlight).toContain("Start Flight");
    expect(baselineFlight).not.toContain("Revised Flight");
    expect((await fetch(exact, { method: "POST" })).status).toBe(405);
    expect((await fetch(exact.replace(/dev-[a-f0-9]{32}/, `dev-${"0".repeat(32)}`))).status).toBe(
      404,
    );
    expect((await fetch(`${exact}&revision=missing`)).status).toBe(400);
    expect(await proof.rejectChangedClient()).toBe(true);
    expect(await proof.rejectChangedAction()).toBe(true);
  } finally {
    await browser.close();
  }
}, 60_000);
