import assert from "node:assert/strict";
import test from "node:test";

import { receiptAfterAttempt, restoredReceipt } from "./request-receipt.ts";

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
  assert.equal(restoredReceipt({ leadCreated: true, requestReceivedFor: "m1" }), "m1");
});

test("assistant : accusé effacé avant chaque envoi et lié au message envoyé", async () => {
  const { readFileSync } = await import("node:fs");
  const chat = readFileSync(new URL("../../components/agent/AgentChat.tsx", import.meta.url), "utf8");
  assert.match(chat, /setRequestReceipt\(null\);\s+setSending\(true\);/);
  assert.match(chat, /setRequestReceipt\(restoredReceipt\(saved\)\)/);
  assert.doesNotMatch(chat, /setRequestReceived|saved\.requestReceived\b/);
  assert.equal((chat.match(/receiptAfterAttempt\(\{\s+messageId: nextMessage\.id/g) ?? []).length, 2);
});
