import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { ANALYTICS_FREE_HEADER, analyticsFreeCsp, isAnalyticsFree } from "./analytics-free.ts";

const TRACKER_HOSTS = /googletagmanager|google-analytics|analytics\.google|doubleclick|posthog|openai|oaiq/i;

test("KYC and tax questionnaire pages are analytics-free", () => {
  assert.equal(isAnalyticsFree("kyc.ark-fid.ch", "/fr/"), true);
  assert.equal(isAnalyticsFree("kyc.ark-fid.ch", "/en/questionnaire-kyc/"), true);
  assert.equal(isAnalyticsFree("KYC.ark-fid.ch:443", "/fr/"), true);
  assert.equal(isAnalyticsFree("kyc.localhost", "/fr/"), true);
  assert.equal(isAnalyticsFree("tax.ark-fid.ch", "/de/"), true);
  assert.equal(isAnalyticsFree("ark-fid.ch", "/fr/questionnaire-kyc/"), true);
  assert.equal(isAnalyticsFree("ark-fid.ch", "/en/questionnaire-fiscal/"), true);
  assert.equal(isAnalyticsFree("ark-fid.ch", "/en/questionnaire-fiscal"), true);
});

test("the rest of the site keeps its measurement", () => {
  assert.equal(isAnalyticsFree("ark-fid.ch", "/fr/"), false);
  assert.equal(isAnalyticsFree("ark-fid.ch", "/fr/services/"), false);
  assert.equal(isAnalyticsFree("ark-fid.ch", "/fr/contact/"), false);
  assert.equal(isAnalyticsFree("ark-fid.ch", "/fr/ressources/kyc-explique/"), false);
  assert.equal(isAnalyticsFree("lba.ark-fid.ch", "/fr/"), false);
});

test("the analytics-free CSP allows no tracker host", () => {
  for (const isProd of [true, false]) {
    const csp = analyticsFreeCsp("abc123", isProd);
    assert.doesNotMatch(csp, TRACKER_HOSTS);
    const connect = csp.split("; ").find((d) => d.startsWith("connect-src")) || "";
    assert.doesNotMatch(connect, /\shttps:(\s|$)/, "no blanket https: in connect-src");
    const img = csp.split("; ").find((d) => d.startsWith("img-src")) || "";
    assert.doesNotMatch(img, /\shttps:(\s|$)/, "no blanket https: in img-src (pixel beacons)");
  }
  assert.match(analyticsFreeCsp("abc123", true), /'nonce-abc123'/);
});

test("the client can send files to SharePoint (uploads go browser → upload session)", () => {
  for (const isProd of [true, false]) {
    const connect = analyticsFreeCsp("abc123", isProd).split("; ").find((d) => d.startsWith("connect-src")) || "";
    assert.match(connect, /\shttps:\/\/arkfiduciaire\.sharepoint\.com(\s|$)/);
  }
});

test("analytics beacons and standalone LBA chat inherit an origin-only referrer", () => {
  const middleware = readFileSync(new URL("../../middleware.ts", import.meta.url), "utf8");
  assert.match(middleware, /response\.headers\.set\("Referrer-Policy", "origin"\)/);
  assert.match(middleware, /applySecurityHeaders\(response, \{ nonce: "", csp: LBA_PAGE_CSP/);
});

test("middleware and root layout are wired to the analytics-free rule", () => {
  const middleware = readFileSync(new URL("../../middleware.ts", import.meta.url), "utf8");
  // kyc. branch, tax. branch and the main-host branch all use the header and the strict CSP.
  assert.equal(middleware.match(/requestHeaders\.set\(ANALYTICS_FREE_HEADER, "1"\)/g)?.length, 3);
  assert.equal(middleware.match(/analyticsFreeCsp\(nonce, isProd\)/g)?.length, 3);
  assert.match(middleware, /requestHeaders\.delete\(ANALYTICS_FREE_HEADER\)/);

  const layout = readFileSync(new URL("../../app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /ANALYTICS_FREE_HEADER/);
  assert.match(layout, /analyticsFree \? null : \(\s*<script[\s\S]*?buildConsentBootstrap/);
  const gated = layout.match(/\{analyticsFree \? null : \(\s*<>([\s\S]*?)<\/>\s*\)\}/)?.[1];
  assert.ok(gated, "the trackers block is gated on analyticsFree");
  // The banner and the late trackers are rendered once, inside the gate only.
  for (const tracker of ["<CookieConsent", "<LateTrackers"]) {
    assert.ok(gated.includes(tracker), `${tracker} is rendered only outside analytics-free pages`);
    assert.equal(layout.split(tracker).length, 2, `${tracker} rendered once`);
  }
  // The pixel, the attribution copy and the engagement tracker live in LateTrackers only
  // (loaded after idle / first interaction): never directly in the root layout.
  const late = readFileSync(new URL("../components/LateTrackers.tsx", import.meta.url), "utf8");
  for (const tracker of ["OpenAiPixel", "AttributionTracker", "EngagementTracker"]) {
    assert.equal(late.split(`<${tracker}`).length, 2, `${tracker} rendered once in LateTrackers`);
    assert.doesNotMatch(layout, new RegExp(`\\b${tracker}\\b`), `${tracker} is not imported or rendered by the layout`);
  }
  // Nowhere else in the app renders them (a page could otherwise bypass the gate).
  const root = new URL("../../", import.meta.url);
  const renderers: string[] = [];
  for (const dir of ["app", "src"]) {
    for (const file of readdirSync(new URL(`${dir}/`, root), { recursive: true }) as string[]) {
      if (!/\.(tsx|ts|jsx|js)$/.test(file) || /\.test\.[jt]sx?$/.test(file)) continue;
      const src = readFileSync(new URL(`${dir}/${file}`, root), "utf8");
      if (/<(LateTrackers|OpenAiPixel|AttributionTracker|EngagementTracker|CookieConsent)\b/.test(src)) renderers.push(`${dir}/${file}`);
    }
  }
  assert.deepEqual(renderers.sort(), ["app/layout.tsx", "src/components/LateTrackers.tsx"]);
  assert.equal(ANALYTICS_FREE_HEADER, "x-analytics-free");
});

test("questionnaire components send nothing to analytics", () => {
  for (const file of [
    "../components/kyc-questionnaire/KycQuestionnaire.tsx",
    "../components/tax-questionnaire/TaxQuestionnaire.tsx",
    "./kyc-questionnaire/server/http.ts",
  ]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(src, /posthog-lazy|posthog-js|posthog-node|trackEvent|gtag|oaiq|posthog-workflow-logs/, file);
  }
  const lazy = readFileSync(new URL("./posthog-lazy.ts", import.meta.url), "utf8");
  assert.match(lazy, /analyticsFreePage\(\)\) return;/);
  const analytics = readFileSync(new URL("./analytics.ts", import.meta.url), "utf8");
  assert.match(analytics, /isAnalyticsFree\(window\.location\.hostname, window\.location\.pathname\)\) return;/);
});
