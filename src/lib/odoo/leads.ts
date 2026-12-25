import type { ContactServiceId } from "../contact-service";
import { isSubmissionIdentity, type LeadRef } from "../lead-contract";

export type LeadTranscriptMessage = {
  role: "user" | "assistant";
  content: string;
};

export type LeadUtmParams = {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
};

export type WebsiteLeadInput = {
  name?: string;
  email: string;
  companyName?: string;
  phone?: string;
  subject?: string;
  sourceService?: ContactServiceId;
  message?: string;
  sourceDetail: string;
  /** Page of a lead outside the site's forms (lba.ark-fid.ch); never sent by the contact form nor the assistant. */
  pageUrl?: string;
  /**
   * First-touch attribution of the contact form and the assistant (src/lib/attribution.ts),
   * present only when the visitor has not refused cookies: channel, referring domain,
   * utm_*, landing pathname, AI label. Never a page list, a gclid or a GA client id.
   */
  channel?: string;
  referrer?: string;
  utm?: LeadUtmParams;
  landingPage?: string;
  aiSource?: string;
  /** Self-declared channel (src/lib/found-via.ts) and optional detail. */
  foundVia?: string;
  foundViaDetail?: string;
  transcript?: LeadTranscriptMessage[];
  /** Zero-based position of the first visible message in a rolling conversation. */
  transcriptOffset?: number;
  /**
   * Identity of the website submission (submissionKey in src/lib/lead-contract.ts:
   * id | form | fields hash), written in the description so a lead committed by
   * Odoo before a timeout or gateway error can be found again, exactly, instead
   * of created twice.
   */
  submission?: string;
  assignedUserId?: number;
  sourceId?: number;
  tagId?: number;
  /** Website the lead came from (utm.source and crm.tag name); defaults to ark-fid.ch. */
  website?: string;
  /** Create the utm.source when no source has this website's name (never for tags). */
  createSourceIfMissing?: boolean;
  /** Delivery id of the relaying service, written in the description for idempotency. */
  externalRef?: string;
};

type OdooConfig = {
  url: string;
  db: string;
  token: string;
  timeoutMs: number;
  captureInternal: boolean;
};

const WEBSITE_SOURCE = "ark-fid.ch";
const DEFAULT_ODOO_TIMEOUT_MS = 7000;
const INTERNAL_DOMAINS = new Set(["ark-fid.ch", "pbm.law"]);
const fieldsCache = new Map<string, { fields: Set<string>; expiresAt: number }>();
const userCache = new Map<string, { id: number | null; expiresAt: number }>();
const FIELDS_CACHE_TTL_MS = 10 * 60 * 1000;

const trim = (value?: string) => (value || "").trim();

const runOdooWithTimeout = async <T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label: string,
) => {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error(`${label}_timeout`)),
    timeoutMs,
  );
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timeout);
  }
};

export function plainTextToHtml(text: string) {
  return trim(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\r\n/g, "\n")
    .replace(/\n/g, "<br>");
}

