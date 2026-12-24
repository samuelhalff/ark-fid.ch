import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

process.env.TAX_QF_STORAGE = "mock";
process.env.TAX_QF_MOCK_DIR = mkdtempSync(path.join(os.tmpdir(), "tqf-staff-"));
process.env.TAX_QF_TOKEN_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
process.env.TAX_QF_API_KEYS = "cadence:tax-secret-tax-secret-tax-secret-0123456";
process.env.KYC_QF_API_KEYS = "cadence:kyc-secret-kyc-secret-kyc-secret-0123456";

const { getStorage } = await import("./server/storage.ts");
const service = await import("./server/service.ts");
const { writeSystemFile } = await import("./server/system-files.ts");
const { memoryPorts, setPortsForTests } = await import("./server/sharepoint-registry.ts");
const staff = await import("./server/staff.ts");
const access = await import("./server/access.ts");
const { signRequest, verifyStaffRequest, admitStaffRequest, STAFF_MAX_PER_ADDRESS, STAFF_MAX_PER_KEY } = await import("../kyc-questionnaire/server/signature.ts");
const { apiKeys } = await import("../kyc-questionnaire/server/config.ts");
type MailMessage = import("./server/storage.ts").MailMessage;
type StaffDeps = import("./server/staff.ts").StaffDeps;
type ReturnRecord = import("./server/ports.ts").ReturnRecord;
type StaffPageField = import("./server/staff.ts").StaffPageField;
type StaffPageGroup = import("./server/staff.ts").StaffPageGroup;
const schema = await import("./schema.ts");
const { docCode } = await import("./documents.ts");

const YEAR = new Date().getUTCFullYear() - 1;
const DAY = 24 * 60 * 60 * 1000;
const mem = memoryPorts();
setPortsForTests(mem.ports);
const storage = getStorage();
const mails: MailMessage[] = [];
let clock = Date.now();
const ledger = new Set<string>();
const deps: StaffDeps = {
  campaign: { ...staff.appCampaignDeps(storage), sendMail: async (m) => void mails.push(m) },
  storage,
  ledger: { has: async (k) => ledger.has(k), add: async (k) => void ledger.add(k) },
  origin: "https://tax.ark-fid.ch",
  now: () => new Date(clock),
};

let seq = 0;
const person = () => {
  seq++;
  return { clientRef: `res.partner:${100 + seq}`, firstName: "Alex", lastName: `Test${seq}`, email: `alex${seq}@example.ch`, language: "fr", canton: "GE", taxYear: YEAR };
};
const rows = (caseId: string) => mem.returns.filter((r) => r.caseId === caseId);
const tokenOf = (url: string) => url.split("#acces=")[1];
const meta = (key: string, hash = "h") => ({ idempotencyKey: key, payloadHash: hash });

test("signature: tax keys never validate a KYC request, nor KYC keys a tax request", async () => {
  const make = (secret: string) => {
    const ts = String(Date.now());
    const nonce = `n${Math.random().toString(36).slice(2)}abcdefghijkl`;
    const pathname = "/api/tax-questionnaire/staff/returns";
    return new Request(`https://tax.ark-fid.ch${pathname}`, {
      method: "GET",
      headers: { "x-kyc-key-id": "cadence", "x-kyc-timestamp": ts, "x-kyc-nonce": nonce, "x-kyc-signature": signRequest(secret, "GET", pathname, ts, nonce, "") },
    });
  };
  const tax = "tax-secret-tax-secret-tax-secret-0123456";
  const kyc = "kyc-secret-kyc-secret-kyc-secret-0123456";
  assert.equal((await verifyStaffRequest(make(tax), staff.taxApiKeys())).ok, true);
  assert.equal((await verifyStaffRequest(make(kyc), staff.taxApiKeys())).ok, false);
  assert.equal((await verifyStaffRequest(make(kyc), apiKeys())).ok, true);
  assert.equal((await verifyStaffRequest(make(tax), apiKeys())).ok, false);
  assert.equal((await verifyStaffRequest(make(tax), new Map())).ok, false, "no keys: refused");
});

test("create: idempotent (replay finds the same case), no answers in the response", async () => {
  const input = { ...person(), sendInvitation: false };
  const first = await staff.createReturn(input, { idempotencyKey: "create-key-0001" }, deps);
  assert.equal(first.created, true);
  assert.equal(first.replayed, false);
  assert.equal(first.summary.caseId, staff.caseIdFor("create-key-0001"));
  assert.equal(first.summary.clientRef, input.clientRef);
  assert.equal(first.summary.canton, "GE");
  assert.ok(first.link.url.includes("#acces=") && Date.parse(first.link.expiresAt) > Date.now());
  assert.ok(!("answers" in first.summary));
  assert.equal(mails.length, 0, "sendInvitation false: nothing sent");
  assert.equal(rows(first.summary.caseId)[0].createKey, "create-key-0001");
  const again = await staff.createReturn(input, { idempotencyKey: "create-key-0001" }, deps);
  assert.equal(again.summary.caseId, first.summary.caseId);
  assert.equal(again.replayed, true);
  assert.equal(rows(first.summary.caseId).length, 1);
  // A later create with sendInvitation sends the invitation the first one left out.
  const send = await staff.createReturn({ ...input, sendInvitation: true }, { idempotencyKey: "create-key-0001" }, deps);
  assert.equal(send.replayed, true);
  assert.ok(send.summary.invitedAt);
  assert.equal(mails.length, 1);
});

test("create: an existing campaign return is adopted (adopted: true), never refused", async () => {
  const p = person();
  const campaign = await deps.campaign.createInvitedReturn({ clientKey: "ck-adopt", email: p.email, name: `${p.lastName.toUpperCase()} ${p.firstName}`, language: "fr", taxYear: YEAR });
  assert.equal(campaign.clientRef, undefined);
  const result = await staff.createReturn({ ...p, sendInvitation: false }, { idempotencyKey: "create-key-adopt" }, deps);
  assert.equal(result.adopted, true);
  assert.equal(result.created, false);
  assert.equal(result.summary.caseId, campaign.caseId);
  assert.equal(rows(campaign.caseId)[0].clientRef, p.clientRef);
  // Second time, found by clientRef.
  const again = await staff.createReturn({ ...p, email: "other@example.ch", sendInvitation: false }, { idempotencyKey: "create-key-adopt2" }, deps);
  assert.equal(again.summary.caseId, campaign.caseId);
  assert.equal(again.adopted, true);
});

test("feed: Modified order, 10-s quiet window, inclusive cursor, no inventory rows, no answers", async () => {
  await mem.ports.tracker.upsert({ caseId: "", source: "inventaire", householdId: "", clientKey: "", emailHash: "", name: "PLANNED Row", email: "", language: "fr", canton: "GE", taxYear: YEAR, state: "draft", regime: "", optIn: false, aiOptIn: false, driveId: "", folderId: "", folderUrl: "" } as ReturnRecord);
  const fresh = await staff.changes("", 200, { campaign: deps.campaign, now: () => new Date() });
  assert.ok(fresh.items.every((i) => Date.parse(i.updatedAt) <= Date.now() - staff.FEED_QUIET_MS), "rows written in the last 10 s wait");
  const later = { campaign: deps.campaign, now: () => new Date(Date.now() + 11_000) };
  const all = await staff.changes("", 200, later);
  const withCase = mem.returns.filter((r) => r.caseId);
  assert.equal(all.items.length, withCase.length, "rows without a case are skipped");
  assert.ok(all.items.every((i) => i.caseId && !("answers" in i)));
  const keys = all.items.map((i) => `${i.updatedAt}|${i.caseId}|${i.taxYear}`);
  assert.deepEqual(keys, [...keys].sort());
  const page1 = await staff.changes("", 2, later);
  assert.equal(page1.items.length, 2);
  assert.equal(page1.more, all.items.length > 2);
  const page2 = await staff.changes(page1.nextCursor, 2, later);
  assert.equal(`${page2.items[0].updatedAt}|${page2.items[0].caseId}|${page2.items[0].taxYear}`, page1.nextCursor, "cursor is >=: the last item comes back");
});

