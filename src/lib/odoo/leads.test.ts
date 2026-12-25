import assert from "node:assert/strict";
import test from "node:test";

import { buildOdooLeadValues, formatLeadDescription } from "./leads.ts";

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

test("formatLeadDescription includes GA client id and UTM attribution", async () => {
  const { formatLeadDescription } = await import("./leads.ts");
  const description = formatLeadDescription({
    email: "lead@example.com",
    sourceDetail: "contact_form",
    gaClientId: "1194917214.1689149133",
    utm: { source: "google", medium: "cpc", campaign: "brand", term: "", content: undefined },
  });
  assert.match(description, /GA Client ID: 1194917214\.1689149133/);
  assert.match(description, /UTM: source=google medium=cpc campaign=brand/);
  assert.doesNotMatch(description, /term=/);
});

test("formatLeadDescription omits attribution lines when absent", async () => {
  const { formatLeadDescription } = await import("./leads.ts");
  const description = formatLeadDescription({
    email: "lead@example.com",
    sourceDetail: "contact_form",
  });
  assert.doesNotMatch(description, /GA Client ID/);
  assert.doesNotMatch(description, /UTM:/);
});

test("formatLeadDescription includes first-party attribution lines", async () => {
  const { formatLeadDescription } = await import("./leads.ts");
  const description = formatLeadDescription({
    email: "lead@example.com",
    sourceDetail: "contact_form",
    landingPage: "/fr/services/",
    gclid: "abc<script>",
    pagesViewed: ["/fr/services/", "/fr/contact/"],
  });
  assert.match(description, /Landing page: \/fr\/services\//);
  assert.match(description, /GCLID: abcscript/);
  assert.match(description, /Pages viewed: \/fr\/services\/ > \/fr\/contact\//);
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
        ? Array.from({ length: 50 }, (_, i) => ({ id: i, description: "[Formspark submission subX1] other" }))
        : [{ id: 99, description: "<p>[Formspark submission sub_1]<br><br>Source: justeo.ch</p>" }];
    return new Response(JSON.stringify(rows));
  });
  assert.equal(await findLeadByExternalRef("sub_1"), true);
  assert.deepEqual(offsets, [0, 50]);
});
