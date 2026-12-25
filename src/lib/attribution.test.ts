import assert from "node:assert/strict";
import test from "node:test";

import {
  analyticsAttribution,
  canalAcquisition,
  isConversionEvent,
  withConversionAttribution,
  cleanPathname,
  getAttributionPayload,
  leadAttributionPayload,
  createAttribution,
  parseStoredAttribution,
  referrerOrigin,
} from "./attribution.ts";
import { detectAiSource } from "./consent-mode.ts";

test("createAttribution keeps pathname, allowlisted params and referrer origin only", () => {
  const a = createAttribution(
    "https://ark-fid.ch/fr/services/?utm_source=google&utm_medium=cpc&utm_campaign=<b>brand</b>&gclid=abc.123&email=x@y.ch#top",
    "https://www.google.com/search?q=fiduciaire+geneve",
  );
  assert.equal(a.landingPage, "/fr/services/");
  assert.equal(a.referrer, "https://www.google.com");
  assert.equal(a.utm.source, "google");
  assert.equal(a.utm.medium, "cpc");
  assert.equal(a.utm.campaign, "bbrand/b");
  assert.equal(a.canal, "payant", "the click id classifies the channel");
  assert.equal(JSON.stringify(a).includes("abc.123"), false, "the gclid is never kept");
  assert.equal("pages" in a, false, "no page list");
  assert.equal(JSON.stringify(a).includes("email"), false);
  assert.equal(JSON.stringify(a).includes("q="), false);
});

test("same-site and non-http referrers are dropped", () => {
  assert.equal(referrerOrigin("https://www.ark-fid.ch/fr/", "ark-fid.ch"), "");
  assert.equal(referrerOrigin("android-app://com.google", "ark-fid.ch"), "");
  assert.equal(referrerOrigin("not a url", "ark-fid.ch"), "");
  assert.equal(referrerOrigin("https://linkedin.com/feed/x", "ark-fid.ch"), "https://linkedin.com");
});

test("cleanPathname rejects non-paths and strips query/hash", () => {
  assert.equal(cleanPathname("https://evil.example/x"), "");
  assert.equal(cleanPathname("/a?b=c#d"), "/a");
  assert.equal(cleanPathname("/" + "x".repeat(500)).length, 200);
});

test("parseStoredAttribution re-validates stored data", () => {
  const parsed = parseStoredAttribution(
    JSON.stringify({
      landingPage: "/fr/?utm_source=x",
      referrer: "https://google.com",
      utm: { source: "a\nb" },
      gclid: "g",
      pages: ["/a", "/a", "bad", "/b?c"],
    }),
  );
  assert.ok(parsed);
  assert.equal(parsed.landingPage, "/fr/");
  assert.equal(parsed.utm.source, "ab");
  // An older copy's gclid and page trail are dropped; the gclid still says "payant".
  assert.equal(parsed.canal, "payant");
  assert.equal("pages" in parsed, false);
  assert.equal(JSON.stringify(parsed).includes('"g"'), false);
  assert.equal(parseStoredAttribution("{broken"), null);
  assert.equal(parseStoredAttribution(null), null);
});

/* First-touch acquisition channel (classifier ported from guide-assurance.ch). */
const H = "ark-fid.ch";
const canal = (r: string, q: string) => canalAcquisition(r, q, H, detectAiSource(r, new URLSearchParams(q).get("utm_source")) || "");

test("canalAcquisition classifies the first page of the visit", () => {
  const cases: [string, string, string][] = [
    ["https://www.google.com/", "", "google"], ["https://www.google.ch/", "", "google"], ["android-app://com.google.android.googlequicksearchbox/", "", "google"],
    ["https://www.bing.com/search?q=x", "", "bing"], ["https://duckduckgo.com/", "", "autre_recherche"], ["https://www.ecosia.org/", "", "autre_recherche"], ["https://search.brave.com/", "", "autre_recherche"],
    ["https://chatgpt.com/", "", "ia"], ["", "?utm_source=chatgpt.com", "ia"], ["https://www.perplexity.ai/", "", "ia"], ["https://gemini.google.com/app", "", "ia"],
    ["https://copilot.microsoft.com/", "", "ia"], ["https://claude.ai/", "", "ia"],
    ["https://www.facebook.com/", "", "reseau_social"], ["https://t.co/abc", "", "reseau_social"], ["https://www.linkedin.com/", "", "reseau_social"], ["", "?utm_source=linkedin&utm_medium=social", "reseau_social"],
    ["https://www.moneyhouse.ch/fr/", "", "referent"], ["", "?utm_source=newsletter&utm_medium=email", "referent"],
    ["", "", "direct"], ["https://ark-fid.ch/fr/contact/", "", "direct"], ["https://www.ark-fid.ch/", "", "direct"], ["pas une adresse", "", "direct"],
    ["https://www.google.com/", "?gclid=abc", "payant"], ["", "?utm_source=google&utm_medium=cpc", "payant"], ["https://www.bing.com/", "?msclkid=1", "payant"], ["", "?gbraid=x", "payant"],
    ["", "?utm_source=google&utm_medium=organic", "google"],
  ];
  for (const [r, q, exp] of cases) assert.equal(canal(r, q), exp, `canal(${r || "∅"}, ${q || "∅"})`);
});

const attr = (href: string, ref: string) =>
  analyticsAttribution(createAttribution(href, ref, detectAiSource(ref, new URL(href).searchParams.get("utm_source")) || ""));