test("an unusable link says why: replaced (by e-mail on a date, or otherwise), expired, or invalid", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-why" }, deps);
  const caseId = created.summary.caseId;
  const refusal = async (url: string) => {
    const found = await access.linkStatus(tokenOf(url));
    assert.notEqual(found.status, "ok");
    return access.linkRefusal(found as Exclude<typeof found, { status: "ok" }>);
  };
  // Cadence e-mails the new link (notify), or the site does (send): the old one says so, with the date.
  const before = Date.now();
  const notified = await staff.staffAction(caseId, "link", { notify: "email" }, meta("why-key-0001"), deps);
  const first = await refusal(created.link.url);
  assert.equal(first.error, "link_replaced");
  assert.equal(first.via, "email");
  assert.ok(Date.parse(first.at!) >= before && Date.parse(first.at!) <= Date.now());
  const sent = await staff.staffAction(caseId, "link", { send: true }, meta("why-key-0002"), deps);
  assert.equal((await refusal(notified.link!.url)).via, "email");
  // Handed over otherwise: "other".
  const handed = await staff.staffAction(caseId, "link", {}, meta("why-key-0003"), deps);
  assert.equal((await refusal(sent.link!.url)).via, "other");
  // Expired (TTL passed, never revoked).
  const record = [...mem.access.values()].find((r) => r.kind === "link" && r.caseId === caseId && !r.revoked && r.purpose === "staff")!;
  record.expiresAt = Date.now() - 1;
  assert.deepEqual(await refusal(handed.link!.url), { error: "link_expired" });
  // Revoked without a replacement (draft deleted, …) or unknown: invalid; an earlier replacement stays.
  record.expiresAt = Date.now() + DAY;
  await mem.ports.access.revokeCase(caseId);
  assert.deepEqual(await refusal(handed.link!.url), { error: "link_invalid" });
  assert.equal((await refusal(created.link.url)).via, "email");
  assert.deepEqual(await refusal(`https://x/#acces=${"A".repeat(43)}`), { error: "link_invalid" });
});

test("link: revokes staff links only; an e-mail change revokes all; a replay mints one more and sends nothing", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-link" }, deps);
  const caseId = created.summary.caseId;
  const row = rows(caseId)[0];
  const invitation = await access.issueLink({ caseId, emailHash: row.emailHash, scope: "edit", purpose: "invitation", ttlMs: DAY, locale: "fr" });
  const first = await staff.staffAction(caseId, "link", {}, meta("link-key-0001"), deps);
  assert.ok(first.link);
  assert.equal(await access.readLink(tokenOf(created.link.url)), null, "earlier staff link revoked");
  assert.ok(await access.readLink(tokenOf(invitation)), "invitation link kept");
  assert.ok(await access.readLink(tokenOf(first.link!.url)));

  const sentBefore = mails.length;
  const sent = await staff.staffAction(caseId, "link", { send: true }, meta("link-key-0002", "p2"), deps);
  assert.equal(mails.length, sentBefore + 1);
  assert.equal(mails.at(-1)!.to[0], row.email);
  const replay = await staff.staffAction(caseId, "link", { send: true }, meta("link-key-0002", "p2"), deps);
  assert.equal(replay.replayed, true);
  assert.equal(mails.length, sentBefore + 1, "replay sends nothing");
  assert.ok(await access.readLink(tokenOf(sent.link!.url)), "replay revokes nothing");
  assert.ok(await access.readLink(tokenOf(replay.link!.url)));
  await assert.rejects(staff.staffAction(caseId, "link", {}, meta("link-key-0002", "other"), deps), /idempotency_conflict/);

  const changed = await staff.staffAction(caseId, "link", { email: "new.address@example.ch" }, meta("link-key-0003"), deps);
  assert.equal(changed.summary.email, "new.address@example.ch");
  assert.equal(rows(caseId)[0].emailHash, access.emailHash("new.address@example.ch"));
  assert.equal(await access.readLink(tokenOf(invitation)), null, "e-mail change revokes every link");
  assert.equal(await access.readLink(tokenOf(replay.link!.url)), null);
  assert.ok(await access.readLink(tokenOf(changed.link!.url)));
});

test("remind: mail by state, three-day rule (too_soon with nextAt), campaign counters", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-remind" }, deps);
  const caseId = created.summary.caseId;
  const n = mails.length;
  const invite = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("remind-0001"), deps);
  assert.equal(invite.extra?.kind, "invitation");
  assert.equal(invite.extra?.sent, true);
  assert.ok(invite.summary.invitedAt);
  assert.equal(mails.length, n + 1);

  const soon = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("remind-0002"), deps);
  assert.equal(soon.extra?.sent, false);
  assert.equal(soon.extra?.reason, "too_soon");
  assert.ok(Date.parse(String(soon.extra?.nextAt)) > clock);
  assert.equal(mails.length, n + 1);

  clock += 3 * DAY;
  const reminder = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("remind-0003"), deps);
  assert.equal(reminder.extra?.kind, "reminder");
  assert.equal(reminder.summary.remindersSent, 1);
  assert.equal(reminder.summary.lastReminderAt, new Date(clock).toISOString());
  assert.equal(mails.length, n + 2);
  const replay = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("remind-0003"), deps);
  assert.equal(replay.replayed, true);
  assert.equal(replay.extra?.sent, true);
  assert.equal(replay.extra?.kind, "reminder", "replay reports the mail sent");
  assert.equal(mails.length, n + 2, "replay sends nothing");

  // Submitted: the missing-documents mail and its counters.
  const row = rows(caseId)[0];
  await mem.ports.tracker.upsert({ ...row, state: "submitted", submittedAt: new Date(clock - 10 * DAY).toISOString() });
  const saved = deps.campaign.refreshMissing;
  deps.campaign.refreshMissing = async () => ["Certificat de salaire"];
  try {
    const missing = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("remind-0004"), deps);
    assert.equal(missing.extra?.kind, "missing");
    assert.equal(missing.summary.missingRemindersSent, 1);
    assert.equal(mails.length, n + 3);
    assert.doesNotMatch(mails.at(-1)!.html, /Certificat de salaire|Il nous manque/, "Relancer never lists documents to the client");
  } finally {
    deps.campaign.refreshMissing = saved;
  }
  clock = Date.now();
});

