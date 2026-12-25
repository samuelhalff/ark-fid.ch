import { CONTACT_SERVICE_IDS } from "./contact-service";
import { z } from "zod";
import { attributionSchema } from "./agent/request-validation";
import { refusedInCookieHeader } from "./consent-mode";
import { createLeadDedupe, leadRequestMessage, submissionKey, toLeadRef, type LeadRef } from "./lead-contract";
import { hasCallbackPhone, leadFields, submissionIdField } from "./lead-schema";
import { FOUND_VIA_LABELS_FR, normalizeFoundVia } from "./found-via";
import { createFormGuard, readBodyCapped } from "./form-guard";
import { leadAttributionFields, type WebsiteLeadInput } from "./odoo/leads";

/**
 * POST /api/contact: the decisions, with the outside calls (Odoo, Formspark) passed in so the unit
 * tests can prove that a refused submission reaches neither.
 */

const INTERNAL_DOMAINS = new Set(["ark-fid.ch", "pbm.law"]);
const MAX_BODY_BYTES = 20_000;

// Lead fields and limits: the same builder as the browser schema (src/lib/contact-form-schema.ts).
const fields = leadFields();

export const contactSchema = z.object({
  firstName: fields.name,
  email: fields.email,
  message: fields.message,
  consent: z.literal(true),
  companyName: fields.companyName,
  leadIntent: fields.leadIntent,
  phone: fields.phone,
  subject: fields.subject,
  sourceService: z.enum(CONTACT_SERVICE_IDS).optional(),
  // First-touch attribution, only when the visitor has not refused cookies (src/lib/lead-contract.ts).
  // A page address, referrer URL, GA client id, gclid or page list from an older page is dropped here.
  attribution: attributionSchema,
  // Optional « Comment nous avez-vous trouvés ? »: accepted as anything and
  // normalised below, so it can never turn a valid lead into a 400.
  foundVia: z.unknown().optional(),
  foundViaDetail: z.unknown().optional(),
  // Idempotency key (src/lib/lead-contract.ts): a retry of the same submission replays its result.
  submissionId: submissionIdField,
  // Anti-abuse fields (src/lib/form-guard.ts): never sent to Odoo or Formspark.
  turnstileToken: z.string().max(4096).optional(),
  contactRef: z.unknown().optional(),
}).refine(hasCallbackPhone, { path: ["phone"] });

export type ContactPayload = z.infer<typeof contactSchema>;
/** What Formspark receives: the visitor's fields, without attribution ids or anti-abuse fields. */
/**
 * What Formspark receives: the visitor's own fields, listed one by one. Never the
 * page, the referrer, attribution ids, the submission id nor anti-abuse fields.
 */
export type FormsparkPayload = {
  firstName: string;
  email: string;
  companyName?: string;
  phone?: string;
  subject?: string;
  message: string;
  consent: true;
  foundVia?: string;
  foundViaDetail?: string;
};

export type ContactDeps = {
  guard: ReturnType<typeof createFormGuard>;
  /** Odoo lead (found by submission identity or created); a bare id counts as created. */
  createLead: (input: WebsiteLeadInput) => Promise<LeadRef | number | null | undefined>;
  sendFormspark: (payload: FormsparkPayload) => Promise<void>;
  debug?: boolean;
  /** Replay store for retried submissions; one per handler by default. */
  dedupe?: ReturnType<typeof createLeadDedupe<LeadResult>>;
};

/** What the handler answers once the submission passed the guard: kept for a retry of the same id. */
type LeadResult = { status: number; body: Record<string, unknown> };

