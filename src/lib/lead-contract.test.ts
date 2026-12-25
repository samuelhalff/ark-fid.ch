import assert from "node:assert/strict";
import test from "node:test";

import { AGENT_LEAD_MESSAGE_MAX_LENGTH, agentChatRequestSchema, parseAgentChatRequest } from "./agent/request-validation.ts";
import { agentRequestKind, anonymousSafetyIdentifier, handleAnonymousRequest, type AnonymousChatDeps } from "./agent/anonymous-chat.ts";
import { chatHistory, originalQuestion } from "./agent/chat-history.ts";
import { agentSubmissionKey, createAgentLeadConfirmer } from "./agent/lead-confirmation.ts";
import { agentHref, contactHref, toContactIntent } from "./contact-service.ts";
import { findOrCreateOdooWebsiteLead, syncOdooLeadTranscript } from "./odoo/leads.ts";
import { createContactHandler } from "./contact-handler.ts";
import { contactSchema } from "./contact-handler.ts";
import { createContactFormSchema } from "./contact-form-schema.ts";
import { createFormGuard } from "./form-guard.ts";
import {
  CONTACT_LIMITS,
  LEAD_LIMITS,
  agentLeadContactWithinLimits,
  clearSubmissionId,
  contactFields,
  createLeadDedupe,
  fetchLead,
  getSubmissionId,
  isLeadEmail,
  leadFingerprint,
  projectLead,
  readLeadOutcome,
  submissionKey,
} from "./lead-contract.ts";

// No network in these tests: Odoo, Formspark and Turnstile are local stubs.

const browserSchema = createContactFormSchema({ required: "r", invalidEmail: "e", maxLength: "m", consent: "c" });
// The browser form requires an explicit request type; these parity checks use a general enquiry.
const browser = {
  safeParse: (value: Record<string, unknown>) => browserSchema.safeParse({ leadIntent: "general", ...value }),
  parse: (value: Record<string, unknown>) => browserSchema.parse({ leadIntent: "general", ...value }),
};
const contactBase = { firstName: "Jeanne", email: "jeanne@bluewin.ch", message: "Bonjour", consent: true, companyName: "", phone: "", subject: "" };
const agentBase = { email: "jeanne@bluewin.ch", name: "Jeanne", leadOnly: true, leadIntent: "offer", messages: [
  { role: "user" as const, content: "Combien pour une Sàrl ?" },
  { role: "assistant" as const, content: "Cela dépend du volume." },
] };
const emailOfLength = (length: number) => `${"a".repeat(length - "@bluewin.ch".length)}@bluewin.ch`;

test("limits: the browser form, /api/contact and the assistant accept and refuse the same lengths", () => {
  const fields: Array<[keyof typeof CONTACT_LIMITS, string | null, (n: number) => string]> = [
    ["firstName", "name", (n) => "a".repeat(n)],
    ["email", "email", emailOfLength],
    ["companyName", "companyName", (n) => "a".repeat(n)],
    ["phone", "phone", (n) => "1".repeat(n)],
    ["subject", null, (n) => "a".repeat(n)],
    ["message", null, (n) => "a".repeat(n)],
  ];
  for (const [field, agentField, make] of fields) {
    const limit = CONTACT_LIMITS[field];
    for (const [length, expected] of [[limit, true], [limit + 1, false]] as const) {
      const value = make(length);
      const label = `${field} at ${length} (limit ${limit})`;
      assert.equal(browser.safeParse({ ...contactBase, [field]: value }).success, expected, `browser: ${label}`);
      assert.equal(contactSchema.safeParse({ ...contactBase, [field]: value }).success, expected, `server: ${label}`);
      // Padding is trimmed first on both sides.
      assert.equal(browser.safeParse({ ...contactBase, [field]: `  ${value}  ` }).success, expected, `browser padded: ${label}`);
      assert.equal(contactSchema.safeParse({ ...contactBase, [field]: `  ${value}  ` }).success, expected, `server padded: ${label}`);
      if (agentField) {
        assert.equal(agentChatRequestSchema.safeParse({ ...agentBase, [agentField]: value }).success, expected, `assistant: ${label}`);
      }
    }
  }
  // The assistant's dialog checks the same name and e-mail limits before sending.
  assert.equal(agentLeadContactWithinLimits({ name: "a".repeat(LEAD_LIMITS.name), email: emailOfLength(LEAD_LIMITS.email) }), true);
  assert.equal(agentLeadContactWithinLimits({ name: "a".repeat(LEAD_LIMITS.name + 1), email: "x@bluewin.ch" }), false);
  assert.equal(agentLeadContactWithinLimits({ name: "Jeanne", email: emailOfLength(LEAD_LIMITS.email + 1) }), false);
  assert.equal(agentLeadContactWithinLimits({ name: "   ", email: "x@bluewin.ch" }), false);
  // The assistant's first question.
  assert.equal(AGENT_LEAD_MESSAGE_MAX_LENGTH, LEAD_LIMITS.agentMessage);
  assert.equal(agentChatRequestSchema.safeParse({ ...agentBase, leadMessage: "a".repeat(LEAD_LIMITS.agentMessage) }).success, true);
  assert.equal(agentChatRequestSchema.safeParse({ ...agentBase, leadMessage: "a".repeat(LEAD_LIMITS.agentMessage + 1) }).success, false);
});

test("contact and assistant fetches keep the page query out of Referer after refusal", async (t) => {
  const requests: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_path: string, init: RequestInit) => {
    requests.push(init);
    return new Response();
  });

  for (const [form, path] of [["contact", "/api/contact/"], ["agent_lead", "/api/agent/chat/"]] as const) {
    const { crm } = projectLead({
      form,
      consented: false,
      attribution: { landingPage: "/fr/", utm: { source: "refused-campaign" } },
    });
    await fetchLead(path, {
      method: "POST",
      referrerPolicy: "unsafe-url",
      body: JSON.stringify(crm),
    });
  }
  assert.equal(requests.length, 2);
  for (const init of requests) {
    assert.equal(init.referrerPolicy, "origin");
    assert.equal(init.body, "{}");
  }
});

