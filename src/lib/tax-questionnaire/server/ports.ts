/**
 * Ports (interfaces) between the questionnaire and Ark's back office. Today they are implemented
 * by SharePoint adapters (sharepoint-registry.ts); when Ark's Cadence app (with Odoo as CRM)
 * takes over client management and the return workflow, only new adapters are needed — the
 * form, the Excel/PDF builders, the submission service and the campaign logic use these types.
 */

/** Identity as typed by the client (never trusted for CRM writes before e-mail verification). */
export interface ClientIdentity {
  email: string;
  lastName: string;
  firstName: string;
}

export type ClientMatch =
  | { status: "matched"; id: string; url: string; isClient: boolean; hasTaxScope: boolean }
  /** Same name, no e-mail match: never written to; staff decide. */
  | { status: "ambiguous"; candidateIds: string[] }
  | { status: "none" };

/** Master client registry (today: SharePoint CRM list "Clients"). */
export interface ClientRegistry {
  match(identity: ClientIdentity): Promise<ClientMatch>;
  /**
   * After a verified submission: matched client (Acquis=Client) → add "Fiscal" scope if missing;
   * no match → create a prospect (idempotent: re-checks by e-mail first). Ambiguous → no write.
   * Never overwrites other fields. Returns the registry id and link when known.
   */
  recordTaxClient(identity: ClientIdentity, documentsUrl: string, now: Date): Promise<{ id: string; url: string; created: boolean } | null>;
  /**
   * Campaign audience of a tax year: the clients to invite, each with an e-mail (SharePoint: active
   * clients with the tax scope; Cadence: tax obligation of the year still to file). Throws when the
   * whole list cannot be read: the campaign then skips its run.
   */
  listTaxClients(taxYear: number): Promise<TaxClient[]>;
}

/** One person of the campaign audience. */
export interface TaxClient {
  id: string;
  email: string;
  lastName: string;
  firstName: string;
  /** Cadence's client (Odoo partner), carried onto the return the campaign creates. */
  clientRef?: string;
  /** fr / en / de when the registry knows it. */
  language?: string;
}

export type ReturnState = "draft" | "submitted" | "invited" | "declined";

/** One tax return = one taxpayer or married couple × one tax year. */
export interface ReturnRecord {
  caseId: string;
  householdId: string;
  clientKey: string;
  emailHash: string;
  name: string;
  email: string;
  language: string;
  canton: string;
  taxYear: number;
  state: ReturnState;
  regime: string;
  optIn: boolean;
  aiOptIn: boolean;
  submittedAt?: string;
  /** Set when Ark staff submitted the questionnaire in an office (assist) session: who. */
  submittedBy?: string;
  docsReceived?: number;
  docsExpected?: number;
  /** SharePoint drive/folder of the year folder. */
  driveId: string;
  folderId: string;
  folderUrl: string;
  excelUrl?: string;
  pdfUrl?: string;
  jsonUrl?: string;
  crmId?: string;
  crmUrl?: string;
  crmMatch?: "matched" | "ambiguous" | "created" | "none";
  source?: string;
  /** Set only when the address received and returned an e-mailed code (a new case, or a link opened). Absent on older rows. */
  emailVerified?: boolean;
  invitedAt?: string;
  remindersSent?: number;
  lastReminderAt?: string;
  /** Staff-owned (read only for the app). */
  staffStatus?: string;
  extendedTo?: string;
  pbmInvolved?: boolean;
  /** Staff-owned: "Exclure de la campagne" (no notice, invitation or reminder for this client). */
  excludedFromCampaign?: boolean;
  /** Missing documents after submission (one label per line), recounted on uploads and daily. */
  missingDocs?: string;
  missingRemindersSent?: number;
  lastMissingReminderAt?: string;
  /** Staff-owned "Documents à demander": extra items merged into the client's to-do. */
  staffDocs?: string;
  /** Cadence's client (Odoo partner) for this return, set at creation or by "attach"; carried to the next year. */
  clientRef?: string;
  /** Cadence's partner for the spouse (couples), when Cadence knows it. */
  spouseRef?: string;
  /** Idempotency-Key of the staff API creation (the case id is derived from it). */
  createKey?: string;
  /** Item id in the tracker (opaque). */
  trackerId?: string;
  /** Read only: last change of the tracker row (SharePoint "Modified"), the staff feed's order. */
  modifiedAt?: string;
}