test("exclude / include / deadline / staffDocs act on the row; attach sets clientRef on every year", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-row" }, deps);
  const caseId = created.summary.caseId;
  assert.equal((await staff.staffAction(caseId, "exclude", { taxYear: YEAR }, meta("row-0001"), deps)).summary.excluded, true);
  assert.equal((await staff.staffAction(caseId, "include", { taxYear: YEAR }, meta("row-0002"), deps)).summary.excluded, false);
  assert.equal((await staff.staffAction(caseId, "deadline", { taxYear: YEAR, extendedTo: `${YEAR + 1}-09-30` }, meta("row-0003"), deps)).summary.extendedTo, `${YEAR + 1}-09-30`);
  await assert.rejects(staff.staffAction(caseId, "deadline", { taxYear: YEAR, extendedTo: "30.09" }, meta("row-0004"), deps), /invalid_extended_to/);
  assert.deepEqual((await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: ["Relevé UBS", " Relevé UBS ", "Attestation 3a"] }, meta("row-0005"), deps)).summary.staffDocs, ["Relevé UBS", "Attestation 3a"]);
  const attached = await staff.staffAction(caseId, "attach", { clientRef: "res.partner:999" }, meta("row-0006"), deps);
  assert.equal(attached.summary.clientRef, "res.partner:999");
  assert.ok(rows(caseId).every((r) => r.clientRef === "res.partner:999"));
});

test("staffDocs: objects with help and required stored as JSON lines; strings as before; summary gives labels and items", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-sdocs" }, deps);
  const caseId = created.summary.caseId;
  const row = () => rows(caseId).find((r) => r.taxYear === YEAR)!;
  for (const [i, bad] of [
    "Relevé",
    [{ label: "  " }],
    [{ label: "A".repeat(201) }],
    [{ label: "A", help: 3 }],
    [{ label: "A", help: "h".repeat(1001) }],
    [{ label: "A", required: "no" }],
    [null],
  ].entries()) await assert.rejects(staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: bad }, meta(`sdocs-bad-${i}`), deps), /invalid_staff_docs/);
  const done = await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [
    "Relevé UBS",
    { label: "Attestation 3a" },
    { label: "  Bail   à loyer ", help: " Le bail signé ", required: false },
    { label: "Organigramme", help: "Qui détient quoi" },
    { label: "relevé ubs", help: "doublon" },
    { label: "Prêt; contrat" },
  ] }, meta("sdocs-0001"), deps);
  assert.equal(row().staffDocs, [
    "Relevé UBS",
    "Attestation 3a",
    JSON.stringify({ label: "Bail à loyer", help: "Le bail signé", required: false }),
    JSON.stringify({ label: "Organigramme", help: "Qui détient quoi", required: true }),
    JSON.stringify({ label: "Prêt; contrat", required: true }),
  ].join("\n"));
  assert.deepEqual(done.summary.staffDocs, ["Relevé UBS", "Attestation 3a", "Bail à loyer", "Organigramme", "Prêt; contrat"], "labels only, no JSON");
  assert.deepEqual(done.summary.staffDocItems, [
    { label: "Relevé UBS", required: true },
    { label: "Attestation 3a", required: true },
    { label: "Bail à loyer", help: "Le bail signé", required: false },
    { label: "Organigramme", help: "Qui détient quoi", required: true },
    { label: "Prêt; contrat", required: true },
  ].map((d) => ({ ...d, confirmed: true, key: service.staffDocKey(d.label) })), "no flag sent: confirmed (as before)");
  // Legacy strings: stored exactly as before (a « ; » still splits when read).
  const legacy = await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: ["A; B", " C "] }, meta("sdocs-0002"), deps);
  assert.equal(row().staffDocs, "A; B\nC");
  assert.deepEqual(legacy.summary.staffDocs, ["A", "B", "C"]);
  // The return's documents carry the help and whether they are required.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [{ label: "Bail", help: "Le bail signé", required: false }, "Relevé UBS"] }, meta("sdocs-0003"), deps);
  const one = await staff.staffReturn(caseId, String(YEAR), deps);
  const bail = one.documents.find((d) => d.label === "Bail");
  assert.equal(bail?.help, "Le bail signé");
  assert.equal(bail?.required, false);
  const ubs = one.documents.find((d) => d.label === "Relevé UBS");
  assert.equal(ubs?.required, true);
  assert.match(ubs?.help || "", /Ark/, "a document without its own help gives the generic one");
  assert.ok(one.documents.every((d) => typeof d.required === "boolean"));
});

test("GET one return: documents with statuses and the answers", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-get" }, deps);
  const one = await staff.staffReturn(created.summary.caseId, String(YEAR), deps);
  assert.equal(one.caseId, created.summary.caseId);
  assert.ok(Array.isArray(one.documents));
  assert.ok(one.documents.every((d) => ["received", "office", "later", "na", "missing"].includes(d.status)));
  assert.equal(typeof one.answers, "object");
  await assert.rejects(staff.staffReturn("nope00000000", undefined, deps), /not_found/);
});

test("create: a shared address adopts only a couple's return; another client's is refused", async () => {
  const a = person();
  const first = await staff.createReturn({ ...a, sendInvitation: false }, { idempotencyKey: "create-key-coupleA" }, deps);
  const b = { ...person(), email: a.email };
  await assert.rejects(staff.createReturn({ ...b, sendInvitation: false }, { idempotencyKey: "create-key-coupleB" }, deps), /client_ref_conflict/);
  assert.equal(rows(first.summary.caseId)[0].clientRef, a.clientRef, "never overwritten");
  const couple = await staff.createReturn({ ...b, spouseRef: a.clientRef, sendInvitation: false }, { idempotencyKey: "create-key-coupleB2" }, deps);
  assert.equal(couple.adopted, true);
  assert.equal(couple.summary.caseId, first.summary.caseId);
  assert.equal(couple.summary.clientRef, a.clientRef);
  assert.equal(couple.summary.spouseRef, b.clientRef);
  const again = await staff.createReturn({ ...b, email: "b.own@example.ch", sendInvitation: false }, { idempotencyKey: "create-key-coupleB3" }, deps);
  assert.equal(again.summary.caseId, first.summary.caseId, "found by spouseRef");
});

test("link: a half-done e-mail change is finished by the retry (every year, every link)", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-halfdone" }, deps);
  const caseId = created.summary.caseId;
  const main = rows(caseId)[0];
  await mem.ports.tracker.upsert({ ...main, taxYear: YEAR - 1, trackerId: undefined, modifiedAt: undefined });
  const old = await access.issueLink({ caseId, emailHash: main.emailHash, scope: "edit", purpose: "invitation", ttlMs: DAY, locale: "fr" });
  // The first attempt changed the main year only, then failed.
  await mem.ports.tracker.upsert({ ...rows(caseId).find((r) => r.taxYear === YEAR)!, email: "moved@example.ch", emailHash: access.emailHash("moved@example.ch") });
  await staff.staffAction(caseId, "link", { email: "moved@example.ch" }, meta("link-halfdone-01"), deps);
  assert.ok(rows(caseId).length === 2 && rows(caseId).every((r) => r.email === "moved@example.ch" && r.emailHash === access.emailHash("moved@example.ch")));
  assert.equal(await access.readLink(tokenOf(old)), null);
});

test("remind: excluded clients and client-started drafts get nothing", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-excl" }, deps);
  const caseId = created.summary.caseId;
  const n = mails.length;
  await staff.staffAction(caseId, "exclude", { taxYear: YEAR }, meta("excl-0001"), deps);
  const excluded = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("excl-0002"), deps);
  assert.equal(excluded.extra?.sent, false);
  assert.equal(excluded.extra?.reason, "excluded");
  await staff.staffAction(caseId, "include", { taxYear: YEAR }, meta("excl-0003"), deps);
  await mem.ports.tracker.upsert({ ...rows(caseId)[0], state: "draft", source: "form" });
  const draft = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("excl-0004"), deps);
  assert.equal(draft.extra?.reason, "nothing_to_send");
  assert.equal(mails.length, n);
});

