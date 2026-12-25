import { leadAttributionPayload, type Attribution, type LeadAttribution } from "./attribution";

/**
 * One contract for every lead submission of the site: the contact form
 * (src/components/ui/contact-form.tsx → /api/contact, src/lib/contact-handler.ts)
 * and the AI assistant (src/components/agent/AgentChat.tsx → /api/agent/chat,
 * leadOnly). Both journeys take from here:
 *
 *   1. the field limits (browser and server schemas are built on them, so a
 *      value the browser accepts is never refused by the server);
 *   2. the consent projection: what goes to the CRM (Odoo) and what goes to
 *      analytics, kept apart, and what a refusal removes;
 *   3. the submission id: one idempotency key per submission, kept across
 *      retries in sessionStorage, cleared on success; the server replays the
 *      first result for the same id instead of creating a second lead;
 *   4. the confirmation: a lead is "confirmed" only when the server says it was
 *      created (`leadCreated: true`), every other answer is not a success.
 *
 * No framework import (Node's test runner loads it as is).
 */

// ---------------------------------------------------------------------------
// 1. Field limits
// ---------------------------------------------------------------------------

/** Maximum lengths, after trimming, on both sides. */
export const LEAD_LIMITS = {
  name: 120,
  /** RFC 5321 path limit. */
  email: 254,
  companyName: 160,
  phone: 80,
  subject: 160,
  /** Contact form message. */
  message: 500,
  /** First question sent with the assistant's lead (leadMessage). */
  agentMessage: 2000,
} as const;

/** Contact form field names → limits (the form calls the name field firstName). */
export const CONTACT_LIMITS = {
  firstName: LEAD_LIMITS.name,
  email: LEAD_LIMITS.email,
  companyName: LEAD_LIMITS.companyName,
  phone: LEAD_LIMITS.phone,
  subject: LEAD_LIMITS.subject,
  message: LEAD_LIMITS.message,
} as const;

/**
 * The e-mail rule of every lead, browser and server: the pattern zod's
 * `.email()` uses (zod 3.25), copied here so the assistant's bundle checks the
 * same rule without the schema library. lead-schema.ts applies it with zod.
 */
export const LEAD_EMAIL_PATTERN = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i;

/** Trimmed, within the limit, and matching LEAD_EMAIL_PATTERN. */
export const isLeadEmail = (value: string): boolean => {
  const email = value.trim();
  return email.length > 0 && email.length <= LEAD_LIMITS.email && LEAD_EMAIL_PATTERN.test(email);
};

/**
 * Light check for the assistant's lead dialog (no schema library in that
 * bundle): required name and e-mail with the same rules as the server.
 */
export function agentLeadContactWithinLimits(contact: { name: string; email: string }): boolean {
  const name = contact.name.trim();
  return name.length > 0 && name.length <= LEAD_LIMITS.name && isLeadEmail(contact.email);
}

// ---------------------------------------------------------------------------
// 2. Consent projection: CRM payload and analytics payload, kept apart
// ---------------------------------------------------------------------------

/** Same-origin requests must never carry the page query in Referer, even before consent. */
export function fetchLead(input: RequestInfo | URL, init: RequestInit) {
  return fetch(input, { ...init, referrerPolicy: "origin" });
}

export const LEAD_INTENTS = ["offer", "callback"] as const;
export type LeadIntent = (typeof LEAD_INTENTS)[number];

/** Keep the visitor's service subject and put the request first in both notifications. */
export function leadRequestMessage(intent: LeadIntent | undefined, message: string): string {
  const line = intent === "callback" ? "Request: callback" : intent === "offer" ? "Request: written offer" : "";
  return [line, message.trim()].filter(Boolean).join("\n\n");
}

export type LeadForm = "contact" | "agent_lead";
export type LeadMethod = "contact_form" | "instant_quote";

/**
 * Context sent with a lead to the server, for Odoo only (never to Formspark nor
 * analytics): the first-touch attribution, and only while the visitor has not
 * refused cookies. After « Refuser », nothing: no channel, referrer, landing
 * page, campaign, AI label, page list, gclid, GA client id nor page address.
 */
export type LeadCrmContext = {
  attribution?: LeadAttribution;
};

/** Parameters of the generate_lead event: no value the visitor typed, no attribution ids. */
export type LeadAnalyticsParams = {
  method: LeadMethod;
  form_id: LeadForm;
  found_via?: string;
};

/**
 * consented = hasEffectiveConsent() read at submit time (a visitor may click
 * « Refuser » while the anti-robot check runs). Accepted, or no choice yet
 * (which counts as acceptance, src/lib/consent-mode.ts): the CRM payload holds
 * the allowed first-touch fields only (src/lib/attribution.ts). Refused: an
 * empty CRM payload. Analytics never receives the CRM payload; trackEvent adds
 * its own first-touch properties unless refused (src/lib/analytics.ts).
 */
