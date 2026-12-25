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
  createOdooWebsiteLead,
  descriptionHasExternalRef,
  findLeadByExternalRef,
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

const delivery = (secondsAgo: number, id = "sub_123") => {
  const body = JSON.stringify(sample);
  const timestamp = String(NOW / 1000 - secondsAgo);
  return request(body, {
    "formspark-submission-id": id,
    "formspark-timestamp": timestamp,
    "formspark-signature": sign(body, timestamp),
  });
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

test("concurrent, separately signed deliveries share one lookup and create per id", async () => {
  const lookups: string[] = [];
  const { handler, created } = setup({
    isDuplicate: async (id) => {
      lookups.push(id);
      await new Promise((resolve) => setImmediate(resolve));
      return false;
    },
  });
  const responses = await Promise.all([
    handler(delivery(0)), handler(delivery(1)), handler(delivery(2, "other")),
  ]);
  assert.deepEqual(responses.map((res) => res.status), [200, 200, 200]);
  assert.deepEqual(lookups.sort(), ["other", "sub_123"]);
  assert.deepEqual(created.map((lead) => lead.externalRef).sort(), ["other", "sub_123"]);
});

test("a deadline leaves the lock in place until Odoo settles, then a retry checks again", async () => {
  let finish!: (value: "created") => void;
  const pending = new Promise<"created">((resolve) => { finish = resolve; });
  let creates = 0;
  let committed = false;
  const { handler } = setup({
    deadlineMs: 15,
    isDuplicate: async () => committed,
    createLead: () => { creates++; return pending; },
  });
  assert.equal((await handler(delivery(2))).status, 504);
  assert.equal((await handler(delivery(1))).status, 504);
  assert.equal(creates, 1);
  committed = true;
  finish("created");
  await new Promise((resolve) => setImmediate(resolve));
  const retry = await handler(delivery(0));
  assert.equal((await retry.json()).outcome, "duplicate");
});

test("after restart a valid replay hits Odoo at five minutes and is refused beyond it", async () => {
  const first = setup();
  await first.handler(delivery(0));
  const lookups: string[] = [];
  const restarted = setup({
    now: () => NOW + 300_000,
    isDuplicate: async (id) => {
      lookups.push(id);
      return first.created.some((lead) => lead.externalRef === id);
    },
  });
  const replay = await restarted.handler(delivery(0));
  assert.equal((await replay.json()).outcome, "duplicate");
  assert.equal((await restarted.handler(delivery(1))).status, 401);
  assert.deepEqual(lookups, ["sub_123"]);
  assert.equal(restarted.created.length, 0);
});

test("malformed Odoo search results return 503 without creating a lead", async (t) => {
  process.env.ODOO_URL = "https://odoo-lookup.example.com";
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  let response = "";
  t.mock.method(globalThis, "fetch", async () => new Response(response));
  const { handler, created } = setup({ isDuplicate: findLeadByExternalRef });
  const invalid = [
    "", "not JSON", "null", "{}", '{"result":{}}', '{"error":{},"result":[]}',
    "[null]", '[{"id":1}]', '[{"id":1,"description":false}]', '[{"description":"text"}]',
  ];
  for (const [index, body] of invalid.entries()) {
    response = body;
    assert.equal((await handler(delivery(index))).status, 503, body);
  }
  assert.equal(created.length, 0);
  response = '{"result":[]}';
  assert.equal((await handler(delivery(60))).status, 200);
  assert.equal(created.length, 1);
});

test("permanent Odoo rejections are acknowledged and never log submitted data", async (t) => {
  process.env.ODOO_URL = "https://odoo-validation.example.com";
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  let status = 400;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/fields_get")) return Response.json({ source_id: {} });
    if (url.endsWith("/search_read")) return Response.json([{ id: 1 }]);
    return Response.json({
      name: status === 400 ? "odoo.exceptions.ValidationError" : sample.Nom,
      message: sample.Email,
    }, { status });
  });
  const logs: string[] = [];
  const { handler } = setup({
    log: (message) => logs.push(message),
    createLead: async (input) => {
      await createOdooWebsiteLead(input);
      return "created";
    },
  });
  for (const [code, expected] of [[400, 200], [422, 200], [408, 502], [500, 502], [503, 502]]) {
    status = code;
    const res = await handler(delivery(code - 300));
    assert.equal(res.status, expected);
  }
  assert.equal(logs.length, 5);
  assert.doesNotMatch(logs.join(" "), /relais|test\.invalid/i);
});

test("a named validation failure is permanent, a network error is retryable", async () => {
  const logs: string[] = [];
  let error = new Error(`odoo.exceptions.ValidationError: ${sample.Email}`);
  const { handler } = setup({
    log: (message) => logs.push(message),
    createLead: async () => { throw error; },
  });
  assert.equal((await handler(delivery(1))).status, 200);
  error = new TypeError(`fetch failed: ${sample.Email}`);
  assert.equal((await handler(delivery(0))).status, 502);
  assert.doesNotMatch(logs.join(" "), /relais|test\.invalid/i);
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