test("consent projection: a refusal leaves nothing in the CRM payload; analytics never gets it", () => {
  const attribution = {
    landingPage: "/fr/services/",
    referrer: "https://www.google.com",
    utm: { source: "google", medium: "cpc", campaign: "brand", term: "", content: "" },
    canal: "payant" as const,
    aiSource: "chatgpt",
    // Fields of an older copy: never projected.
    gclid: "abc.123",
    pages: ["/fr/services/", "/fr/contact/"],
  };
  const input = { attribution, form: "contact" as const, foundVia: "google" };

  const refused = projectLead({ ...input, consented: false });
  assert.deepEqual(refused.crm, {}, "after Refuser: no attribution key at all");

  const granted = projectLead({ ...input, consented: true });
  assert.deepEqual(granted.crm, {
    attribution: {
      canal: "payant",
      referrerDomain: "google.com",
      utm: { source: "google", medium: "cpc", campaign: "brand" },
      landingPage: "/fr/services/",
      aiSource: "chatgpt",
    },
  });
  for (const forbidden of ["abc.123", "/fr/contact/", "gaClientId", "pageUrl", "https://"]) {
    assert.equal(JSON.stringify(granted.crm).includes(forbidden), false, forbidden);
  }
  // The input is not mutated.
  assert.equal(attribution.utm.source, "google");

  assert.deepEqual(refused.analytics, { method: "contact_form", form_id: "contact" });
  assert.deepEqual(granted.analytics, { method: "contact_form", form_id: "contact", found_via: "google" });
  assert.deepEqual(projectLead({ ...input, consented: true, form: "agent_lead", foundVia: undefined }).analytics, {
    method: "instant_quote",
    form_id: "agent_lead",
  });
});

const memoryStore = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
};

test("a contact retry without a source service keeps its r9 fingerprint and submission id", () => {
  const store = memoryStore();
  const previous = leadFingerprint(contactBase);
  const id = getSubmissionId("contact", previous, store);
  const retry = leadFingerprint(contactFields(contactBase, undefined));
  assert.equal(retry, previous);
  assert.equal(getSubmissionId("contact", retry, store), id);
  const sourced = contactFields(contactBase, "payroll");
  assert.equal(sourced.sourceService, "payroll");
  assert.notEqual(leadFingerprint(sourced), previous);
});

test("submission id: the same submission keeps its id across retries; success or a change starts a new one", () => {
  const store = memoryStore();
  const fingerprint = leadFingerprint({ firstName: "Jeanne", email: "Jeanne@Bluewin.ch ", message: "Bonjour" });
  const first = getSubmissionId("contact", fingerprint, store);
  assert.match(first, /^[A-Za-z0-9-]{16,64}$/);
  assert.equal(getSubmissionId("contact", fingerprint, store), first, "retry: same id");
  // Same values, other spacing or e-mail case: still the same submission.
  assert.equal(
    getSubmissionId("contact", leadFingerprint({ message: " Bonjour", email: "jeanne@bluewin.ch", firstName: "Jeanne " }), store),
    first,
  );
  // The assistant's submission is kept apart.
  assert.notEqual(getSubmissionId("agent_lead", fingerprint, store), first);
  // A corrected message is a new submission.
  const changed = leadFingerprint({ firstName: "Jeanne", email: "jeanne@bluewin.ch", message: "Bonjour, autre question" });
  const second = getSubmissionId("contact", changed, store);
  assert.notEqual(second, first);
  // After the confirmed lead the next submission gets a new id, even with the same text.
  clearSubmissionId("contact", store);
  assert.notEqual(getSubmissionId("contact", changed, store), second);
  // Nothing the visitor typed is stored, only the id and a short hash.
  assert.equal([...store.values.values()].some((value) => value.includes("jeanne") || value.includes("Bonjour")), false);
  // Storage that refuses writes: the id is kept in memory, so a retry still reuses it.
  const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} };
  const kept = getSubmissionId("agent_lead", fingerprint, full);
  assert.equal(getSubmissionId("agent_lead", fingerprint, full), kept);
  clearSubmissionId("agent_lead", full);
  assert.notEqual(getSubmissionId("agent_lead", fingerprint, full), kept);
  // Unreadable stored value: replaced, never thrown.
  store.setItem("leadSubmission:contact", "{not json");
  assert.match(getSubmissionId("contact", changed, store), /^[A-Za-z0-9-]{16,64}$/);
});

const quiet = () => {};
const valid = { firstName: "Jeanne Martin", email: "jeanne@bluewin.ch", message: "Bonjour, je cherche une fiduciaire.", consent: true, contactRef: "" };

function setup(leadIds: Array<number | null>, delayMs = 0) {
  const calls = { odoo: 0, formspark: 0, odooInputs: [] as Array<Record<string, unknown>>, mails: [] as Array<Record<string, unknown>> };
  const handler = createContactHandler({
    // Turnstile stub: every token "good" passes (a retry carries a fresh token).
    guard: createFormGuard({ name: "contact", turnstile: async (token) => (token === "good" ? "ok" : "failed"), log: quiet }),
    createLead: async (input) => {
      calls.odoo += 1;
      calls.odooInputs.push(input as unknown as Record<string, unknown>);
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return leadIds.length > 1 ? leadIds.shift() ?? null : leadIds[0];
    },
    sendFormspark: async (payload) => {
      calls.formspark += 1;
      calls.mails.push(payload as unknown as Record<string, unknown>);
    },
  });
  let ip = 0;
  const post = async (body: Record<string, unknown>) => {
    ip += 1;
    const res = await handler(
      new Request("https://ark-fid.ch/api/contact/", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": `203.0.113.${ip}` },
        body: JSON.stringify({ ...valid, turnstileToken: "good", ...body }),
      }),
    );
    return { status: res.status, body: await res.json() };
  };
  return { calls, post };
}

