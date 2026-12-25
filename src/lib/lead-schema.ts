import { z } from "zod";
import { LEAD_EMAIL_PATTERN, LEAD_INTENTS, LEAD_LIMITS, type LeadIntent, isSubmissionId } from "./lead-contract";

/**
 * Zod fields of a lead, built on LEAD_LIMITS (src/lib/lead-contract.ts) and
 * used by the browser schema (src/lib/contact-form-schema.ts) and both server
 * schemas (src/lib/contact-handler.ts, src/lib/agent/request-validation.ts).
 * Messages are the form's localised errors in the browser, absent on the server.
 */
export type LeadFieldMessages = { required?: string; invalidEmail?: string; maxLength?: string };

export function leadFields(messages: LeadFieldMessages = {}) {
  const max = (limit: number) => z.string().trim().max(limit, { message: messages.maxLength });
  const required = (limit: number) => z.string().trim().min(1, { message: messages.required }).max(limit, { message: messages.maxLength });
  return {
    name: required(LEAD_LIMITS.name),
    email: z
      .string()
      .trim()
      .max(LEAD_LIMITS.email, { message: messages.invalidEmail })
      // Same rule as the assistant's dialog (LEAD_EMAIL_PATTERN, the pattern of zod's .email()).
      .regex(LEAD_EMAIL_PATTERN, { message: messages.invalidEmail }),
    companyName: max(LEAD_LIMITS.companyName).optional(),
    leadIntent: z.enum(LEAD_INTENTS).optional(),
    phone: max(LEAD_LIMITS.phone).optional(),
    subject: max(LEAD_LIMITS.subject).optional(),
    message: required(LEAD_LIMITS.message),
    optionalName: max(LEAD_LIMITS.name).optional(),
    agentMessage: max(LEAD_LIMITS.agentMessage).optional(),
  };
}

/** Applied after trimming, including when the phone field is omitted. */
export function hasCallbackPhone({ leadIntent, phone }: { leadIntent?: LeadIntent | "general"; phone?: string }) {
  return leadIntent !== "callback" || Boolean(phone);
}

/** Idempotency key of the submission; an invalid one is dropped, never a reason to refuse a lead. */
export const submissionIdField = z
  .unknown()
  .transform((value) => (isSubmissionId(value) ? value : undefined))
  .optional();
