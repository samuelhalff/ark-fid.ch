import { z } from "zod";
import { isImpossibleEmailDomain } from "./form-guard";
import { LEAD_LIMITS } from "./lead-contract";
import { hasCallbackPhone, leadFields } from "./lead-schema";

/**
 * Browser-side schema of the contact form. Same fields, trimming and limits as
 * the server (contactSchema in src/lib/contact-handler.ts), both built by
 * leadFields (src/lib/lead-schema.ts): whitespace-only required fields and
 * over-long values are refused here, with the field's own error, instead of
 * failing later with a generic server error.
 */
export const createContactFormSchema = (errors: {
  required: string;
  invalidEmail: string;
  maxLength: string;
  nameTooLong?: string;
  consent: string;
}) => {
  const fields = leadFields(errors);
  const nameTooLong = errors.nameTooLong ?? errors.maxLength;
  const names = leadFields({ ...errors, maxLength: nameTooLong });
  return z.object({
    firstName: names.name,
    lastName: names.optionalName,
    // Reserved domains (example.com, .test, .invalid…): the server's form guard refuses them too.
    email: fields.email.refine((value) => !isImpossibleEmailDomain(value), {
      message: errors.invalidEmail,
    }),
    companyName: fields.companyName,
    leadIntent: fields.leadIntent,
    phone: fields.phone,
    subject: fields.subject,
    // Optional, never validated: it must not block a submission.
    foundVia: z.string().optional(),
    foundViaDetail: z.string().optional(),
    message: fields.message,
    consent: z.boolean().refine((val) => val === true, {
      message: errors.consent,
    }),
  })
    .refine(hasCallbackPhone, { path: ["phone"], message: errors.required })
    // The API and Odoo use a single name. Keep its existing combined limit.
    .refine(({ firstName, lastName }) => !lastName || firstName.length + 1 + lastName.length <= LEAD_LIMITS.name, {
      path: ["lastName"], message: nameTooLong,
    })
    .transform(({ firstName, lastName, ...rest }) => ({
      ...rest, firstName: lastName ? `${firstName} ${lastName}` : firstName,
    }));
};
