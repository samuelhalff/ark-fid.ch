import assert from "node:assert/strict";
import test from "node:test";

import { buildOdooLeadValues, formatLeadDescription, isAmbiguousOdooFailure } from "./leads.ts";

test("buildOdooLeadValues uses the sender name as the lead title when present", () => {
  const values = buildOdooLeadValues(
    {
      name: "Jane Sender",
      email: "jane@example.com",
      companyName: "Sender SA",
      sourceDetail: "contact_form",
    },
    new Set(["name"]),
  );

  assert.equal(values.name, "Jane Sender");
});

test("buildOdooLeadValues falls back to company name before email", () => {
  const values = buildOdooLeadValues(
    {
      email: "finance@example.com",
      companyName: "Sender SA",
      sourceDetail: "contact_form",
    },
    new Set(["name"]),
  );

  assert.equal(values.name, "Sender SA");
});

test("formatLeadDescription adds the self-declared channel before the message", () => {
  const description = formatLeadDescription({
    email: "jane@example.com",
    sourceDetail: "contact_form",
    foundVia: "ai_assistant",
    foundViaDetail: "fiduciaire Genève PME",
    message: "Bonjour",
  });
  assert.match(description, /Found via: ai_assistant \(fiduciaire Genève PME\)\n\nMessage:/);
});

test("formatLeadDescription strips markup from the channel detail", () => {
  const description = formatLeadDescription({
    email: "jane@example.com",
    sourceDetail: "contact_form",
    foundVia: "other",
    foundViaDetail: '<a href="https://x.test">salon</a>',
  });
  assert.doesNotMatch(description, /[<>]/);
  assert.match(description, /Found via: other \(a href="https:\/\/x.test"salon\/a\)/);
});

test("formatLeadDescription omits the channel line when not given", () => {
  const description = formatLeadDescription({
    email: "jane@example.com",
    sourceDetail: "contact_form",
    message: "Bonjour",
  });
  assert.doesNotMatch(description, /Found via/);
});

test("postOdooLeadNote retries once and reports failures", async (t) => {
  process.env.ODOO_URL = "https://odoo.test";
  process.env.ODOO_DB = "testdb";
  process.env.ODOO_TOKEN = "token";
  t.after(() => {
    delete process.env.ODOO_URL;
    delete process.env.ODOO_DB;
    delete process.env.ODOO_TOKEN;
  });
  const errorLog = t.mock.method(console, "error", () => {});
  let calls = 0;
  const fetchMock = t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return new Response('{"error":"boom"}', { status: 500 });
  });

  const { postOdooLeadNote } = await import("./leads.ts");
  const ok = await postOdooLeadNote(42, "hello");

  assert.equal(ok, false);
  assert.equal(calls, 2);
  assert.equal(errorLog.mock.callCount(), 2);
  const [firstLogLine] = errorLog.mock.calls[0].arguments;
  assert.match(String(firstLogLine), /lead 42/);
  fetchMock.mock.restore();
});

test("postOdooLeadNote succeeds on retry after transient failure", async (t) => {
  process.env.ODOO_URL = "https://odoo.test";
  process.env.ODOO_DB = "testdb";
  process.env.ODOO_TOKEN = "token";
  t.after(() => {
    delete process.env.ODOO_URL;
    delete process.env.ODOO_DB;
    delete process.env.ODOO_TOKEN;
  });
  t.mock.method(console, "error", () => {});
  let calls = 0;
  const fetchMock = t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    if (calls === 1) return new Response("oops", { status: 502 });
    return new Response("[101]", { status: 200 });
  });

  const { postOdooLeadNote } = await import("./leads.ts");
  const ok = await postOdooLeadNote(43, "hello again");

  assert.equal(ok, true);
  assert.equal(calls, 2);
  fetchMock.mock.restore();
});

