import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildAgentSystemPrompt } from "./system-prompt.ts";

test("instructions de l'assistant : aucune coordonnée du visiteur envoyée au modèle", () => {
  const prompt = buildAgentSystemPrompt();
  assert.match(prompt, /Ark Fiduciaire's assistant/);
  assert.doesNotMatch(prompt, /@|\b(Email|E-mail|Phone|Company|Name)\s*:|Client details/i);
  assert.equal(buildAgentSystemPrompt.length, 0, "aucune donnée de la requête en entrée");
});

test("route de l'assistant : messages et instructions seuls, sans e-mail, téléphone, nom ni entreprise", () => {
  const route = readFileSync(new URL("../../../app/api/agent/chat/route.ts", import.meta.url), "utf8");
  const start = route.indexOf("const buildConversationItems");
  const items = route.slice(start, route.indexOf("\n};", start));
  assert.ok(start > 0 && items.includes("buildAgentSystemPrompt()"));
  assert.doesNotMatch(items, /email|phone|companyName|\.name\b|payload|data\./);
  assert.match(route, /buildConversationItems\(messages\)/);
  assert.doesNotMatch(route, /Client details|`(Email|Phone|Company|Name): \$\{/);
});
