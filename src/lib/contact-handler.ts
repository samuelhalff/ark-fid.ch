import { z } from "zod";
import { CONTACT_LIMITS } from "./contact-limits";
import { attributionSchema } from "./agent/request-validation";
import { FOUND_VIA_LABELS_FR, normalizeFoundVia } from "./found-via";
import { createFormGuard, readBodyCapped } from "./form-guard";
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
});

export type ContactPayload = z.infer<typeof contactSchema>;
/** What Formspark receives: the visitor's fields, without attribution ids or anti-abuse fields. */
export type FormsparkPayload = Omit<ContactPayload, "turnstileToken" | "contactRef" | "gaClientId" | "attribution">;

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

export function createContactHandler(deps: ContactDeps) {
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

    const { turnstileToken: _token, contactRef: _honeypot, gaClientId, attribution, ...fields } = payload;
    const { foundVia, foundViaDetail } = normalizeFoundVia(payload.foundVia, payload.foundViaDetail);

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

      // `leadCreated`: Odoo returned the new lead (checked above). The page shows its
      // success confirmation and counts generate_lead only then; never for an internal
      // address nor for a submission the anti-abuse guard dropped silently.
      return respond(internal ? { ok: true } : { ok: true, leadCreated: true });
    } catch (error) {
      if (deps.debug) console.warn("[contact] submission failed", error);
      return respond({ error: "crm_unavailable" }, 502);
    }
  };
}