test("next year's return carries clientRef and spouseRef", async () => {
  const p = person();
  const prev = await deps.campaign.createInvitedReturn({ clientKey: "ck-carry", email: p.email, name: "CARRY Alex", language: "fr", taxYear: YEAR - 1, clientRef: "res.partner:7", spouseRef: "res.partner:8" });
  const next = await deps.campaign.createInvitedReturn({ clientKey: "ck-carry", email: p.email, name: "CARRY Alex", language: "fr", taxYear: YEAR, prefillFrom: prev });
  assert.equal(next.clientRef, "res.partner:7");
  assert.equal(next.spouseRef, "res.partner:8");
});

test("officeDocs: a document the office holds leaves the missing list and the reminder, stays listed for Cadence as office", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-office" }, deps);
  const caseId = created.summary.caseId;
  const row = rows(caseId)[0];
  const answers = { "start.arkDocs": [{ _id: "ark0001", label: "Relevé UBS" }, { _id: "ark0002", label: "Attestation 3a" }] };
  await writeSystemFile(storage, row, service.DRAFT_FILE, new TextEncoder().encode(JSON.stringify({ version: 1, savedAt: "", stepId: "start", answers, docStatus: {}, locale: "fr" })), "application/json");
  service.forgetCase(caseId);
  let one = await staff.staffReturn(caseId, String(YEAR), deps);
  assert.equal(one.documents.length, 2);
  const ubs = one.documents.find((d) => d.label === "Relevé UBS")!;
  assert.deepEqual((await service.refreshMissing(storage, await service.getCase(caseId))).labels, ["Relevé UBS", "Attestation 3a"]);

  await assert.rejects(staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: "x" }, meta("office-0002"), deps), /invalid_office_docs/);
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs.key, ubs.key] }, meta("office-0003"), deps);
  service.forgetCase(caseId);
  one = await staff.staffReturn(caseId, String(YEAR), deps);
  assert.equal(one.documents.find((d) => d.key === ubs.key)?.status, "office", "still listed for Cadence, held by the office");
  assert.deepEqual((await service.refreshMissing(storage, await service.getCase(caseId))).labels, ["Attestation 3a"], "the reminder stops asking");
  const info = await service.getCase(caseId);
  assert.deepEqual(service.officeKeys(await service.officeDocs(storage, info)), [ubs.key], "the client's form leaves it out");

  // Submitted: the missing list and the counts follow at once.
  await mem.ports.tracker.upsert({ ...rows(caseId)[0], state: "submitted", submittedAt: new Date().toISOString() });
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs.key] }, meta("office-0004"), deps);
  assert.equal(rows(caseId)[0].missingDocs, "Attestation 3a");
  assert.equal(staff.summarize(rows(caseId)[0]).closed, false);
  assert.equal(staff.summarize({ ...rows(caseId)[0], staffStatus: "Clos" }).closed, true, "staff status « Clos » closes it for the office");
  // The whole list, replaced: an empty list asks for it again.
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [] }, meta("office-0005"), deps);
  assert.equal(rows(caseId)[0].missingDocs, "Relevé UBS\nAttestation 3a");
});

test("received is one rule: an office-held line leaves the list, the Relancer preview and the counts, with no cron run, and is counted once", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-received" }, deps);
  const caseId = created.summary.caseId;
  const row = rows(caseId)[0];
  const answers = { "start.arkDocs": [{ _id: "ark0001", label: "Relevé UBS" }, { _id: "ark0002", label: "Attestation 3a" }] };
  await writeSystemFile(storage, row, service.DRAFT_FILE, new TextEncoder().encode(JSON.stringify({ version: 1, savedAt: "", stepId: "start", answers, docStatus: {}, locale: "fr" })), "application/json");
  await mem.ports.tracker.upsert({ ...row, state: "submitted", submittedAt: new Date(clock - 10 * DAY).toISOString() });
  service.forgetCase(caseId);
  const keys = (await staff.staffReturn(caseId, String(YEAR), deps)).documents.map((d) => d.key);
  const [ubs, att] = [keys.find((k) => k.endsWith(":ark0001"))!, keys.find((k) => k.endsWith(":ark0002"))!];
  const counts = () => ({ received: rows(caseId)[0].docsReceived, missing: rows(caseId)[0].missingDocs });

  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs] }, meta("recv-0001"), deps);
  assert.deepEqual(counts(), { received: 1, missing: "Attestation 3a" }, "recounted by the action itself");

  // A client file with the line's code AND the office key on the same line: counted once.
  const info = await service.getCase(caseId);
  const folder = await storage.ensureSubfolder(info.main.driveId, info.main.folderId, "04 Comptes et placements");
  const bytes = new TextEncoder().encode("%PDF-1.4\n%%EOF");
  await storage.putFile(info.main.driveId, folder, `[${docCode(ubs)}] Relevé UBS - ubs.pdf`, bytes, "application/pdf");
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs] }, meta("recv-0002"), deps);
  assert.equal(counts().received, 1, "file + office key = one received line");

  // The Relancer preview reads the same calculation: the last line held by the office -> nothing missing.
  await mem.ports.tracker.setStatus(rows(caseId)[0].trackerId!, "En cours"); // a staff choice: the app never overrides it
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs, att] }, meta("recv-0003"), deps);
  assert.deepEqual(counts(), { received: 2, missing: "" });
  const before = mails.length;
  const remind = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("recv-0004"), deps);
  assert.equal(remind.extra?.reason, "nothing_missing");
  assert.equal(mails.length, before, "no mail");

  // staffDocs recounts a submitted return too: a new required line is missing at once.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: ["Décompte du notaire"] }, meta("recv-0005"), deps);
  assert.match(rows(caseId)[0].missingDocs || "", /Décompte du notaire/);
  assert.equal(rows(caseId)[0].docsExpected, 3);
});

test("missingDocuments is gone: one calculation (currentDocs) feeds the list, the counts and the mails", () => {
  assert.equal("missingDocuments" in service, false);
});

// ---- office pre-fill (questions + prefill) ------------------------------------------------------------

async function withDraft(key: string, answers: Record<string, unknown>, filledBy?: Record<string, string>) {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: key }, deps);
  const caseId = created.summary.caseId;
  const row = rows(caseId)[0];
  const draft = { version: 1, savedAt: "2020-01-01T00:00:00.000Z", stepId: "regime", answers: { ...answers, "start.email": row.email }, docStatus: { x1: "later" }, locale: "fr", ...(filledBy ? { filledBy } : {}) };
  await writeSystemFile(storage, row, service.DRAFT_FILE, new TextEncoder().encode(JSON.stringify(draft)), "application/json");
  service.forgetCase(caseId);
  return caseId;
}
const storedDraft = async (caseId: string) => {
  service.forgetCase(caseId);
  return (await service.readDraft(storage, await service.getCase(caseId)))!;
};
const prefill = (caseId: string, body: Record<string, unknown>, key: string, hash = "h") => staff.staffAction(caseId, "prefill", { taxYear: YEAR, by: "Sam", ...body }, meta(key, hash), deps);
const refusedWith = (code: string, status: number) => (e: unknown) => (e as { code: string; status: number }).code === code && (e as { status: number }).status === status;
const BASE = { "start.years": [String(YEAR)], "start.household": "single", "start.canton": "GE", "start.commune": "Genève", "start.communeBfs": "6621", "start.firstName": "Alex", "start.phone": "+41 22 000 00 00" };