test("postOdooLeadNote does not retry after a timeout (duplicate-note risk)", async (t) => {
  process.env.ODOO_URL = "https://odoo.test";
  process.env.ODOO_DB = "testdb";
  process.env.ODOO_TOKEN = "token";
  t.after(() => {
    delete process.env.ODOO_URL;
    delete process.env.ODOO_DB;
    delete process.env.ODOO_TOKEN;
  });
  t.mock.method(console, "error", () => {});
  let calls = 0;
  const fetchMock = t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    throw new Error("odoo_crm.lead_message_post_timeout");
  });

  const { postOdooLeadNote } = await import("./leads.ts");
  const ok = await postOdooLeadNote(44, "maybe committed");

  assert.equal(ok, false);
  assert.equal(calls, 1);
  fetchMock.mock.restore();
});

test("formatLeadDescription includes the UTM attribution", async () => {
  const { formatLeadDescription } = await import("./leads.ts");
  const description = formatLeadDescription({
    email: "lead@example.com",
    sourceDetail: "contact_form",
    utm: { source: "google", medium: "cpc", campaign: "brand", term: "", content: undefined },
  });
  assert.match(description, /UTM: source=google medium=cpc campaign=brand/);
  assert.doesNotMatch(description, /term=/);
});

test("formatLeadDescription omits attribution lines when absent", async () => {
  const { formatLeadDescription } = await import("./leads.ts");
  const description = formatLeadDescription({
    email: "lead@example.com",
    sourceDetail: "contact_form",
  });
  for (const line of [/Channel:/, /Referrer:/, /UTM:/, /Landing page:/, /AI source:/, /GA Client ID/, /GCLID/, /Pages viewed/]) {
    assert.doesNotMatch(description, line);
  }
});

