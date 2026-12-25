import assert from "node:assert/strict";
import test from "node:test";

import { receiptAfterAttempt, restoredReceipt, visibleReceipt } from "./request-receipt.ts";

const base = { messageId: "m2", leadCreated: true, messageSaved: false, replied: false };

test("accusé : seulement pour le message dont la note est confirmée enregistrée", () => {
  assert.equal(receiptAfterAttempt({ ...base, messageSaved: true }), "m2");
  assert.equal(receiptAfterAttempt(base), null);
  assert.equal(receiptAfterAttempt({ ...base, messageSaved: true, leadCreated: false }), null);
  assert.equal(receiptAfterAttempt({ ...base, messageSaved: true, replied: true }), null);
});

test("accusé : un échec suivant sans enregistrement n'hérite pas de l'accusé précédent", () => {
  // Envoi 1 enregistré puis échec ; envoi 2 échoue sans messageSaved : plus d'accusé.
  let receipt = receiptAfterAttempt({ ...base, messageId: "m1", messageSaved: true });
  assert.equal(receipt, "m1");
  receipt = null; // effacé avant l'envoi suivant
  receipt = receiptAfterAttempt(base);
  assert.equal(receipt, null);
});

test("accusé après rechargement : jamais l'ancien booléen, seulement l'id enregistré d'un lead créé", () => {
  assert.equal(restoredReceipt({ leadCreated: true, requestReceived: true } as never), null);
  assert.equal(restoredReceipt({ leadCreated: true, requestReceivedFor: null }), null);
  assert.equal(restoredReceipt({ leadCreated: false, requestReceivedFor: "m1" }), null);
  assert.equal(restoredReceipt({ leadCreated: true, requestReceivedFor: "m1", messages: [{ id: "m1" }] }), "m1");
  // Message absent de l'historique repris : pas d'accusé.
  assert.equal(restoredReceipt({ leadCreated: true, requestReceivedFor: "m1" }), null);
  assert.equal(restoredReceipt({ leadCreated: true, requestReceivedFor: "m1", messages: [{ id: "m2" }] }), null);
});

test("accusé affiché seulement contre un message encore dans l'historique", () => {
  assert.equal(visibleReceipt("m1", [{ id: "m0" }, { id: "m1" }]), "m1");
  assert.equal(visibleReceipt("m1", [{ id: "m0" }]), null);
  assert.equal(visibleReceipt(null, [{ id: "m1" }]), null);
});

test("assistant : accusé effacé avant chaque envoi et lié au message envoyé", async () => {
  const { readFileSync } = await import("node:fs");
  const chat = readFileSync(new URL("../../components/agent/AgentChat.tsx", import.meta.url), "utf8");
  // Effacé avant toute validation, refus côté client compris (message trop long).
  assert.match(chat, /if \(!trimmed \|\| sending \|\| sendingRef\.current\) return;\s+\/\/[^\n]*\n\s+setRequestReceipt\(null\);\s+if \(trimmed\.length > AGENT_CHAT_MESSAGE_MAX_LENGTH\)/);
  assert.match(chat, /restoredReceipt\(\{ \.\.\.saved, messages:/);
  assert.match(chat, /\{visibleReceipt\(requestReceipt, messages\) && strings\.lead\.received/);
  // Message enregistré gardé dans l'historique ; brouillon rendu seulement sans accusé.
  assert.equal((chat.match(/if \(!receipt\) restoreDraft\(\);/g) ?? []).length, 2);
  assert.doesNotMatch(chat, /setRequestReceived|saved\.requestReceived\b/);
  assert.equal((chat.match(/receiptAfterAttempt\(\{\s*messageId: nextMessage\.id/g) ?? []).length, 2);
});

test("Turnstile sends the submitted text and keeps subsequent edits as a draft", async () => {
  const { outgoingChat } = await import("./chat-history.ts");
  assert.deepEqual(outgoingChat("edited", "original"), { trimmed: "original", remainingDraft: "edited" });
  assert.deepEqual(outgoingChat("", "original"), { trimmed: "original", remainingDraft: "" });
  assert.deepEqual(outgoingChat(" original ", "original"), { trimmed: "original", remainingDraft: "" });
  const { readFileSync } = await import("node:fs");
  const chat = readFileSync(new URL("../../components/agent/AgentChat.tsx", import.meta.url), "utf8");
  assert.match(chat, /pendingAutoSendRef\.current = null;\s+void sendMessage\(pending\)/);
});

test("blocked storage leaves the chat usable in memory", async () => {
  const { clearChatStorage, readChatStorage } = await import("./chat-history.ts");
  const denied = (): never => { throw new DOMException("Blocked", "SecurityError"); };
  for (const browser of [
    { get localStorage(): Storage { return denied(); } },
    { localStorage: { removeItem: denied } as unknown as Storage },
    { localStorage: { removeItem() {}, getItem: denied } as unknown as Storage },
  ]) {
    assert.equal(readChatStorage(browser), null);
    assert.doesNotThrow(() => clearChatStorage(browser));
  }
});