const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };
const respond = (body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

const getEmailDomain = (email: string) => email.split("@")[1]?.toLowerCase().trim() || "";

export function createContactHandler(deps: ContactDeps) {
  const dedupe = deps.dedupe ?? createLeadDedupe<LeadResult>();
  return async function handleContact(request: Request): Promise<Response> {
    const admission = deps.guard.admit(request);
    if (!admission.ok) {
      return respond({ error: admission.error }, admission.status, { "Retry-After": `${admission.retryAfterSeconds}` });
    }

    let payload: ContactPayload;
    try {
      // The cap is on the bytes received: reading stops there, whatever Content-Length says.
      const raw = await readBodyCapped(request, MAX_BODY_BYTES);
      if (raw === null) throw new Error("too large");
      payload = contactSchema.parse(JSON.parse(raw));
    } catch {
      return respond({ error: "invalid_request" }, 400);
    }

    const verdict = await deps.guard.screen({
      ip: admission.ip,
      email: payload.email,
      honeypot: payload.contactRef,
      turnstileToken: payload.turnstileToken,
    });
    if (!verdict.ok) {
      // Honeypot without a confirmed Turnstile token: same answer as a success, nothing created.
      if (verdict.silent) return respond({ ok: true });
      return respond(
        { error: verdict.error },
        verdict.status,
        verdict.retryAfterSeconds ? { "Retry-After": `${verdict.retryAfterSeconds}` } : {},
      );
    }

    const { submissionId } = payload;
    // A refusal stored in the cookies wins over what the page sent.
    const refused = refusedInCookieHeader(request.headers.get("cookie"));
    const attribution = refused ? undefined : payload.attribution;
    const found = refused ? {} : normalizeFoundVia(payload.foundVia, payload.foundViaDetail);
    const { foundVia, foundViaDetail } = found;

    // A retry of the same submission (same id and same fields) gets the first result back: one lead,
    // one notification. Only a success is kept, so a retry after a failure tries again.
    // The same identity is written in the Odoo lead and looked up before every create, so a retry
    // after a restart (empty replay store) finds that lead, and only a lead with exactly these fields.
    const submission = submissionKey("contact", submissionId, {
      name: payload.firstName,
      email: payload.email,
      companyName: payload.companyName,
      phone: payload.phone,
      subject: payload.subject,
      ...(payload.sourceService && { sourceService: payload.sourceService }),
      message: payload.message,
      ...(payload.leadIntent ? { intent: payload.leadIntent } : {}),
      foundVia,
      foundViaDetail,
    });
    const { value } = await dedupe.run(
      submission,
      () => createLead(),
      (result) => result.status === 200,
    );
    return respond(value.body, value.status);

    async function createLead(): Promise<LeadResult> {
      try {
        const message = leadRequestMessage(payload.leadIntent, payload.message);
        const internal = INTERNAL_DOMAINS.has(getEmailDomain(payload.email));
        const lead = toLeadRef(await deps.createLead({
          name: payload.firstName,
          email: payload.email,
          companyName: payload.companyName || undefined,
          phone: payload.phone || undefined,
          subject: payload.subject || "Contact form",
          sourceService: payload.sourceService,
          message,
          sourceDetail: "contact_form",
          submission: submission ?? undefined,
          ...leadAttributionFields(attribution),
          ...found,
        }));
        if (!internal && !lead) {
          throw new Error("odoo_lead_missing");
        }

        // The notification goes with the lead's creation only: a lead found by its identity
        // (an earlier attempt created it) was notified then.
        if (!internal && !lead?.existing) {
          try {
            // Attribution ids are for Odoo/GA matching only — never disclose them
            // to Formspark.
            await deps.sendFormspark({
              firstName: payload.firstName,
              email: payload.email,
              companyName: payload.companyName,
              phone: payload.phone,
              subject: payload.subject,
              message,
              consent: payload.consent,
              ...(foundVia ? { foundVia: FOUND_VIA_LABELS_FR[foundVia], foundViaDetail } : {}),
            });
          } catch (error) {
            if (deps.debug) console.warn("[contact] Formspark submission failed", error);
          }
        }

        // `leadCreated`: Odoo returned the new lead (checked above). The page shows its
        // success confirmation and counts generate_lead only then; never for an internal
        // address nor for a submission the anti-abuse guard dropped silently.
        return { status: 200, body: internal ? { ok: true } : { ok: true, leadCreated: true } };
      } catch (error) {
        if (deps.debug) console.warn("[contact] submission failed", error);
        return { status: 502, body: { error: "crm_unavailable" } };
      }
    }
  };
}
