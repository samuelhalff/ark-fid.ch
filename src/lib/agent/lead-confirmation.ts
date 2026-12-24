import { createLeadDedupe, submissionKey, toLeadRef, type LeadRef } from "../lead-contract";
import type { WebsiteLeadInput } from "../odoo/leads";
import type { AgentChatRequest } from "./request-validation";

/**
 * Lead-only confirmation of the assistant (POST /api/agent/chat with leadOnly),
 * after the Turnstile check, with the outside calls (Odoo, SharePoint,
 * Formspark) passed in so the unit tests can run it without network.
 *
 * An internal address gets a signed synthetic session and no prospect record;
 * anyone else gets an Odoo lead first (no lead, no session), then the chat
 * session and the notification. `leadCreated: true` is the same confirmation as
 * /api/contact.
 *
 * Idempotency (src/lib/lead-contract.ts): the submission identity covers the
 * submission id, the fields and the chat session. A retry in this process gets
 * the first result back (in-memory fast path); after a restart the Odoo lookup
 * by identity (src/lib/odoo/leads.ts) finds the lead, and the notification is
 * not sent again.
 */

export type LeadConfirmation = { status: number; body: Record<string, unknown> };
type ChatSession = { leadId: string; leadToken: string };

export type AgentLeadDeps = {
  isInternal: (email: string) => boolean;
  syntheticSession: () => ChatSession;
  /** Odoo lead found by submission identity or created; throws or null when the CRM is unavailable. */
  createLead: (input: WebsiteLeadInput) => Promise<LeadRef | number | null | undefined>;
  /** Persistent chat session (SharePoint); on failure the synthetic session is used. */
  chatSession?: (payload: AgentChatRequest) => Promise<ChatSession>;
  /** Notification to the team (Formspark); a failure never costs the lead. */
  notify?: (payload: AgentChatRequest, message: string) => Promise<void>;
  signOdooLead: (leadId: string, odooLeadId: number) => string;
  log?: (message: string) => void;
  dedupe?: ReturnType<typeof createLeadDedupe<LeadConfirmation>>;
};

/** What Odoo receives for an assistant lead (no anti-abuse field, no session token). */
export function agentLeadInput(payload: AgentChatRequest, message: string, submission?: string): WebsiteLeadInput {
  return {
    name: payload.name,
    email: payload.email,
    companyName: payload.companyName,
    phone: payload.phone,
    // Service page the visitor came from (allowlisted id), as the contact form's subject.
    subject: payload.service || undefined,
    message,
    sourceDetail: "instant_quote",
    submission,
    pageUrl: payload.pageUrl,
    referrer: payload.referrer,
    gaClientId: payload.gaClientId,
    utm: payload.utm,
    landingPage: payload.attribution?.landingPage || undefined,
    gclid: payload.attribution?.gclid || undefined,
    pagesViewed: payload.attribution?.pages,
  };
}

/** Submission identity of an assistant lead: id, fields, service and chat session. */
export function agentSubmissionKey(payload: AgentChatRequest, leadMessage: string): string | null {
  return submissionKey("agent_lead", payload.submissionId, {
    email: payload.email,
    name: payload.name,
    companyName: payload.companyName,
    phone: payload.phone,
    leadMessage,
    // Only when given: without a service the identity stays the one of earlier versions.
    ...(payload.service ? { service: payload.service } : {}),
    sessionId: payload.sessionId,
  });
}

export function createAgentLeadConfirmer(deps: AgentLeadDeps) {
  const dedupe = deps.dedupe ?? createLeadDedupe<LeadConfirmation>();
  const log = deps.log ?? ((message: string) => console.error(message));

  async function confirmOnce(
    payload: AgentChatRequest,
    leadMessage: string,
    submission: string | null,
    persistentSession: boolean,
  ): Promise<LeadConfirmation> {
    if (deps.isInternal(payload.email)) {
      const synthetic = deps.syntheticSession();
      return { status: 200, body: { ok: true, leadId: synthetic.leadId, leadToken: synthetic.leadToken } };
    }

    let lead: LeadRef | null = null;
    try {
      lead = toLeadRef(await deps.createLead(agentLeadInput(payload, leadMessage, submission ?? undefined)));
    } catch (error) {
      // Message only, no contact data.
      log(`[agent] Odoo lead creation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!lead) {
      log("[agent] Lead lost: CRM unavailable during lead-only confirmation");
      return { status: 502, body: { error: "crm_unavailable" } };
    }

    let session = deps.syntheticSession();
    if (persistentSession && deps.chatSession) {
      try {
        session = await deps.chatSession(payload);
      } catch {
        // Synthetic session: the chat still works, the transcript goes to Odoo notes.
      }
    }
    // Notified once, with the lead's creation: a lead found by its identity was notified then.
    if (!lead.existing && deps.notify) {
      try {
        await deps.notify(payload, leadMessage);
      } catch {
        // The lead is in Odoo; a lost notification never fails the confirmation.
      }
    }
    return {
      status: 200,
      body: {
        ok: true,
        leadCreated: true,
        leadId: session.leadId,
        leadToken: session.leadToken,
        odooLeadId: lead.id,
        odooLeadToken: deps.signOdooLead(session.leadId, lead.id),
      },
    };
  }

  return async function confirmLead(
    payload: AgentChatRequest,
    leadMessage: string,
    { persistentSession = false }: { persistentSession?: boolean } = {},
  ): Promise<LeadConfirmation> {
    const submission = agentSubmissionKey(payload, leadMessage);
    const { value } = await dedupe.run(
      submission,
      () => confirmOnce(payload, leadMessage, submission, persistentSession),
      (result) => result.status === 200,
    );
    return value;
  };
}
