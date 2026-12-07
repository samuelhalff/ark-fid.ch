#!/usr/bin/env node
/**
 * Moves the application's own files of each tax-questionnaire case into the case folder's
 * `_system/` sub-folder (same drive, same item ids; nothing is deleted or renamed).
 *
 *   set -a; . ./.env; set +a      # Node 20 is fine: tsx runs the TypeScript modules
 *   npx -y tsx scripts/tax-qf-system-split.mjs            # dry run, every case, read-only
 *   npx -y tsx scripts/tax-qf-system-split.mjs --case <caseId>            # dry run, one case
 *   npx -y tsx scripts/tax-qf-system-split.mjs --case <caseId> --apply    # moves that case
 *
 * Dry run (default): prints, per case and year folder, what would move, and writes nothing (the
 * tracker list is read with plain GETs). --apply needs --case: one case at a time, replayable
 * (a file already in `_system/` is skipped), stops at a name conflict, never deletes, then points
 * the tracker row's jsonUrl (only that field) at the questionnaire.json where it is now; a rerun repairs
 * a row left behind by a failed tracker update. A conflict stops that case (nothing renamed or duplicated).
 * Order of use: the two DEMO cases, then Alex's, then the draft.
 */
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : "";
};
const apply = args.includes("--apply");
const only = opt("case");
if (apply && !only) {
  console.error("--apply needs --case <caseId> (one case at a time).");
  process.exit(2);
}

const { getGraph, getStorage } = await import("../src/lib/tax-questionnaire/server/storage.ts");
const { trackerRecord, sharePointPorts } = await import("../src/lib/tax-questionnaire/server/sharepoint-registry.ts");
const { applyFolder, countFiles, describeMove, jsonUrlRepair, planFolder } = await import("../src/lib/tax-questionnaire/server/system-split.ts");

const storage = getStorage();
if (storage.kind !== "graph") {
  console.error("Graph storage expected (is TAX_QF_STORAGE=mock set?).");
  process.exit(2);
}

/** Every tracker row, read with GET only (no column migration, no write). */
async function readRows() {
  const graph = getGraph();
  const site = (process.env.TAX_QF_SP_SITE_ID || "").trim() || (await import("../src/lib/tax-questionnaire/server/storage.ts")).DEFAULT_SITE_ID;
  const found = await graph.json(`/sites/${site}/lists?$filter=${encodeURIComponent("displayName eq 'Suivi questionnaires'")}&$select=id`);
  const listId = found.value?.[0]?.id;
  if (!listId) throw new Error("list « Suivi questionnaires » not found");
  const rows = [];
  let next = `/sites/${site}/lists/${listId}/items?$expand=fields&$top=200`;
  for (let page = 0; next && page < 50; page++) {
    const data = await graph.json(next, { headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" } });
    for (const item of data.value || []) rows.push(trackerRecord(String(item.id), item.fields || {}));
    next = typeof data["@odata.nextLink"] === "string" ? data["@odata.nextLink"] : null;
  }
  return rows.filter((r) => r.caseId && r.driveId && r.folderId);
}

const rows = await readRows();
const byCase = new Map();
for (const row of rows) byCase.set(row.caseId, [...(byCase.get(row.caseId) || []), row]);
const caseIds = only ? [only] : [...byCase.keys()].sort();
if (only && !byCase.has(only)) {
  console.error(`case ${only} not found in the tracker.`);
  process.exit(1);
}

const totals = { cases: 0, folders: 0, filesToMove: 0, conflicts: 0, casesWithMoves: 0, errors: 0 };
for (const caseId of caseIds) {
  const records = byCase.get(caseId).sort((a, b) => a.taxYear - b.taxYear);
  totals.cases++;
  let caseMoves = 0;
  console.log(`\ncase ${caseId}  ${records[0].name}  (${records.map((r) => `${r.taxYear}:${r.state}`).join(", ")})`);
  for (const record of records) {
    totals.folders++;
    try {
      const plan = await planFolder(storage, record);
      console.log(`  ${record.taxYear}  ${plan.moves.length} file(s) to move${plan.conflicts.length ? `, ${plan.conflicts.length} CONFLICT(S)` : ""}`);
      for (const move of plan.moves) console.log(`    ${describeMove(move)}`);
      for (const c of plan.conflicts) console.log(`    CONFLICT ${c}`);
      totals.filesToMove += plan.moves.length;
      totals.conflicts += plan.conflicts.length;
      caseMoves += plan.moves.length;
      const repair = await jsonUrlRepair(storage, record);
      if (repair) console.log(`    tracker jsonUrl to repair -> ${repair}`);
      if (apply) {
        if (plan.conflicts.length) {
          console.log("    -> not applied (conflict); the case is left as is.");
          totals.errors++;
          break;
        }
        const result = await applyFolder(storage, plan);
        console.log(`    -> moved ${result.moved}; files before ${result.before}, after ${result.after}`);
        const url = await jsonUrlRepair(storage, record);
        if (url && record.trackerId) {
          await sharePointPorts().tracker.setJsonUrl(record.trackerId, url);
          console.log("    -> tracker jsonUrl repaired");
        }
      } else {
        console.log(`    (dry run: ${await countFiles(storage, record)} file(s) in the folder, nothing written)`);
      }
    } catch (error) {
      totals.errors++;
      console.log(`  ${record.taxYear}  ERROR ${error instanceof Error ? error.message : String(error)}${apply ? " -> case stopped" : ""}`);
      if (apply) break;
    }
  }
  if (caseMoves) totals.casesWithMoves++;
}
console.log(`\n${apply ? "APPLIED" : "DRY RUN"}: ${JSON.stringify(totals)}`);