test("GET one return: questions the client sees now, French labels, hidden and server-owned ones absent", async () => {
  const caseId = await withDraft("create-key-questions", BASE);
  const { questions } = await staff.staffReturn(caseId, String(YEAR), deps);
  const ids = questions.map((q) => q.id);
  const first = questions.find((q) => q.id === "start.firstName")!;
  assert.equal(first.kind, "field");
  assert.equal(first.label, "Prénom");
  assert.equal(first.step, "start");
  assert.equal(first.stepTitle, "Pour commencer");
  assert.equal((first as { required?: boolean }).required, true);
  const household = questions.find((q) => q.id === "start.household") as { options?: { value: string; label: string }[] };
  assert.ok(household.options?.some((o) => o.value === "couple"));
  for (const absent of ["start.spouseFirstName", "start.communeBfs", "start.arkPrefilled", "start.arkDocs", "start.email", "base.taxNumber", "work.employers"]) assert.ok(!ids.includes(absent), absent);
  assert.ok(ids.includes("start.commune") && ids.includes("router.items"));
  // A couple: the spouse's questions appear; groups list their visible row fields.
  const couple = await withDraft("create-key-questions2", { ...BASE, "start.household": "couple", "router.items": ["employed"] });
  const qs = (await staff.staffReturn(couple, String(YEAR), deps)).questions;
  assert.ok(qs.some((q) => q.id === "start.spouseFirstName"));
  const employers = qs.find((q) => q.id === "work.employers") as { kind: string; fields: { id: string }[]; maxRows: number };
  assert.equal(employers.kind, "group");
  assert.ok(employers.fields.some((f) => f.id === "name") && !employers.fields.some((f) => f.id === "carried"));
  assert.ok(employers.maxRows > 0);
});

test("GET one return: pages to read — tabs of the form's screens, labels and values in the asked language, answered questions only", async () => {
  const answers = {
    ...BASE,
    "router.items": ["employed", "p3a"],
    "work.employers": [{ _id: "emp1abcd", name: "Acme SA" }],
    "work.actualCosts": "no",
  };
  const caseId = await withDraft("create-key-pages", answers);
  const { pages } = await staff.staffReturn(caseId, String(YEAR), deps);
  assert.deepEqual(pages.map((p) => p.id), ["situation", "income", "deductions"], "an empty tab (no fortune answered) is left out");
  const situation = pages[0];
  assert.equal(situation.title, "Situation");
  const start = situation.sections.find((s) => s.id === "start")!;
  assert.equal(start.title, "Pour commencer");
  const fields = start.items.filter((i) => i.kind === "field") as StaffPageField[];
  const household = fields.find((f) => f.id === "start.household")!;
  assert.equal(household.label, "Vous remplissez pour…");
  assert.notEqual(household.value, "single", "an option shows its label");
  assert.equal(household.valid, true);
  const ids = fields.map((f) => f.id);
  for (const absent of ["start.email", "start.communeBfs", "start.spouseFirstName", "start.arkPrefilled"]) assert.ok(!ids.includes(absent), absent);
  const income = pages.find((p) => p.id === "income")!;
  const work = income.sections[0];
  const employers = work.items.find((i) => i.id === "work.employers") as StaffPageGroup;
  assert.equal(employers.kind, "group");
  assert.equal(employers.rows.length, 1);
  assert.equal(employers.rows[0].title, "Acme SA");
  assert.deepEqual(employers.rows[0].fields, [], "the row title is not repeated under it");
  const costs = work.items.find((i) => i.id === "work.actualCosts") as StaffPageField;
  assert.equal(costs.value, "Non");
  const deductions = pages.find((p) => p.id === "deductions")!;
  assert.deepEqual(deductions.sections[0].items.map((i) => [i.label, (i as StaffPageField).value]), [["Déductions et autres", "3e pilier A"]]);
  const blankRow = staff.staffPages({ ...answers, "work.employers": [{ _id: "emp1abcd", name: "Acme SA" }, { _id: "emp2abcd" }] }).find((p) => p.id === "income")!;
  assert.equal((blankRow.sections[0].items[0] as StaffPageGroup).rows.length, 1, "a row with nothing answered is left out");
  // In English on request.
  const english = staff.staffPages(answers, "en");
  assert.equal(english[0].title, "Situation");
  assert.equal(english.find((p) => p.id === "income")!.title, "Income");
  assert.equal((english.find((p) => p.id === "income")!.sections[0].items.find((i) => i.id === "work.actualCosts") as StaffPageField).value, "No");
});

test("pages: every screen with questions belongs to a tab (none silently dropped)", () => {
  const placed = new Set(staff.STAFF_PAGES.flatMap((p) => p.steps));
  for (const step of schema.STEPS) if (!step.special) assert.ok(placed.has(step.id), step.id);
});

test("prefill: writes as an office session, only changed answers marked with by; hidden ones reported", async () => {
  const caseId = await withDraft("create-key-prefill", BASE, { "start.firstName": "Anne" });
  const result = await prefill(caseId, { answers: { "start.phone": "+41 22 000 00 00", "start.commune": "Carouge", "start.spouseFirstName": "Kim", "work.employers": [{ name: "Acme SA" }] } }, "prefill-0001");
  assert.equal(result.replayed, false);
  const out = result.extra!.prefill as { written: string[]; unchanged: string[]; hidden: string[] };
  assert.deepEqual(out.written.sort(), ["start.commune", "start.spouseFirstName", "work.employers"]);
  assert.deepEqual(out.unchanged, ["start.phone"]);
  assert.deepEqual(out.hidden.sort(), ["start.spouseFirstName", "work.employers"]);
  const draft = await storedDraft(caseId);
  assert.deepEqual(draft.filledBy, { "start.firstName": "Anne", "start.commune": "Sam", "start.spouseFirstName": "Sam", "work.employers": "Sam" });
  assert.equal(draft.answers["start.commune"], "Carouge");
  assert.equal(draft.answers["start.communeBfs"], undefined, "the BFS number of the old commune goes");
  assert.equal(draft.answers["start.email"], rows(caseId)[0].email);
  assert.equal(draft.stepId, "regime");
  assert.deepEqual(draft.docStatus, { x1: "later" });
  assert.notEqual(draft.savedAt, "2020-01-01T00:00:00.000Z");
  const employers = draft.answers["work.employers"] as { _id: string; name: string }[];
  assert.equal(employers.length, 1);
  assert.match(employers[0]._id, /^[a-z0-9]{6,24}$/);
  // A row given with its stored _id keeps it (and its carried mark); a new row gets a new id.
  const again = await prefill(caseId, { answers: { "work.employers": [{ _id: employers[0]._id, name: "Acme SA" }, { name: "Beta SA" }] } }, "prefill-0002");
  assert.deepEqual((again.extra!.prefill as { written: string[] }).written, ["work.employers"]);
  const two = (await storedDraft(caseId)).answers["work.employers"] as { _id: string; name: string }[];
  assert.equal(two[0]._id, employers[0]._id);
  assert.equal(two[1].name, "Beta SA");
  assert.notEqual(two[1]._id, employers[0]._id);
});