export function projectLead(input: {
  consented: boolean;
  attribution: Attribution | LeadAttribution | null | undefined;
  form: LeadForm;
  foundVia?: string;
}): { crm: LeadCrmContext; analytics: LeadAnalyticsParams } {
  const raw = input.attribution;
  // A full Attribution (has `referrer`) is projected; a LeadAttribution was already.
  const attribution = !input.consented
    ? undefined
    : raw && "referrer" in raw
      ? leadAttributionPayload(raw as Attribution, true)
      : (raw as LeadAttribution | null | undefined) || undefined;
  return {
    crm: attribution ? { attribution } : {},
    analytics: {
      method: input.form === "contact" ? "contact_form" : "instant_quote",
      form_id: input.form,
      ...(input.consented && input.foundVia ? { found_via: input.foundVia } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Submission id (browser) and replay of the first result (server)
// ---------------------------------------------------------------------------

/** Accepted ids: what newSubmissionId produces (a UUID), checked on the server. */
export const SUBMISSION_ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

export const isSubmissionId = (value: unknown): value is string =>
  typeof value === "string" && SUBMISSION_ID_PATTERN.test(value);

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const SUBMISSION_KEY_PREFIX = "leadSubmission:";

// Storage blocked (private mode, sandbox): retries in the same page still share the id.
const memoryValues = new Map<string, string>();
const memoryStore: KeyValueStore = {
  getItem: (key) => memoryValues.get(key) ?? null,
  setItem: (key, value) => void memoryValues.set(key, value),
  removeItem: (key) => void memoryValues.delete(key),
};

function browserStore(): KeyValueStore {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) return window.sessionStorage;
  } catch {
    // Access refused: fall back to memory.
  }
  return memoryStore;
}

export function newSubmissionId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// An absent field must stay absent. Even an undefined key changes the
// fingerprint of a pending contact submission from before service tracking.
export function contactFields<T extends object>(values: T, sourceService?: string) {
  return { ...values, ...(sourceService && { sourceService }) };
}

/**
 * Short fingerprint of what the visitor submits (trimmed values, e-mail in
 * lower case). Kept in sessionStorage next to the id, never sent: a corrected
 * submission gets a new id, a retry of the same one keeps it.
 */
export function leadFingerprint(fields: Record<string, unknown>): string {
  const normalised = Object.keys(fields)
    .sort()
    .map((key) => {
      const value = fields[key];
      const text = typeof value === "string" ? value.trim() : value === undefined ? "" : JSON.stringify(value);
      return [key, key === "email" ? text.toLowerCase() : text];
    });
  // FNV-1a, 32 bits: enough to tell two submissions of one visitor apart.
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify(normalised)) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Id of this submission: the stored one when the same submission is retried, a new one otherwise. */
export function getSubmissionId(form: LeadForm, fingerprint: string, store: KeyValueStore = browserStore()): string {
  const key = SUBMISSION_KEY_PREFIX + form;
  for (const source of [store, memoryStore]) {
    try {
      const stored = JSON.parse(source.getItem(key) || "null") as { id?: unknown; fingerprint?: unknown } | null;
      if (stored && isSubmissionId(stored.id) && stored.fingerprint === fingerprint) return stored.id;
    } catch {
      // Unreadable: try the next copy, else replaced below.
    }
  }
  const id = newSubmissionId();
  const value = JSON.stringify({ id, fingerprint });
  try {
    store.setItem(key, value);
    // The memory copy is stale only when the id went to real storage: when the
    // browser store is the memory store itself, removing it would lose the id.
    if (store !== memoryStore) memoryStore.removeItem(key);
  } catch {
    // Quota or blocked storage: keep it in memory, so a retry in this page still reuses it.
    memoryStore.setItem(key, value);
  }
  return id;
}

/** After a confirmed lead (or a reset): the next submission is a new one. */
export function clearSubmissionId(form: LeadForm, store: KeyValueStore = browserStore()): void {
  memoryStore.removeItem(SUBMISSION_KEY_PREFIX + form);
  try {
    store.removeItem(SUBMISSION_KEY_PREFIX + form);
  } catch {
    // noop
  }
}

/**
 * Identity of a submission on the server: id | form | fingerprint of the
 * submitted fields (e-mail included; for the assistant also its chat session).
 * It is the dedupe key and, written in the Odoo description, what a recovery
 * after an ambiguous failure must match exactly: changed content is a new
 * lead, never a success that silently drops it. Null without a valid id.
 * ASCII only, so it reads back unchanged from Odoo's HTML description.
 */
export function submissionKey(form: LeadForm, submissionId: unknown, fields: Record<string, unknown>): string | null {
  if (!isSubmissionId(submissionId)) return null;
  return `${submissionId} | ${form} | ${leadFingerprint(fields)}`;
}

export const SUBMISSION_IDENTITY_PATTERN = /^[A-Za-z0-9-]{16,64} \| (?:contact|agent_lead) \| [0-9a-f]{8}$/;

export const isSubmissionIdentity = (value: unknown): value is string =>
  typeof value === "string" && SUBMISSION_IDENTITY_PATTERN.test(value);

/**
 * Lead of a submission as the CRM answers it: `existing` when an earlier
 * attempt of the same submission had already created it (found in Odoo by its
 * identity line, src/lib/odoo/leads.ts), so no second notification goes out.
 */
export type LeadRef = { id: number; existing: boolean };

/** A bare id (older callers, stubs) is a lead this call created. */
export function toLeadRef(value: unknown): LeadRef | null {
  if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? { id: value, existing: false } : null;
  if (!value || typeof value !== "object") return null;
  const { id, existing } = value as { id?: unknown; existing?: unknown };
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? { id, existing: existing === true } : null;
}

/**
 * Server-side dedupe by submission key: the fast path, per process (the site
 * runs as a single Node instance, as the form guard's counters). A retry while
 * the first request is still running waits for it; a retry after a kept result
 * gets that result back, and nothing is created twice. Failed results are not
 * kept, so a retry after a real failure tries again (`retry: true` tells it an
 * earlier attempt failed). The durable guarantee is in the CRM: every create
 * first looks the lead up in Odoo by its submission identity, so a retry after
 * a restart or after this store expired finds the first lead too.
 */
export function createLeadDedupe<T>(options: { ttlMs?: number; max?: number; now?: () => number } = {}) {
  const ttlMs = options.ttlMs ?? 30 * 60_000;
  const max = options.max ?? 2000;
  const now = options.now ?? Date.now;
  const done = new Map<string, { value: T; expiresAt: number }>();
  const failed = new Map<string, number>();
  const running = new Map<string, Promise<T>>();

  const prune = () => {
    const t = now();
    for (const [key, entry] of done) if (entry.expiresAt <= t) done.delete(key);
    for (const [key, expiresAt] of failed) if (expiresAt <= t) failed.delete(key);
    while (failed.size >= max) {
      const oldest = failed.keys().next().value;
      if (oldest === undefined) break;
      failed.delete(oldest);
    }
    while (done.size >= max) {
      const oldest = done.keys().next().value;
      if (oldest === undefined) break;
      done.delete(oldest);
    }
  };

  return {
    async run(
      key: string | null,
      task: (attempt: { retry: boolean }) => Promise<T>,
      keep: (value: T) => boolean,
    ): Promise<{ value: T; replayed: boolean }> {
      if (key === null) return { value: await task({ retry: false }), replayed: false };
      const kept = done.get(key);
      if (kept && kept.expiresAt > now()) return { value: kept.value, replayed: true };
      const pending = running.get(key);
      if (pending) return { value: await pending, replayed: true };
      const previousFailure = failed.get(key);
      const promise = task({ retry: previousFailure !== undefined && previousFailure > now() });
      running.set(key, promise);
      try {
        const value = await promise;
        prune();
        if (keep(value)) {
          failed.delete(key);
          done.set(key, { value, expiresAt: now() + ttlMs });
        } else {
          failed.set(key, now() + ttlMs);
        }
        return { value, replayed: false };
      } catch (error) {
        failed.set(key, now() + ttlMs);
        throw error;
      } finally {
        running.delete(key);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Confirmation
// ---------------------------------------------------------------------------

export type LeadFailure = "verification" | "rateLimited" | "invalidEmailDomain" | "error";

/**
 * confirmed: the server created the lead (Odoo returned it).
 * accepted: the request went through without a lead (internal address); the
 *   assistant opens its session, the contact form shows no success.
 * failed: nothing to celebrate; `reason` picks the message, announced by the
 *   page's live region (the toaster's aria-live, the dialog's role="alert").
 */
export type LeadOutcome = { status: "confirmed" } | { status: "accepted" } | { status: "failed"; reason: LeadFailure };

export function readLeadOutcome(httpStatus: number, body: unknown): LeadOutcome {
  const data = body && typeof body === "object" ? (body as { ok?: unknown; leadCreated?: unknown; error?: unknown }) : {};
  if (httpStatus >= 200 && httpStatus < 300) {
    if (data.leadCreated === true) return { status: "confirmed" };
    if (data.ok === true) return { status: "accepted" };
    return { status: "failed", reason: "error" };
  }
  if (data.error === "turnstile_required" || data.error === "turnstile_failed") return { status: "failed", reason: "verification" };
  if (data.error === "invalid_email_domain") return { status: "failed", reason: "invalidEmailDomain" };
  if (httpStatus === 429) return { status: "failed", reason: "rateLimited" };
  return { status: "failed", reason: "error" };
}
