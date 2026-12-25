import { z } from "zod";
import { LEAD_LIMITS } from "../lead-contract";
import { leadFields, submissionIdField } from "../lead-schema";
import { toContactServiceId } from "../contact-service";
import { CANAUX, type Canal } from "../attribution";
import { readBodyCapped } from "../form-guard";
import { AGENT_CHAT_MAX_MESSAGES, AGENT_CHAT_MESSAGE_MAX_LENGTH, AGENT_CHAT_MAX_CHARACTERS } from "./chat-history";

export { AGENT_CHAT_MAX_MESSAGES, AGENT_CHAT_MESSAGE_MAX_LENGTH, AGENT_CHAT_MAX_CHARACTERS };
export const AGENT_CHAT_MAX_BYTES = 64 * 1024;
export const AGENT_LEAD_MESSAGE_MAX_LENGTH = LEAD_LIMITS.agentMessage;

// Lead fields and limits shared with the contact form (src/lib/lead-contract.ts).
const lead = leadFields();

const emptyToUndefined = (value: unknown) => {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
};

const optionalTrimmedString = (max: number) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max).optional());


/** What the visitor explicitly asked for with the assistant's lead dialog. */
export const AGENT_LEAD_INTENTS = ["offer", "callback"] as const;
export type AgentLeadIntent = (typeof AGENT_LEAD_INTENTS)[number];

/**
 * Server-side validation for the first-party attribution sent with lead
 * submissions (src/lib/attribution.ts, LeadAttribution). Values are
 * attacker-controlled: bounded lengths, a known channel, a bare host, a
 * pathname only; the lead formatter strips markup. Unknown keys (a gclid, a
 * page list, a full referrer, a GA client id from an older page) are dropped,
 * so they never reach Odoo. Invalid attribution is dropped (`.catch`) so it can
 * never cost a lead.
 */
const attributionString = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z.string().max(max).optional().or(z.literal("")),
  );

const attributionPathname = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/[^\s?#]*$/);

export const attributionSchema = z
  .object({
    canal: z.enum(CANAUX as unknown as [Canal, ...Canal[]]).optional().catch(undefined),
    referrerDomain: z
      .string()
      .trim()
      .max(100)
      .regex(/^[a-z0-9.-]+$/i)
      .optional()
      .catch(undefined),
    landingPage: attributionPathname.optional().or(z.literal("")).catch(undefined),
    utm: z
      .object({
        source: attributionString(150),
        medium: attributionString(150),
        campaign: attributionString(150),
        term: attributionString(150),
        content: attributionString(150),
      })
      .partial()
      .optional()
      .catch(undefined),
    aiSource: z.string().trim().max(40).regex(/^[a-z0-9_.-]*$/i).optional().catch(undefined),
  })
  .optional()
  .catch(undefined);

export type AttributionInput = z.infer<typeof attributionSchema>;

export const agentChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(AGENT_CHAT_MESSAGE_MAX_LENGTH).trim().min(1),
});

/**
 * Three kinds of request (app/api/agent/chat/route.ts):
 *   - anonymousStart: Turnstile token only; answers a signed anonymous session.
 *     No name, no e-mail, nothing stored, no lead.
 *   - chat (no leadOnly): messages with a session (anonymous, or the one a lead
 *     confirmation returned). Anonymous messages go to the model only.
 *   - leadOnly: the visitor clicked « Recevoir une offre écrite » or « Être
 *     rappelé » and confirmed the dialog: name, e-mail (and phone for a
 *     callback), the conversation so far, Turnstile. The only request that
 *     creates a lead.
 */
