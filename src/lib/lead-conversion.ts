/**
 * When a lead counts as a conversion (generate_lead, agent_lead_confirmed):
 * only once the server confirms that a CRM lead was actually created.
 * Internal addresses (ark-fid.ch, pbm.law) and submissions the anti-abuse
 * guard drops silently get a success answer but create nothing, so they must
 * never be counted. Dependency-free for `node --test`.
 */

/** POST /api/contact answers `{ ok: true, leadCreated: true }` only after Odoo created the lead. */
export function isCreatedContactLead(body: unknown): boolean {
  return Boolean(body && typeof body === "object" && (body as { leadCreated?: unknown }).leadCreated === true);
}

/** The assistant's lead-only call returns an `odooLeadId` only when Odoo created the lead. */
export function isCreatedAgentLead(body: unknown): boolean {
  const id = body && typeof body === "object" ? (body as { odooLeadId?: unknown }).odooLeadId : undefined;
  return typeof id === "number" && Number.isInteger(id) && id > 0;
}

/**
 * The visitor's first question, sent with the lead-only call so that Odoo receives it
 * when the lead is created (not only after a successful AI reply). Empty when there is
 * no pending question or when it exceeds the chat limit (the chat then refuses it anyway).
 */
export function leadOnlyMessages(
  pending: string | null | undefined,
  maxLength: number,
): { role: "user"; content: string }[] {
  const content = (pending ?? "").trim();
  if (!content || content.length > maxLength) return [];
  return [{ role: "user", content }];
}
