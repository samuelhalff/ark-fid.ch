// Browser check: no Google Analytics / Tag Manager / DoubleClick request after
// "Refuser" ('minimal' or 'declined'). The Google Maps embed on /contact/ shows
// in every case (owner decision), so Maps hosts are left out of the count.
// Before a choice and after "Accepter", analytics load as usual.
// Usage (Node 22, Playwright on NODE_PATH), against a served production build:
//   node scripts/check-no-google-before-consent.mjs http://127.0.0.1:3000
// Every request to Google hosts is aborted and recorded, so nothing leaves the
// machine. Control runs (no choice, "accepted") must see gtag.js, which
// proves the check would catch a regression.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const origin = (process.argv[2] || "http://127.0.0.1:3000").replace(/\/$/, "");
const TRACKING = /(^|\.)(google-analytics\.com|analytics\.google\.com|googletagmanager\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com)$/i;
// Any other google.* host is counted too, except the Maps embed and its assets.
const GOOGLE_OTHER = /(^|\.)google\.[a-z.]+$/i;
const isTracked = (u) => {
  if (TRACKING.test(u.hostname)) return true;
  return GOOGLE_OTHER.test(u.hostname) && !u.pathname.startsWith("/maps");
};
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
    let tracked = false;
    try { tracked = isTracked(new URL(url)); } catch {}
    if (tracked) {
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
  for (const [label, consent] of [["undecided", null], ["accepted", "accepted"]]) {
    const control = await visit(browser, consent, "/fr/");
    assert.ok(control.some((u) => /gtag\/js|gtm\.js/.test(u)), `control: ${label} must load gtag.js`);
    console.log(`ok /fr/ ${label} (control): ${control.length} Google request(s)`);
  }
} finally {
  await browser.close();
}
assert.equal(failed, false, "Google requests after a refusal");
