import { createHash } from "crypto";
import {
  buildAnonymousSession,
  isAnonymousSessionId,
  isUsableLeadTokenSecret,
  verifyAnonymousSession,
} from "../lead-session";
import type { AgentChatMessage, AgentChatRequest } from "./request-validation";

/**
 * Anonymous part of the assistant (POST /api/agent/chat): a first answer, and
 * more, before any contact details are asked.
 *
 *   1. anonymousStart: the Turnstile token of the first message is checked once
 *      and a signed anonymous session is returned (src/lib/lead-session.ts).
 *   2. Messages with that session go to the model only: no name, no e-mail, no
 *      Odoo lead or note, no SharePoint record, no Formspark mail. The model gets
 *      a hash of the random session id as its safety identifier.
 *   3. A lead exists only when the visitor clicks « Recevoir une offre écrite »
 *      or « Être rappelé » and confirms the dialog (leadOnly, with leadIntent,
 *      src/lib/agent/lead-confirmation.ts); the conversation so far goes with it.
 *
 * The outside calls (Turnstile, the model, the rate limiter) are passed in, so
 * the unit tests run it without network and prove no lead dependency is used.
 */

export type AgentRequestKind = "anonymous_start" | "anonymous_chat" | "lead" | "lead_chat";

export function agentRequestKind(payload: AgentChatRequest): AgentRequestKind {
  if (payload.anonymousStart) return "anonymous_start";
  if (payload.leadOnly) return "lead";
  return isAnonymousSessionId(payload.leadId) ? "anonymous_chat" : "lead_chat";
}

export type AnonymousResult = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };

export type AnonymousChatDeps = {
  secret: string;
  /** Configured Turnstile secret: the token is then required and checked once. */
  turnstileConfigured: boolean;
  /** No Turnstile secret in production: never issue a session (fail closed). */
  production: boolean;
  verifyTurnstile: (token: string) => Promise<boolean>;
  /** Model call; throws with `status` (429 from the model, 500 missing configuration). */
  reply: (messages: AgentChatMessage[], safetyIdentifier: string) => Promise<string>;
  /** Per-session limiter on top of the per-address one of the route. */
  rateLimit?: (key: string) => { allowed: boolean; retryAfterMs: number };
  now?: () => number;
};

/** Hash of the random anonymous session id: a stable, non-identifying safety identifier. */
export const anonymousSafetyIdentifier = (sessionId: string) =>
  createHash("sha256").update(`anonymous|${sessionId}`).digest("hex");

export async function handleAnonymousRequest(
  payload: AgentChatRequest,
  deps: AnonymousChatDeps,
): Promise<AnonymousResult> {
  const now = deps.now ?? Date.now;
  if (!isUsableLeadTokenSecret(deps.secret)) {
    return { status: 500, body: { error: "missing_configuration" } };
  }

  if (payload.anonymousStart) {
    if (deps.turnstileConfigured) {
      if (!payload.turnstileToken) return { status: 400, body: { error: "turnstile_required" } };
      // Checked exactly once: Turnstile tokens are single-use.
      if (!(await deps.verifyTurnstile(payload.turnstileToken))) {
        return { status: 400, body: { error: "turnstile_failed" } };
      }
    } else if (deps.production) {
      return { status: 500, body: { error: "missing_configuration" } };
    }
    const session = buildAnonymousSession(deps.secret, now());
    return { status: 200, body: { ok: true, anonymous: true, leadId: session.leadId, leadToken: session.leadToken } };
  }

  const sessionId = payload.leadId || "";
  if (!verifyAnonymousSession(deps.secret, sessionId, payload.leadToken, now())) {
    return { status: 401, body: { error: "lead_invalid" } };
  }
  const messages = payload.messages ?? [];
  if (!messages.some((message) => message.role === "user")) {
    return { status: 400, body: { error: "invalid_request" } };
  }
  const limit = deps.rateLimit?.(`anonymous:${sessionId}`);
  if (limit && !limit.allowed) {
    return {
      status: 429,
      body: { error: "rate_limited" },
      headers: { "Retry-After": Math.ceil(limit.retryAfterMs / 1000).toString() },
    };
  }
  try {
    const reply = await deps.reply(messages, anonymousSafetyIdentifier(sessionId));
    return { status: 200, body: { reply } };
  } catch (error) {
    const status = (error as { status?: unknown })?.status;
    if (status === 429) return { status: 429, body: { error: "rate_limited" }, headers: { "Retry-After": "30" } };
    if (error instanceof Error && error.message === "missing_configuration") {
      return { status: 500, body: { error: "missing_configuration" } };
    }
    return { status: 500, body: { error: "agent_error" } };
  }
}