test("formatLeadDescription: first-touch channel, referring domain, landing path and AI label; never a gclid or a page list", async () => {
  const { formatLeadDescription, leadAttributionFields } = await import("./leads.ts");
  const description = formatLeadDescription({
    email: "lead@example.com",
    sourceDetail: "contact_form",
    ...leadAttributionFields({ canal: "ia", referrerDomain: "chatgpt.com", landingPage: "/fr/services/", aiSource: "chat<gpt>" }),
    // Whatever an older caller passes, these are not lead fields any more.
    ...({ gclid: "abc", pagesViewed: ["/fr/services/", "/fr/contact/"], gaClientId: "1.2" } as object),
  });
  assert.match(description, /Channel: ia/);
  assert.match(description, /Referrer: chatgpt\.com/);
  assert.match(description, /Landing page: \/fr\/services\//);
  assert.match(description, /AI source: chatgpt/);
  for (const line of [/GCLID/, /Pages viewed/, /GA Client ID/, /\/fr\/contact\//]) assert.doesNotMatch(description, line);
  assert.deepEqual(leadAttributionFields(undefined), {}, "refused: nothing");
});

test("buildOdooLeadValues adds the tag via a link command", () => {
  const values = buildOdooLeadValues(
    { email: "a@example.com", sourceDetail: "contact_form", tagId: 7 },
    new Set(["tag_ids"]),
  );
  assert.deepEqual(values.tag_ids, [[4, 7]]);
  const none = buildOdooLeadValues(
    { email: "a@example.com", sourceDetail: "contact_form" },
    new Set(["tag_ids"]),
  );
  assert.equal("tag_ids" in none, false);
});

async function runCreate(
  t: test.TestContext,
  tagResponse: () => Response,
  tagName: string,
) {
  process.env.ODOO_URL = `https://odoo-${tagName}.example.com`;
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  process.env.ODOO_LEAD_TAG_NAME = tagName;
  const { createOdooWebsiteLead } = await import("./leads.ts");
  const bodies: Record<string, unknown>[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/crm.lead/fields_get")) {
      return new Response(JSON.stringify({ tag_ids: {}, name: {} }));
    }
    if (url.endsWith("/res.users/search_read") || url.endsWith("/utm.source/search_read")) {
      return new Response(JSON.stringify([]));
    }
    if (url.endsWith("/crm.tag/search_read")) {
      bodies.push(body);
      return tagResponse();
    }
    if (url.endsWith("/crm.lead/create")) {
      bodies.push(body);
      return new Response(JSON.stringify([42]));
    }
    throw new Error(`unexpected ${url}`);
  });
  const id = await createOdooWebsiteLead({
    email: "x@example.com",
    sourceDetail: "contact_form",
  });
  return { id, bodies };
}

test("createOdooWebsiteLead tags the lead with the exact-name crm.tag", async (t) => {
  const { id, bodies } = await runCreate(
    t,
    () => new Response(JSON.stringify([{ id: 9, name: "tagok" }])),
    "tagok",
  );
  assert.equal(id, 42);
  assert.deepEqual(bodies[0].domain, [["name", "=", "tagok"]]);
  const vals = (bodies[1].vals_list as Record<string, unknown>[])[0];
  assert.deepEqual(vals.tag_ids, [[4, 9]]);
});

test("createOdooWebsiteLead skips the tag when missing", async (t) => {
  const { id, bodies } = await runCreate(
    t,
    () => new Response(JSON.stringify([])),
    "tagmissing",
  );
  assert.equal(id, 42);
  const vals = (bodies[1].vals_list as Record<string, unknown>[])[0];
  assert.equal("tag_ids" in vals, false);
});

test("createOdooWebsiteLead still creates the lead when the tag lookup fails", async (t) => {
  const { id, bodies } = await runCreate(
    t,
    () => new Response("boom", { status: 500 }),
    "tagfail",
  );
  assert.equal(id, 42);
  const vals = (bodies[1].vals_list as Record<string, unknown>[])[0];
  assert.equal("tag_ids" in vals, false);
});

test("formatLeadDescription: what the visitor typed is text in the HTML description, never markup", () => {
  const description = formatLeadDescription({
    name: 'Jean <b>Dupont</b>',
    email: "jean@bluewin.ch",
    companyName: "Dupont & Fils <img src=x onerror=alert(1)>",
    phone: "<i>022</i>",
    subject: '<a href="https://evil.example">devis</a>',
    pageUrl: "https://ark-fid.ch/fr/contact?<script>",
    referrer: "https://evil.example/<u>",
    sourceDetail: "contact_form",
    message: 'Bonjour <a href="https://evil.example">cliquez ici</a>\n<script>alert(1)</script> & merci, l\'équipe',
    transcript: [{ role: "user", content: "<img src=x> ok" }],
  });
  assert.doesNotMatch(description, /[<>]/);
  assert.match(description, /Name: Jean &lt;b&gt;Dupont&lt;\/b&gt;/);
  assert.match(description, /Company: Dupont &amp; Fils &lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(description, /Subject: &lt;a href="https:\/\/evil.example"&gt;devis&lt;\/a&gt;/);
  assert.match(description, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; merci, l'équipe/);
  assert.match(description, /user: &lt;img src=x&gt; ok/);
  // Ordinary text is unchanged.
  assert.match(formatLeadDescription({ email: "a@b.ch", sourceDetail: "contact_form", name: "Anne O'Neil", message: "Création d'une Sàrl \"Horizon\"" }), /Name: Anne O'Neil\n\nEmail: a@b\.ch\n\nMessage:\nCréation d'une Sàrl "Horizon"$/);
});

// Submission identity (submissionKey, src/lib/lead-contract.ts): a lead committed by Odoo before a
// timeout or gateway error is found again, only when it is exactly this submission. Network mocked.
const SUBMISSION = "6f1c2a9e-3b7d-4c1a-9e2f-0a1b2c3d4e5f";
const IDENTITY = `${SUBMISSION} | contact | 0a1b2c3d`;
const LINE = `Submission ID: ${IDENTITY}`;
const record = (id: number, description: string, email = "jeanne@bluewin.ch") => ({ id, email_from: email, description });
const found = (...records: unknown[]) => () => new Response(JSON.stringify(records));

/** search: one handler for every lookup, or one per lookup in order (the last one repeats). */
async function runSubmission(
  t: test.TestContext,
  label: string,
  handlers: { create: () => Response; search: (() => Response) | Array<() => Response>; fields?: () => Response },
  input: Record<string, unknown> = {},
) {
  process.env.ODOO_URL = `https://odoo-submission-${label}.example.com`;
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  process.env.ODOO_LEAD_TAG_NAME = "";
  const { createOdooWebsiteLead, findOrCreateOdooWebsiteLead } = await import("./leads.ts");
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const searches = Array.isArray(handlers.search) ? handlers.search : [handlers.search];
  let searchIndex = 0;
  const fetchMock = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/crm.lead/fields_get")) return handlers.fields?.() ?? Response.json({ name: {} });
    if (url.endsWith("/res.users/search_read") || url.endsWith("/utm.source/search_read") || url.endsWith("/crm.tag/search_read")) {
      return new Response(JSON.stringify([]));
    }
    if (url.endsWith("/crm.lead/create")) {
      calls.push({ method: "create", body });
      return handlers.create();
    }
    if (url.endsWith("/crm.lead/search_read")) {
      calls.push({ method: "search", body });
      const handler = searches[Math.min(searchIndex, searches.length - 1)];
      searchIndex += 1;
      return handler();
    }
    throw new Error(`unexpected ${url}`);
  });
  const lead = { email: "jeanne@bluewin.ch", sourceDetail: "contact_form", submission: IDENTITY, ...input };
  const run = () => createOdooWebsiteLead(lead);
  const runRef = () => findOrCreateOdooWebsiteLead(lead);
  return { run, runRef, calls, fetchMock };
}

const timeout = () => {
  throw new Error("odoo_crm.lead_create_timeout");
};
const status = (code: number) => () => new Response(JSON.stringify({ name: "odoo.exceptions.ValidationError" }), { status: code });

for (const [sourceDetail, form] of [["contact_form", "contact"], ["instant_quote", "agent_lead"]]) {
  test(`${sourceDetail} stops after submission lookup and failed fields_get`, async (t) => {
    const { run, fetchMock } = await runSubmission(t, form, {
      search: found(), fields: status(503), create: status(500),
    }, { sourceDetail, submission: `${SUBMISSION} | ${form} | 0a1b2c3d` });
    await assert.rejects(run(), /fields_get failed \(503\)/);
    assert.deepEqual(fetchMock.mock.calls.map(({ arguments: [url] }) => String(url).split("/json/2/")[1]), [
      "crm.lead/search_read", "crm.lead/fields_get",
    ]);
  });
}

test("formatLeadDescription carries the submission identity, only when it is a complete identity", () => {
  assert.match(formatLeadDescription({ email: "a@b.ch", sourceDetail: "contact_form", submission: IDENTITY }), new RegExp(`\n\n${LINE.replace(/\|/g, "\\|")}\n\n`));
  for (const submission of [SUBMISSION, "<b>x</b>", `${SUBMISSION} | other | 0a1b2c3d`, `${IDENTITY} <b>`]) {
    assert.equal(formatLeadDescription({ email: "a@b.ch", sourceDetail: "contact_form", submission }).includes("Submission ID"), false, submission);
  }
  assert.equal(formatLeadDescription({ email: "a@b.ch", sourceDetail: "contact_form" }).includes("Submission ID"), false);
});

test("isAmbiguousOdooFailure: timeouts, network and gateway errors may follow a commit; Odoo's own errors rolled back", () => {
  assert.equal(isAmbiguousOdooFailure(new Error("odoo_crm.lead_create_timeout")), true);
  assert.equal(isAmbiguousOdooFailure(new TypeError("fetch failed")), true);
  for (const code of [502, 503, 504]) assert.equal(isAmbiguousOdooFailure(new Error(`Odoo crm.lead.create failed (${code})`)), true, `${code}`);
  for (const code of [400, 403, 404, 422, 500]) assert.equal(isAmbiguousOdooFailure(new Error(`Odoo crm.lead.create failed (${code}) odoo.exceptions.X`)), false, `${code}`);
});

test("createOdooWebsiteLead: a create that times out after Odoo committed returns the existing lead", async (t) => {
  const { runRef, calls } = await runSubmission(t, "timeout-found", {
    create: timeout,
    // First lookup (before the create): nothing yet. Second (after the timeout): Odoo's HTML
    // description, the line wrapped in markup, still matched exactly.
    search: [found(), found(record(77, `<p>Source: ark-fid.ch</p><p>${LINE}</p><p>Email: jeanne@bluewin.ch</p>`))],
  });
  // This attempt's own lead: its notification is still to send.
  assert.deepEqual(await runRef(), { id: 77, existing: false });
  assert.deepEqual(calls.map((c) => c.method), ["search", "create", "search"]);
  for (const call of [calls[0], calls[2]]) {
    const domain = call.body.domain as unknown[][];
    assert.deepEqual(domain[0], ["email_from", "=ilike", "jeanne@bluewin.ch"]);
    assert.deepEqual(domain[1], ["description", "ilike", LINE]);
  }
});

test("createOdooWebsiteLead: a gateway error (502, 503, 504) after the create is looked up like a timeout", async (t) => {
  for (const code of [502, 503, 504]) {
    const { run, calls } = await runSubmission(t, `gateway-${code}`, { create: status(code), search: [found(), found(record(77, LINE))] });
    assert.equal(await run(), 77, `${code}`);
    assert.deepEqual(calls.map((c) => c.method), ["search", "create", "search"]);
    t.mock.restoreAll();
  }
});

test("createOdooWebsiteLead: an error answered by Odoo itself (rolled back) is not looked up again", async (t) => {
  const { run, calls } = await runSubmission(t, "http-error", { create: status(500), search: found() });
  await assert.rejects(run(), /failed \(500\)/);
  assert.deepEqual(calls.map((c) => c.method), ["search", "create"]);
});

test("createOdooWebsiteLead: only the exact submission is recovered, never a near match", async (t) => {
  const nearMatches = [
    // Same id, other content (revised message: other fields hash).
    record(71, `Submission ID: ${SUBMISSION} | contact | ffffffff`),
    // Same id, other form.
    record(72, `Submission ID: ${SUBMISSION} | agent_lead | 0a1b2c3d`),
    // The line as a substring of a longer line.
    record(73, `Note: ${LINE} (copie)`),
    record(74, `${LINE}0`),
    // Same line, other address.
    record(75, LINE, "paul@bluewin.ch"),
    // The line typed by a visitor after the site's own identity line (another submission).
    record(76, `Source: ark-fid.ch\n\nSubmission ID: ${SUBMISSION} | contact | ffffffff\n\nMessage:\n${LINE}`),
    // The line typed in a lead without identity of its own is not one either when a real one comes first.
    record(78, `<p>Submission ID: 11111111-2222-4333-8444-555555555555 | contact | 0a1b2c3d</p><p>Name: ${LINE}</p>`),
  ];
  const ambiguous = await runSubmission(t, "near-timeout", { create: timeout, search: found(...nearMatches) });
  await assert.rejects(ambiguous.run(), /_timeout/, "no exact match: the failure stands, the retry creates");
  t.mock.restoreAll();

  const retry = await runSubmission(t, "near-retry", { create: () => new Response(JSON.stringify([99])), search: found(...nearMatches) });
  assert.deepEqual(await retry.runRef(), { id: 99, existing: false }, "no exact match: a new lead with the revised content");
  assert.deepEqual(retry.calls.map((c) => c.method), ["search", "create"]);
  const vals = (retry.calls[1].body.vals_list as Record<string, unknown>[])[0];
  assert.ok(String(vals.description).split("\n").includes(LINE));
});

test("createOdooWebsiteLead: a timeout with nothing in Odoo is still a failure", async (t) => {
  const { run } = await runSubmission(t, "timeout-missing", { create: timeout, search: found() });
  await assert.rejects(run(), /_timeout/);
});

test("findOrCreateOdooWebsiteLead: every create is preceded by a lookup of the exact submission (durable replay)", async (t) => {
  // Lead already in Odoo (an earlier attempt, before a restart): found, nothing created.
  const hit = await runSubmission(t, "lookup-found", {
    create: () => new Response(JSON.stringify([99])),
    search: found(record(71, `${SUBMISSION} other`), record(77, LINE)),
  });
  assert.deepEqual(await hit.runRef(), { id: 77, existing: true });
  assert.deepEqual(hit.calls.map((c) => c.method), ["search"]);
  t.mock.restoreAll();

  const missing = await runSubmission(t, "lookup-missing", { create: () => new Response(JSON.stringify([99])), search: found() });
  assert.deepEqual(await missing.runRef(), { id: 99, existing: false });
  assert.deepEqual(missing.calls.map((c) => c.method), ["search", "create"]);
  t.mock.restoreAll();

  // Lookup unavailable: the lead is created anyway (a duplicate beats a lost lead).
  const down = await runSubmission(t, "lookup-down", {
    create: () => new Response(JSON.stringify([99])),
    search: () => new Response("{}", { status: 503 }),
  });
  assert.equal(await down.run(), 99);
  t.mock.restoreAll();

  // Without a submission identity there is nothing to look up.
  const plain = await runSubmission(t, "lookup-none", { create: () => new Response(JSON.stringify([99])), search: found(record(77, LINE)) }, { submission: undefined });
  assert.deepEqual(await plain.runRef(), { id: 99, existing: false });
  assert.deepEqual(plain.calls.map((c) => c.method), ["create"]);
});

async function runJusteoCreate(t: test.TestContext, host: string, fields: Record<string, unknown>) {
  process.env.ODOO_URL = `https://odoo-${host}.example.com`;
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  const { createOdooWebsiteLead } = await import("./leads.ts");
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body });
    if (url.endsWith("/crm.lead/fields_get")) return new Response(JSON.stringify(fields));
    if (url.endsWith("/res.users/search_read") || url.endsWith("/crm.tag/search_read")) {
      return new Response(JSON.stringify([]));
    }
    if (url.endsWith("/utm.source/search_read")) return new Response(JSON.stringify([]));
    if (url.endsWith("/utm.source/create")) return new Response(JSON.stringify([77]));
    if (url.endsWith("/crm.lead/create")) return new Response(JSON.stringify([43]));
    throw new Error(`unexpected ${url}`);
  });
  const run = () =>
    createOdooWebsiteLead({
      email: "x@test.invalid",
      sourceDetail: "justeo_contact_form",
      website: "justeo.ch",
      createSourceIfMissing: true,
      externalRef: "sub_1",
    });
  return { run, calls };
}

