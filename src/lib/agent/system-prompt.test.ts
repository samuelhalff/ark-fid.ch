import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildAgentSystemPrompt } from "./system-prompt.ts";
import { hasUnpublishedPrice } from "./pricing.ts";
import { offerFactLines } from "../offers.ts";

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

test("politique de confidentialité : messages transmis tels qu'écrits, questions sans identification, coordonnées de la demande non ajoutées", () => {
  const expected: Record<string, RegExp[]> = {
    fr: [/transmis tels que vous les écrivez/, /coordonnées saisies pour demander une offre ou un rappel ne sont pas ajoutées/, /sans vous identifier/],
    en: [/sent as you write them/, /details entered to ask for an offer or a callback are not added/, /without identifying yourself/],
    de: [/so übermittelt werden, wie Sie sie schreiben/, /Kontaktdaten, die Sie für eine Offerte oder einen Rückruf angeben, werden dem Gespräch nicht hinzugefügt/, /ohne sich zu identifizieren/],
    es: [/transmitidos tal como los escribe/, /introducidos para pedir una oferta o una llamada no se añaden/, /sin identificarse/],
    pt: [/transmitidas tal como as escreve/, /introduzidos para pedir uma proposta ou um contacto telefónico não são acrescentados/, /sem se identificar/],
  };
  for (const [locale, patterns] of Object.entries(expected)) {
    const legal = readFileSync(new URL(`../../translations/${locale}/legal.json`, import.meta.url), "utf8");
    const azure = legal.split("\n").find((line) => line.includes("Azure AI Foundry")) ?? "";
    for (const re of patterns) assert.match(azure, re, locale);
    assert.doesNotMatch(azure, /seuls messages|messages only|allein aus|únicamente a partir|apenas a partir/, `${locale}: promesse trop large`);
  }
});

test("the prompt gives exact payroll terms and leaves employee changes unpriced", () => {
  const prompt = buildAgentSystemPrompt();
  assert.match(prompt, /billed separately from Pack Compta Starter: CHF 40 per employee per month, exactly CHF 480 per employee per year for 12 months, excluding VAT/);
  assert.match(prompt, /no published employee entry\/exit/);
  assert.match(prompt, /request a written offer/);
  assert.doesNotMatch(prompt, /CHF 350\b|480[–-]500/);
});

test("the price check rejects made-up ranges and fees, including a mixed reply", () => {
  for (const reply of [
    "CHF 480–500 per year",
    "CHF 480 - CHF 500",
    "CHF 480 to 500",
    "**CHF 480** — **500**",
    "480–500 CHF",
    "Employee entry/exit | CHF 350 per event",
    "Employee entry/exit | CHF 500 per event",
    "Entrée/sortie | 500 CHF",
    "CHF: 350",
    "CHF 480 per employee / month",
    "CHF 40 per year",
    "CHF 500 per employee per month",
    "| Service | Price (CHF) |\n| Employee entry | 350 |",
    "Payroll CHF 40 per employee / month (CHF 480–500 per year)\nEntry/exit CHF 350",
    "CHF 40 per month and **350 CHF** on exit",
    "CHF 40.50", "CHF 500’000", "CHF 1,234", "CHF 481",
  ]) assert.equal(hasUnpublishedPrice(reply), true, reply);
});

test("the price check accepts registry figures, exact payroll and non-price numbers", () => {
  for (const reply of [
    "CHF 40 per employee / month (CHF 480 per year)",
    "40 CHF pro Monat, 480 CHF pro Jahr",
    "12 employees, 3 entries, 1–3 weeks",
    "Payroll CHF 40 per employee per month. Request a written offer for onboarding.",
    "CHF 2’750", "CHF 2 750", "CHF 2.750", "3'500 CHF", "CHF 40.00",
    ...offerFactLines(),
  ]) assert.equal(hasUnpublishedPrice(reply), false, reply);
});