const ID = "6f1c2a9e-3b7d-4c1a-9e2f-0a1b2c3d4e5f";

test("dedupe: a retry with the same id returns the original result and creates nothing more", async () => {
  const { calls, post } = setup([4242]);
  const first = await post({ submissionId: ID });
  const retry = await post({ submissionId: ID });
  assert.deepEqual(first, { status: 200, body: { ok: true, leadCreated: true } });
  assert.deepEqual(retry, first);
  assert.equal(calls.odoo, 1, "one Odoo lead");
  assert.equal(calls.formspark, 1, "one notification");

  // Another submission (new id), or other content under the same id, is a new lead: never a
  // success that silently drops what was typed.
  await post({ submissionId: "11111111-2222-4333-8444-555555555555" });
  await post({ submissionId: ID, email: "paul@bluewin.ch" });
  await post({ submissionId: ID, message: "Autre question" });
  assert.equal(calls.odoo, 4);
});

test("dedupe: a retry while the first request is running waits for it", async () => {
  const { calls, post } = setup([4242], 30);
  const [a, b] = await Promise.all([post({ submissionId: ID }), post({ submissionId: ID })]);
  assert.deepEqual(a, b);
  assert.equal(a.status, 200);
  assert.equal(calls.odoo, 1);
});

test("dedupe: a failure is not kept, so the retry tries again; no id means no replay", async () => {
  const { calls, post } = setup([null, 4242]);
  assert.deepEqual(await post({ submissionId: ID }), { status: 502, body: { error: "crm_unavailable" } });
  assert.deepEqual(await post({ submissionId: ID }), { status: 200, body: { ok: true, leadCreated: true } });
  assert.equal(calls.odoo, 2);

  const plain = setup([4242]);
  await plain.post({});
  await plain.post({ submissionId: "not an id" });
  assert.equal(plain.calls.odoo, 2, "without a valid id every request is its own submission");
});

test("dedupe store: kept results expire, keys are scoped by form and address", async () => {
  let now = 0;
  const dedupe = createLeadDedupe<number>({ ttlMs: 1000, now: () => now });
  let runs = 0;
  const task = async () => ++runs;
  const key = submissionKey("agent_lead", ID, { email: " Jeanne@Bluewin.ch", name: "Jeanne", sessionId: "s1" });
  assert.equal(key, submissionKey("agent_lead", ID, { email: "jeanne@bluewin.ch", name: "Jeanne", sessionId: "s1" }));
  assert.notEqual(key, submissionKey("contact", ID, { email: "jeanne@bluewin.ch", name: "Jeanne", sessionId: "s1" }));
  // Another chat session or another name: the session tokens are never replayed to it.
  assert.notEqual(key, submissionKey("agent_lead", ID, { email: "jeanne@bluewin.ch", name: "Jeanne", sessionId: "s2" }));
  assert.notEqual(key, submissionKey("agent_lead", ID, { email: "jeanne@bluewin.ch", name: "Paul", sessionId: "s1" }));
  assert.equal(submissionKey("contact", "x", { email: "jeanne@bluewin.ch" }), null);
  assert.deepEqual(await dedupe.run(key, task, () => true), { value: 1, replayed: false });
  assert.deepEqual(await dedupe.run(key, task, () => true), { value: 1, replayed: true });
  now = 1001;
  assert.deepEqual(await dedupe.run(key, task, () => true), { value: 2, replayed: false });
});

test("confirmation: only a created lead is a success; errors map to their message", () => {
  assert.deepEqual(readLeadOutcome(200, { ok: true, leadCreated: true }), { status: "confirmed" });
  assert.deepEqual(readLeadOutcome(200, { ok: true }), { status: "accepted" });
  assert.deepEqual(readLeadOutcome(200, null), { status: "failed", reason: "error" });
  assert.deepEqual(readLeadOutcome(502, { error: "crm_unavailable" }), { status: "failed", reason: "error" });
  assert.deepEqual(readLeadOutcome(400, { error: "turnstile_failed" }), { status: "failed", reason: "verification" });
  assert.deepEqual(readLeadOutcome(400, { error: "turnstile_required" }), { status: "failed", reason: "verification" });
  assert.deepEqual(readLeadOutcome(400, { error: "invalid_email_domain" }), { status: "failed", reason: "invalidEmailDomain" });
  assert.deepEqual(readLeadOutcome(429, { error: "rate_limited" }), { status: "failed", reason: "rateLimited" });
  assert.deepEqual(readLeadOutcome(400, { leadCreated: true }), { status: "failed", reason: "error" });
});

test("submission id: without browser storage the in-memory copy keeps the id across retries", () => {
  // No window here: the default store is the module's memory store itself.
  const fingerprint = leadFingerprint({ email: "jeanne@bluewin.ch", name: "Jeanne" });
  const first = getSubmissionId("agent_lead", fingerprint);
  assert.equal(getSubmissionId("agent_lead", fingerprint), first);
  clearSubmissionId("agent_lead");
  assert.notEqual(getSubmissionId("agent_lead", fingerprint), first);
  clearSubmissionId("agent_lead");
});

test("submission id reaches Odoo; a retry carries exactly the first attempt's identity", async () => {
  const { calls, post } = setup([null, 4242]);
  await post({ submissionId: ID });
  await post({ submissionId: ID });
  const identities = calls.odooInputs.map((input) => input.submission);
  assert.match(String(identities[0]), new RegExp(`^${ID} \\| contact \\| [0-9a-f]{8}$`));
  assert.equal(identities[1], identities[0], "the retry looks for exactly the first attempt");
  // A revised message under the same id has another identity: it can never be acknowledged
  // against the first lead (src/lib/odoo/leads.ts matches the identity line exactly).
  await post({ submissionId: ID, message: "Bonjour, question corrigée." });
  assert.notEqual(calls.odooInputs[2].submission, identities[0]);
});

