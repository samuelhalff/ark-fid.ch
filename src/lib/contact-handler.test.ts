import assert from "node:assert/strict";
import test from "node:test";

import { formatLeadDescription, type WebsiteLeadInput } from "./odoo/leads.ts";
import { CONTACT_SERVICE_IDS, contactHref } from "./contact-service.ts";
import { createContactHandler } from "./contact-handler.ts";
import { createFormGuard, type TurnstileResult } from "./form-guard.ts";
import { createContactFormSchema } from "./contact-form-schema.ts";
import { CONTACT_LIMITS } from "./lead-contract.ts";

const quiet = () => {};
const valid = { firstName: "Jeanne Martin", email: "jeanne@bluewin.ch", message: "Bonjour, je cherche une fiduciaire.", consent: true, turnstileToken: "good", contactRef: "" };

function setup(options: { turnstile?: (token: string) => TurnstileResult; leadId?: number | null } = {}) {
  const calls = { odoo: [] as unknown[], formspark: [] as unknown[] };
  const turnstile = options.turnstile || ((token: string) => (token === "good" ? "ok" : "failed"));
  const handler = createContactHandler({
    guard: createFormGuard({ name: "contact", turnstile: async (token) => turnstile(token), log: quiet }),
    createLead: async (input) => { calls.odoo.push(input); return options.leadId === undefined ? 4242 : options.leadId; },
    sendFormspark: async (payload) => { calls.formspark.push(payload); },
  });
  const post = (body: unknown, ip = "203.0.113.7", cookie = "") =>
    handler(new Request("https://ark-fid.ch/api/contact/", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": ip, cookie },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }));
  return { calls, post };
}

const nothingCreated = (calls: { odoo: unknown[]; formspark: unknown[] }) => {
  assert.equal(calls.odoo.length, 0, "no Odoo lead");
  assert.equal(calls.formspark.length, 0, "no Formspark mail");
};

test("a real submission creates the lead and the notification, without the anti-abuse fields", async () => {
  const { calls, post } = setup();
  const res = await post({ ...valid, gaClientId: "123.456" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, leadCreated: true });
  assert.equal(calls.odoo.length, 1);
  assert.equal(calls.formspark.length, 1);
  const lead = calls.odoo[0] as Record<string, unknown>;
  assert.equal(lead.email, "jeanne@bluewin.ch");
  assert.equal(lead.sourceDetail, "contact_form");
  const mail = calls.formspark[0] as Record<string, unknown>;
  assert.equal(mail.firstName, "Jeanne Martin");
  for (const key of ["turnstileToken", "contactRef", "gaClientId", "attribution"]) assert.equal(key in mail, false, key);
  assert.equal("turnstileToken" in lead || "contactRef" in lead, false);
});

test("no Turnstile token: refused, nothing created", async () => {
  const { calls, post } = setup();
  const { turnstileToken: _omit, ...withoutToken } = valid;
  const res = await post(withoutToken);
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "turnstile_required" });
  nothingCreated(calls);
});

test("rejected Turnstile token: refused, nothing created", async () => {
  const { calls, post } = setup();
  const res = await post({ ...valid, turnstileToken: "forged" });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "turnstile_failed" });
  nothingCreated(calls);
});

test("honeypot filled by a robot (no confirmed token): answers like a success, nothing created", async () => {
  const { calls, post } = setup();
  for (const turnstileToken of [undefined, "forged"]) {
    const res = await post({ ...valid, turnstileToken, contactRef: "ZQ5888MARKERZX" });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  }
  nothingCreated(calls);
});

test("honeypot filled for a visitor Cloudflare confirmed: the lead is kept", async () => {
  const { calls, post } = setup();
  const res = await post({ ...valid, contactRef: "autofill" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, leadCreated: true });
  assert.equal(calls.odoo.length, 1);
});

test("reserved e-mail domain: refused like any invalid request, nothing created", async () => {
  const { calls, post } = setup();
  for (const email of ["x@evil.invalid", "a@b.test", "a@example.com"]) {
    const res = await post({ ...valid, email }, `203.0.113.${email.length}`);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "invalid_request" });
  }
  nothingCreated(calls);
});

