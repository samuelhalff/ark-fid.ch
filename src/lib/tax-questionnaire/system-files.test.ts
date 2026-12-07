import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

process.env.TAX_QF_STORAGE = "mock";
process.env.TAX_QF_MOCK_DIR = mkdtempSync(path.join(os.tmpdir(), "tqf-system-"));
process.env.TAX_QF_TOKEN_SECRET = "test-secret-0123456789abcdef0123456789abcdef";

const { getStorage } = await import("./server/storage.ts");
const { memoryPorts, setPortsForTests } = await import("./server/sharepoint-registry.ts");
const service = await import("./server/service.ts");
const { readSystemFile, writeSystemFile } = await import("./server/system-files.ts");
const { applyFolder, countFiles, jsonUrlRepair, planFolder } = await import("./server/system-split.ts");
const { checklistFor } = await import("./logic.ts");
type Storage = ReturnType<typeof getStorage>;
type Info = Awaited<ReturnType<typeof service.getCase>>;

const YEAR = String(new Date().getFullYear() - 1);
const storage = getStorage();
const mem = memoryPorts();
setPortsForTests(mem.ports);
const enc = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const dec = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b) : null);

let seq = 0;
const answers = (email: string, extra: Record<string, unknown> = {}) => ({
  "start.years": [YEAR], "start.household": "single", "start.canton": "GE", "start.commune": "Genève", "start.firstName": "Sys", "start.lastName": `Tem${seq}`, "start.email": email,
  "start.phone": "+41 22 000 00 00", "start.status": "first", "regime.residence": "ch", "regime.lumpSum": "no", "regime.sourceTax": "no",
  "router.items": ["employed"], "work.employers": [{ _id: "emp00001", name: "Acme SA" }], ...extra,
});
const allLater = (a: Record<string, unknown>) => Object.fromEntries(checklistFor(a).map((i) => [i.key, "later"]));

async function newCase(submit = false): Promise<{ info: Info; answers: Record<string, unknown> }> {
  seq++;
  const email = `sys${seq}@example.com`;
  const a = answers(email);
  const created = await service.createCase(storage, { identity: { email, firstName: "Sys", lastName: `Tem${seq}` }, locale: "fr", answers: a });
  if (submit) await service.finalizeSubmission(storage, await service.getCase(created.caseId), { locale: "fr", answers: a, docStatus: allLater(a), privacyAccepted: true, certified: true, submitKey: `syskey${String(seq).padStart(4, "0")}` });
  service.forgetCase(created.caseId);
  return { info: await service.getCase(created.caseId), answers: a };
}

/** Puts a case back as it was before `_system`: every own file at its legacy place, no `_system/`. */
async function toLegacy(info: Info) {
  const { driveId, folderId } = info.main;
  const sys = await storage.findSubfolder(driveId, folderId, "_system");
  if (!sys) return;
  for (const f of await storage.listFiles(driveId, sys)) {
    const parent = f.folder === "" ? folderId : await storage.ensureSubfolder(driveId, folderId, f.folder);
    await storage.moveFile(driveId, f.id, parent);
  }
  await storage.deleteFile(driveId, sys);
}

const snapshot = async (info: Info) => {
  const { driveId, folderId } = info.main;
  const sys = await storage.findSubfolder(driveId, folderId, "_system");
  const own = (await storage.listFiles(driveId, folderId)).filter((f) => f.folder !== "_system").map((f) => `${f.folder}/${f.name}#${f.id}`);
  const inSys = sys ? (await storage.listFiles(driveId, sys)).map((f) => `_system:${f.folder}/${f.name}#${f.id}`) : [];
  return [...own, ...inSys].sort();
};