test("Formspark gets the visitor's fields only: no page, referrer, attribution nor ids, whatever the consent", async () => {
  const { calls, post } = setup([4242]);
  await post({
    submissionId: ID,
    pageUrl: "https://ark-fid.ch/fr/contact/",
    referrer: "https://www.google.com",
    gaClientId: "123.456",
    attribution: { landingPage: "/fr/", referrer: "https://www.google.com", utm: { source: "google" }, gclid: "abc", pages: ["/fr/"] },
    companyName: "Martin Sàrl",
    foundVia: "google",
  });
  assert.equal(calls.mails.length, 1);
  const mail = calls.mails[0];
  for (const key of Object.keys(mail)) {
    assert.ok(
      ["firstName", "email", "companyName", "phone", "subject", "message", "consent", "foundVia", "foundViaDetail"].includes(key),
      `unexpected Formspark field ${key}`,
    );
  }
  assert.equal(mail.companyName, "Martin Sàrl");
  assert.ok(mail.foundVia);
  assert.equal(JSON.stringify(mail).includes("google.com"), false);
  // Odoo gets the allowed attribution only: an older page's address, referrer URL, GA id,
  // gclid and page list are dropped by the server.
  const lead = calls.odooInputs[0] as Record<string, unknown>;
  assert.equal(lead.pageUrl, undefined);
  for (const key of ["gaClientId", "gclid", "pagesViewed"]) assert.equal(key in lead, false, key);
  assert.equal(JSON.stringify(lead).includes("abc"), false);
  assert.equal(lead.landingPage, "/fr/");
});

test("e-mail rule: the assistant's dialog and both servers accept and refuse the same addresses", () => {
  const cases = [
    "jeanne@bluewin.ch",
    "jeanne.martin+devis@sub.example-domaine.ch",
    "person..name@demo.ch",
    ".jeanne@bluewin.ch",
    "jeanne.@bluewin.ch",
    "jeanne@bluewin",
    "jeanne@-bluewin.ch",
    "jeanne martin@bluewin.ch",
    "jeanne@bluewin.c",
    "  jeanne@bluewin.ch  ",
  ];
  for (const email of cases) {
    const dialog = isLeadEmail(email) && agentLeadContactWithinLimits({ name: "Jeanne", email });
    assert.equal(agentChatRequestSchema.safeParse({ ...agentBase, email }).success, dialog, `assistant server: ${email}`);
    assert.equal(contactSchema.safeParse({ ...contactBase, email }).success, dialog, `contact server: ${email}`);
    assert.equal(browser.safeParse({ ...contactBase, email }).success, dialog, `contact browser: ${email}`);
  }
  assert.equal(isLeadEmail("person..name@demo.ch"), false);
});

// ---------------------------------------------------------------------------
// Durable idempotency: the real Odoo client (src/lib/odoo/leads.ts) against a mock Odoo
// that keeps its leads, so a restart of the site (fresh handlers, empty replay store)
// is simulated by building the handlers again.
// ---------------------------------------------------------------------------

let mockOdooRuns = 0;
function mockOdoo(t: test.TestContext, options: { lostWrite?: boolean; failedLookup?: boolean } = {}) {
  mockOdooRuns += 1;
  process.env.ODOO_URL = `https://odoo-durable-${mockOdooRuns}.example.com`;
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  process.env.ODOO_LEAD_TAG_NAME = "";
  t.after(() => {
    for (const key of ["ODOO_URL", "ODOO_DB", "ODOO_TOKEN", "ODOO_LEAD_TAG_NAME"]) delete process.env[key];
  });
  const leads: Array<{ id: number; email_from: string; description: string; subject?: string }> = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/crm.lead/fields_get")) return new Response(JSON.stringify({ name: {} }));
    if (url.endsWith("/crm.lead/write")) {
      const lead = leads.find((row) => row.id === body.ids[0])!;
      lead.description = body.vals.description;
      if (options.lostWrite) {
        options.lostWrite = false;
        throw new Error("response lost");
      }
      return new Response("true");
    }
    if (url.endsWith("/crm.lead/create")) {
      const vals = body.vals_list[0];
      const id = 500 + leads.length;
      leads.push({ id, email_from: vals.email_from, description: vals.description });
      return new Response(JSON.stringify([id]));
    }
    if (url.endsWith("/crm.lead/search_read") && Array.isArray(body.domain) && body.domain[1]?.[0] === "description") {
      if (options.failedLookup) return new Response("{}", { status: 503 });
      // Odoo's =ilike (case-insensitive equality) and ilike (case-insensitive substring).
      const [[, , email], [, , line]] = body.domain as string[][];
      const hits = leads.filter(
        (lead) => lead.email_from.toLowerCase() === email.toLowerCase() && lead.description.toLowerCase().includes(line.toLowerCase()),
      );
      return new Response(JSON.stringify(hits));
    }
    if (url.endsWith("/search_read")) return new Response(JSON.stringify([]));
    throw new Error(`unexpected ${url}`);
  });
  return leads;
}

function contactHandler(calls: { formspark: number }) {
  return createContactHandler({
    guard: createFormGuard({ name: "contact", turnstile: async () => "ok", log: quiet }),
    createLead: findOrCreateOdooWebsiteLead,
    sendFormspark: async () => {
      calls.formspark += 1;
    },
  });
}

const contactPost = (handler: ReturnType<typeof createContactHandler>, ip: number, body: Record<string, unknown>) =>
  handler(
    new Request("https://ark-fid.ch/api/contact/", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `198.51.100.${ip}` },
      body: JSON.stringify({ ...valid, turnstileToken: "good", ...body }),
    }),
  ).then(async (res) => ({ status: res.status, body: await res.json() }));