test("malformed or oversized body: refused, nothing created", async () => {
  const { calls, post } = setup();
  assert.equal((await post("not json")).status, 400);
  assert.equal((await post({ ...valid, consent: false })).status, 400);
  assert.equal((await post({ ...valid, message: "x".repeat(30_000) })).status, 400);
  assert.equal((await post({ ...valid, companyName: "é".repeat(150), pageUrl: "/", referrer: "é".repeat(9_900) })).status, 400);
  nothingCreated(calls);
});

test("sixth request from one address in ten minutes: 429 with Retry-After, nothing more created", async () => {
  const { calls, post } = setup();
  for (let i = 0; i < 5; i += 1) assert.equal((await post(valid)).status, 200);
  const res = await post(valid);
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: "rate_limited" });
  assert.ok(Number(res.headers.get("Retry-After")) > 0);
  assert.equal(calls.odoo.length, 5);
  // Junk from that address does not close the form for another visitor.
  assert.equal((await post(valid, "198.51.100.20")).status, 200);
});

test("Turnstile unreachable: the submission is accepted (a lost lead costs more than a junk one)", async () => {
  const error = console.error;
  console.error = quiet;
  try {
    const { calls, post } = setup({ turnstile: () => "unavailable" });
    assert.equal((await post(valid)).status, 200);
    assert.equal(calls.odoo.length, 1);
    assert.equal(calls.formspark.length, 1);
  } finally {
    console.error = error;
  }
});

test("internal address: no Formspark mail, and a skipped Odoo lead is still a success", async () => {
  const { calls, post } = setup({ leadId: null });
  const res = await post({ ...valid, email: "test@ark-fid.ch" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true }, "no leadCreated: an internal test is never a conversion");
  assert.equal(calls.formspark.length, 0);
});

test("Odoo down for a real visitor: 502 so the form shows its error, no Formspark mail", async () => {
  const { calls, post } = setup({ leadId: null });
  const res = await post(valid);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "crm_unavailable" }, "no leadCreated: no conversion counted");
  assert.equal(calls.formspark.length, 0);
});

test("a retry of the same submission (lost answer, double click) creates one lead and gets the same answer", async () => {
  const { calls, post } = setup();
  const submissionId = "a".repeat(32);
  const [first, second] = await Promise.all([post({ ...valid, submissionId }), post({ ...valid, submissionId })]);
  const third = await post({ ...valid, submissionId });
  for (const res of [first, second, third]) {
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, leadCreated: true });
  }
  assert.equal(calls.odoo.length, 1, "one Odoo lead");
  assert.equal(calls.formspark.length, 1, "one Formspark mail");
  assert.equal("submissionId" in (calls.formspark[0] as Record<string, unknown>), false);
  // Another submission is another lead.
  await post({ ...valid, submissionId: "b".repeat(32) });
  assert.equal(calls.odoo.length, 2);
});

test("a failed submission is not kept: the retry with the same id creates the lead", async () => {
  let down = true;
  const calls = { odoo: 0 };
  const handler = createContactHandler({
    guard: createFormGuard({ name: "contact", turnstile: async () => "ok", log: quiet }),
    createLead: async () => { calls.odoo++; return down ? null : 99; },
    sendFormspark: async () => {},
  });
  const post = () => handler(new Request("https://ark-fid.ch/api/contact/", {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify({ ...valid, submissionId: "c".repeat(32) }),
  }));
  assert.equal((await post()).status, 502);
  down = false;
  const res = await post();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, leadCreated: true });
  assert.equal(calls.odoo, 2);
});

test("a malformed submission id is ignored, never a refusal", async () => {
  const { calls, post } = setup();
  const res = await post({ ...valid, submissionId: "<script>" });
  assert.equal(res.status, 200);
  assert.equal(calls.odoo.length, 1);
});

