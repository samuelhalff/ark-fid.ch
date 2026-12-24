import { z } from "zod";
import { CONTACT_LIMITS } from "./contact-limits";
import { attributionSchema, SUBMISSION_ID_PATTERN } from "./agent/request-validation";
import { FOUND_VIA_LABELS_FR, normalizeFoundVia } from "./found-via";
import { createFormGuard, readBodyCapped } from "./form-guard";
import { createIdempotencyCache } from "./idempotency";
import type { WebsiteLeadInput } from "./odoo/leads";

/**
 * POST /api/contact: the decisions, with the outside calls (Odoo, Formspark) passed in so the unit
 * tests can prove that a refused submission reaches neither.
 */

const INTERNAL_DOMAINS = new Set(["ark-fid.ch", "pbm.law"]);
const MAX_BODY_BYTES = 20_000;

export const contactSchema = z.object({
  firstName: z.string().trim().min(1).max(CONTACT_LIMITS.firstName),
  email: z.string().trim().email(),
  message: z.string().trim().min(1).max(CONTACT_LIMITS.message),
  consent: z.literal(true),
  companyName: z.string().trim().max(CONTACT_LIMITS.companyName).optional().or(z.literal("")),
  phone: z.string().trim().max(CONTACT_LIMITS.phone).optional().or(z.literal("")),
  subject: z.string().trim().max(CONTACT_LIMITS.subject).optional().or(z.literal("")),
  pageUrl: z.string().trim().max(600).optional().or(z.literal("")),
  referrer: z.string().trim().max(600).optional().or(z.literal("")),
  gaClientId: z
    .string()
    .trim()
    .regex(/^\d{1,20}\.\d{1,20}$/)
    .optional()
    .or(z.literal("")),
  attribution: attributionSchema,
  // Optional « Comment nous avez-vous trouvés ? »: accepted as anything and
  // normalised below, so it can never turn a valid lead into a 400.
  foundVia: z.unknown().optional(),
  foundViaDetail: z.unknown().optional(),
  // Anti-abuse fields (src/lib/form-guard.ts): never sent to Odoo or Formspark.
  turnstileToken: z.string().max(4096).optional(),
  contactRef: z.unknown().optional(),
  // One id per submission, kept by the page across retries: a retry never creates a second lead.
  submissionId: z.string().regex(SUBMISSION_ID_PATTERN).optional().catch(undefined),
});

export type ContactPayload = z.infer<typeof contactSchema>;
/** What Formspark receives: the visitor's fields, without attribution ids or anti-abuse fields. */
export type FormsparkPayload = Omit<
  ContactPayload,
  "turnstileToken" | "contactRef" | "gaClientId" | "attribution" | "submissionId"
>;

export type ContactDeps = {
  guard: ReturnType<typeof createFormGuard>;
  createLead: (input: WebsiteLeadInput) => Promise<number | null | undefined>;
  sendFormspark: (payload: FormsparkPayload) => Promise<void>;
  debug?: boolean;
};

const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };
const respond = (body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

const getEmailDomain = (email: string) => email.split("@")[1]?.toLowerCase().trim() || "";

type Answer = { body: Record<string, unknown>; status: number };

export function createContactHandler(deps: ContactDeps) {
  // Answers already given, by submission: a retry of the same submission gets the same answer.
  const submissions = createIdempotencyCache<Answer>();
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
      // Honeypot without a confirmed Turnstile token: a success answer, nothing created
      // (no `leadCreated`, so the page counts no conversion).
      if (verdict.silent) return respond({ ok: true });
      return respond(
        { error: verdict.error },
        verdict.status,
        verdict.retryAfterSeconds ? { "Retry-After": `${verdict.retryAfterSeconds}` } : {},
      );
    }

    const { turnstileToken: _token, contactRef: _honeypot, gaClientId, attribution, submissionId, ...fields } = payload;
    const { foundVia, foundViaDetail } = normalizeFoundVia(payload.foundVia, payload.foundViaDetail);

    const deliver = async (): Promise<Answer> => {
      try {
        const internal = INTERNAL_DOMAINS.has(getEmailDomain(payload.email));
        const odooLeadId = await deps.createLead({
          name: payload.firstName,
          email: payload.email,
          companyName: payload.companyName || undefined,
          phone: payload.phone || undefined,
          subject: payload.subject || "Contact form",
          message: payload.message,
          sourceDetail: "contact_form",
          pageUrl: payload.pageUrl,
          referrer: payload.referrer,
          gaClientId: gaClientId || undefined,
          utm: attribution?.utm,
          landingPage: attribution?.landingPage || undefined,
          gclid: attribution?.gclid || undefined,
          pagesViewed: attribution?.pages,
          foundVia,
          foundViaDetail,
        });
        if (!internal && !odooLeadId) {
          throw new Error("odoo_lead_missing");
        }

        if (!internal) {
          try {
            // Attribution ids are for Odoo/GA matching only — never disclose them
            // to Formspark.
            await deps.sendFormspark({
              ...fields,
              foundVia: foundVia ? FOUND_VIA_LABELS_FR[foundVia] : undefined,
              foundViaDetail,
            });
          } catch (error) {
            if (deps.debug) console.warn("[contact] Formspark submission failed", error);
          }
        }

        // `leadCreated` tells the page to count a conversion (generate_lead): only when Odoo
        // created the lead, never for an internal address (src/lib/lead-conversion.ts).
        return { body: internal ? { ok: true } : { ok: true, leadCreated: true }, status: 200 };
      } catch (error) {
        if (deps.debug) console.warn("[contact] submission failed", error);
        return { body: { error: "crm_unavailable" }, status: 502 };
      }
    };

    const key = submissionId ? `${payload.email.toLowerCase()}|${submissionId}` : undefined;
    const answer = await submissions.run(key, async () => {
      const result = await deliver();
      return { value: result, keep: result.status === 200 };
    });
    return respond(answer.body, answer.status);
  };
}