test("durable dedupe (contact): a restart then a retry with the same id gives one lead, one notification", async (t) => {
  const leads = mockOdoo(t);
  const calls = { formspark: 0 };
  const first = await contactPost(contactHandler(calls), 1, { submissionId: ID });
  assert.deepEqual(first, { status: 200, body: { ok: true, leadCreated: true } });

  // Restart: new handler, empty in-memory store. The lookup in Odoo finds the first lead.
  const retry = await contactPost(contactHandler(calls), 2, { submissionId: ID });
  assert.deepEqual(retry, first, "the visitor still gets the confirmation");
  assert.equal(leads.length, 1, "one Odoo lead");
  assert.equal(calls.formspark, 1, "one notification");

  // Another id (a new enquiry with the same text) is a new lead and a new notification.
  await contactPost(contactHandler(calls), 3, { submissionId: "11111111-2222-4333-8444-555555555555" });
  assert.equal(leads.length, 2);
  assert.equal(calls.formspark, 2);
  // Same id, revised content: a new lead too, never acknowledged against the first one.
  await contactPost(contactHandler(calls), 4, { submissionId: ID, message: "Bonjour, question corrigée." });
  assert.equal(leads.length, 3);
});

function agentConfirmer(calls: { notify: number; sessions: number }) {
  let sessions = 0;
  return createAgentLeadConfirmer({
    isInternal: (email) => email.endsWith("@ark-fid.ch"),
    syntheticSession: () => ({ leadId: `synthetic-${++sessions}`, leadToken: "t".repeat(32) }),
    createLead: findOrCreateOdooWebsiteLead,
    syncTranscript: syncOdooLeadTranscript,
    chatSession: async () => {
      calls.sessions += 1;
      return { leadId: `sp-${calls.sessions}`, leadToken: "s".repeat(32) };
    },
    notify: async () => {
      calls.notify += 1;
    },
    signOdooLead: (leadId, odooLeadId) => `${leadId}:${odooLeadId}`,
    log: quiet,
  });
}

const agentPayload = (body: Record<string, unknown>) =>
  agentChatRequestSchema.parse({ ...agentBase, submissionId: ID, sessionId: "session-1", ...body });

test("durable dedupe (assistant): a restart then a retry with the same id gives one lead, one notification", async (t) => {
  const leads = mockOdoo(t);
  const calls = { notify: 0, sessions: 0 };
  const first = await agentConfirmer(calls)(agentPayload({}), "", { persistentSession: true });
  assert.equal(first.status, 200);
  assert.equal(first.body.leadCreated, true);
  assert.equal(first.body.odooLeadId, 500);

  // Restart, then the same confirmation again (lost answer, reload with the stored id).
  const retry = await agentConfirmer(calls)(agentPayload({}), "", { persistentSession: true });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.leadCreated, true);
  assert.equal(retry.body.odooLeadId, 500, "the first lead");
  assert.equal(leads.length, 1, "one Odoo lead");
  assert.equal(calls.notify, 1, "one notification");

  // In the same process the replay store answers without asking Odoo again.
  const confirm = agentConfirmer(calls);
  await confirm(agentPayload({}), "");
  const fetches = (globalThis.fetch as unknown as { mock: { callCount: () => number } }).mock.callCount();
  await confirm(agentPayload({}), "");
  assert.equal((globalThis.fetch as unknown as { mock: { callCount: () => number } }).mock.callCount(), fetches, "fast path");

  // A new conversation (new id and session) is a new CRM identity.
  const next = await agentConfirmer(calls)(
    agentPayload({ submissionId: "11111111-2222-4333-8444-555555555555", sessionId: "session-2" }),
    "",
  );
  assert.equal(next.body.odooLeadId, 501);
  assert.equal(leads.length, 2);
  assert.equal(calls.notify, 2);
});

test("assistant lead: the allowlisted service of the page reaches Odoo; anything else is dropped", async (t) => {
  const leads = mockOdoo(t);
  const calls = { notify: 0, sessions: 0 };
  const payload = agentPayload({ service: "payroll" });
  assert.equal(payload.service, "payroll");
  await agentConfirmer(calls)(payload, "");
  assert.match(leads[0].description, /\n\nSubject: payroll(\n|$)/);
  // Same submission id, other service: other content, so another lead (never a silent success).
  await agentConfirmer(calls)(agentPayload({ service: "taxes" }), "");
  assert.equal(leads.length, 2);

  for (const service of ["../contact", "<b>x</b>", "unknown", 12]) {
    assert.equal(agentPayload({ service }).service, undefined, String(service));
  }
  // Alias of a hero namespace, as the contact form's preselect.
  assert.equal(agentPayload({ service: "mna" }).service, "mergers-acquisitions");
  // Internal address: a session, no prospect record.
  const internal = await agentConfirmer(calls)(agentPayload({ email: "team@ark-fid.ch" }), "");
  assert.equal(internal.status, 200);
  assert.equal(internal.body.leadCreated, undefined);
  assert.equal(leads.length, 2);
});

test("assistant lead: CRM unavailable is a failure, retried on the next attempt", async (t) => {
  mockOdoo(t);
  let attempts = 0;
  const confirm = createAgentLeadConfirmer({
    isInternal: () => false,
    syntheticSession: () => ({ leadId: "synthetic-1", leadToken: "t".repeat(32) }),
    createLead: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("odoo_crm.lead_create_timeout");
      return 42;
    },
    syncTranscript: syncOdooLeadTranscript,
    signOdooLead: () => "sig",
    log: quiet,
  });
  assert.deepEqual(await confirm(agentPayload({}), ""), { status: 502, body: { error: "crm_unavailable" } });
  const second = await confirm(agentPayload({}), "");
  assert.equal(second.status, 200);
  assert.equal(second.body.odooLeadId, 42);
});

test("service links: contact and assistant carry only an allowlisted ?service=", () => {
  assert.equal(agentHref("/fr", "payroll"), "/fr/agent/?service=payroll");
  assert.equal(agentHref("/fr", "mna"), "/fr/agent/?service=mergers-acquisitions");
  assert.equal(agentHref("/en", "nope"), "/en/agent/");
  assert.equal(agentHref("/de"), "/de/agent/");
  assert.equal(contactHref("/fr", "payroll"), "/fr/contact/?service=payroll");
  assert.equal(contactHref("/en", "mna", "offer"), "/en/contact/?service=mergers-acquisitions&intent=offer");
  assert.equal(contactHref("/fr", "bad", "callback"), "/fr/contact/?intent=callback");
  for (const value of ["general", "unknown", "OFFER", "__proto__", ["callback"], null, undefined]) {
    assert.equal(toContactIntent(value), undefined);
  }
});

