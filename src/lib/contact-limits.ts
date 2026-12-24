/**
 * Field limits of the contact form, shared by the browser schema
 * (src/lib/contact-form-schema.ts) and the server schema
 * (src/lib/contact-handler.ts), so that a value the browser accepts is never
 * refused by /api/contact. Values are trimmed on both sides first.
 * Dependency-free for `node --test`.
 */
export const CONTACT_LIMITS = {
  firstName: 120,
  companyName: 160,
  phone: 80,
  subject: 160,
  message: 500,
} as const;