test("new writes land in _system: draft, office receipts, Ark notes, events, json of the submission; Excel and PDF stay in « Envoi … »", async () => {
  const { info } = await newCase(true);
  const { driveId, folderId } = info.main;
  const root = await storage.listFiles(driveId, folderId);
  assert.ok(!root.some((f) => f.folder === "" && f.name === service.DRAFT_FILE), "no draft at the root");
  assert.ok(!root.some((f) => f.folder === "_events"), "no _events at the root");
  const sys = (await storage.findSubfolder(driveId, folderId, "_system"))!;
  const inSys = await storage.listFiles(driveId, sys);
  assert.ok(inSys.some((f) => f.folder === "" && f.name === service.DRAFT_FILE));
  assert.ok(inSys.some((f) => f.folder === "_events"), "events in _system/_events");
  assert.deepEqual(inSys.filter((f) => f.folder.startsWith("Envoi ")).map((f) => f.name).sort(), ["consent.json", "etat.json", "questionnaire.json"]);
  const envoi = root.filter((f) => f.folder.startsWith("Envoi ")).map((f) => f.name.split(".").pop()).sort();
  assert.deepEqual(envoi, ["pdf", "xlsx"], "only the documents of the send stay");

  const key = checklistFor(answers("x@example.com"))[0].key;
  await service.setOfficeDocs(storage, info, Number(YEAR), [key]);
  assert.ok((await storage.listFiles(driveId, sys)).some((f) => f.name === service.OFFICE_DOCS_FILE));
  assert.ok(!(await storage.listFiles(driveId, folderId)).some((f) => f.folder === "" && f.name === service.OFFICE_DOCS_FILE), "never at the root again");
});

test("_system is never a client document: not flagged, not counted, not in the uploads, not in the checklist", async () => {
  const { info } = await newCase(true);
  assert.deepEqual(await service.listUploads(storage, info), []);
  const { docs } = await service.refreshMissing(storage, info);
  assert.ok(docs.every((d) => d.files.length === 0), "no _system file attached to a line");
  assert.equal(await storage.findSubfolder(info.main.driveId, info.main.folderId, "_A verifier"), null, "nothing moved aside");
  await service.notifyAdditions(storage, info);
  assert.equal(await storage.findSubfolder(info.main.driveId, info.main.folderId, "_A verifier"), null, "still nothing moved aside after a recount");
});

test("a case still in the legacy places stays readable (draft, office receipts, Ark notes, last year's answers) and its next write goes to _system", async () => {
  const { info, answers: a } = await newCase(true);
  const key = checklistFor(a)[0].key;
  await service.setOfficeDocs(storage, info, Number(YEAR), [key]);
  await writeSystemFile(storage, info.main, service.ARK_NOTES_FILE, enc("- Un point\n"), "text/plain");
  await toLegacy(info);
  const { driveId, folderId } = info.main;
  assert.equal(await storage.findSubfolder(driveId, folderId, "_system"), null, "really legacy");

  const draft = await service.readDraft(storage, info);
  assert.ok(draft, "draft read at the root");
  assert.deepEqual(service.officeKeys(await service.officeDocs(storage, info)), [key], "office receipts read at the root");
  assert.match(dec(await readSystemFile(storage, info.main, service.ARK_NOTES_FILE))!, /Un point/, "notes read at the root");
  const prev = await service.previousAnswers(storage, info.main as never, Number(YEAR) + 1);
  assert.ok(prev, "last year's questionnaire.json read in « Envoi … »");
  assert.equal(prev!["start.firstName"], "Sys");

  // The next write lands in _system, and the newer copy is the one read (never two readings).
  await service.setOfficeDocs(storage, info, Number(YEAR), []);
  const sys = (await storage.findSubfolder(driveId, folderId, "_system"))!;
  assert.ok((await storage.listFiles(driveId, sys)).some((f) => f.name === service.OFFICE_DOCS_FILE));
  assert.deepEqual(service.officeKeys(await service.officeDocs(storage, info)), [], "_system wins over the legacy copy");
  assert.ok((await storage.listFiles(driveId, folderId)).some((f) => f.folder === "" && f.name === service.OFFICE_DOCS_FILE), "the legacy copy is left alone");
});

