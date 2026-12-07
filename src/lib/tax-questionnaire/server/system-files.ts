import { SYSTEM_FOLDER, type TaxStorage } from "./storage";

/**
 * The application's own files of a case live in the case folder's `_system/` sub-folder (same
 * drive): draft.json, documents-bureau.json, the Ark notes, `_events/` and, per submission,
 * `_system/Envoi <date> <key>/` with questionnaire.json, consent.json and etat.json. The Excel and
 * the PDF stay in « Envoi … », next to the documents.
 *
 * Reading looks in `_system/` first, then at the legacy place (folder root, or the « Envoi … »
 * folder itself); writing always goes to `_system/`. A case never migrated keeps working.
 */
export interface FolderLoc {
  driveId: string;
  folderId: string;
}

/** `_system/` of a case folder; created only on demand. */
export async function systemFolder(storage: TaxStorage, loc: FolderLoc, create: boolean): Promise<string | null> {
  return create ? storage.ensureSubfolder(loc.driveId, loc.folderId, SYSTEM_FOLDER) : storage.findSubfolder(loc.driveId, loc.folderId, SYSTEM_FOLDER);
}

export async function readSystemFile(storage: TaxStorage, loc: FolderLoc, name: string): Promise<Uint8Array | null> {
  const sys = await systemFolder(storage, loc, false);
  const fresh = sys ? await storage.readFile(loc.driveId, sys, name) : null;
  return fresh ?? storage.readFile(loc.driveId, loc.folderId, name);
}

export async function writeSystemFile(storage: TaxStorage, loc: FolderLoc, name: string, bytes: Uint8Array, contentType: string) {
  return storage.putFile(loc.driveId, await systemFolder(storage, loc, true) as string, name, bytes, contentType);
}

/** `_system/Envoi …/` of one submission; created only on demand. */
export async function versionSystemFolder(storage: TaxStorage, loc: FolderLoc, versionName: string, create: boolean): Promise<string | null> {
  const sys = await systemFolder(storage, loc, create);
  if (!sys) return null;
  return create ? storage.ensureSubfolder(loc.driveId, sys, versionName) : storage.findSubfolder(loc.driveId, sys, versionName);
}

/** A file of a submission: `_system/Envoi …/` first, then the legacy « Envoi … » folder. */
export async function readVersionFile(storage: TaxStorage, loc: FolderLoc, versionName: string, legacyFolderId: string, name: string): Promise<Uint8Array | null> {
  const sys = await versionSystemFolder(storage, loc, versionName, false);
  const fresh = sys ? await storage.readFile(loc.driveId, sys, name) : null;
  return fresh ?? storage.readFile(loc.driveId, legacyFolderId, name);
}
