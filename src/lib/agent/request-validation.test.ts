import assert from "node:assert/strict";
import test from "node:test";

import {
  AGENT_CHAT_MESSAGE_MAX_LENGTH,
  parseAgentChatRequest,
} from "./request-validation.ts";

const validBasePayload = {
  email: "client@example.com",
  leadId: "lead-1",
  leadToken: "t".repeat(64),
};

test("parseAgentChatRequest reports oversized last user message as payload_too_large", () => {
  const result = parseAgentChatRequest({
    ...validBasePayload,
    messages: [
      { role: "user", content: "hello" },
      {
        role: "user",
        content: "x".repeat(AGENT_CHAT_MESSAGE_MAX_LENGTH + 1),
      },
    ],
  });

  assert.equal(result.success, false);
  assert.equal(result.error, "payload_too_large");
  assert.equal(result.status, 413);
});

test("parseAgentChatRequest accepts oversized assistant messages in history", () => {
  const result = parseAgentChatRequest({
    ...validBasePayload,
    messages: [
      {
        role: "assistant",
        content: "x".repeat(AGENT_CHAT_MESSAGE_MAX_LENGTH * 2),
      },
      { role: "user", content: "short reply" },
    ],
  });

  assert.equal(result.success, true);
});

test("parseAgentChatRequest accepts messages up to the configured chat limit", () => {
  const result = parseAgentChatRequest({
    ...validBasePayload,
    messages: [
      {
        role: "user",
        content: "x".repeat(AGENT_CHAT_MESSAGE_MAX_LENGTH),
      },
    ],
  });

  assert.equal(result.success, true);
});

test("parseAgentChatRequest reports missing lead credentials as lead_required", () => {
  const result = parseAgentChatRequest({
    email: "client@example.com",
    messages: [{ role: "user", content: "hello" }],
  });

  assert.equal(result.success, false);
  assert.equal(result.error, "lead_required");
  assert.equal(result.status, 401);
});

test("parseAgentChatRequest: a lead request needs the intent, the name and the conversation", () => {
  const base = {
    leadOnly: true,
    leadIntent: "offer",
    name: "Jeanne Test",
    email: "jeanne@bluewin.ch",
    messages: [
      { role: "user", content: "Combien pour une Sàrl ?" },
      { role: "assistant", content: "Cela dépend du volume." },
    ],
  };
  assert.equal(parseAgentChatRequest(base).success, true);
  for (const broken of [
    { ...base, leadIntent: undefined },
    { ...base, name: "" },
    { ...base, messages: [] },
    { ...base, messages: [{ role: "assistant", content: "Bonjour" }] },
    { ...base, leadIntent: "callback" },
  ]) {
    assert.equal(parseAgentChatRequest(broken).success, false, JSON.stringify(broken).slice(0, 80));
  }
  assert.equal(parseAgentChatRequest({ ...base, leadIntent: "callback", phone: "+41 22 000 00 00" }).success, true);
});