test("a legacy submission is read for the annual pre-fill next to a newer one in _system (newest wins)", async () => {
  const { info } = await newCase(true);
  await toLegacy(info);
  const { driveId, folderId } = info.main;
  const sys = await storage.ensureSubfolder(driveId, folderId, "_system");
  const newer = await storage.ensureSubfolder(driveId, sys, "Envoi 2999-01-01 zzzzzzzzzz");
  await storage.putFile(driveId, newer, "questionnaire.json", enc({ answers: { "start.firstName": "Newer" } }), "application/json");
  const prev = await service.previousAnswers(storage, info.main as never, Number(YEAR) + 1);
  assert.equal(prev!["start.firstName"], "Newer");
});

test("a retried submission on a legacy « Envoi … » reads its etat.json there and writes it to _system", async () => {
  const { info, answers: a } = await newCase(true);
  await toLegacy(info);
  await service.reopenCase(await service.getCase(info.caseId)); // back to draft: the same key is a retry
  service.forgetCase(info.caseId);
  storage.sent.length = 0;
  await service.finalizeSubmission(storage, await service.getCase(info.caseId), { locale: "fr", answers: a, docStatus: allLater(a), privacyAccepted: true, certified: true, submitKey: `syskey${String(seq).padStart(4, "0")}` });
  assert.equal(storage.sent.length, 0, "the legacy etat.json said both mails were sent: nothing sent again");
  const sys = await storage.findSubfolder(info.main.driveId, info.main.folderId, "_system");
  assert.ok(sys, "the retry wrote to _system");
});