/** Staff-owned columns the staff API (Cadence) may set. */
export type StaffFields = Partial<Pick<ReturnRecord, "excludedFromCampaign" | "extendedTo" | "staffDocs">>;

/** Per-return workflow (today: SharePoint list "Suivi questionnaires"). */
export interface ReturnTracker {
  /** Creates or updates by (caseId, taxYear); never writes staff-owned columns after creation. */
  upsert(record: ReturnRecord): Promise<string>;
  findByCase(caseId: string): Promise<ReturnRecord[]>;
  findByEmailHash(emailHash: string): Promise<ReturnRecord[]>;
  findByClientKey(clientKey: string): Promise<ReturnRecord[]>;
  /** Every return of a household (the person's own and the partners they invited). */
  findByHousehold(householdId: string): Promise<ReturnRecord[]>;
  listByYear(taxYear: number): Promise<ReturnRecord[]>;
  /** Sets the staff status (the app only moves "Nouveau" ↔ "Documents manquants" → "Dossier complet"). */
  setStatus(trackerId: string, status: string): Promise<void>;
  /** Records a missing-documents reminder (only these two columns). */
  markMissingReminder(trackerId: string, sent: number, at: string): Promise<void>;
  /** Staff API: sets staff-owned columns (exclusion, extended deadline, documents to ask for); "" clears the deadline. */
  setStaffFields(trackerId: string, fields: StaffFields): Promise<void>;
  /** Patches only the address of the submitted questionnaire.json (the `_system` migration); nothing else of the row. */
  setJsonUrl(trackerId: string, url: string): Promise<void>;
  /** Staff feed: rows whose last change (modifiedAt) is at or after `since` ("" = all rows). */
  listChanged(since: string): Promise<ReturnRecord[]>;
}

/** Client-level campaign preferences (independent of any return). */
export interface ClientPreferences {
  clientKey: string;
  email: string;
  name: string;
  language: string;
  optIn: boolean;
  excluded: boolean;
  excludedReason?: string;
  noticeSentYear?: number;
}

export interface PreferenceStore {
  get(clientKey: string): Promise<ClientPreferences | null>;
  upsert(prefs: ClientPreferences): Promise<void>;
  listOptedIn(): Promise<ClientPreferences[]>;
}

/** Opaque link tokens, OTP challenges and sessions; values are HMACs with a server key only. */
export interface AccessRecord {
  /** HMAC of the opaque secret (lookup key). */
  keyHash: string;
  /** "assist": Ark staff office access (a link token or a « Code cabinet », single use, shared). */
  kind: "link" | "session" | "assist";
  caseId: string;
  emailHash: string;
  scope: "edit" | "status";
  expiresAt: number;
  revoked: boolean;
  /** For links: purpose (resume, invitation, partner, status, optout, staff). */
  purpose?: string;
  /** A link revoked because a newer one replaced it: when (ms), and whether the new one was e-mailed. */
  replacedAt?: number;
  replacedVia?: LinkReplacedVia;
  /** Assist accesses and the staff sessions they open: who at Ark. */
  by?: string;
  /** Assist accesses: the key of the other way in (link ↔ code), revoked with it. */
  sibling?: string;
}

export type LinkReplacedVia = "email" | "other";
/** Why links are revoked, when a newer link replaces them. */
export interface LinkReplacement {
  at: number;
  via: LinkReplacedVia;
}

export interface AccessStore {
  put(record: AccessRecord): Promise<void>;
  get(keyHash: string): Promise<AccessRecord | null>;
  revoke(keyHash: string): Promise<void>;
  /**
   * Revokes a case's links and sessions; narrowed to one kind and, for links, one purpose. With
   * `replaced`, the links revoked now record that a newer link replaced them.
   */
  revokeCase(caseId: string, kind?: AccessRecord["kind"], purpose?: string, replaced?: LinkReplacement): Promise<void>;
}