test("optional family name is combined and checked against the existing API limit", () => {
  const values = browser.parse({ ...contactBase, lastName: "  Martin  " });
  assert.deepEqual(values, { ...contactBase, firstName: "Jeanne Martin" });
  assert.ok(contactSchema.safeParse(values).success);
  assert.deepEqual(browser.parse({ ...contactBase, lastName: " " }), contactBase);
  const missing = browser.safeParse({ ...contactBase, firstName: "" });
  assert.ok(!missing.success);
  assert.deepEqual(missing.error.issues.map(issue => issue.path), [["firstName"]]);
  assert.equal(browser.safeParse({ ...contactBase, lastName: "x".repeat(LEAD_LIMITS.name) }).success, false);
});

test("assistant identity: contact details, first question, service, request kind and chat session", () => {
  const payload = agentPayload({});
  assert.equal(
    agentSubmissionKey(payload),
    submissionKey("agent_lead", ID, { email: payload.email, name: payload.name, companyName: undefined, phone: undefined, leadMessage: "", sessionId: "session-1", intent: "offer" }),
  );
  assert.notEqual(agentSubmissionKey(agentPayload({ leadMessage: "First question" })), agentSubmissionKey(payload));
  // A callback after an offer request (same id) is another request, so another lead.
  assert.notEqual(agentSubmissionKey(agentPayload({ leadIntent: "callback", phone: "+41 22 000 00 00" })), agentSubmissionKey(payload));
  assert.notEqual(agentSubmissionKey(agentPayload({ service: "payroll" })), agentSubmissionKey(payload));
  // Browser side, the same rule for the stored id's fingerprint.
  assert.equal(leadFingerprint({ email: "a@b.ch", name: "A" }), leadFingerprint({ email: "a@b.ch", name: "A", ...({} as { service?: string }) }));
});

// ---------------------------------------------------------------------------
// Assistant: a first answer before any contact details; a lead only on an explicit request.
// ---------------------------------------------------------------------------

const SECRET = "s".repeat(48);
const conversation = [
  { role: "user", content: "Combien coûte une comptabilité pour une Sàrl ?" },
  { role: "assistant", content: "Une estimation indicative…" },
];

function anonymousDeps(overrides: Partial<AnonymousChatDeps> = {}) {
  const calls = { turnstile: [] as string[], replies: [] as Array<{ messages: unknown[]; safety: string }> };
  const deps: AnonymousChatDeps = {
    secret: SECRET,
    turnstileConfigured: true,
    production: true,
    verifyTurnstile: async (token) => {
      calls.turnstile.push(token);
      return token === "good";
    },
    reply: async (messages, safety) => {
      calls.replies.push({ messages, safety });
      return "Réponse indicative";
    },
    ...overrides,
  };
  return { calls, deps };
}

test("assistant, anonymous: a first answer without name, e-mail or lead; nothing reaches Odoo", async (t) => {
  // Any outside call other than the stubbed model and Turnstile fails the test (Odoo, Formspark, SharePoint).
  t.mock.method(globalThis, "fetch", async (url: string) => {
    throw new Error(`no network expected: ${url}`);
  });
  const { calls, deps } = anonymousDeps();

  // 1. The first message: one anti-robot check, then a signed anonymous session.
  const startPayload = parseAgentChatRequest({ anonymousStart: true, turnstileToken: "good" });
  assert.ok(startPayload.success);
  assert.equal(agentRequestKind(startPayload.data), "anonymous_start");
  const start = await handleAnonymousRequest(startPayload.data, deps);
  assert.equal(start.status, 200);
  const leadId = String(start.body.leadId);
  const leadToken = String(start.body.leadToken);
  assert.match(leadId, /^anon-/);
  assert.equal("leadCreated" in start.body, false);
  assert.equal("odooLeadId" in start.body, false);
  assert.deepEqual(calls.turnstile, ["good"]);

  // 2. The question, with that session only: no e-mail needed, an answer, no lead.
  const chat = parseAgentChatRequest({ leadId, leadToken, sessionId: "session-1", messages: [conversation[0]] });
  assert.ok(chat.success, "no e-mail, no name: still a valid request");
  assert.equal(agentRequestKind(chat.data), "anonymous_chat");
  const answer = await handleAnonymousRequest(chat.data, deps);
  assert.deepEqual(answer, { status: 200, body: { reply: "Réponse indicative" } });
  assert.equal(calls.replies.length, 1);
  assert.equal(calls.replies[0].safety, anonymousSafetyIdentifier(leadId));
  assert.equal(calls.replies[0].safety.includes("anon-"), false, "a hash, not the id");

  // A forged, expired or synthetic-looking token is refused, without calling the model.
  for (const forged of [
    { leadId, leadToken: "0".repeat(64) },
    { leadId: leadId.replace(/-[0-9a-z]+$/, "-1"), leadToken },
  ]) {
    const parsed = parseAgentChatRequest({ ...forged, messages: [conversation[0]] });
    assert.ok(parsed.success);
    assert.deepEqual(await handleAnonymousRequest(parsed.data, deps), { status: 401, body: { error: "lead_invalid" } });
  }
  const later = await handleAnonymousRequest(chat.data, { ...deps, now: () => Date.now() + 25 * 60 * 60 * 1000 });
  assert.deepEqual(later, { status: 401, body: { error: "lead_invalid" } }, "expired after 24 hours");
  assert.equal(calls.replies.length, 1);

  // No Turnstile token, or a bad one: no session.
  const noToken = parseAgentChatRequest({ anonymousStart: true });
  assert.ok(noToken.success);
  assert.deepEqual(await handleAnonymousRequest(noToken.data, deps), { status: 400, body: { error: "turnstile_required" } });
  const bad = parseAgentChatRequest({ anonymousStart: true, turnstileToken: "bad" });
  assert.ok(bad.success);
  assert.deepEqual(await handleAnonymousRequest(bad.data, deps), { status: 400, body: { error: "turnstile_failed" } });
  // Production without a Turnstile secret: fail closed.
  assert.deepEqual(await handleAnonymousRequest(bad.data, { ...deps, turnstileConfigured: false }), {
    status: 500,
    body: { error: "missing_configuration" },
  });
  // Per-session limit on top of the per-address one.
  const limited = await handleAnonymousRequest(chat.data, { ...deps, rateLimit: () => ({ allowed: false, retryAfterMs: 9000 }) });
  assert.equal(limited.status, 429);
});

