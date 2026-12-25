import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  createJusteoWebhookHandler,
  mapJusteoSubmission,
  verifyFormsparkSignature,
  type JusteoWebhookDeps,
} from "./justeo-webhook.ts";
import {
  descriptionHasExternalRef,
  formatLeadDescription,
  type WebsiteLeadInput,
} from "./odoo/leads.ts";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;
const TS = String(NOW / 1000);

const sample = {
  Nom: "Test Relais",
  Société: "Exemple SA",
  Tél: "+41 00 000 00 00",
  Email: "relais@test.invalid",
  Prestation: "Comptabilité",
  Message: "TEST relais Justeo — à supprimer",
  Langue: "fr",
  Page: "/fr/contact/",
  Consentement: "oui",
  "Version consentement": "2026-12-22",
};

const sign = (body: string, ts = TS, secret = SECRET) =>
  `v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;

const request = (
  body: string,
  headers: Record<string, string | undefined> = {},
) => {
  const all: Record<string, string> = {
    "content-type": "application/json",
    "formspark-submission-id": "sub_123",
    "formspark-timestamp": TS,
    "formspark-signature": sign(body),
  };
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) delete all[key];
    else all[key] = value;
  }
  return new Request("https://example.test/api/leads/justeo", {
    method: "POST",
    headers: all,
    body,
  });
};

const setup = (overrides: Partial<JusteoWebhookDeps> = {}) => {
  const created: WebsiteLeadInput[] = [];
  const handler = createJusteoWebhookHandler({
    secret: () => SECRET,
    isDuplicate: async () => false,
    createLead: async (input) => {
      created.push(input);
      return "created";
    },
    now: () => NOW,
    log: () => {},
    ...overrides,
  });
  return { handler, created };
};

test("verifyFormsparkSignature accepts the right HMAC and rejects others", () => {
  const body = JSON.stringify(sample);
  assert.equal(verifyFormsparkSignature(SECRET, TS, body, sign(body)), sign(body).slice(3));
  assert.equal(verifyFormsparkSignature(SECRET, TS, body, `v1=deadbeef, ${sign(body)}`), sign(body).slice(3));
  assert.equal(verifyFormsparkSignature(SECRET, TS, `${body} `, sign(body)), null);
  assert.equal(verifyFormsparkSignature("other", TS, body, sign(body)), null);
  assert.equal(verifyFormsparkSignature(SECRET, "abc", body, sign(body, "abc")), null);
  assert.equal(verifyFormsparkSignature("", TS, body, sign(body, TS, "")), null);
});

test("a signed delivery creates one lead with source justeo.ch", async () => {
  const { handler, created } = setup();
  const body = JSON.stringify(sample);
  const res = await handler(request(body));
  assert.equal(res.status, 200);
  assert.equal(created.length, 1);
  const lead = created[0];
  assert.equal(lead.website, "justeo.ch");
  assert.equal(lead.createSourceIfMissing, true);
  assert.equal(lead.email, "relais@test.invalid");
  assert.equal(lead.name, "Test Relais");
  assert.equal(lead.companyName, "Exemple SA");
  assert.equal(lead.pageUrl, "https://justeo.ch/fr/contact/");
  assert.equal(lead.externalRef, "sub_123");
  assert.match(lead.message ?? "", /Prestation: Comptabilité/);
  assert.match(lead.message ?? "", /Version consentement: 2026-12-22/);
  const description = formatLeadDescription(lead);
  assert.match(description, /^\[Formspark submission sub_123\]\n\nSource: justeo\.ch/);
  assert.match(description, /\[Formspark submission sub_123\]/);
});

test("bad, missing or stale signatures are refused without touching Odoo", async () => {
  const body = JSON.stringify(sample);
  for (const headers of [
    { "formspark-signature": sign(body, TS, "wrong") },
    { "formspark-signature": undefined },
    { "formspark-timestamp": String(NOW / 1000 - 301), "formspark-signature": sign(body, String(NOW / 1000 - 301)) },
  ]) {
    const { handler, created } = setup();
    const res = await handler(request(body, headers));
    assert.equal(res.status, 401);
    assert.equal(created.length, 0);
  }
});

test("missing secret answers 503 so Formspark keeps the delivery", async () => {
  const { handler, created } = setup({ secret: () => "" });
  const res = await handler(request(JSON.stringify(sample)));
  assert.equal(res.status, 503);
  assert.equal(created.length, 0);
});

test("a retried delivery already in Odoo is acknowledged without a second lead", async () => {
  const { handler, created } = setup({ isDuplicate: async (id) => id === "sub_123" });
  const res = await handler(request(JSON.stringify(sample)));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).outcome, "duplicate");
  assert.equal(created.length, 0);
});

test("signed but unusable payloads are dropped with 2xx (no queue blocking)", async () => {
  const noEmail = JSON.stringify({ ...sample, Email: "pas-un-email" });
  const a = setup();
  assert.equal((await a.handler(request(noEmail))).status, 200);
  assert.equal(a.created.length, 0);

  const notJson = "not json";
  const b = setup();
  assert.equal((await b.handler(request(notJson))).status, 200);
  assert.equal(b.created.length, 0);

  const c = setup();
  const body = JSON.stringify(sample);
  assert.equal((await c.handler(request(body, { "formspark-submission-id": "bad id!" }))).status, 200);
  assert.equal(c.created.length, 0);
});

test("Odoo failures and slowness answer 5xx so Formspark retries", async () => {
  const failing = setup({
    createLead: async () => {
      throw new Error("Odoo crm.lead.create failed (500)");
    },
  });
  assert.equal((await failing.handler(request(JSON.stringify(sample)))).status, 502);

  const slow = setup({
    deadlineMs: 20,
    createLead: () => new Promise((resolve) => setTimeout(() => resolve("created"), 200)),
  });
  assert.equal((await slow.handler(request(JSON.stringify(sample)))).status, 504);
});

test("mapJusteoSubmission keeps only site paths as page links and escapes nothing itself", () => {
  const lead = mapJusteoSubmission({ ...sample, Page: "javascript:alert(1)" }, "x");
  assert.equal(lead?.pageUrl, undefined);
  const html = formatLeadDescription(mapJusteoSubmission({ ...sample, Nom: "<b>x</b>" }, "x")!);
  assert.doesNotMatch(html, /<b>/);
});

test("the same signed bytes are accepted once (replay with another id)", async () => {
  const { handler, created } = setup();
  const body = JSON.stringify(sample);
  assert.equal((await handler(request(body))).status, 200);
  const replay = await handler(
    request(body, { "formspark-submission-id": "sub_other", "formspark-signature": `v1=00, ${sign(body)}` }),
  );
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).skipped, "replay");
  assert.equal(created.length, 1);
});

test("descriptionHasExternalRef needs the exact marker before the message", () => {
  const lead = mapJusteoSubmission({ ...sample, Message: "[Formspark submission sub_999]" }, "sub_1")!;
  const description = formatLeadDescription(lead);
  assert.equal(descriptionHasExternalRef(description, "sub_1"), true);
  assert.equal(descriptionHasExternalRef(description, "sub_999"), false);
  assert.equal(descriptionHasExternalRef(description, "sub"), false);
  assert.equal(descriptionHasExternalRef(`<p>${description.replace(/\n/g, "<br>")}</p>`, "sub_1"), true);
  // A marker typed by a visitor in any field of another lead never matches.
  const other = formatLeadDescription({ email: "a@test.invalid", name: "[Formspark submission sub_7]", sourceDetail: "contact_form" });
  assert.equal(descriptionHasExternalRef(other, "sub_7"), false);
  assert.equal(descriptionHasExternalRef("[Formspark submission sub_12]", "sub_1"), false);
});

test("an oversized body is acknowledged and dropped (never blocks the queue)", async () => {
  const { handler, created } = setup();
  const body = JSON.stringify({ ...sample, Message: "x".repeat(300 * 1024) });
  const res = await handler(request(body));
  assert.equal(res.status, 200);
  assert.equal(created.length, 0);
});

test("cuts long fields at character boundaries and refuses overlong e-mails", () => {
  const lead = mapJusteoSubmission({ ...sample, Nom: `${"a".repeat(199)}😀😀` }, "x")!;
  assert.equal(Array.from(lead.name!).length, 200);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(lead.name!), false);
  const lone = mapJusteoSubmission({ ...sample, Nom: "a\uD800b" }, "x")!;
  assert.equal(lone.name, "a\uFFFDb");
  assert.equal(mapJusteoSubmission({ ...sample, Email: `${"a".repeat(64)}@${"b".repeat(186)}.test` }, "x"), null);
});
