// After npm run build, run with Node 22 and Playwright on NODE_PATH.
// Render Next in memory. No listening server, external requests or submissions.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

// Next installs its own uncaught error handlers. Only a complete run passes.
process.exitCode = 1;
process.env.NODE_ENV = "production";
process.env.NEXT_TELEMETRY_DISABLED = "1";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const NextServer = require("next/dist/server/next-server").default;
const { createRequestResponseMocks } = require("next/dist/server/lib/mock-request");
const server = new NextServer({
  dir: process.cwd(), dev: false, hostname: "localhost", port: 3000,
  conf: require("../.next/required-server-files.json").config,
});

async function render(url) {
  const chunks = [];
  const { req, res } = createRequestResponseMocks({
    url, headers: { host: "localhost", "x-locale": "fr" },
    resWriter(chunk) { chunks.push(Buffer.from(chunk)); return true; },
  });
  await server.render(req, res, url, {});
  await res.hasStreamed;
  assert.equal(res.statusCode, 200);
  return Buffer.concat(chunks);
}

await server.prepare();
await server.matchers.waitTillReady();
const home = await render("/fr/");
const accounting = await render("/fr/services/accounting");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 667 }, reducedMotion: "reduce", serviceWorkers: "block", offline: true,
  });
  const origin = "http://localhost";
  await page.addInitScript(() => {
    localStorage.setItem("cookieConsent", "minimal");
    document.cookie = "ark_consent=minimal; path=/";
  });
  let delay;
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== "GET") return route.abort();
    const path = decodeURIComponent(url.pathname);
    if (request.isNavigationRequest()) {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: path === "/fr/" ? home : accounting });
    }
    if (path.includes("..") || !/^\/(?:_next\/static|assets\/fonts)\//.test(path)) return route.abort();
    const file = path.startsWith("/_next/") ? ".next" + path.slice(6) : "public" + path;
    if (delay && file.endsWith(".js") && (await readFile(file, "utf8")).includes("data-contact-more-details")) {
      delay.started.resolve();
      await delay.release.promise;
    }
    return route.fulfill({ path: file });
  });

  await page.goto(origin + "/fr/services/comptabilite/");
  await page.evaluate(async () => { await document.fonts.ready; });
  const cta = await page.locator('main a[href*="agent"][href*="service=accounting"]').first().boundingBox();
  const price = await page.locator("[data-price-facts]").boundingBox();
  assert.ok(cta && cta.y >= 0 && cta.y < 667 && price && price.y > cta.y, JSON.stringify({ cta, price }));

  for (const name of ["firstName", "email", "message", "outside"]) {
    delay = { started: Promise.withResolvers(), release: Promise.withResolvers() };
    await page.goto(origin + "/fr/", { waitUntil: "domcontentloaded" });
    const form = page.locator("#contact-form");
    await form.locator('[name="firstName"][readonly]').focus();
    const started = await Promise.race([delay.started.promise.then(() => true), page.waitForTimeout(5000)]);
    assert.ok(started, "the lazy form chunk was requested");
    assert.equal(await form.locator('[name="firstName"][readonly]').count(), 1);
    if (name === "outside") {
      await page.evaluate(() => document.body.appendChild(document.createElement("button")).focus());
    } else {
      await form.locator(`[name="${name}"][readonly]`).focus();
    }
    if (name === "firstName" || name === "message") {
      // Simulate browser prefill so a nonzero caret is observable.
      await form.locator(`[name="${name}"]`).evaluate(field => {
        field.value = "Sample";
        field.setSelectionRange(2, 2);
      });
    }
    delay.release.resolve();
    await form.locator('[name="firstName"]:not([readonly])').waitFor();
    const focused = await page.evaluate(() => {
      const field = document.activeElement;
      return [field.name || "outside", field.selectionStart, field.tagName];
    });
    assert.equal(focused[0], name);
    if (name === "outside") assert.equal(focused[2], "BUTTON");
    if (name === "message" || name === "firstName") assert.equal(focused[1], 2);
    await form.locator('[value="callback"]').check();
    const phone = form.locator('[name="phone"][required]');
    assert.ok(await phone.isVisible());
    await form.locator('[value="offer"]').check();
    assert.equal(await phone.count(), 0);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = 0;