test("assistant, explicit request: no lead without « offre écrite » or « rappel », and the conversation goes with it", async (t) => {
  // Without the request kind, or a callback without a phone number: refused before anything is created.
  for (const body of [
    { email: "jeanne@bluewin.ch", name: "Jeanne", leadOnly: true, messages: conversation },
    { email: "jeanne@bluewin.ch", name: "Jeanne", leadOnly: true, leadIntent: "callback", messages: conversation },
    { name: "Jeanne", leadOnly: true, leadIntent: "offer", messages: conversation },
    { email: "jeanne@bluewin.ch", leadOnly: true, leadIntent: "quote-now" },
  ]) {
    assert.equal(parseAgentChatRequest(body).success, false, JSON.stringify(body));
  }
  // A chat message never creates a lead: it needs a session, anonymous or of a confirmed request.
  assert.deepEqual(parseAgentChatRequest({ email: "jeanne@bluewin.ch", messages: [conversation[0]] }), {
    success: false,
    error: "lead_required",
    status: 401,
  });

  const leads = mockOdoo(t);
  const calls = { notify: 0, sessions: 0 };
  const offer = agentPayload({ messages: conversation, attribution: { canal: "google", referrerDomain: "google.ch", landingPage: "/fr/", gclid: "G-1", pages: ["/fr/", "/fr/contact/"] } });
  const result = await agentConfirmer(calls)(offer, conversation[0].content);
  assert.equal(result.status, 200);
  assert.equal(result.body.leadCreated, true);
  assert.equal(leads.length, 1);
  const description = leads[0].description;
  assert.match(description, /Request: written offer/);
  assert.match(description, /Conversation:/);
  assert.match(description, /user: Combien coûte une comptabilité pour une Sàrl/);
  assert.match(description, /assistant: Une estimation indicative/);
  assert.match(description, /Channel: google/);
  assert.equal(description.includes("G-1"), false, "never the gclid");
  assert.equal(description.includes("/fr/contact/"), false, "never the page list");
  assert.equal(calls.notify, 1);

  const callback = agentPayload({ leadIntent: "callback", phone: "+41 22 000 00 00", submissionId: "11111111-2222-4333-8444-555555555555", messages: conversation });
  await agentConfirmer(calls)(callback, conversation[0].content);
  assert.equal(leads.length, 2);
  assert.match(leads[1].description, /Request: callback/);
  assert.match(leads[1].description, /Phone: \+41 22 000 00 00/);
});

test("assistant dedupe still holds with the conversation: a retry after a restart, one more message, is the same lead", async (t) => {
  const leads = mockOdoo(t);
  const calls = { notify: 0, sessions: 0 };
  const first = await agentConfirmer(calls)(agentPayload({ messages: conversation }), conversation[0].content);
  // Restart, the retry carries one more message: same submission (id, contact, first question, session).
  const retry = await agentConfirmer(calls)(
    agentPayload({ messages: [...conversation, { role: "user", content: "Et la TVA ?" }] }),
    conversation[0].content,
  );
  assert.equal(retry.body.odooLeadId, first.body.odooLeadId);
  assert.match(leads[0].description, /user: Et la TVA/);
  assert.equal(leads.length, 1);
  assert.equal(calls.notify, 1);
});

test("a rolling window and reload preserve the first question and append only new turns", async (t) => {
  const leads = mockOdoo(t);
  const calls = { notify: 0, sessions: 0 };
  const confirm = agentConfirmer(calls);
  const messages = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 ? "assistant" as const : "user" as const,
    content: i ? `turn-${i}!` : "Q".repeat(500),
  }));
  const firstQuestion = originalQuestion({ messages });
  const first = agentPayload({ messages, leadMessage: firstQuestion, transcriptOffset: 0 });
  const initial = await confirm(first, firstQuestion);
  const rolled = chatHistory([...messages, ...messages.slice(2, 4)]);
  const restored = originalQuestion(JSON.parse(JSON.stringify({ firstQuestion, messages: rolled })));
  assert.equal(restored, firstQuestion);
  assert.notEqual(rolled[0].content, restored);
  const retry = agentPayload({ messages: rolled, leadMessage: restored, transcriptOffset: 2 });
  assert.equal(agentSubmissionKey(first), agentSubmissionKey(retry));
  const resend = () => confirm(retry, rolled[0].content);
  for (const result of await Promise.all([resend(), resend(), resend()])) {
    assert.equal(result.body.odooLeadId, initial.body.odooLeadId);
  }
  await agentConfirmer(calls)(retry, restored);
  await confirm(first, firstQuestion);
  assert.equal(leads.length, 1);
  assert.equal(calls.notify, 1);
  assert.ok(leads[0].description.includes(firstQuestion));
  assert.equal(leads[0].description.match(/turn-2!/g)?.length, 2, "a genuinely repeated question is kept");
  assert.equal(leads[0].description.match(/turn-4!/g)?.length, 1, "overlap is not repeated");
  assert.equal(leads[0].description.match(/14\. assistant: turn-3!/g)?.length, 1);
});

