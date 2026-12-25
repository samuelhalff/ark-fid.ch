import { createHmac, timingSafeEqual } from "node:crypto";
import { readBodyCapped } from "./form-guard";
import {
  EXTERNAL_REF_RE,
  InvalidOdooLookupError,
  odooFailure,
  type WebsiteLeadInput,
} from "./odoo/leads";

/*
 * Formspark webhook relay for the justeo.ch request form: every accepted
 * submission becomes an Odoo CRM lead with the utm source "justeo.ch".
 * The form itself posts from the browser straight to Formspark (static site,
 * no secret there); Formspark then POSTs the same fields here, signed.
 *
 * Formspark delivery contract (documentation.formspark.io/integration/webhooks):
 *   - flat JSON body of the submitted fields (underscore fields dropped);
 *   - Formspark-Submission-Id (same across retries), Formspark-Timestamp (unix s),
 *     Formspark-Signature = "v1=" + hex HMAC-SHA256(secret, `${timestamp}.${rawBody}`);
 *   - 5 s timeout; any non-2xx is retried every 5 min for about a day, in order,
 *     and later deliveries wait behind a failing one.
 * Hence: 2xx for anything a retry cannot fix (duplicates, unusable payloads),
 * 5xx only for transient failures (Odoo down or slow, secret not deployed yet).
 */

export const JUSTEO_WEBSITE = "justeo.ch";
const JUSTEO_ORIGIN = "https://justeo.ch";
// Far above what the form can send (field maxlengths), so a real delivery never hits it.
const MAX_BODY_BYTES = 256 * 1024;
const MAX_SKEW_SECONDS = 300;
const DEFAULT_DEADLINE_MS = 4500;
const FIELD_MAX = 2000;
const MESSAGE_MAX = 8000;
const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,253}\.[^\s@<>]{2,}$/u;

export type JusteoWebhookDeps = {
  secret: () => string;
  isDuplicate: (submissionId: string) => Promise<boolean>;
  /** Resolves "created" (lead id checked) or "skipped" (internal address); throws otherwise. */
  createLead: (input: WebsiteLeadInput) => Promise<"created" | "skipped">;
  now?: () => number;
  deadlineMs?: number;
  log?: (message: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };
const respond = (body: Record<string, unknown>, status = 200) =>
  Response.json(body, { status, headers: NO_STORE });

/** Returns the verified hex digest, or null. */
export function verifyFormsparkSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  header: string,
): string | null {
  if (!secret || !/^\d{1,12}$/.test(timestamp)) return null;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  // The header may carry several comma-separated signatures during a rotation.
  const ok = header
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1="))
    .some((part) => {
      const given = Buffer.from(part.slice(3), "utf8");
      const wanted = Buffer.from(expected, "utf8");
      return given.length === wanted.length && timingSafeEqual(given, wanted);
    });
  return ok ? expected : null;
}

// Lone UTF-16 surrogates cannot be encoded as UTF-8: Odoo would refuse the
// lead on every retry and stall the ordered Formspark queue.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Trimmed text cut at code-point boundaries (never splits a character). */
const text = (value: unknown, max = FIELD_MAX) =>
  typeof value === "string" || typeof value === "number"
    ? Array.from(
        String(value).replace(/\u0000/g, "").replace(LONE_SURROGATE, "\uFFFD").trim(),
      )
        .slice(0, max)
        .join("")
        .trim()
    : "";

