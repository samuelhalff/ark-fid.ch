import { createLeadDedupe, leadFingerprint, submissionKey, toLeadRef, type LeadRef } from "../lead-contract";
import { leadAttributionFields, type WebsiteLeadInput } from "../odoo/leads";
import { checkedTranscript } from "./pricing";
import type { AgentChatRequest, AgentLeadIntent } from "./request-validation";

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
  syncTranscript: (leadId: number, input: WebsiteLeadInput) => Promise<void>;
  /** Persistent chat session (SharePoint); on failure the synthetic session is used. */
  chatSession?: (payload: AgentChatRequest) => Promise<ChatSession>;
  /** Notification to the team (Formspark); a failure never costs the lead. */
  notify?: (payload: AgentChatRequest, message: string) => Promise<void>;
  signOdooLead: (leadId: string, odooLeadId: number) => string;
  log?: (message: string) => void;
  dedupe?: ReturnType<typeof createLeadDedupe<LeadConfirmation>>;
};

const INTENT_LINES: Record<AgentLeadIntent, string> = {
  offer: "Request: written offer",
  callback: "Request: callback",
};

/** First line of the lead's message: what the visitor asked for, then their first question. */
export function agentLeadMessage(intent: AgentLeadIntent | undefined, leadMessage: string): string {
  const line = intent ? INTENT_LINES[intent] : "";
  return [line, leadMessage.trim()].filter(Boolean).join("\n\n");
}

/**
 * What Odoo receives for an assistant lead (no anti-abuse field, no session token):
 * the contact details, the request (offer or callback), the conversation so far as the
 * visitor had it with the assistant, and the first-touch attribution only when the
 * visitor has not refused cookies (absent otherwise, src/lib/lead-contract.ts).
 */
export function agentLeadInput(payload: AgentChatRequest, message: string, submission?: string): WebsiteLeadInput {
  const transcript = (payload.messages ?? []).map(({ role, content }) => ({ role, content }));
  return {
    name: payload.name,
    email: payload.email ?? "",
    companyName: payload.companyName,
    phone: payload.phone,
    // Service page the visitor came from (allowlisted id), as the contact form's subject.
    subject: payload.service || undefined,
    message: agentLeadMessage(payload.leadIntent, message),
    sourceDetail: "instant_quote",
    submission,
    ...leadAttributionFields(payload.attribution),
    ...(transcript.length ? { transcript, transcriptOffset: payload.transcriptOffset } : {}),
  };
}

/** Submission identity of an assistant lead: id, fields, service and chat session. */
export function agentSubmissionKey(payload: AgentChatRequest): string | null {
  return submissionKey("agent_lead", payload.submissionId, {
    email: payload.email,
    name: payload.name,
    companyName: payload.companyName,
    phone: payload.phone,
    // Never use the first visible turn as identity. It changes when the window rolls.
    leadMessage: payload.leadMessage ?? "",
    // Only when given: without them the identity stays the one of earlier versions.
    ...(payload.service ? { service: payload.service } : {}),
    ...(payload.leadIntent ? { intent: payload.leadIntent } : {}),
    sessionId: payload.sessionId,
  });
}

export function createAgentLeadConfirmer(deps: AgentLeadDeps) {
  const dedupe = deps.dedupe ?? createLeadDedupe<LeadConfirmation>();
  const log = deps.log ?? ((message: string) => console.error(message));

  // Keep only a fingerprint with the cached result. Serialize overlapping retries for this lead.
  const transcripts = new WeakMap<LeadConfirmation, { fingerprint: string; pending: Promise<void> }>();
  const fingerprint = (payload: AgentChatRequest) =>
    leadFingerprint({ messages: payload.messages, offset: payload.transcriptOffset });

  async function confirmOnce(
    payload: AgentChatRequest,
    leadMessage: string,
    submission: string | null,
    persistentSession: boolean,
  ): Promise<LeadConfirmation> {
    if (deps.isInternal(payload.email ?? "")) {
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
        await deps.notify(payload, agentLeadMessage(payload.leadIntent, leadMessage));
      } catch {
        // The lead is in Odoo; a lost notification never fails the confirmation.
      }
    }
    const result = {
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
    transcripts.set(result, { fingerprint: lead.existing ? "" : fingerprint(payload), pending: Promise.resolve() });
    return result;
  }

  return async function confirmLead(
    payload: AgentChatRequest,
    leadMessage: string,
    { persistentSession = false, pageLanguage = "en" }: { persistentSession?: boolean; pageLanguage?: string } = {},
  ): Promise<LeadConfirmation> {
    // Check client-supplied history before any CRM write, notification or retry.
    if (payload.messages) payload = { ...payload, messages: checkedTranscript(payload.messages, pageLanguage) };
    const submission = agentSubmissionKey(payload);
    const { value } = await dedupe.run(
      submission,
      () => confirmOnce(payload, payload.leadMessage || leadMessage, submission, persistentSession),
      (result) => result.status === 200,
    );
    const state = transcripts.get(value);
    const leadId = value.body.odooLeadId;
    if (state && submission && typeof leadId === "number" && payload.messages?.length) {
      const incoming = fingerprint(payload);
      const sync = state.pending.then(async () => {
        if (state.fingerprint === incoming) return;
        await deps.syncTranscript(leadId, agentLeadInput(payload, leadMessage, submission));
        state.fingerprint = incoming;
      });
      state.pending = sync.catch(() => {});
      try {
        await sync;
      } catch {
        log("[agent] Odoo transcript update failed");
        return { status: 502, body: { error: "crm_unavailable" } };
      }
    }
    return value;
  };
}
