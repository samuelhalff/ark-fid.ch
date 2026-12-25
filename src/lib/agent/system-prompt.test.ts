import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildAgentSystemPrompt } from "./system-prompt.ts";
import { locales, type Locale } from "../i18n-locales.ts";
import { offerFactLines, fillOfferTokens, FEES, formatChf, OFFERS } from "../offers.ts";
import { conversationLanguage } from "./language.ts";
import { renderFee, type Fee } from "./fees.ts";
import { checkedTranscript, renderReply } from "./pricing.ts";
import { readChatStorage, STORAGE_KEY } from "./chat-history.ts";
import { createAgentLeadConfirmer } from "./lead-confirmation.ts";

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
  assert.ok(start > 0 && items.includes("buildAgentSystemPrompt(language)"));
  assert.doesNotMatch(items, /email|phone|companyName|\.name\b|payload|data\./);
  assert.match(route, /buildConversationItems\(messages, resolved\)/);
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
  assert.match(prompt, /never write our fees as raw numbers/i);
  assert.match(prompt, /no published employee entry\/exit/);
  assert.match(prompt, /request a written offer/);
  assert.doesNotMatch(prompt, /CHF\s*\d/);
  const rendered = renderReply(prompt, "en");
  for (const line of offerFactLines()) assert.ok(rendered.includes(line), line);
  assert.match(rendered, /CHF 480 per employee per year/);
});

function content(locale: Locale, name: string) {
  return fillOfferTokens(JSON.parse(readFileSync(new URL(`../../translations/${locale}/${name}.json`, import.meta.url), "utf8")), locale);
}

for (const locale of locales) {
  test(`${locale}: actual FAQs and resource articles survive unchanged`, () => {
    const check = (text: string, label: string) => {
      const result = renderReply(text, locale);
      const diff = [...text].findIndex((char, i) => result[i] !== char);
      assert.ok(result === text, `${label}: ${text.slice(Math.max(0, diff-80), diff+90)}`);
    };
    const faq = content(locale, "faq");
    assert.match(faq.Answer1, /CHF/);
    for (const [key, answer] of Object.entries(faq)) {
      if (key.startsWith("Answer")) check(String(answer), key);
    }
    for (const name of ["incorporation", "accounting", "domiciliation"]) {
      const service = content(locale, name);
      for (const item of [...service.Faq.Questions, ...(service.Presentation?.CommonQuestions?.Questions ?? [])]) {
        if (item.Answer) check(item.Answer, name);
      }
    }
    const articles = content(locale, "ressources").Articles;
    assert.ok(articles.some(({ slug }) => slug === "creer-entreprise-suisse"));
    for (const { content, slug } of articles) check(content, slug);
  });

  test(`${locale}: all fee tokens, billing units and written-offer fallback`, () => {
    const tokens: Fee[] = ["opening", "payroll.perEmployeeMonthly", "payroll.perEmployeeYearly",
      "starter.monthly", "domiciliation.yearly", "sarlFormation", "saFormation"];
    const prompt = buildAgentSystemPrompt(locale);
    for (const key of tokens) {
      const token = `[[fee:${key}]]`;
      assert.ok(prompt.includes(token), key);
      const rendered = renderReply(token, locale);
      assert.equal(rendered, renderFee(key, locale));
      assert.equal(renderReply(rendered, locale), rendered, "revalidating " + token);
    }
    assert.ok(renderFee("payroll.perEmployeeYearly", locale).includes(formatChf(FEES.payrollPerEmployeeMonth * 12, locale)));
    assert.ok(renderFee("domiciliation.yearly", locale).includes(formatChf(OFFERS.domiciliation.amount, locale)));
    assert.equal(renderReply("Onboarding [[fee:opening]]", locale), content(locale, "agent").Chat.UnverifiedPrice);
  });
}

test("review examples and visitor amounts retain all surrounding text", () => {
  for (const reply of [
    "VAT threshold CHF 100'000", "Sàrl capital CHF 20'000", "Commercial Register fees CHF 120–600",
    "Your turnover was CHF 76,000", "We invoice in CHF. Allow 1–3 weeks.",
    "Payroll is CHF 40 per employee per month, onboarding is quoted separately.",
    "Bank fees CHF 350 per year.", "Your payroll budget is 350 francs per employee per month.",
    "12 employees, 3 entries, 1–3 weeks", ...offerFactLines(),
  ]) assert.equal(renderReply(reply, "en"), reply);
});

