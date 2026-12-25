import { LEAD_INTENTS, type LeadIntent } from "./lead-contract";

/**
 * Optional service and request context carried to the contact form
 * (/<lang>/contact/?service=<id>&intent=offer). The id is one of the contact form's subject
 * values (the service hrefs of app/[locale]/home/components/services-items.tsx
 * without "/services/"); anything else is ignored. The query string never
 * changes the contact page canonical, which is built from the path alone.
 */
export const CONTACT_SERVICE_IDS = [
  "accounting",
  "taxes",
  "payroll",
  "incorporation",
  "immigration",
  "outsourcing",
  "mergers-acquisitions",
  "corporate",
  "domiciliation",
  "odoo",
  "family-office",
] as const;

export type ContactServiceId = (typeof CONTACT_SERVICE_IDS)[number];

// Translation namespaces of the service heroes that differ from the subject id.
const NAMESPACE_ALIASES: Record<string, ContactServiceId> = {
  mna: "mergers-acquisitions",
};

export function toContactServiceId(value: unknown): ContactServiceId | null {
  if (typeof value !== "string") return null;
  const id = NAMESPACE_ALIASES[value] ?? value;
  return (CONTACT_SERVICE_IDS as readonly string[]).includes(id)
    ? (id as ContactServiceId)
    : null;
}

export function toContactIntent(value: unknown): LeadIntent | undefined {
  return LEAD_INTENTS.find(intent => intent === value);
}

export function contactHref(localePrefix: string, service?: string | null, intent?: LeadIntent): string {
  const id = toContactServiceId(service);
  const request = toContactIntent(intent);
  const query = new URLSearchParams();
  if (id) query.set("service", id);
  if (request) query.set("intent", request);
  const qs = query.toString();
  return `${localePrefix}/contact/${qs ? `?${qs}` : ""}`;
}

/**
 * Instant-quote assistant link, with the same allowlisted ?service=<id>: the
 * assistant adapts its suggestions and sends the service with the lead. Same
 * route (/<lang>/agent/), the query string never changes its canonical.
 */
export function agentHref(localePrefix: string, service?: string | null): string {
  const id = toContactServiceId(service);
  return `${localePrefix}/agent/${id ? `?service=${id}` : ""}`;
}
