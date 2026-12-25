import { LEAD_LIMITS } from "../lead-contract";

// Shared by the browser and API without bundling the server schema in AgentChat.
export const AGENT_CHAT_MAX_MESSAGES = 12;
export const AGENT_CHAT_MESSAGE_MAX_LENGTH = LEAD_LIMITS.agentMessage;
export const AGENT_CHAT_MAX_CHARACTERS = 16_000;

type ChatMessage = { role: "user" | "assistant"; content: string };

/** Keep the latest turns within the API budget, even after a long model reply. */
export function chatHistory(messages: ChatMessage[]) {
  const history: ChatMessage[] = [];
  let remaining = AGENT_CHAT_MAX_CHARACTERS;
  for (const message of messages.slice(-AGENT_CHAT_MAX_MESSAGES).reverse()) {
    const content = message.content.trim().slice(0, AGENT_CHAT_MESSAGE_MAX_LENGTH);
    if (content.length > remaining) break;
    history.unshift({ role: message.role, content });
    remaining -= content.length;
  }
  return history;
}

/** Verification authorizes only what the visitor submitted. Keep later edits in the composer. */
export function outgoingChat(input: string, pending?: string) {
  const trimmed = (pending ?? input).trim();
  return { trimmed, remainingDraft: input.trim() === trimmed ? "" : input };
}

export const STORAGE_KEY = "ark-agent-chat-v3";

export function readChatStorage(browser: Pick<Window, "localStorage">) {
  try {
    browser.localStorage.removeItem("ark-agent-chat");
    browser.localStorage.removeItem("ark-agent-chat-v2");
    return browser.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Private browsing may deny the getter itself or either operation. React keeps the session.
    return null;
  }
}

export function clearChatStorage(browser: Pick<Window, "localStorage">) {
  try {
    browser.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable.
  }
}

/** Older saved chats only have the rolling history. */
export function originalQuestion(saved: { firstQuestion?: unknown; messages?: ChatMessage[] }) {
  if (typeof saved.firstQuestion === "string" && saved.firstQuestion) return saved.firstQuestion;
  return saved.messages?.find((message) => message.role === "user")?.content ?? "";
}
