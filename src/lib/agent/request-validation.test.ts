import assert from "node:assert/strict";
import test from "node:test";

import {
  AGENT_CHAT_MESSAGE_MAX_LENGTH,
  AGENT_CHAT_MAX_CHARACTERS,
  AGENT_CHAT_MAX_BYTES,
  AGENT_CHAT_MAX_MESSAGES,
  readAgentChatRequest,
  parseAgentChatRequest,
} from "./request-validation.ts";
import { chatHistory } from "./chat-history.ts";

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

test("anonymous chat bounds each role, message count and combined history before a reply", () => {
  const parse = (messages: unknown[]) => parseAgentChatRequest({ ...validBasePayload, leadId: "anon-1", messages });
  const short = { role: "user" as const, content: "?" };
  const large = { role: "assistant" as const, content: "x".repeat(AGENT_CHAT_MESSAGE_MAX_LENGTH) };
  const tooBig = { success: false, error: "payload_too_large", status: 413 };
  for (const role of ["assistant", "user"]) {
    assert.deepEqual(parse([{ role, content: large.content + "x" }, short]), tooBig);
  }
  assert.equal(parse(Array(AGENT_CHAT_MAX_MESSAGES).fill(short)).success, true);
  assert.deepEqual(parse(Array(AGENT_CHAT_MAX_MESSAGES + 1).fill(short)), tooBig);
  const full = Array(AGENT_CHAT_MAX_CHARACTERS / AGENT_CHAT_MESSAGE_MAX_LENGTH).fill(large);
  assert.equal(parse(full).success, true);
  assert.deepEqual(parse([...full, short]), tooBig);
  const history = chatHistory([...full, { ...large, content: large.content.repeat(2) }, short]);
  assert.deepEqual(history.at(-1), short);
  assert.equal(parse(history).success, true);
});

test("readAgentChatRequest caps actual UTF-8 bytes before JSON parsing", async () => {
  const read = (body: string) => readAgentChatRequest(new Request("https://ark-fid.ch/api/agent/chat/", {
    method: "POST", body, headers: { "content-length": "1" },
  }));
  assert.deepEqual(await read("é".repeat(AGENT_CHAT_MAX_BYTES / 2 + 1)),
    { success: false, error: "payload_too_large", status: 413 });
  assert.deepEqual(await read("{"), { success: false, error: "invalid_request", status: 400 });
  assert.equal((await read('{"anonymousStart":true}'.padEnd(AGENT_CHAT_MAX_BYTES))).success, true);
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
  for (const leadIntent of ["offer", "callback"]) {
    const request = { ...base, leadIntent, phone: "+41 22 000 00 00" };
    for (const messages of [[base.messages[0]], [...base.messages].reverse()]) {
      assert.deepEqual(parseAgentChatRequest({ ...request, messages }),
        { success: false, error: "invalid_request", status: 400 }, leadIntent);
    }
  }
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