test("a relayed lead creates its missing utm.source and carries it", async (t) => {
  const { run, calls } = await runJusteoCreate(t, "justeo-src", { source_id: {}, name: {} });
  assert.equal(await run(), 43);
  const lookup = calls.find((c) => c.url.endsWith("/utm.source/search_read"));
  assert.deepEqual(lookup?.body.domain, [["name", "=ilike", "justeo.ch"]]);
  const created = calls.find((c) => c.url.endsWith("/utm.source/create"));
  assert.deepEqual(created?.body.vals_list, [{ name: "justeo.ch" }]);
  const lead = calls.find((c) => c.url.endsWith("/crm.lead/create"));
  const vals = (lead?.body.vals_list as Record<string, unknown>[])[0];
  assert.equal(vals.source_id, 77);
  assert.match(String(vals.description), /^\[Formspark submission sub_1\]\n\nSource: justeo\.ch/);
});

test("a relayed lead is never created without its source field", async (t) => {
  const { run, calls } = await runJusteoCreate(t, "justeo-nofield", { name: {} });
  await assert.rejects(run(), /odoo_source_field_missing/);
  assert.equal(calls.some((c) => c.url.endsWith("/crm.lead/create")), false);
});

test("findLeadByExternalRef pages through wide matches until the exact marker", async (t) => {
  process.env.ODOO_URL = "https://odoo-dedupe.example.com";
  process.env.ODOO_DB = "db";
  process.env.ODOO_TOKEN = "tok";
  const { findLeadByExternalRef } = await import("./leads.ts");
  const offsets: number[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    offsets.push(body.offset);
    const rows =
      body.offset === 0
        ? Array.from({ length: 50 }, (_, i) => ({ id: i + 1, description: "[Formspark submission subX1] other" }))
        : [{ id: 99, description: "<p>[Formspark submission sub_1]<br><br>Source: justeo.ch</p>" }];
    return new Response(JSON.stringify(rows));
  });
  assert.equal(await findLeadByExternalRef("sub_1"), true);
  assert.deepEqual(offsets, [0, 50]);
});