test("prefill: unknown, hidden, server-owned, the address, bad or empty values refused all or nothing", async () => {
  const caseId = await withDraft("create-key-prefill-bad", BASE);
  const before = await storedDraft(caseId);
  const bad = { "start.commune": "Carouge", "nope.field": "x", "start.communeBfs": "6608", "start.arkDocs": [{ label: "x" }], "start.email": "x@example.ch", "start.phone": "abc", "start.firstName": " ", "work.employers": [{ name: "Acme", salary: "1" }] };
  await assert.rejects(prefill(caseId, { answers: bad }, "prefill-bad-1"), (e: unknown) => {
    const err = e as { code: string; status: number; detail: { fields: { id: string; error: string }[] } };
    assert.equal(err.code, "invalid_answers");
    assert.equal(err.status, 400);
    assert.deepEqual(Object.fromEntries(err.detail.fields.map((f) => [f.id, f.error])), {
      "nope.field": "unknown",
      "start.communeBfs": "not_allowed",
      "start.arkDocs": "not_allowed",
      "start.email": "not_allowed",
      "start.phone": "invalid_phone",
      "start.firstName": "empty",
      "work.employers[0].salary": "unknown",
    });
    return true;
  });
  for (const answers of [{}, [], "x", null]) await assert.rejects(prefill(caseId, { answers }, `prefill-bad-${JSON.stringify(answers)}`), refusedWith("invalid_answers", 400));
  assert.deepEqual(await storedDraft(caseId), before, "nothing written");
});

test("prefill: refused without by, closed for the office, submitted, unknown; replay writes once", async () => {
  const caseId = await withDraft("create-key-prefill-refuse", BASE);
  const answers = { "start.phone": "+41 79 111 11 11" };
  await assert.rejects(prefill(caseId, { answers, by: "" }, "pr-1"), refusedWith("invalid_by", 400));
  await assert.rejects(prefill(caseId, { answers, by: undefined }, "pr-2"), refusedWith("invalid_by", 400));
  await assert.rejects(prefill("nosuchcase1", { answers }, "pr-3"), refusedWith("not_found", 404));

  const first = await prefill(caseId, { answers }, "pr-4", "p1");
  assert.deepEqual((first.extra!.prefill as { written: string[] }).written, ["start.phone"]);
  const saved = await storedDraft(caseId);
  const replay = await prefill(caseId, { answers }, "pr-4", "p1");
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.extra!.prefill, { written: [], unchanged: ["start.phone"], hidden: [] });
  assert.deepEqual(await storedDraft(caseId), saved, "a replay writes nothing");
  await assert.rejects(prefill(caseId, { answers: { "start.phone": "+41 79 222 22 22" } }, "pr-4", "p2"), refusedWith("idempotency_conflict", 409));

  // Staff columns: set on the row itself, as in assist.test.ts.
  const row = rows(caseId)[0];
  row.staffStatus = "Clos";
  await assert.rejects(prefill(caseId, { answers }, "pr-5"), refusedWith("case_closed", 409));
  row.staffStatus = undefined;
  row.state = "submitted";
  await assert.rejects(prefill(caseId, { answers }, "pr-6"), refusedWith("already_submitted", 409));
  assert.deepEqual(await storedDraft(caseId), saved);
});

// ---- office lines confirmed by a person (Sam, 2026-12-07) ----------------------------------------------

/** A submitted return with an empty draft (no checklist line of its own), last mail 10 days ago. */
async function submittedCase(key: string) {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: key }, deps);
  const caseId = created.summary.caseId;
  const row = rows(caseId)[0];
  await writeSystemFile(storage, row, service.DRAFT_FILE, new TextEncoder().encode(JSON.stringify({ version: 1, savedAt: "", stepId: "start", answers: {}, docStatus: {}, locale: "fr" })), "application/json");
  await mem.ports.tracker.upsert({ ...row, state: "submitted", submittedAt: new Date(clock - 10 * DAY).toISOString() });
  service.forgetCase(caseId);
  return caseId;
}
const clientLabels = async (caseId: string) => {
  service.forgetCase(caseId);
  const draft = await service.syncStaffDocs(storage, await service.getCase(caseId));
  return ((draft?.answers["start.arkDocs"] as { label: string }[] | undefined) || []).map((r) => r.label);
};
const staffDocsOf = (r: ReturnRecord) => staff.summarize(r).staffDocItems;
const UBS = "Relevé UBS";
const NOTAIRE = "Décompte du notaire";

test("office lines: an unconfirmed line stays off the client's list and the missing count; a line without the flag stays visible; the office sees confirmed", async () => {
  const caseId = await submittedCase("create-key-unconf");
  const row = () => rows(caseId)[0];
  await assert.rejects(staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [{ label: "A", confirmed: "no" }] }, meta("unconf-bad"), deps), /invalid_staff_docs/);
  const done = await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }] }, meta("unconf-0001"), deps);
  assert.equal(row().staffDocs, `${UBS}\n${JSON.stringify({ label: NOTAIRE, required: true, confirmed: false })}`);
  assert.deepEqual(done.summary.staffDocItems.map((d) => [d.label, d.confirmed, d.key]), [[UBS, true, service.staffDocKey(UBS)], [NOTAIRE, false, service.staffDocKey(NOTAIRE)]]);
  // Client side: the status page's list, the missing list and the counts know only the confirmed line.
  assert.deepEqual(await clientLabels(caseId), [UBS]);
  assert.equal(row().missingDocs, UBS);
  assert.equal(row().docsExpected, 1);
  assert.deepEqual((await service.refreshMissing(storage, await service.getCase(caseId))).labels, [UBS]);
  // Office side: both, each saying whether a person confirmed it.
  const one = await staff.staffReturn(caseId, String(YEAR), deps);
  assert.deepEqual(one.documents.map((d) => [d.label, d.confirmed]), [[UBS, true], [NOTAIRE, false]]);
  // A legacy line (no flag) sent back unconfirmed stays confirmed: once shown, only dropping it takes it away.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [{ label: UBS, confirmed: false }, { label: NOTAIRE, confirmed: false }] }, meta("unconf-0002"), deps);
  assert.deepEqual(await clientLabels(caseId), [UBS]);
  assert.deepEqual(staffDocsOf(row()).map((d) => d.confirmed), [true, false]);
});