// UTM values come straight from the URL (attacker-controlled): strip markup
// and control characters so they cannot inject formatting or forge labels in
// the Odoo description.
const sanitizeAttributionValue = (value?: string) =>
  trim(value).replace(/[<>"'\r\n\t]/g, "");

function formatUtmLine(utm?: LeadUtmParams) {
  if (!utm) return null;
  const parts = (["source", "medium", "campaign", "term", "content"] as const)
    .filter((key) => sanitizeAttributionValue(utm[key]))
    .map((key) => `${key}=${sanitizeAttributionValue(utm[key])}`);
  return parts.length ? `UTM: ${parts.join(" ")}` : null;
}

/** Ids accepted as relayed delivery ids (callers reject anything else). */
export const EXTERNAL_REF_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Description marker that identifies one relayed delivery. */
export const externalRefLine = (ref: string) => `[Formspark submission ${ref}]`;

// crm.lead.description is an HTML field: what a visitor typed is text, never markup.
const escapeText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const submissionLine = (identity: string) => `Submission ID: ${identity}`;

/**
 * Lead fields from the validated attribution of a site form (request-validation's
 * attributionSchema): absent after a refusal, so nothing is added.
 */
export function leadAttributionFields(attribution?: {
  canal?: string;
  referrerDomain?: string;
  utm?: LeadUtmParams;
  landingPage?: string;
  aiSource?: string;
}): Pick<WebsiteLeadInput, "channel" | "referrer" | "utm" | "landingPage" | "aiSource"> {
  if (!attribution) return {};
  const out: Pick<WebsiteLeadInput, "channel" | "referrer" | "utm" | "landingPage" | "aiSource"> = {};
  if (attribution.canal) out.channel = attribution.canal;
  if (attribution.referrerDomain) out.referrer = attribution.referrerDomain;
  if (attribution.utm && Object.values(attribution.utm).some(Boolean)) out.utm = attribution.utm;
  if (attribution.landingPage) out.landingPage = attribution.landingPage;
  if (attribution.aiSource) out.aiSource = attribution.aiSource;
  return out;
}

function transcriptLines(input: WebsiteLeadInput) {
  return (input.transcript ?? []).map(({ role, content }, index) => {
    const prefix = input.transcriptOffset === undefined ? "" : `${input.transcriptOffset + index + 1}. `;
    return `${prefix}${role}: ${escapeText(content.trim())}`;
  });
}

export function formatLeadDescription(input: WebsiteLeadInput) {
  const lines = [
    // First line, before anything a visitor typed (see descriptionHasExternalRef).
    input.externalRef && EXTERNAL_REF_RE.test(input.externalRef)
      ? externalRefLine(input.externalRef)
      : null,
    `Source: ${escapeText(trim(input.website) || WEBSITE_SOURCE)}`,
    `Source detail: ${escapeText(input.sourceDetail)}`,
    isSubmissionIdentity(input.submission) ? submissionLine(input.submission) : null,
    input.name ? `Name: ${escapeText(input.name)}` : null,
    `Email: ${escapeText(input.email)}`,
    input.companyName ? `Company: ${escapeText(input.companyName)}` : null,
    input.phone ? `Phone: ${escapeText(input.phone)}` : null,
    input.subject ? `Subject: ${escapeText(input.subject)}` : null,
    input.sourceService ? `Original service: ${escapeText(input.sourceService)}` : null,
    input.pageUrl ? `Page: ${escapeText(input.pageUrl)}` : null,
    sanitizeAttributionValue(input.channel)
      ? `Channel: ${sanitizeAttributionValue(input.channel)}`
      : null,
    input.referrer ? `Referrer: ${escapeText(input.referrer)}` : null,
    formatUtmLine(input.utm),
    sanitizeAttributionValue(input.landingPage)
      ? `Landing page: ${sanitizeAttributionValue(input.landingPage)}`
      : null,
    sanitizeAttributionValue(input.aiSource)
      ? `AI source: ${sanitizeAttributionValue(input.aiSource)}`
      : null,
    sanitizeAttributionValue(input.foundVia)
      ? `Found via: ${sanitizeAttributionValue(input.foundVia)}${
          // Free text from the visitor: no markup in the HTML description.
          trim(input.foundViaDetail).replace(/[<>]/g, "")
            ? ` (${trim(input.foundViaDetail).replace(/[<>]/g, "")})`
            : ""
        }`
      : null,
    input.message ? `Message:\n${escapeText(input.message)}` : null,
  ].filter(Boolean);

  if (input.transcript?.length) {
    lines.push("Conversation:", ...transcriptLines(input));
  }

  return lines.join("\n\n");
}

export function buildOdooLeadValues(
  input: WebsiteLeadInput,
  availableFields: Set<string>,
) {
  const name = trim(input.name);
  const email = trim(input.email);
  const companyName = trim(input.companyName);
  const leadTitle = name || companyName || email;
  const values: Record<string, unknown> = {
    name: leadTitle || "Website lead",
    type: "opportunity",
    contact_name: name || undefined,
    email_from: trim(input.email),
    phone: trim(input.phone) || undefined,
    partner_name: companyName || undefined,
    description: formatLeadDescription(input),
  };

  for (const key of Object.keys(values)) {
    if (values[key] === undefined || values[key] === "") delete values[key];
  }

  if (
    availableFields.has("source_id") &&
    input.sourceId &&
    Number.isFinite(input.sourceId)
  ) {
    values.source_id = input.sourceId;
  }
  if (
    availableFields.has("tag_ids") &&
    input.tagId &&
    Number.isFinite(input.tagId)
  ) {
    values.tag_ids = [[4, input.tagId]];
  }
  if (
    availableFields.has("user_id") &&
    input.assignedUserId &&
    Number.isFinite(input.assignedUserId)
  ) {
    values.user_id = input.assignedUserId;
  }

  return values;
}

const getOdooConfig = (): OdooConfig | null => {
  const url = trim(process.env.ODOO_OWN_URL || process.env.ODOO_URL);
  const db = trim(process.env.ODOO_OWN_DB || process.env.ODOO_DB);
  const token = trim(process.env.ODOO_OWN_TOKEN || process.env.ODOO_TOKEN);
  if (!url || !db || !token) return null;
  return {
    url: url.replace(/\/+$/, ""),
    db,
    token,
    timeoutMs: Number.parseInt(
      process.env.ODOO_TIMEOUT_MS || `${DEFAULT_ODOO_TIMEOUT_MS}`,
      10,
    ),
    captureInternal: process.env.ODOO_CAPTURE_INTERNAL_LEADS === "1",
  };
};

const getEmailDomain = (email: string) =>
  email.split("@")[1]?.toLowerCase().trim() || "";

const shouldSkipInternalLead = (email: string, config: OdooConfig) =>
  !config.captureInternal && INTERNAL_DOMAINS.has(getEmailDomain(email));

const odooJson2 = async (
  config: OdooConfig,
  model: string,
  method: string,
  body: Record<string, unknown>,
) => {
  const res = await runOdooWithTimeout(
    (signal) =>
      fetch(`${config.url}/json/2/${model}/${method}`, {
        method: "POST",
        headers: {
          Authorization: `bearer ${config.token}`,
          "X-Odoo-Database": config.db,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal,
      }),
    config.timeoutMs,
    `odoo_${model}_${method}`,
  );
  const text = await res.text();
  if (!res.ok) {
    // Odoo error payloads echo submitted values (names, messages, …), so the
    // body must never reach a log line. Allowlist only the exception class
    // name, which is a code identifier, never user input.
    let errorName = "";
    try {
      const parsed = JSON.parse(text) as { name?: unknown };
      if (typeof parsed.name === "string") {
        errorName = parsed.name.replace(/[^\w.]/g, "").slice(0, 120);
      }
    } catch {
      // Non-JSON body (proxy error page, …): log status only.
    }
    throw new Error(
      `Odoo ${model}.${method} failed (${res.status})${errorName ? ` ${errorName}` : ""}`,
    );
  }
  return text ? JSON.parse(text) : {};
};

const unwrapOdooResult = (payload: unknown) => {
  if (payload && typeof payload === "object" && "result" in payload) {
    return (payload as { result: unknown }).result;
  }
  return payload;
};

const getLeadFields = async (config: OdooConfig) => {
  const cacheKey = `${config.url}::${config.db}`;
  const cached = fieldsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.fields;

  const payload = await odooJson2(config, "crm.lead", "fields_get", {
    attributes: ["type", "string"],
  });
  const result = unwrapOdooResult(payload);
  const fields = new Set(
    result && typeof result === "object" ? Object.keys(result) : [],
  );
  fieldsCache.set(cacheKey, {
    fields,
    expiresAt: Date.now() + FIELDS_CACHE_TTL_MS,
  });
  return fields;
};

const getDefaultLeadUserId = async (config: OdooConfig) => {
  const userNeedle = trim(process.env.ODOO_LEAD_DEFAULT_USER || "samuel");
  if (!userNeedle) return null;

  const cacheKey = `${config.url}::${config.db}::${userNeedle.toLowerCase()}`;
  const cached = userCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.id;

  const payload = await odooJson2(config, "res.users", "search_read", {
    domain: [
      "|",
      "|",
      ["login", "ilike", userNeedle],
      ["email", "ilike", userNeedle],
      ["name", "ilike", userNeedle],
    ],
    fields: ["id", "name", "login", "email"],
    limit: 1,
  });
  const result = unwrapOdooResult(payload);
  const id =
    Array.isArray(result) && typeof result[0]?.id === "number"
      ? result[0].id
      : null;
  userCache.set(cacheKey, {
    id,
    expiresAt: Date.now() + FIELDS_CACHE_TTL_MS,
  });
  return id;
};

const getWebsiteSourceId = async (
  config: OdooConfig,
  website?: string,
  createIfMissing = false,
) => {
  const sourceName = trim(website) || trim(process.env.ODOO_LEAD_SOURCE_NAME || WEBSITE_SOURCE);
  if (!sourceName) return null;

  const cacheKey = `${config.url}::${config.db}::source::${sourceName.toLowerCase()}`;
  const cached = userCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.id;

  const payload = await odooJson2(config, "utm.source", "search_read", {
    domain: [["name", "=ilike", sourceName]],
    fields: ["id", "name"],
    limit: 1,
  });
  const result = unwrapOdooResult(payload);
  let id =
    Array.isArray(result) && typeof result[0]?.id === "number"
      ? result[0].id
      : null;
  if (id === null && createIfMissing) {
    const created = unwrapOdooResult(
      await odooJson2(config, "utm.source", "create", {
        vals_list: [{ name: sourceName }],
      }),
    );
    const createdId = Array.isArray(created) ? Number(created[0]) : Number(created);
    id = Number.isFinite(createdId) && createdId > 0 ? createdId : null;
  }
  userCache.set(cacheKey, {
    id,
    expiresAt: Date.now() + FIELDS_CACHE_TTL_MS,
  });
  return id;
};

// Exact-name lookup; never creates the tag. Any failure means "no tag" so it
// can never block lead creation.
const getWebsiteTagId = async (config: OdooConfig, website?: string) => {
  try {
    const tagName = trim(website) || trim(process.env.ODOO_LEAD_TAG_NAME || WEBSITE_SOURCE);
    if (!tagName) return null;

    const cacheKey = `${config.url}::${config.db}::tag::${tagName}`;
    const cached = userCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.id;

    const payload = await odooJson2(config, "crm.tag", "search_read", {
      domain: [["name", "=", tagName]],
      fields: ["id", "name"],
      limit: 1,
    });
    const result = unwrapOdooResult(payload);
    const id =
      Array.isArray(result) && typeof result[0]?.id === "number"
        ? result[0].id
        : null;
    userCache.set(cacheKey, {
      id,
      expiresAt: Date.now() + FIELDS_CACHE_TTL_MS,
    });
    return id;
  } catch {
    return null;
  }
};

// A gateway in front of Odoo can answer one of these after Odoo committed.
const GATEWAY_STATUSES = new Set([502, 503, 504]);

/** Read the status and exception class from the sanitized odooJson2 error. */
export const odooFailure = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const match = /^Odoo \S+ failed \((\d{3})\)(?: ([\w.]+))?/.exec(message);
  const status = match ? Number(match[1]) : undefined;
  const validation = match?.[2] === "odoo.exceptions.ValidationError" ||
    /^odoo\.exceptions\.ValidationError\b/.test(message);
  return { status, validation };
};

/**
 * True when the request may have reached Odoo and been committed: a timeout, a
 * network failure or a gateway error (502, 503, 504). Any other error status is
 * Odoo's own answer: the transaction rolled back.
 */
export const isAmbiguousOdooFailure = (error: unknown) => {
  const { status } = odooFailure(error);
  return status === undefined || GATEWAY_STATUSES.has(status);
};

/** Text lines of an Odoo HTML description (tags as line breaks, basic entities decoded). */
export const descriptionLines = (html: unknown) =>
  typeof html === "string"
    ? html
        .replace(/<[^>]*>/g, "\n")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .split("\n")
        .map((line) => line.trim())
    : [];

/**
 * Lead already created for this exact submission, or null: same address and,
 * as the first "Submission ID:" line of its description, exactly this line
 * (identity includes form and fields hash). The site writes that line before
 * any visitor text, so a copy typed in a message can never stand for it. The
 * search is a pre-filter; every candidate is checked here.
 */
async function findOdooLeadBySubmission(
  config: OdooConfig,
  email: string,
  identity: string,
): Promise<{ id: number; description: string } | null> {
  const line = submissionLine(identity);
  const payload = await odooJson2(config, "crm.lead", "search_read", {
    domain: [
      ["email_from", "=ilike", trim(email)],
      ["description", "ilike", line],
    ],
    fields: ["id", "email_from", "description"],
    limit: 5,
    context: { active_test: false },
  });
  const result = unwrapOdooResult(payload);
  if (!Array.isArray(result)) throw new Error("Invalid lead lookup response");
  const wanted = trim(email).toLowerCase();
  for (const record of result as Array<{ id?: unknown; email_from?: unknown; description?: unknown }>) {
    const id = Number(record?.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    if (typeof record.email_from !== "string" || record.email_from.trim().toLowerCase() !== wanted) continue;
    if (typeof record.description === "string" &&
        descriptionLines(record.description).find((text) => text.startsWith("Submission ID:")) === line) {
      return { id, description: record.description };
    }
  }
  return null;
}

/**
 * Compare against Odoo itself, including after a restart or a write whose answer was lost.
 * Match the longest already-recorded prefix of the incoming window. Positions distinguish
 * repeated questions, and older clients without positions still match by role and text.
 */
export async function syncOdooLeadTranscript(leadId: number, input: WebsiteLeadInput) {
  const config = getOdooConfig();
  if (!config || !input.submission) throw new Error("Missing lead identity");
  const lead = await findOdooLeadBySubmission(config, input.email, input.submission);
  if (!lead || lead.id !== leadId) throw new Error("Lead identity mismatch");

  const incoming = transcriptLines(input);
  const lines = descriptionLines(lead.description).filter(Boolean);
  const stored = "\n" + lines.slice(lines.indexOf("Conversation:") + 1).join("\n") + "\n";
  let overlap = incoming.length;
  while (overlap > 0) {
    const prefix = descriptionLines(incoming.slice(0, overlap).join("\n")).filter(Boolean).join("\n");
    if (stored.includes("\n" + prefix + "\n")) break;
    overlap--;
  }
  if (overlap === incoming.length) return;
  const addition = incoming.slice(overlap).join("\n\n").replace(/\n/g, "<br>");
  const result = await odooJson2(config, "crm.lead", "write", {
    ids: [leadId],
    vals: { description: lead.description + "<br><br>" + addition },
  });
  if (unwrapOdooResult(result) !== true) throw new Error("Lead transcript update failed");
}

/**
 * Lead of a website submission: `existing` when an earlier attempt of exactly
 * this submission had already created it (no second lead, no second
 * notification), false when this call created it.
 */
export type OdooLeadRef = LeadRef;

/**
 * Durable idempotency. With a submission identity, Odoo itself is the replay
 * store: before every create the lead is looked up by its "Submission ID" line
 * (same address, exact line), so a retry after a restart of the site, or after
 * the in-memory replay (src/lib/lead-contract.ts) expired, finds the first lead
 * instead of creating a second one. Assistant retries must wait for a successful
 * lookup. The contact form keeps its existing fallback on lookup failure.
 */
export async function findOrCreateOdooWebsiteLead(input: WebsiteLeadInput): Promise<OdooLeadRef | null> {
  const config = getOdooConfig();
  if (!config || shouldSkipInternalLead(input.email, config)) return null;

  const submissionId = isSubmissionIdentity(input.submission) ? input.submission : null;
  if (submissionId) {
    try {
      const existing = await findOdooLeadBySubmission(config, input.email, submissionId);
      if (existing) return { id: existing.id, existing: true };
    } catch (error) {
      if (input.sourceDetail === "instant_quote") throw error;
      // Odoo unreachable for the contact lookup: try the create.
    }
  }

  // Stop on a failed fields_get before issuing any dependent requests.
  const fields = await getLeadFields(config);
  const [assignedUserId, sourceId, tagId] = await Promise.all([
    input.assignedUserId || getDefaultLeadUserId(config),
    input.sourceId ||
      getWebsiteSourceId(config, input.website, input.createSourceIfMissing),
    input.tagId || getWebsiteTagId(config, input.website),
  ]);
  if (input.createSourceIfMissing && !sourceId) {
    throw new Error("odoo_source_unresolved");
  }
  const values = buildOdooLeadValues(
    {
      ...input,
      assignedUserId,
      ...(sourceId ? { sourceId } : {}),
      ...(tagId ? { tagId } : {}),
    },
    fields,
  );
  if (input.createSourceIfMissing && !values.source_id) {
    // The source is the point of a relayed lead: never create one without it.
    throw new Error("odoo_source_field_missing");
  }
  let payload: unknown;
  try {
    payload = await odooJson2(config, "crm.lead", "create", {
      vals_list: [values],
    });
  } catch (error) {
    // Timeout, network or gateway failure after sending: Odoo may have created
    // the lead. Look for this exact submission once before reporting a failure.
    // Found, it is this attempt's lead (its notification is still to send).
    if (submissionId && isAmbiguousOdooFailure(error)) {
      const existing = await findOdooLeadBySubmission(config, input.email, submissionId).catch(() => null);
      if (existing) return { id: existing.id, existing: false };
    }
    throw error;
  }
  const result = unwrapOdooResult(payload);
  const id = Array.isArray(result) ? Number(result[0]) : typeof result === "number" ? result : NaN;
  return Number.isSafeInteger(id) && id > 0 ? { id, existing: false } : null;
}

/** Id of the submission's lead (found or created), or null. */
export async function createOdooWebsiteLead(input: WebsiteLeadInput) {
  return (await findOrCreateOdooWebsiteLead(input))?.id ?? null;
}

/** True when Odoo is configured. */
export const isOdooConfigured = () => getOdooConfig() !== null;

/** Whether this address is one of ours (such leads are skipped unless captured on purpose). */
export const isSkippedInternalEmail = (email: string) => {
  const config = getOdooConfig();
  return config ? shouldSkipInternalLead(email, config) : false;
};

/** Exact marker check on a description read back from Odoo (HTML or text). */
export function descriptionHasExternalRef(description: unknown, ref: string) {
  if (typeof description !== "string" || !EXTERNAL_REF_RE.test(ref)) return false;
  // The marker is the very first text of the description: nothing a visitor
  // types can come before it, whatever HTML wrapping Odoo adds.
  const textOnly = description.replace(/<[^>]*>/g, " ").trimStart();
  const marker = externalRefLine(ref);
  return textOnly.startsWith(marker) && /^\s/.test(textOnly.slice(marker.length) || " ");
}

export class InvalidOdooLookupError extends Error {}

/**
 * Whether a lead (archived ones included) already carries this delivery id.
 * Lets a retried delivery succeed without creating a second lead. ILIKE
 * narrows the search; the exact marker is checked here.
 */
export async function findLeadByExternalRef(ref: string) {
  const config = getOdooConfig();
  if (!config) throw new Error("odoo_not_configured");
  if (!EXTERNAL_REF_RE.test(ref)) return false;
  // "_" is an ILIKE wildcard but still matches itself; the exact check below
  // removes any wider match. No escaping, so it holds whatever Odoo does with it.
  const pageSize = 50;
  for (let offset = 0; ; offset += pageSize) {
    const payload = await odooJson2(config, "crm.lead", "search_read", {
      domain: [["description", "ilike", externalRefLine(ref)]],
      fields: ["id", "description"],
      context: { active_test: false },
      order: "id desc",
      limit: pageSize,
      offset,
    });
    const result = unwrapOdooResult(payload);
    if (
      payload?.error ||
      !Array.isArray(result) ||
      result.some((row) =>
        !Number.isSafeInteger(row?.id) || row.id <= 0 || typeof row.description !== "string"
      )
    ) {
      throw new InvalidOdooLookupError("Invalid Odoo delivery lookup response");
    }
    if (result.some((row) => descriptionHasExternalRef(row.description, ref))) {
      return true;
    }
    if (result.length < pageSize) return false;
  }
}

export async function postOdooLeadNote(
  leadId: number | undefined,
  note: string,
  { retries = 1 }: { retries?: number } = {},
) {
  const config = getOdooConfig();
  if (!config || !leadId || !Number.isFinite(leadId)) return false;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      await odooJson2(config, "crm.lead", "message_post", {
        ids: [leadId],
        body: plainTextToHtml(note),
        subtype_xmlid: "mail.mt_note",
      });
      return true;
    } catch (error) {
      // Conversation context is lost for good if this note never lands, so
      // failures must be visible in server logs (error message only, with
      // email/phone-like tokens already redacted upstream).
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        `[odoo] message_post failed for lead ${leadId} (attempt ${attempt + 1}/${retries + 1}):`,
        message,
      );
      // A timeout is ambiguous — Odoo may have committed the note before the
      // abort fired. Retrying would risk a duplicate chatter note, so only
      // retry failures where Odoo answered with an error (transaction rolled
      // back).
      if (message.includes("_timeout")) return false;
    }
  }
  return false;
}