test("browser and server agree: whitespace-only and over-long values are refused by both", async () => {
  const schema = createContactFormSchema({ required: "r", invalidEmail: "e", maxLength: "m", consent: "c" });
  const form = { firstName: "Jeanne", email: "jeanne@bluewin.ch", message: "Bonjour", consent: true, companyName: "", phone: "", subject: "" };
  const cases: Array<[string, Record<string, unknown>]> = [
    ["valid", {}],
    ["whitespace-only name", { firstName: "   " }],
    ["whitespace-only message", { message: " \n\t " }],
    ["name at the limit", { firstName: "a".repeat(CONTACT_LIMITS.firstName) }],
    ["name over the limit", { firstName: "a".repeat(CONTACT_LIMITS.firstName + 1) }],
    ["message at the limit, padded", { message: `  ${"a".repeat(CONTACT_LIMITS.message)}  ` }],
    ["message over the limit", { message: "a".repeat(CONTACT_LIMITS.message + 1) }],
    ["company over the limit", { companyName: "a".repeat(CONTACT_LIMITS.companyName + 1) }],
    ["phone over the limit", { phone: "1".repeat(CONTACT_LIMITS.phone + 1) }],
    ["subject over the limit", { subject: "a".repeat(CONTACT_LIMITS.subject + 1) }],
  ];
  for (const [label, change] of cases) {
    const values = { ...form, ...change };
    const browserOk = schema.safeParse({ leadIntent: "general", ...values }).success;
    const { post } = setup();
    const res = await post({ ...values, turnstileToken: "good", contactRef: "" }, `198.51.100.${cases.findIndex(([l]) => l === label) + 1}`);
    assert.equal(browserOk, res.status === 200, `${label}: browser ${browserOk}, server ${res.status}`);
  }
});

test("callbacks require a trimmed phone in the browser and handler, written offers do not", async () => {
  const schema = createContactFormSchema({ required: "required", invalidEmail: "e", maxLength: "m", consent: "c" });
  const { calls, post } = setup();
  for (const phone of [undefined, "", " \t "]) {
    const body = { ...valid, leadIntent: "callback", phone };
    const parsed = schema.safeParse(body);
    assert.ok(!parsed.success);
    assert.deepEqual(parsed.error.flatten().fieldErrors.phone, ["required"]);
    assert.equal((await post(body)).status, 400);
  }
  assert.equal((await post({ ...valid, leadIntent: "unknown" })).status, 400);
  nothingCreated(calls);
  const offer = { ...valid, leadIntent: "offer" };
  assert.ok(schema.safeParse(offer).success);
  assert.equal((await post(offer)).status, 200);
});

test("a general enquiry keeps its service subject without a quote or callback request", async () => {
  const { calls, post } = setup();
  assert.equal((await post({ ...valid, subject: "payroll" })).status, 200);
  for (const item of [calls.odoo[0], calls.formspark[0]]) {
    const received = item as Record<string, unknown>;
    assert.equal(received.subject, "payroll");
    assert.equal(received.message, valid.message);
  }
});

test("the request reaches both recipients, preserving subject and distinguishing retries", async () => {
  const { calls, post } = setup();
  const body = { ...valid, subject: "payroll", phone: " +41 22 000 00 00 ", submissionId: "a".repeat(32) };
  for (const leadIntent of ["offer", "callback", "callback"]) {
    assert.equal((await post({ ...body, leadIntent })).status, 200);
  }
  for (const deliveries of [calls.odoo, calls.formspark]) {
    assert.equal(deliveries.length, 2);
    for (const [index, item] of deliveries.entries()) {
      const received = item as Record<string, unknown>;
      assert.equal(received.subject, body.subject);
      assert.equal(received.phone, body.phone.trim());
      assert.equal(received.message, `Request: ${index ? "callback" : "written offer"}\n\n${body.message}`);
    }
  }
});

test("service links carry only supported topics, preserved after refusal and subject edits", async () => {
  for (const id of CONTACT_SERVICE_IDS) {
    const { calls, post } = setup();
    const sourceService = new URL(contactHref("/fr", id), "https://ark-fid.ch").searchParams.get("service");
    const res = await post({
      ...valid, sourceService, subject: "taxes", foundVia: "ai_assistant", foundViaDetail: "example",
      attribution: { referrerDomain: "example.org", utm: { source: "example" } },
    }, undefined, "ark_consent=declined");
    assert.equal(res.status, 200);
    const lead = calls.odoo[0] as WebsiteLeadInput;
    assert.equal(lead.sourceService, id);
    assert.equal(lead.subject, "taxes");
    assert.ok(formatLeadDescription(lead).includes("Original service: " + id));
    assert.doesNotMatch(JSON.stringify(calls), /foundVia|example|referrer|utm|attribution/i);
  }
});

test("a forged service cannot reach either recipient", async () => {
  for (const sourceService of ["__proto__", "mna", "payroll?utm=secret", "free text", ["taxes"]]) {
    const { calls, post } = setup();
    assert.equal((await post({ ...valid, sourceService })).status, 400);
    nothingCreated(calls);
  }
});
