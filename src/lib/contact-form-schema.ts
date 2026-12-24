import { z } from "zod";
import { CONTACT_LIMITS } from "./contact-limits";
import { isImpossibleEmailDomain } from "./form-guard";

/**
 * Browser-side schema of the contact form. Same trimming and limits as the
 * server (contactSchema in src/lib/contact-handler.ts): whitespace-only
 * required fields and over-long values are refused here, with the field's
 * own error, instead of failing later with a generic server error.
 */
export const createContactFormSchema = (errors: {
  required: string;
  invalidEmail: string;
  maxLength: string;
  consent: string;
}) =>
  z.object({
    firstName: z
      .string()
      .trim()
      .min(1, { message: errors.required })
      .max(CONTACT_LIMITS.firstName, { message: errors.maxLength }),
    email: z
      .string()
      .trim()
      .email({ message: errors.invalidEmail })
      // Reserved domains (example.com, .test, .invalid…): the server refuses them too.
      .refine((value) => !isImpossibleEmailDomain(value), {
        message: errors.invalidEmail,
      }),
    companyName: z
      .string()
      .trim()
      .max(CONTACT_LIMITS.companyName, { message: errors.maxLength })
      .optional(),
    phone: z
      .string()
      .trim()
      .max(CONTACT_LIMITS.phone, { message: errors.maxLength })
      .optional(),
    subject: z
      .string()
      .trim()
      .max(CONTACT_LIMITS.subject, { message: errors.maxLength })
      .optional(),
    // Optional, never validated: it must not block a submission.
    foundVia: z.string().optional(),
    foundViaDetail: z.string().optional(),
    message: z
      .string()
      .trim()
      .min(1, { message: errors.required })
      .max(CONTACT_LIMITS.message, { message: errors.maxLength }),
    consent: z.boolean().refine((val) => val === true, {
      message: errors.consent,
    }),
  });
