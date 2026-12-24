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

test("politique de confidentialité : messages transmis tels qu'écrits, coordonnées de l'identification non ajoutées", () => {
  const expected: Record<string, RegExp[]> = {
    fr: [/transmis tels que vous les écrivez/, /étape d'identification ne sont pas ajoutées/],
    en: [/sent as you write them/, /identification step are not added/],
    de: [/so übermittelt werden, wie Sie sie schreiben/, /Identifikationsschritt erfassten Kontaktdaten werden dem Gespräch nicht hinzugefügt/],
    es: [/transmitidos tal como los escribe/, /paso de identificación no se añaden/],
    pt: [/transmitidas tal como as escreve/, /passo de identificação não são acrescentados/],
  };
  for (const [locale, patterns] of Object.entries(expected)) {
    const legal = readFileSync(new URL(`../../translations/${locale}/legal.json`, import.meta.url), "utf8");
    const azure = legal.split("\n").find((line) => line.includes("Azure AI Foundry")) ?? "";
    for (const re of patterns) assert.match(azure, re, locale);
    assert.doesNotMatch(azure, /seuls messages|messages only|allein aus|únicamente a partir|apenas a partir/, `${locale}: promesse trop large`);
  }
});