test("migration core: dry plan writes nothing; apply moves, twice is the same, nothing is lost; the tracker address follows", async () => {
  const { info } = await newCase(true);
  await service.setOfficeDocs(storage, info, Number(YEAR), []);
  await writeSystemFile(storage, info.main, service.ARK_NOTES_FILE, enc("- n\n"), "text/plain");
  await toLegacy(info);
  const record = (await mem.ports.tracker.findByCase(info.caseId))[0];
  const before = await snapshot(info);
  const filesBefore = await countFiles(storage, record);

  const plan = await planFolder(storage, record);
  assert.ok(plan.moves.length >= 7, "draft, receipts, notes, events, 3 json");
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(await snapshot(info), before, "planning writes nothing");

  const first = await applyFolder(storage, plan);
  assert.equal(first.moved, plan.moves.length);
  assert.equal(first.before, filesBefore);
  assert.equal(first.after, filesBefore, "number of files before = after");
  const names = (list: string[]) => list.map((s) => s.split("#")[0].replace(/^_system:/, "")).sort();
  assert.equal((await snapshot(info)).length, before.length, "every file is still there, once");
  assert.equal((await snapshot(info)).filter((s) => !s.startsWith("_system:")).filter((s) => /draft\.json|documents-bureau|Points d'attention|etat\.json|consent\.json|questionnaire\.json|_events/.test(s)).length, 0, "no own file left at the legacy places");
  assert.equal(names(await snapshot(info)).length, names(before).length);

  const replay = await planFolder(storage, record);
  assert.deepEqual(replay.moves, [], "already in _system: skipped");
  const again = await applyFolder(storage, replay);
  assert.equal(again.moved, 0);
  assert.equal(await countFiles(storage, record), filesBefore);

  // The migrated case reads as before.
  assert.ok(await service.readDraft(storage, info));
  assert.ok(await service.previousAnswers(storage, info.main as never, Number(YEAR) + 1));
});

test("migration core: a name already taken in _system stops the folder, nothing moves", async () => {
  const { info } = await newCase(true);
  await toLegacy(info);
  const { driveId, folderId } = info.main;
  await writeSystemFile(storage, info.main, service.DRAFT_FILE, enc({ conflicting: true }), "application/json");
  const record = (await mem.ports.tracker.findByCase(info.caseId))[0];
  const before = await snapshot(info);
  const plan = await planFolder(storage, record);
  assert.equal(plan.conflicts.length, 1);
  await assert.rejects(applyFolder(storage, plan), /conflict/);
  assert.deepEqual(await snapshot(info), before, "nothing moved");
  assert.ok(await storage.listFiles(driveId, folderId));
});

test("a rerun repairs the tracker address left behind by a failed tracker update, from where the file is now; only that field is patched", async () => {
  const { info } = await newCase(true);
  await toLegacy(info);
  const legacyUrl = (await storage.listFiles(info.main.driveId, info.main.folderId)).find((f) => f.folder.startsWith("Envoi ") && f.name === "questionnaire.json")!.webUrl;
  await mem.ports.tracker.upsert({ ...(await mem.ports.tracker.findByCase(info.caseId))[0], jsonUrl: legacyUrl });
  const row = () => mem.returns.find((r) => r.caseId === info.caseId)!;
  assert.equal(await jsonUrlRepair(storage, row()), null, "file not moved yet: the address is right");
  await applyFolder(storage, await planFolder(storage, row())); // the tracker update "fails": never called
  assert.equal(row().jsonUrl, legacyUrl);
  assert.deepEqual((await planFolder(storage, row())).moves, [], "the rerun has nothing left to move");
  const fixed = await jsonUrlRepair(storage, row());
  assert.match(fixed || "", /_system.*questionnaire\.json$/, "recomputed from the current location");
  const others = { ...row(), jsonUrl: undefined, modifiedAt: undefined };
  await mem.ports.tracker.setJsonUrl(row().trackerId!, fixed!);
  assert.equal(row().jsonUrl, fixed);
  assert.deepEqual({ ...row(), jsonUrl: undefined, modifiedAt: undefined }, others, "nothing else of the row changed");
  assert.equal(await jsonUrlRepair(storage, row()), null, "repaired once, nothing more to do");
});

test("a draft created in _system between plan and apply stops the folder: no renamed copy, nothing overwritten", async () => {
  const { info } = await newCase(true);
  await toLegacy(info);
  const { driveId, folderId } = info.main;
  const record = (await mem.ports.tracker.findByCase(info.caseId))[0];
  const plan = await planFolder(storage, record);
  assert.deepEqual(plan.conflicts, []);
  await writeSystemFile(storage, info.main, service.DRAFT_FILE, enc({ autosave: true }), "application/json"); // the client saves
  await assert.rejects(applyFolder(storage, plan), /conflict/);
  const sys = (await storage.findSubfolder(driveId, folderId, "_system"))!;
  const names = (await storage.listFiles(driveId, sys)).filter((f) => f.folder === "").map((f) => f.name);
  assert.deepEqual(names.filter((n) => n.startsWith("draft")), ["draft.json"], "no « draft 1.json »");
  assert.match(dec(await readSystemFile(storage, info.main, service.DRAFT_FILE))!, /autosave/, "the newer draft is untouched");
  assert.ok((await storage.listFiles(driveId, folderId)).some((f) => f.folder === "" && f.name === service.DRAFT_FILE), "the legacy draft is still there");
});

test("moveFile with conflict=fail refuses a taken name (409); the default still renames", async () => {
  const { info } = await newCase();
  const { driveId, folderId } = info.main;
  const a = await storage.ensureSubfolder(driveId, folderId, "A");
  const b = await storage.ensureSubfolder(driveId, folderId, "B");
  const one = await storage.putFile(driveId, a, "x.txt", enc("1"), "text/plain");
  await storage.putFile(driveId, b, "x.txt", enc("2"), "text/plain");
  await assert.rejects(storage.moveFile(driveId, one.id, b, "fail"), (e: { status?: number }) => e.status === 409);
  assert.equal(dec(await storage.readFile(driveId, b, "x.txt")), "2");
  assert.equal(dec(await storage.readFile(driveId, a, "x.txt")), "1");
});

test("the migration script runs on any Node: documented with tsx, no dependency on Node's own TypeScript loading", async () => {
  const { readFileSync } = await import("node:fs");
  const script = readFileSync(new URL("../../../scripts/tax-qf-system-split.mjs", import.meta.url), "utf8");
  assert.match(script, /npx -y tsx scripts\/tax-qf-system-split\.mjs/);
  assert.doesNotMatch(script, /ts-relative-resolve/);
});
