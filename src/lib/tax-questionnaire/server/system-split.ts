import type { ReturnRecord } from "./ports";
import { StorageError, SYSTEM_FOLDER, type StoredFile, type TaxStorage } from "./storage";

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

const decode = (u: string) => {
  try {
    return decodeURIComponent(u);
  } catch {
    return u;
  }
};

/**
 * The address the tracker row's jsonUrl should have now, or null when it is right (or unknown).
 * Computed from where the file is NOW, so a rerun repairs a row left behind by a failed tracker
 * update: the row points at `…/Envoi X/questionnaire.json` while that file sits in `_system/Envoi X/`.
 */
export async function jsonUrlRepair(storage: TaxStorage, record: ReturnRecord): Promise<string | null> {
  const current = decode(record.jsonUrl || "");
  const match = /\/(Envoi [^/]+)\/questionnaire\.json$/.exec(current);
  if (!match || current.includes(`/${SYSTEM_FOLDER}/`)) return null;
  const sys = await storage.findSubfolder(record.driveId, record.folderId, SYSTEM_FOLDER);
  const version = sys ? await storage.findSubfolder(record.driveId, sys, match[1]) : null;
  if (!version) return null;
  const moved = (await storage.listFiles(record.driveId, version)).find((f) => f.folder === "" && f.name === "questionnaire.json");
  return moved && moved.webUrl && moved.webUrl !== record.jsonUrl ? moved.webUrl : null;
}

/**
 * Applies one folder plan. Refuses a plan with conflicts; a conflict met while moving stops the
 * folder (what was moved stays moved, a rerun continues). The tracker address is repaired
 * separately, from the current location, by jsonUrlRepair.
 */
export async function applyFolder(storage: TaxStorage, plan: FolderPlan): Promise<{ moved: number; before: number; after: number }> {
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
    // The target is checked again right before the move (a client autosave may have created it since
    // the plan), and the move itself refuses a taken name: never a renamed copy.
    if (await storage.readFile(loc.driveId, parent, move.file.name)) throw new Error(`conflict: ${move.to}/${move.file.name} exists already`);
    try {
      await storage.moveFile(loc.driveId, move.file.id, parent, "fail");
    } catch (error) {
      if (error instanceof StorageError && error.status === 409) throw new Error(`conflict: ${move.to}/${move.file.name} exists already`);
      throw error;
    }
  }
  const after = await countFiles(storage, loc);
  if (after !== before) throw new Error(`file count changed: ${before} -> ${after}`);
  return { moved: plan.moves.length, before, after };
}