test("repair each review conflict by service and unit", () => {
  for (const [locale, input, expected] of [
    ["en", "40 CHF × 12 = 500 CHF", "CHF 480 per employee per year."],
    ["en", "Payroll CHF 480–500 per year", "Payroll CHF 480 per employee per year"],
    ["en", "Payroll CHF 500 per year", "Payroll CHF 480 per employee per year"],
    ["en", "Payroll [[fee:payroll.perEmployeeMonthly]] × 12 = CHF 500", "CHF 480 per employee per year."],
    ["en", "Payroll **CHF 500** per year", "Payroll **CHF 480 per employee per year**"],
    ["en", "Starter from CHF 149 per year", "Starter from CHF 149 per month"],
    ["en", "Domiciliation CHF 2,500 per month", "Domiciliation CHF 2,500 per calendar year"],
    ["fr", "CHF 40 par salarié par an", "CHF 480 par employé et par an"],
    ["de", "CHF 40 pro Mitarbeiter und Jahr", "CHF 480 pro Mitarbeitende und Jahr"],
    ["es", "CHF 480 al mes", content("es", "agent").Chat.UnverifiedPrice],
    ["pt", "CHF 40 por funcionário por ano", "CHF 480 por colaborador e por ano"],
    ["pt", "40 por trabalhador por ano", "CHF 480 por colaborador e por ano"],
    ["de", "40 je Angestellten im Jahr", "CHF 480 pro Mitarbeitende und Jahr"],
    ["fr", "350 francs par collaborateur par mois", "CHF 40 par employé et par mois"],
    ["es", "40 por empleado al año", "CHF 480 por empleado y año"],
    ["en", "Payroll 350 Fr. per worker per month", "Payroll CHF 40 per employee per month"],
    ["en", "Payroll 500/employee/month", "Payroll CHF 40 per employee per month"],
    ["fr", "Domiciliation 149 par mois", "Domiciliation CHF 2'500 par année civile"],
    ["en", "Payroll [[fee:opening]]", "Payroll CHF 40 per employee per month"],
    ["en", "Payroll CHF 40.50 per month", "Payroll CHF 40 per employee per month"],
  ] as const) assert.equal(renderReply(input, locale), expected, input);
});

test("unpriced services and uncertain quotes lose just their sentence and get one localized line", () => {
  const fallback = content("en", "agent").Chat.UnverifiedPrice;
  for (const bad of [
    "CHF 480–500 per year", "CHF 480 - CHF 500", "CHF 480 to 500", "**CHF 480** — **500**",
    "480–500 CHF", "Employee entry/exit | CHF 350 per event", "Employee entry/exit | CHF 500 per event",
    "Entrée/sortie | 500 CHF", "CHF: 350", "350 Fr.", "CHF 40 per year",
    "| Employee entry | 350 |", "CHF 40 per month and **350 CHF** on exit",
    "CHF 40.50", "CHF 500’000", "CHF 1,234", "CHF 481", "Our fee is 350 per month",
    "Onboarding [[fee:unknown]]",
  ]) assert.equal(renderReply(bad, "en"), fallback, bad);
  assert.equal(renderReply("First. Onboarding CHF 350. Last.", "en"), "First. Last.\n\n" + fallback);
  assert.equal(renderReply("Payroll [[fee:payroll.perEmployeeMonthly]].\nOnboarding CHF 350.", "en"),
    "Payroll CHF 40 per employee per month.\n\n" + fallback);
});

test("the visitor language controls generation, repairs and each assistant transcript turn", async () => {
  const messages = [
    {role: "user", content: "Was kostet die Lohnbuchhaltung? 350 Fr."},
    {role: "assistant", content: "Payroll CHF 500 per year. Onboarding CHF 350."},
    {role: "user", content: "What about onboarding?"},
    {role: "assistant", content: "Our fee is CHF 900."},
  ] as const;
  assert.equal(conversationLanguage([], "pt"), "pt");
  for (const [language, question] of Object.entries({
    fr: "Combien coûte la paie ?", en: "How much is payroll?", de: "Was kostet die Lohnbuchhaltung?",
    es: "¿Cuánto cuesta la nómina?", pt: "Quanto custa a folha de salários?",
  })) {
    assert.equal(conversationLanguage([{ role: "user", content: question }], "de"), language);
  }
  assert.equal(conversationLanguage([messages[0]], "fr"), "de");
  assert.match(buildAgentSystemPrompt("de"), /Answer only in de,/);
  const expected = [
    messages[0], {role: "assistant", content: "Payroll CHF 480 pro Mitarbeitende und Jahr.\n\n" + content("de", "agent").Chat.UnverifiedPrice},
    messages[2], {role: "assistant", content: content("en", "agent").Chat.UnverifiedPrice},
  ];
  assert.deepEqual(checkedTranscript([...messages], "fr"), expected);
  let transcript;
  const confirm = createAgentLeadConfirmer({
    isInternal: () => false, syntheticSession: () => ({leadId: "fake", leadToken: "fake"}),
    createLead: async input => { transcript = input.transcript; return 1; },
    syncTranscript: async () => {}, signOdooLead: () => "fake",
  });
  await confirm({messages: [...messages], leadOnly: true}, "", {pageLanguage: "fr"});
  assert.deepEqual(transcript, expected);
});

test("unvalidated v2 history never restores", () => {
  const saved = new Map([["ark-agent-chat-v2", "old"]]);
  const browser = { localStorage: { removeItem: key => saved.delete(key), getItem: key => saved.get(key) ?? null } };
  assert.equal(readChatStorage(browser), null);
  saved.set(STORAGE_KEY, "current");
  assert.equal(readChatStorage(browser), "current");
});