test("analyticsAttribution: channel, domain, landing pathname, utm and AI label only", () => {
  assert.deepEqual(attr("https://ark-fid.ch/fr/comptabilite/?utm_source=chatgpt.com&utm_medium=referral", ""), {
    canal: "ia", page_arrivee: "/fr/comptabilite/", utm_source: "chatgpt.com", utm_medium: "referral", ai_source: "chatgpt",
  });
  assert.deepEqual(attr("https://ark-fid.ch/fr/", "https://www.google.ch/search?q=fiduciaire"), { canal: "google", referent_domaine: "google.ch", page_arrivee: "/fr/" });
  const a = attr("https://ark-fid.ch/fr/?gclid=secret&email=a@b.ch&q=x", "");
  assert.equal(a.canal, "payant");
  assert.equal(JSON.stringify(a).includes("secret"), false, "never the gclid");
  assert.equal(JSON.stringify(a).includes("a@b.ch"), false, "never other parameters");
  assert.equal(attr("https://ark-fid.ch/" + "a".repeat(300), "").page_arrivee.length, 100);
  assert.equal(attr("https://ark-fid.ch/y/", "https://ark-fid.ch/x/").referent_domaine, undefined);
  assert.deepEqual(analyticsAttribution(null), {});
});

test("stored copies keep or derive the channel", () => {
  const stored = parseStoredAttribution(JSON.stringify({ landingPage: "/fr/", referrer: "https://www.google.com", utm: {}, gclid: "", pages: ["/fr/"] }));
  assert.equal(stored?.canal, "google");
  const kept = parseStoredAttribution(JSON.stringify({ landingPage: "/fr/", referrer: "", utm: {}, canal: "ia", aiSource: "perplexity", pages: [] }));
  assert.equal(kept?.canal, "ia");
  assert.equal(kept?.aiSource, "perplexity");
  assert.equal(parseStoredAttribution(JSON.stringify({ landingPage: "/", canal: "nimporte" }))?.canal, "direct");
});

test("conversion events carry the same attribution; own properties win; others unchanged", () => {
  const a = attr("https://ark-fid.ch/fr/fiscalite/?utm_campaign=impots", "https://www.google.com/");
  const lead = withConversionAttribution("generate_lead", { method: "contact_form", form_id: "contact" }, a);
  assert.deepEqual(lead, { canal: "google", referent_domaine: "google.com", page_arrivee: "/fr/fiscalite/", utm_campaign: "impots", method: "contact_form", form_id: "contact" });
  const keys = (o: unknown) => ["canal", "referent_domaine", "page_arrivee", "utm_campaign"].map((k) => (o as Record<string, unknown>)[k]);
  for (const name of ["contact_form_start", "agent_open", "agent_first_message", "agent_lead_confirmed", "contact_channel_click"]) {
    assert.deepEqual(keys(withConversionAttribution(name, { form_id: "x" }, a)), keys(lead), name);
  }
  assert.ok(isConversionEvent("select_content", { content_type: "cta", item_id: "tel" }));
  assert.ok(isConversionEvent("select_content", { content_type: "cta", item_id: "whatsapp" }));
  assert.equal(isConversionEvent("select_content", { content_type: "service_card", item_id: "tel" }), false);
  assert.deepEqual(withConversionAttribution("scroll", { percent_scrolled: 90 }, a), { percent_scrolled: 90 });
  assert.equal((withConversionAttribution("generate_lead", { canal: "x" }, a) as Record<string, unknown>).canal, "x");
  assert.deepEqual(withConversionAttribution("generate_lead", { form_id: "contact" }, {}), { form_id: "contact" }, "refused: unchanged");
});

const LEAD_FIELDS = ["aiSource", "canal", "landingPage", "referrerDomain", "utm"];

test("lead payload, accepted (or no choice yet): only channel, referring domain, utm, landing path and AI label", () => {
  const a = createAttribution(
    "https://ark-fid.ch/fr/?utm_source=google&utm_medium=cpc&utm_campaign=fiduciaire-geneve&gclid=TEST123&email=a@b.ch",
    "https://www.google.com/search?q=fiduciaire",
  );
  const accepted = leadAttributionPayload(a, true);
  assert.deepEqual(accepted, {
    canal: "payant",
    referrerDomain: "google.com",
    utm: { source: "google", medium: "cpc", campaign: "fiduciaire-geneve" },
    landingPage: "/fr/",
  });
  for (const key of Object.keys(accepted ?? {})) assert.ok(LEAD_FIELDS.includes(key), key);
  const text = JSON.stringify(accepted);
  for (const forbidden of ["TEST123", "gclid", "pages", "a@b.ch", "q=", "https://"]) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
  const ai = leadAttributionPayload(createAttribution("https://ark-fid.ch/de/?utm_source=chatgpt.com", "", "chatgpt"), true);
  assert.deepEqual(ai, { canal: "ia", utm: { source: "chatgpt.com" }, landingPage: "/de/", aiSource: "chatgpt" });
});

test("lead payload after Refuser: nothing at all, during the visit or from a stored refusal", () => {
  const a = createAttribution(
    "https://ark-fid.ch/fr/?utm_source=google&utm_medium=cpc&utm_campaign=fiduciaire-geneve&gclid=TEST123",
    "https://www.google.com/",
    "chatgpt",
  );
  assert.equal(leadAttributionPayload(a, false), undefined);
  // Outside a browser the runtime getter follows the same rule.
  assert.equal(getAttributionPayload(false), undefined);
});