test("remindPreview: exactly what remind would send (unconfirmed lines flagged), nothing sent nor written; remind confirms only the kept lines, only when it sends", async () => {
  const caseId = await submittedCase("create-key-preview");
  const row = () => rows(caseId)[0];
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }] }, meta("prev-0001"), deps);
  const [ubs, notaire] = [service.staffDocKey(UBS), service.staffDocKey(NOTAIRE)];
  const before = { mails: mails.length, row: JSON.stringify(row()) };
  const preview = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR }, meta("prev-0002"), deps);
  assert.deepEqual(preview.extra, {
    documents: [{ key: ubs, label: UBS, unconfirmed: false }, { key: notaire, label: NOTAIRE, unconfirmed: true }],
    version: preview.extra?.version,
    kind: "missing",
    sendable: true,
    to: row().email,
  });
  assert.equal(mails.length, before.mails, "the preview sends nothing");
  assert.equal(JSON.stringify(row()), before.row, "nor writes anything (counters, missing list, lines)");

  // The office holds UBS: only the unconfirmed line is still to come. Without confirmDocs it does not count.
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs] }, meta("prev-0003"), deps);
  const alone = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR }, meta("prev-0004"), deps);
  assert.deepEqual(alone.extra?.documents, [{ key: notaire, label: NOTAIRE, unconfirmed: true }], "received by the office: not listed");
  assert.equal(row().staffStatus, "Dossier complet", "no confirmed line missing: complete");
  assert.equal(alone.extra?.sendable, false);
  assert.equal(alone.extra?.reason, "closed");
  const plain = await staff.staffAction(caseId, "remind", { taxYear: YEAR }, meta("prev-0005"), deps);
  assert.deepEqual([plain.extra?.sent, plain.extra?.reason], [false, "closed"], "preview and remind agree");
  const bogus = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR, confirmDocs: ["ark-doc:stf000000000000"] }, meta("prev-0005b"), deps);
  assert.deepEqual([bogus.extra?.sendable, bogus.extra?.reason], [false, "nothing_missing"], "a key of no unconfirmed line counts for nothing");
  assert.equal(staffDocsOf(row())[1].confirmed, false, "remind without confirmDocs confirms nothing");
  const kept = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR, confirmDocs: [notaire] }, meta("prev-0006"), deps);
  assert.equal(kept.extra?.sendable, true, "with the line kept, the preview says it would send");
  await assert.rejects(staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: "x" }, meta("prev-bad"), deps), /invalid_confirm_docs/);

  // Sent with the line kept (and keys that match no unconfirmed line): confirmed, counted, no list in the mail.
  const body = { taxYear: YEAR, confirmDocs: [notaire, "ark-doc:stf000000000000", ubs] };
  const sent = await staff.staffAction(caseId, "remind", body, meta("prev-0007"), deps);
  assert.deepEqual([sent.extra?.sent, sent.extra?.kind], [true, "missing"]);
  assert.equal(mails.length, before.mails + 1);
  assert.doesNotMatch(mails.at(-1)!.html, new RegExp(NOTAIRE), "the mail lists no document");
  assert.deepEqual(staffDocsOf(row()).map((d) => d.confirmed), [true, true]);
  assert.deepEqual(await clientLabels(caseId), [UBS, NOTAIRE], "the client sees it now");
  assert.equal(row().missingDocs, NOTAIRE);
  assert.equal(row().missingRemindersSent, 1);
  assert.equal(row().staffStatus, "Documents manquants", "reopened by the kept line");
  const replay = await staff.staffAction(caseId, "remind", body, meta("prev-0007"), deps);
  assert.equal(replay.replayed, true);
  assert.equal(mails.length, before.mails + 1, "a retry sends nothing more");

  // Too soon: nothing sent, so nothing confirmed.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, NOTAIRE, { label: "Bail", confirmed: false }] }, meta("prev-0008"), deps);
  const bail = service.staffDocKey("Bail");
  const soonPreview = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR, confirmDocs: [bail] }, meta("prev-0009"), deps);
  assert.deepEqual([soonPreview.extra?.sendable, soonPreview.extra?.reason], [false, "too_soon"]);
  assert.ok(soonPreview.extra?.nextAt);
  const soon = await staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: [bail] }, meta("prev-0010"), deps);
  assert.deepEqual([soon.extra?.sent, soon.extra?.reason, soon.extra?.nextAt], [false, "too_soon", soonPreview.extra?.nextAt]);
  assert.equal(staffDocsOf(row())[2].confirmed, false, "too_soon: the line stays unconfirmed");
  assert.deepEqual(await clientLabels(caseId), [UBS, NOTAIRE]);
  assert.equal(mails.length, before.mails + 1);
});

test("undo and drop: a receipt left out of officeDocs is to come again everywhere; a dropped line clears nothing else and its officeDocs key is harmless", async () => {
  const caseId = await submittedCase("create-key-undo");
  const row = () => rows(caseId)[0];
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }, "Attestation 3a"] }, meta("undo-0001"), deps);
  const [ubs, notaire, att] = [UBS, NOTAIRE, "Attestation 3a"].map((l) => service.staffDocKey(l));
  const officeKeys = async () => service.officeKeys(await service.officeDocs(storage, await service.getCase(caseId)));
  const previewKeys = async (k: string) => ((await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR }, meta(k), deps)).extra?.documents as { key: string }[]).map((d) => d.key);

  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [ubs, notaire] }, meta("undo-0002"), deps);
  assert.equal(row().missingDocs, "Attestation 3a");
  assert.deepEqual(await previewKeys("undo-0003"), [att]);
  // Undo of the UBS receipt: the whole list sent again without it.
  await staff.staffAction(caseId, "officeDocs", { taxYear: YEAR, officeDocs: [notaire] }, meta("undo-0004"), deps);
  assert.deepEqual(await officeKeys(), [notaire], "back on the client's to-do (no longer office-held)");
  assert.equal(row().missingDocs, `${UBS}\nAttestation 3a`, "back in the missing list");
  assert.equal(row().docsReceived, 0, "the unconfirmed line never counts, received or not");
  assert.deepEqual(await previewKeys("undo-0005"), [ubs, att], "back in the reminder");
  assert.equal((await staff.staffReturn(caseId, String(YEAR), deps)).documents.find((d) => d.key === ubs)?.status, "missing");

  // Drop the unconfirmed line (staffDocs without it): the rest is untouched, its officeDocs key is harmless.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, "Attestation 3a"] }, meta("undo-0006"), deps);
  const docs = (await staff.staffReturn(caseId, String(YEAR), deps)).documents;
  assert.deepEqual(docs.map((d) => [d.key, d.status, d.confirmed]), [[ubs, "missing", true], [att, "missing", true]]);
  assert.equal(row().missingDocs, `${UBS}\nAttestation 3a`);
  assert.equal(row().docsExpected, 2);
  assert.deepEqual(await clientLabels(caseId), [UBS, "Attestation 3a"]);
  assert.deepEqual(await previewKeys("undo-0007"), [ubs, att]);
});

test("remind: a mail that fails to go confirms nothing (the kept lines go back to unconfirmed and out of the counts)", async () => {
  const caseId = await submittedCase("create-key-sendfail");
  const row = () => rows(caseId)[0];
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }] }, meta("fail-0001"), deps);
  const saved = deps.campaign.sendMail;
  deps.campaign.sendMail = async () => {
    throw new Error("graph down");
  };
  try {
    await assert.rejects(staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: [service.staffDocKey(NOTAIRE)] }, meta("fail-0002"), deps), /graph down/);
  } finally {
    deps.campaign.sendMail = saved;
  }
  assert.equal(staffDocsOf(row())[1].confirmed, false);
  assert.deepEqual(await clientLabels(caseId), [UBS]);
  assert.equal(row().missingDocs, UBS);
  assert.equal(row().missingRemindersSent || 0, 0);
  // The retry with the same key, mail working: sent and confirmed.
  const retry = await staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: [service.staffDocKey(NOTAIRE)] }, meta("fail-0002"), deps);
  assert.equal(retry.extra?.sent, true);
  assert.equal(staffDocsOf(row())[1].confirmed, true);
});