/** Maps the French notification labels sent by justeo.ch to an Odoo lead. */
export function mapJusteoSubmission(
  body: Record<string, unknown>,
  submissionId: string,
): WebsiteLeadInput | null {
  // An overlong address is refused, never cut into a different valid one.
  const email = text(body["Email"], 255);
  if (email.length > 254 || !EMAIL_RE.test(email)) return null;

  const prestation = text(body["Prestation"], 200);
  const page = text(body["Page"], 300);
  const extras = [
    ["Prestation", prestation],
    ["Estimation", text(body["Estimation"])],
    ["Outil", text(body["Outil"], 200)],
    ["Langue", text(body["Langue"], 20)],
    ["Consentement", text(body["Consentement"], 300)],
    ["Version consentement", text(body["Version consentement"], 100)],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`);
  const message = [text(body["Message"], MESSAGE_MAX), ...extras]
    .filter(Boolean)
    .join("\n\n");

  return {
    name: text(body["Nom"], 200) || undefined,
    email,
    companyName: text(body["Société"], 200) || undefined,
    phone: text(body["Tél"], 50) || undefined,
    subject: prestation ? `Demande justeo.ch : ${prestation}` : "Demande justeo.ch",
    message: message || undefined,
    sourceDetail: "justeo_contact_form",
    // Only a site path is turned into a URL; anything else stays out of the link.
    pageUrl: /^\/[\w\-/.]*$/.test(page) ? `${JUSTEO_ORIGIN}${page}` : undefined,
    website: JUSTEO_WEBSITE,
    createSourceIfMissing: true,
    externalRef: submissionId,
  };
}

class DeadlineError extends Error {}

const withDeadline = <T>(task: Promise<T>, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new DeadlineError("deadline")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

export function createJusteoWebhookHandler(deps: JusteoWebhookDeps) {
  const log = deps.log ?? ((message: string) => console.warn(`[justeo-webhook] ${message}`));
  const now = deps.now ?? (() => Date.now());
  // The signature covers timestamp and body, not the submission id header: a
  // captured delivery replayed with another id inside the skew window would
  // pass, so each signature is accepted once per process.
  // A restart clears this cache. A replay still needs a valid Formspark
  // signature within the original five-minute timestamp window. Odoo's
  // delivery-id check catches it when the original id is reused.
  const seen = new Map<string, number>();
  const firstUse = (signature: string) => {
    const t = now();
    for (const [key, expires] of seen) if (expires <= t) seen.delete(key);
    if (seen.has(signature)) return false;
    seen.set(signature, t + 2 * MAX_SKEW_SECONDS * 1000);
    return true;
  };

  // Share the lookup and create until Odoo settles, even if a caller times out.
  const inFlight = new Map<string, Promise<"created" | "skipped" | "duplicate">>();
  const deliver = (id: string, lead: WebsiteLeadInput) => {
    const pending = inFlight.get(id);
    if (pending) return pending;
    const task = (async () => {
      if (await deps.isDuplicate(id)) return "duplicate" as const;
      return deps.createLead(lead);
    })().finally(() => inFlight.delete(id));
    inFlight.set(id, task);
    return task;
  };

  return async function handleJusteoWebhook(request: Request): Promise<Response> {
    const secret = deps.secret().trim();
    if (!secret) {
      // Not deployed yet: a 5xx keeps the delivery queued at Formspark.
      log("secret not configured");
      return respond({ error: "not_configured" }, 503);
    }

    const raw = await readBodyCapped(request, MAX_BODY_BYTES);
    if (raw === null) {
      // Cannot be verified, and a 4xx would hold every later delivery at
      // Formspark for a day: acknowledged and dropped (the e-mail notification
      // is sent by Formspark regardless).
      log("body over the cap, dropped");
      return respond({ ok: true, skipped: "too_large" });
    }

    const timestamp = request.headers.get("formspark-timestamp") || "";
    const signature = request.headers.get("formspark-signature") || "";
    const digest = verifyFormsparkSignature(secret, timestamp, raw, signature);
    if (!digest) {
      log("signature rejected");
      return respond({ error: "unauthorized" }, 401);
    }
    if (Math.abs(now() / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) {
      log("stale timestamp");
      return respond({ error: "unauthorized" }, 401);
    }

    if (!firstUse(digest)) {
      // Same signed bytes seen before: a genuine retry is re-signed with a new
      // timestamp, so this is a replay or a duplicate send; nothing to create.
      log("signature replay, ignored");
      return respond({ ok: true, skipped: "replay" });
    }

    const submissionId = request.headers.get("formspark-submission-id") || "";
    if (!EXTERNAL_REF_RE.test(submissionId)) {
      // Signed but unusable: a retry carries the same id, so do not block the queue.
      log("missing or invalid submission id, dropped");
      return respond({ ok: true, skipped: "submission_id" });
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      log("invalid JSON, dropped");
      return respond({ ok: true, skipped: "invalid_json" });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      log("non-object body, dropped");
      return respond({ ok: true, skipped: "invalid_body" });
    }

    const lead = mapJusteoSubmission(body as Record<string, unknown>, submissionId);
    if (!lead) {
      log("no valid e-mail, dropped");
      return respond({ ok: true, skipped: "invalid_email" });
    }

    try {
      const outcome = await withDeadline(
        deliver(submissionId, lead),
        deps.deadlineMs ?? DEFAULT_DEADLINE_MS,
      );
      return respond({ ok: true, outcome });
    } catch (error) {
      // Never log exception text: even JSON parsing errors can echo personal data.
      if (error instanceof InvalidOdooLookupError || error instanceof SyntaxError) {
        log("odoo returned an invalid response");
        return respond({ error: "crm_unavailable" }, 503);
      }
      const { status, validation } = odooFailure(error);
      if (validation || (status !== undefined && status >= 400 && status < 500 && status !== 408)) {
        log(`odoo rejected delivery (${validation ? "validation" : status}), dropped`);
        return respond({ ok: true, skipped: "odoo_rejected" });
      }
      const timedOut = error instanceof DeadlineError;
      log(timedOut ? "odoo deadline" : `odoo failed (${status ?? "unavailable"})`);
      return respond({ error: "crm_unavailable" }, timedOut ? 504 : 502);
    }
  };
}
