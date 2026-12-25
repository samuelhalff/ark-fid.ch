import assert from "node:assert/strict";
import test from "node:test";

import { isCreatedAgentLead, isCreatedContactLead, leadOnlyMessages } from "./lead-conversion.ts";
import { AGENT_CHAT_MESSAGE_MAX_LENGTH, parseAgentChatRequest, resolveLeadMessage } from "./agent/request-validation.ts";

test("contact form: a conversion only when the server confirms a created lead", () => {
  assert.equal(isCreatedContactLead({ ok: true, leadCreated: true }), true);
  // Silent honeypot drop and internal addresses: success answer, nothing created.
  assert.equal(isCreatedContactLead({ ok: true }), false);
  assert.equal(isCreatedContactLead({ ok: true, leadCreated: false }), false);
  assert.equal(isCreatedContactLead({ ok: true, leadCreated: "true" }), false);
  assert.equal(isCreatedContactLead(null), false);
  assert.equal(isCreatedContactLead("ok"), false);
});

test("assistant: a conversion only when Odoo returned a lead id", () => {
  assert.equal(isCreatedAgentLead({ ok: true, leadId: "odoo-1", leadToken: "t", odooLeadId: 42 }), true);
  // Internal testers get a synthetic session without odooLeadId.
  assert.equal(isCreatedAgentLead({ ok: true, leadId: "synthetic-1", leadToken: "t" }), false);
  assert.equal(isCreatedAgentLead({ odooLeadId: 0 }), false);
  assert.equal(isCreatedAgentLead({ odooLeadId: "42" }), false);
  assert.equal(isCreatedAgentLead({ odooLeadId: 1.5 }), false);
  assert.equal(isCreatedAgentLead(undefined), false);
});

test("the first question travels whole with the lead-only call (longer than the old 240-character leadMessage)", () => {
  const question = `Je crée une Sàrl à Genève. ${"Détails ".repeat(180)}`.trim();
  assert.ok(question.length > 240 && question.length <= AGENT_CHAT_MESSAGE_MAX_LENGTH);
  const messages = leadOnlyMessages(`  ${question}  `, AGENT_CHAT_MESSAGE_MAX_LENGTH);
  assert.deepEqual(messages, [{ role: "user", content: question }]);

  const parsed = parseAgentChatRequest({ email: "jeanne@bluewin.ch", name: "Jeanne", leadOnly: true, leadIntent: "offer", messages: [...messages, { role: "assistant", content: "Première réponse." }] });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    const last = parsed.data.messages?.filter((m) => m.role === "user").at(-1)?.content;
    assert.equal(last, question, "the server sees the full question, not a 240-character cut");
  }
});

test("no pending question, or one over the chat limit: the lead-only call carries no message", () => {
  assert.deepEqual(leadOnlyMessages(null, AGENT_CHAT_MESSAGE_MAX_LENGTH), []);
  assert.deepEqual(leadOnlyMessages("   ", AGENT_CHAT_MESSAGE_MAX_LENGTH), []);
  assert.deepEqual(leadOnlyMessages("x".repeat(AGENT_CHAT_MESSAGE_MAX_LENGTH + 1), AGENT_CHAT_MESSAGE_MAX_LENGTH), []);
});

test("the lead stores the full first question at creation (leadMessage first, else the last user message)", () => {
  const question = "Q".repeat(1500);
  assert.equal(resolveLeadMessage({ messages: leadOnlyMessages(question, AGENT_CHAT_MESSAGE_MAX_LENGTH) }), question);
  assert.equal(resolveLeadMessage({ leadMessage: "court", messages: [{ role: "user", content: question }] }), "court");
  assert.equal(
    resolveLeadMessage({ messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }] }),
    "c",
  );
  assert.equal(resolveLeadMessage({ messages: [] }), "");
});