export const agentChatRequestSchema = z
  .object({
    email: z.preprocess(emptyToUndefined, lead.email.optional()),
    anonymousStart: z.boolean().optional(),
    leadIntent: z.enum(AGENT_LEAD_INTENTS).optional(),
    name: z.preprocess(emptyToUndefined, lead.optionalName),
    companyName: z.preprocess(emptyToUndefined, lead.companyName),
    phone: z.preprocess(emptyToUndefined, lead.phone),
    messages: z
      .array(agentChatMessageSchema)
      .max(AGENT_CHAT_MAX_MESSAGES)
      .superRefine((items, ctx) => {
        if (items.reduce((sum, m) => sum + m.content.length, 0) > AGENT_CHAT_MAX_CHARACTERS) {
          ctx.addIssue({ code: "too_big", type: "string", maximum: AGENT_CHAT_MAX_CHARACTERS, inclusive: true });
        }
      })
      .optional(),
    transcriptOffset: z.number().int().min(0).max(1_000_000).optional(),
    leadOnly: z.boolean().optional(),
    leadMessage: z.preprocess(emptyToUndefined, lead.agentMessage),
    // Idempotency key of the lead confirmation (src/lib/lead-contract.ts).
    submissionId: submissionIdField,
    leadId: optionalTrimmedString(120),
    leadToken: optionalTrimmedString(240),
    odooLeadId: z.number().int().positive().optional(),
    odooLeadToken: optionalTrimmedString(128),
    sessionId: optionalTrimmedString(160),
    // Service page the visitor came from (?service=<id>), allowlisted as the contact form's
    // preselect (src/lib/contact-service.ts); anything else is dropped, never a refused lead.
    service: z.preprocess((value) => toContactServiceId(value) ?? undefined, z.string().optional()),
    // First-touch attribution, only with a lead and only when the visitor has not refused
    // cookies (src/lib/lead-contract.ts). Page addresses, GA client ids, gclids and page lists
    // from an older page are unknown keys, dropped here.
    attribution: attributionSchema,
    turnstileToken: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).optional(),
    ),
  })
  .superRefine((value, ctx) => {
    const messages = value.messages ?? [];
    if (value.anonymousStart) {
      if (value.leadOnly) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "anonymousStart excludes leadOnly", path: ["anonymousStart"] });
      }
      return;
    }
    if (value.leadOnly) {
      // A lead only on an explicit request, with the details it needs.
      if (!value.email) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "email required", path: ["email"] });
      }
      if (!value.leadIntent) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "leadIntent required", path: ["leadIntent"] });
      }
      if (value.leadIntent === "callback" && !value.phone) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "phone required for a callback", path: ["phone"] });
      }
      if (!value.name) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "name required", path: ["name"] });
      }
      // Require a question followed by an answer, even for direct API requests.
      const firstUser = messages.findIndex((message) => message.role === "user");
      if (firstUser < 0 || !messages.some((message, i) => i > firstUser && message.role === "assistant")) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "conversation required", path: ["messages"] });
      }
      return;
    }
    if (messages.length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "messages must include at least one item",
        path: ["messages"],
      });
    }
    if (!value.leadOnly) {
      if (!value.leadId || !value.leadToken) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "leadId and leadToken required",
          path: ["leadId"],
        });
      }
    }
  });

export type AgentChatMessage = z.infer<typeof agentChatMessageSchema>;
export type AgentChatRequest = z.infer<typeof agentChatRequestSchema>;

export type AgentChatRequestValidationResult =
  | { success: true; data: AgentChatRequest }
  | {
      success: false;
      error: "invalid_request" | "lead_required" | "payload_too_large";
      status: 400 | 401 | 413;
    };

const isLeadRequiredIssue = (issue: z.ZodIssue) =>
  issue.code === z.ZodIssueCode.custom && issue.path.includes("leadId");

export function parseAgentChatRequest(
  value: unknown,
): AgentChatRequestValidationResult {
  const result = agentChatRequestSchema.safeParse(value);
  if (!result.success) {
    if (result.error.issues.some((issue) => issue.path[0] === "messages" && issue.code === "too_big")) {
      return { success: false, error: "payload_too_large", status: 413 };
    }
    const leadRequired = result.error.issues.some(isLeadRequiredIssue);
    if (leadRequired) {
      return { success: false, error: "lead_required", status: 401 };
    }
    return { success: false, error: "invalid_request", status: 400 };
  }

  return { success: true, data: result.data };
}

export async function readAgentChatRequest(request: Request): Promise<AgentChatRequestValidationResult> {
  try {
    const raw = await readBodyCapped(request, AGENT_CHAT_MAX_BYTES);
    if (raw === null) return { success: false, error: "payload_too_large", status: 413 };
    return parseAgentChatRequest(JSON.parse(raw));
  } catch {
    return { success: false, error: "invalid_request", status: 400 };
  }
}

/** The original question goes to Odoo even after it leaves the rolling transcript. */
export function resolveLeadMessage(
  payload: Pick<AgentChatRequest, "leadMessage" | "messages" | "leadIntent">,
): string {
  if (payload.leadMessage) return payload.leadMessage;
  const questions = payload.messages?.filter((message) => message.role === "user");
  // Explicit requests start with the first question. Legacy callers used the latest.
  return questions?.at(payload.leadIntent ? 0 : -1)?.content ?? "";
}