test("assistant retry recovers a lost Odoo write response without repeating the append", async (t) => {
  const options = { lostWrite: true, failedLookup: false };
  const leads = mockOdoo(t, options);
  const calls = { notify: 0, sessions: 0 };
  const confirm = agentConfirmer(calls);
  await confirm(agentPayload({ messages: conversation }), conversation[0].content);
  const retry = agentPayload({ messages: [...conversation, { role: "user", content: "A < B & C" }] });
  assert.equal((await confirm(retry, "changed visible question")).status, 502);
  assert.equal((await confirm(retry, "changed visible question")).status, 200);
  assert.equal((await agentConfirmer(calls)(retry, "changed visible question")).status, 200);
  options.failedLookup = true;
  assert.equal((await agentConfirmer(calls)(retry, "changed visible question")).status, 502);
  assert.equal(leads.length, 1);
  assert.equal(calls.notify, 1);
  assert.equal(leads[0].description.match(/A &lt; B &amp; C/g)?.length, 1);
  assert.equal(leads[0].description.match(/assistant: Une estimation/g)?.length, 1);
});

test("assistant lead after Refuser: no attribution field reaches Odoo; accepted: only the allowed ones", async (t) => {
  const leads = mockOdoo(t);
  const calls = { notify: 0, sessions: 0 };
  // Refused: the browser sends no attribution (projectLead), so the lead has none.
  const refused = projectLead({
    consented: false,
    attribution: { landingPage: "/fr/", referrer: "https://www.google.com", utm: { source: "google", medium: "cpc", campaign: "c", term: "", content: "" }, canal: "payant", aiSource: "chatgpt" },
    form: "agent_lead",
  });
  await agentConfirmer(calls)(agentPayload({ messages: conversation, ...refused.crm, foundVia: "other", foundViaDetail: "private" }), conversation[0].content);
  for (const line of ["Found via:", "private", "Channel:", "Referrer:", "UTM:", "Landing page:", "AI source:", "GCLID", "Pages viewed", "GA Client ID", "Page:"]) {
    assert.equal(leads[0].description.includes(line), false, line);
  }
  // Accepted: channel, referring domain, campaign, landing path and AI label, nothing else.
  const accepted = projectLead({
    consented: true,
    attribution: { landingPage: "/fr/", referrer: "https://www.google.com", utm: { source: "google", medium: "cpc", campaign: "c", term: "", content: "" }, canal: "payant", aiSource: "chatgpt" },
    form: "agent_lead",
  });
  await agentConfirmer(calls)(
    agentPayload({ submissionId: "11111111-2222-4333-8444-555555555555", messages: conversation, ...accepted.crm }),
    conversation[0].content,
  );
  const d = leads[1].description;
  for (const line of ["Channel: payant", "Referrer: google.com", "UTM: source=google medium=cpc campaign=c", "Landing page: /fr/", "AI source: chatgpt"]) {
    assert.ok(d.includes(line), line);
  }
  for (const line of ["GCLID", "Pages viewed", "GA Client ID", "Page:"]) assert.equal(d.includes(line), false, line);
});

test("contact form after Refuser: no attribution field reaches Odoo; accepted: only the allowed ones", async () => {
  const inputs: Array<Record<string, unknown>> = [];
  const handler = createContactHandler({
    guard: createFormGuard({ name: "contact-consent", turnstile: async () => "ok", log: quiet }),
    createLead: async (input) => {
      inputs.push(input as Record<string, unknown>);
      return 7;
    },
    sendFormspark: async () => {},
  });
  const send = (ip: number, crm: Record<string, unknown>) =>
    handler(
      new Request("https://ark-fid.ch/api/contact/", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": `203.0.113.${ip}` },
        body: JSON.stringify({ ...valid, turnstileToken: "good", ...crm }),
      }),
    );
  const full = { landingPage: "/fr/", referrer: "https://www.google.com", utm: { source: "google", medium: "cpc", campaign: "c", term: "", content: "" }, canal: "payant" as const, aiSource: "chatgpt" };
  await send(1, projectLead({ consented: false, attribution: full, form: "contact" }).crm);
  const refusedLead = inputs[0];
  for (const key of ["channel", "referrer", "utm", "landingPage", "aiSource", "pageUrl", "gaClientId", "gclid", "pagesViewed"]) {
    assert.equal(refusedLead[key], undefined, key);
  }
  await send(2, projectLead({ consented: true, attribution: full, form: "contact" }).crm);
  const acceptedLead = inputs[1];
  assert.equal(acceptedLead.channel, "payant");
  assert.equal(acceptedLead.referrer, "google.com");
  assert.deepEqual(acceptedLead.utm, { source: "google", medium: "cpc", campaign: "c" });
  assert.equal(acceptedLead.landingPage, "/fr/");
  assert.equal(acceptedLead.aiSource, "chatgpt");
  for (const key of ["pageUrl", "gaClientId", "gclid", "pagesViewed"]) assert.equal(key in acceptedLead, false, key);
});

test("contact form: a refusal in the cookies drops the attribution a stale page still sends", async () => {
  const inputs: Array<Record<string, unknown>> = [];
  const handler = createContactHandler({
    guard: createFormGuard({ name: "contact-cookie-refusal", turnstile: async () => "ok", log: quiet }),
    createLead: async (input) => {
      inputs.push(input as Record<string, unknown>);
      return 8;
    },
    sendFormspark: async (mail) => { inputs.push(mail); },
  });
  const attribution = { landingPage: "/fr/", canal: "direct", utm: { source: "x" } };
  for (const [ip, cookie] of [[1, "ark_consent=declined"], [2, "cookieConsent=minimal; other=1"]] as const) {
    await handler(
      new Request("https://ark-fid.ch/api/contact/", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": `203.0.113.${ip}`, cookie },
        body: JSON.stringify({ ...valid, turnstileToken: "good", attribution, foundVia: "other", foundViaDetail: "private" }),
      }),
    );
  }
  assert.equal(inputs.length, 4);
  for (const lead of inputs) {
    assert.ok(!("foundVia" in lead) && !("foundViaDetail" in lead));
    for (const key of ["channel", "referrer", "utm", "landingPage", "aiSource"]) assert.equal(lead[key], undefined, key);
  }
});
