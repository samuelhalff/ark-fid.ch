// Browser check: no Google request before a choice or after "Refuser".
// Usage (Node 22, Playwright on NODE_PATH), against a served production build:
//   node scripts/check-no-google-before-consent.mjs http://127.0.0.1:3000
// Every request to Google hosts is aborted and recorded, so nothing leaves the
// machine. A control run with "accepted" must see gtag.js, which proves the
// check would catch a regression.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const origin = (process.argv[2] || "http://127.0.0.1:3000").replace(/\/$/, "");
const GOOGLE = /(^|\.)(google[a-z-]*\.[a-z.]+|gstatic\.com|doubleclick\.net|googletagmanager\.com|googleapis\.com|googleusercontent\.com|googlesyndication\.com|googleadservices\.com)$/i;
const PAGES = ["/fr/", "/fr/contact/"];

async function visit(browser, consent, path, refuseFirst = false) {
  const context = await browser.newContext();
  const { hostname } = new URL(origin);
  if (consent) {
    await context.addCookies([{ name: "ark_consent", value: consent, domain: hostname, path: "/" }]);
  }
  const hits = [];
  await context.route("**/*", (route) => {
    const url = route.request().url();
    let host = "";
    try { host = new URL(url).hostname; } catch {}
    if (GOOGLE.test(host)) {
      hits.push(url.slice(0, 120));
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  if (refuseFirst) {
    await page.goto(origin + "/fr/", { waitUntil: "load" });
    await page.locator('button[data-consent="minimal"]').first().click();
    await page.waitForTimeout(500);
  }
  await page.goto(origin + path, { waitUntil: "load" });
  // A gesture, then wait past the idle and 8 s fallback loaders.
  await page.mouse.move(200, 200);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(9000);
  await context.close();
  return hits;
}

const browser = await chromium.launch();
let failed = false;
try {
  for (const path of PAGES) {
    for (const [label, consent, refuseFirst] of [
      ["undecided", null, false],
      ["minimal", "minimal", false],
      ["declined", "declined", false],
      ["Refuser clicked", null, true],
    ]) {
      const hits = await visit(browser, consent, path, refuseFirst);
      const ok = hits.length === 0;
      if (!ok) failed = true;
      console.log(`${ok ? "ok" : "FAIL"} ${path} ${label}: ${hits.length} Google request(s)${ok ? "" : "\n  " + hits.join("\n  ")}`);
    }
  }
  const control = await visit(browser, "accepted", "/fr/");
  assert.ok(control.some((u) => /gtag\/js|gtm\.js/.test(u)), "control: accepted consent must load gtag.js");
  console.log(`ok /fr/ accepted (control): ${control.length} Google request(s)`);
} finally {
  await browser.close();
}
assert.equal(failed, false, "Google requests before consent or after a refusal");
