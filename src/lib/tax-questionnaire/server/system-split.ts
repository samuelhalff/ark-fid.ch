import type { ReturnRecord } from "./ports";
import { SYSTEM_FOLDER, type StoredFile, type TaxStorage } from "./storage";

/**
 * Moves the application's own files of a case folder into `_system/` (same drive, same item ids,
 * nothing deleted, nothing renamed). Used by scripts/tax-qf-system-split.mjs: a dry run by default.
 *
 *   draft.json, documents-bureau.json, « Points d'attention (Ark).txt »  -> _system/
 *   _events/*                                                            -> _system/_events/
 *   Envoi …/questionnaire.json, consent.json, etat.json                   -> _system/Envoi …/
 *
 * Replayable: a file already in `_system/` is not in the legacy place any more and is skipped. A
 * name already taken at the destination is a conflict: the folder is left untouched.
 */
const ROOT_NAMES = new Set(["draft.json", "documents-bureau.json", "Points d'attention (Ark).txt"]);
const VERSION_NAMES = new Set(["questionnaire.json", "consent.json", "etat.json"]);

export interface Move {
  file: StoredFile;
  /** Destination folder path under the case folder, e.g. "_system", "_system/_events", "_system/Envoi 2026-03-02 abc". */
  to: string;
  /** The sub-folder of `_system` (null = `_system` itself). */
  sub: string | null;
}

export interface FolderPlan {
  record: ReturnRecord;
  moves: Move[];
  conflicts: string[];
}

type Loc = { driveId: string; folderId: string };

const label = (move: Move) => `${move.file.folder ? `${move.file.folder}/` : ""}${move.file.name} -> ${move.to}/`;
export const describeMove = label;

export async function planFolder(storage: TaxStorage, record: ReturnRecord): Promise<FolderPlan> {
  const loc: Loc = record;
  const files = await storage.listFiles(loc.driveId, loc.folderId);
  const moves: Move[] = [];
  for (const file of files) {
    if (file.folder === "" && ROOT_NAMES.has(file.name)) moves.push({ file, to: SYSTEM_FOLDER, sub: null });
    else if (file.folder === "_events") moves.push({ file, to: `${SYSTEM_FOLDER}/_events`, sub: "_events" });
    else if (file.folder.startsWith("Envoi ") && VERSION_NAMES.has(file.name)) moves.push({ file, to: `${SYSTEM_FOLDER}/${file.folder}`, sub: file.folder });
  }
  const conflicts: string[] = [];
  const sys = await storage.findSubfolder(loc.driveId, loc.folderId, SYSTEM_FOLDER);
  if (sys && moves.length) {
    const inSystem = await storage.listFiles(loc.driveId, sys);
    for (const move of moves) {
      const taken = move.sub === null ? inSystem.some((f) => f.folder === "" && f.name === move.file.name) : inSystem.some((f) => f.folder === move.sub && f.name === move.file.name);
      if (taken) conflicts.push(`${move.to}/${move.file.name} exists already`);
    }
  }
  return { record, moves, conflicts };
}

/** Number of files of the case, whichever side of the move (the `_system/` files are counted once). */
export async function countFiles(storage: TaxStorage, loc: Loc): Promise<number> {
  const root = (await storage.listFiles(loc.driveId, loc.folderId)).filter((f) => f.folder !== SYSTEM_FOLDER);
  const sys = await storage.findSubfolder(loc.driveId, loc.folderId, SYSTEM_FOLDER);
  return root.length + (sys ? (await storage.listFiles(loc.driveId, sys)).length : 0);
}

/** The webUrl of a moved file, read back by id after the move. */
async function webUrlOf(storage: TaxStorage, loc: Loc, move: Move): Promise<string> {
  const sys = (await storage.findSubfolder(loc.driveId, loc.folderId, SYSTEM_FOLDER)) as string;
  const found = (await storage.listFiles(loc.driveId, sys)).find((f) => f.id === move.file.id);
  return found?.webUrl || "";
}

const decode = (u: string) => {
  try {
    return decodeURIComponent(u);
  } catch {
    return u;
  }
};
const same = (a: string, b: string) => !!a && !!b && decode(a) === decode(b);

/**
 * Applies one folder plan. Refuses a plan with conflicts. `onJsonUrl` receives the new address of a
 * questionnaire.json that the tracker row pointed to (the caller writes the tracker).
 */
export async function applyFolder(storage: TaxStorage, plan: FolderPlan, onJsonUrl?: (newUrl: string) => Promise<void>): Promise<{ moved: number; before: number; after: number }> {
  if (plan.conflicts.length) throw new Error(`conflict: ${plan.conflicts.join("; ")}`);
  const loc: Loc = plan.record;
  const before = await countFiles(storage, loc);
  if (!plan.moves.length) return { moved: 0, before, after: before };
  const sys = await storage.ensureSubfolder(loc.driveId, loc.folderId, SYSTEM_FOLDER);
  const subs = new Map<string, string>();
  for (const move of plan.moves) {
    let parent = sys;
    if (move.sub !== null) {
      if (!subs.has(move.sub)) subs.set(move.sub, await storage.ensureSubfolder(loc.driveId, sys, move.sub));
      parent = subs.get(move.sub) as string;
    }
    await storage.moveFile(loc.driveId, move.file.id, parent);
    if (onJsonUrl && move.file.name === "questionnaire.json" && same(move.file.webUrl, plan.record.jsonUrl || "")) {
      const url = await webUrlOf(storage, loc, move);
      if (url) await onJsonUrl(url);
    }
  }
  const after = await countFiles(storage, loc);
  if (after !== before) throw new Error(`file count changed: ${before} -> ${after}`);
  return { moved: plan.moves.length, before, after };
}