test("remind listVersion: the list seen in the preview is the list sent; any key or label change -> list_changed, nothing confirmed nor sent", async () => {
  const caseId = await submittedCase("create-key-version");
  const row = () => rows(caseId)[0];
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }] }, meta("ver-0001"), deps);
  const notaire = service.staffDocKey(NOTAIRE);
  const preview = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR }, meta("ver-0002"), deps);
  const version = String(preview.extra?.version);
  assert.match(version, /^[0-9a-f]{16}$/);
  const same = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR, confirmDocs: [notaire] }, meta("ver-0003"), deps);
  assert.equal(same.extra?.version, version, "computed without confirmDocs: the same list, the same version");
  await assert.rejects(staff.staffAction(caseId, "remind", { taxYear: YEAR, listVersion: 3 }, meta("ver-bad"), deps), /invalid_list_version/);

  const before = { mails: mails.length, row: JSON.stringify(row()) };
  const refusedUnchanged = async (key: string, why: string) => {
    const r = await staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: [notaire], listVersion: version }, meta(key), deps);
    assert.deepEqual([r.extra?.sent, r.extra?.kind, r.extra?.reason], [false, "missing", "list_changed"], why);
    assert.equal(mails.length, before.mails, `${why}: nothing sent`);
    assert.equal(staffDocsOf(row()).find((d) => d.key === notaire)?.confirmed ?? false, false, `${why}: nothing confirmed`);
    assert.equal(row().missingRemindersSent || 0, 0, `${why}: no counter`);
  };
  // A line added, removed, relabelled between the preview and the send.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }, { label: "Bail", confirmed: false }] }, meta("ver-0004"), deps);
  await refusedUnchanged("ver-0005", "added");
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [{ label: NOTAIRE, confirmed: false }] }, meta("ver-0006"), deps);
  await refusedUnchanged("ver-0007", "removed");
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: ["Relevé UBS 2025", { label: NOTAIRE, confirmed: false }] }, meta("ver-0008"), deps);
  await refusedUnchanged("ver-0009", "relabelled");
  // The refusal is not remembered: the same key, the list back as seen, sends.
  await staff.staffAction(caseId, "staffDocs", { taxYear: YEAR, staffDocs: [UBS, { label: NOTAIRE, confirmed: false }] }, meta("ver-0010"), deps);
  const sent = await staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: [notaire], listVersion: version }, meta("ver-0009"), deps);
  assert.deepEqual([sent.extra?.sent, sent.extra?.kind], [true, "missing"]);
  assert.equal(mails.length, before.mails + 1);
  assert.equal(staffDocsOf(row()).find((d) => d.key === notaire)?.confirmed, true);
  const replay = await staff.staffAction(caseId, "remind", { taxYear: YEAR, confirmDocs: [notaire], listVersion: version }, meta("ver-0009"), deps);
  assert.deepEqual([replay.replayed, replay.extra?.sent], [true, true]);
  assert.equal(mails.length, before.mails + 1, "replay sends nothing");
  // The confirmed state alone does not change the list's version.
  assert.equal((await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR }, meta("ver-0011"), deps)).extra?.version, version);
});

test("remind with an empty document list: the invitation goes (with or without listVersion)", async () => {
  const created = await staff.createReturn({ ...person(), sendInvitation: false }, { idempotencyKey: "create-key-empty" }, deps);
  const caseId = created.summary.caseId;
  await writeSystemFile(storage, rows(caseId)[0], service.DRAFT_FILE, new TextEncoder().encode(JSON.stringify({ version: 1, savedAt: "", stepId: "start", answers: {}, docStatus: {}, locale: "fr" })), "application/json");
  service.forgetCase(caseId);
  const preview = await staff.staffAction(caseId, "remindPreview", { taxYear: YEAR }, meta("empty-0001"), deps);
  assert.deepEqual([preview.extra?.documents, preview.extra?.kind, preview.extra?.sendable], [[], "invitation", true]);
  const n = mails.length;
  const sent = await staff.staffAction(caseId, "remind", { taxYear: YEAR, listVersion: preview.extra?.version }, meta("empty-0002"), deps);
  assert.deepEqual([sent.extra?.sent, sent.extra?.kind], [true, "invitation"]);
  assert.equal(mails.length, n + 1);
});

test("staff limit: a stranger naming Cadence's key id cannot use up Cadence's quota", async () => {
  const secret = "tax-secret-tax-secret-tax-secret-0123456";
  const keys = new Map([["cadence", secret]]);
  const pathname = "/api/tax-questionnaire/staff/returns";
  let n = 0;
  const request = (address: string, signed: boolean, now: number) => {
    const ts = String(now);
    const nonce = `limit${String(++n).padStart(12, "0")}`;
    const signature = signed ? signRequest(secret, "GET", pathname, ts, nonce, "") : "forged";
    return new Request(`https://tax.ark-fid.ch${pathname}`, { method: "GET", headers: { "x-forwarded-for": address, "x-kyc-key-id": "cadence", "x-kyc-timestamp": ts, "x-kyc-nonce": nonce, "x-kyc-signature": signature } });
  };
  const now = Date.now();
  // More unsigned requests than either limit, all naming the real key id, from one address.
  let last = await admitStaffRequest(request("198.51.100.9", false, now), keys, "limit-test", now);
  assert.deepEqual(last, { ok: false, status: 401, error: "unauthorized" });
  for (let i = 0; i < STAFF_MAX_PER_ADDRESS + 50; i++) last = await admitStaffRequest(request("198.51.100.9", false, now), keys, "limit-test", now);
  assert.equal(last.ok, false);
  assert.equal(!last.ok && last.status, 429, "the stranger's own address is limited");
  assert.ok(!last.ok && (last.retryAfterSeconds || 0) > 0);
  // Cadence, from its own address, is untouched: its whole quota is still there, then 429.
  for (let i = 0; i < STAFF_MAX_PER_KEY; i++) {
    const ok = await admitStaffRequest(request("203.0.113.20", true, now), keys, "limit-test", now);
    assert.equal(ok.ok, true, `signed request ${i + 1}`);
  }
  const over = await admitStaffRequest(request("203.0.113.20", true, now), keys, "limit-test", now);
  assert.equal(!over.ok && over.status, 429, "the quota counts signed requests");
  // The KYC and tax APIs do not share counters.
  assert.equal((await admitStaffRequest(request("203.0.113.20", true, now), keys, "limit-test-other", now)).ok, true);
});

test("staff body: reading stops at the cap, whatever the declared length", async () => {
  const secret = "tax-secret-tax-secret-tax-secret-0123456";
  const ts = String(Date.now());
  let pulled = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      if (pulled > 4000) controller.close();
      else controller.enqueue(new Uint8Array(64 * 1024).fill(97));
    },
  });
  const pathname = "/api/tax-questionnaire/staff/returns";
  const r = new Request(`https://tax.ark-fid.ch${pathname}`, { method: "POST", body: endless, duplex: "half", headers: { "x-kyc-key-id": "cadence", "x-kyc-timestamp": ts, "x-kyc-nonce": "bodycapnonce00001", "x-kyc-signature": "x" } } as RequestInit);
  const refused = await verifyStaffRequest(r, new Map([["cadence", secret]]));
  assert.equal(!refused.ok && refused.status, 413);
  assert.ok(pulled < 40, `reading stopped near the cap (${pulled} chunks of 64 KiB pulled)`);
});
