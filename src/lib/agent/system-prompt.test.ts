import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildAgentSystemPrompt } from "./system-prompt.ts";
import { locales, type Locale } from "../i18n-locales.ts";
import { offerStatement, VAT_EXCLUDED, fillOfferTokens, FEES, formatChf, OFFERS } from "../offers.ts";
import { conversationLanguage } from "./language.ts";
import { renderCard, cardKeys } from "./fees.ts";
import { checkedTranscript, displayReply, renderReply } from "./pricing.ts";
import historicalCards from "./historical-starter-cards.json" with { type: "json" };
import { chatHistory, readChatStorage, STORAGE_KEY } from "./chat-history.ts";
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

test("the prompt requests whole cards and leaves other services unpriced", () => {
  const prompt = buildAgentSystemPrompt();
  assert.match(prompt, /never write our fees as raw numbers/i);
  assert.match(prompt, /alone on a separate line/);
  assert.match(prompt, /no published employee entry\/exit/);
  assert.match(prompt, /request a written offer/);
  assert.doesNotMatch(prompt, /CHF\s*\d|\[\[fee:/);
  for (const key of cardKeys) assert.ok(prompt.split("\n").includes(`[[price-card:${key}]]`));
});

function content(locale: Locale, name: string) {
  return fillOfferTokens(JSON.parse(readFileSync(new URL(`../../translations/${locale}/${name}.json`, import.meta.url), "utf8")), locale);
}

const cases = {
  en: {
    payroll: "Payroll for 12 employees costs CHF 999 per month.",
    unpriced: [
      "Payroll onboarding costs CHF 250 per hire.",
      "Offboarding costs CHF 100.",
      "Payroll exits cost CHF 100.",
      "Employee entries and exits cost CHF 100.",
      "Payroll HR advice costs CHF 250.",
    ],
    quantity: "Payroll for 12 employees.", own: "Our fee is 999 per month.", advisory: "Price for advisory services:",
    safe: ["VAT threshold CHF 100'000.", "Sàrl capital CHF 20'000.", "Commercial Register fees CHF 120–600.",
      "Your turnover was CHF 76,000.", "A meal allowance of CHF 200 per employee per month.",
      "Your payroll budget is 350 francs per employee per month.", "Taxes due are CHF 200."],
  },
  fr: {
    payroll: "La paie de 12 employés coûte CHF 999 par mois.",
    unpriced: [
      "La paie facture CHF 250 par entrée.",
      "Une sortie coûte CHF 100.",
      "Les entrées et sorties coûtent CHF 100 par employé.",
      "Le conseil RH en paie coûte CHF 250.",
    ],
    quantity: "La paie de 12 employés.", own: "Nos honoraires sont de 999 par mois.", advisory: "Prix du conseil :",
    safe: ["Seuil de TVA de CHF 100'000.", "Capital de la Sàrl de CHF 20'000.", "Frais RC de CHF 120–600.",
      "Votre chiffre d’affaires est de CHF 76'000.", "Une indemnité de repas de CHF 200 par employé et par mois."],
  },
  de: {
    payroll: "Die Lohnbuchhaltung für 12 Mitarbeiter kostet CHF 999 pro Monat.",
    unpriced: [
      "Eintritte in der Lohnbuchhaltung kosten CHF 250.",
      "Ein Austritt kostet CHF 100.",
      "Ein- und Austritte kosten CHF 100 pro Person.",
      "Personalberatung zur Lohnabrechnung kostet CHF 250.",
    ],
    quantity: "Lohnbuchhaltung für 12 Mitarbeiter.", own: "Unser Preis beträgt 999 pro Monat.", advisory: "Preis für Beratung:",
    safe: ["MWST-Schwelle CHF 100'000.", "Stammkapital der GmbH CHF 20'000.", "Handelsregistergebühren CHF 120–600.",
      "Ihr Umsatz beträgt CHF 76'000.", "Eine Verpflegungspauschale von CHF 200 pro Mitarbeiter und Monat."],
  },
  es: {
    payroll: "La nómina para 12 empleados cuesta CHF 999 al mes.",
    unpriced: [
      "El alta en nómina cuesta CHF 250.",
      "Una baja cuesta CHF 100.",
      "Las altas y bajas cuestan CHF 100 por empleado.",
      "La asesoría de personal para nóminas cuesta CHF 250.",
    ],
    quantity: "La nómina para 12 empleados.", own: "Nuestro precio es 999 al mes.", advisory: "Precio de la asesoría:",
    safe: ["Umbral del IVA de CHF 100.000.", "Capital de la Sàrl de CHF 20.000.", "Tasas del registro mercantil de CHF 120–600.",
      "Su facturación fue de CHF 76.000.", "Una dieta de CHF 200 por empleado y mes."],
  },
  pt: {
    payroll: "A folha de salários para 12 funcionários custa CHF 999 por mês.",
    unpriced: [
      "A admissão na folha de salários custa CHF 250.",
      "Uma saída custa CHF 100.",
      "As entradas e saídas custam CHF 100 por pessoa.",
      "A consultoria de RH na folha de salários custa CHF 250.",
      "O aconselhamento de RH custa CHF 250.",
    ],
    quantity: "Folha de salários para 12 funcionários.", own: "O nosso preço é 999 por mês.", advisory: "Preço da consultoria:",
    safe: ["Limiar de IVA de CHF 100.000.", "Capital da Sàrl de CHF 20.000.", "Emolumentos do registo comercial de CHF 120–600.",
      "O seu volume de negócios foi de CHF 76.000.", "Subsídio de alimentação de CHF 200 por funcionário por mês."],
  },
};

for (const locale of locales) {
  const { payroll, quantity, own, advisory, safe } = cases[locale];
  const fallback = content(locale, "agent").Chat.UnverifiedPrice;
  const card = renderCard("payroll", locale);

  test(`${locale}: only complete registry cards, with periods, conditions and VAT`, () => {
    for (const key of cardKeys) {
      const result = renderReply(`[[price-card:${key}]]`, locale);
      assert.equal(result, renderCard(key, locale));
      assert.ok(result.includes(VAT_EXCLUDED[locale]));
      if (key !== "payroll") assert.ok(result.includes(offerStatement(key === "starter" ? "accountingStarter" : key, locale)));
      assert.equal(renderReply(result, locale), result);
      assert.equal(renderReply(result, "fr"), result);
    }
    assert.ok(card.includes(formatChf(FEES.payrollPerEmployeeMonth, locale)));
    assert.ok(card.includes(formatChf(FEES.payrollPerEmployeeMonth * 12, locale)));
    assert.ok(renderCard("starter", locale).includes(formatChf(OFFERS.accountingStarter.amount * 12, locale)));
    for (const bad of ["[[fee:opening]]", "[[price-card:opening]]", "[[price-card:constructor]]",
      advisory + " [[fee:saFormation]]", advisory + " [[price-card:payroll]]"]) {
      assert.equal(renderReply(bad, locale), fallback, bad);
    }
    assert.equal(renderReply(advisory + "\n[[price-card:starter]]", locale), advisory + "\n\n" + fallback);
  });

  test(`${locale}: staff changes and HR advice never become payroll prices`, () => {
    const label = { en: "Payroll onboarding", fr: "Entrées et sorties", de: "Ein- und Austritte", es: "Altas y bajas", pt: "Admissões e saídas" }[locale];
    assert.equal(renderReply(label + "\n[[price-card:payroll]]", locale), label + "\n\n" + fallback);
    for (const quote of cases[locale].unpriced) {
      assert.equal(renderReply(quote, locale), fallback, quote);
    }
  });

  test(`${locale}: staff-change words outside the priced clause keep the payroll card`, () => {
    const tail = { en: ", with advice on deadlines.", fr: ", sortie des fiches comprise.", de: ", mit Beratung zu Fristen.", es: ", con una cuota baja.", pt: ", com entrada simples." }[locale];
    const sentence = cases[locale].payroll.replace(/\.$/, tail);
    const rendered = renderReply(sentence, locale);
    assert.notEqual(rendered, fallback, sentence);
    assert.ok(rendered.includes(formatChf(FEES.payrollPerEmployeeMonth, locale)), sentence);
  });

  test(`${locale}: amounts, quantities and protected figures`, () => {
    assert.equal(renderReply(payroll, locale), card);
    assert.equal(renderReply(payroll.replace("CHF 999", "999 Fr."), locale), card);
    assert.equal(renderReply(own, locale), fallback);
    assert.equal(renderReply(own.replace("999", "CHF 999"), locale), fallback);
    for (const sentence of [quantity, ...safe]) assert.equal(renderReply(sentence, locale), sentence);
    assert.equal(renderReply(safe[0] + " " + payroll + " " + safe[1], locale), [safe[0], card, safe[1]].join("\n\n"));
  });

  test(`${locale}: CRM receives exactly the approved answer, including annual payroll`, async () => {
    const confirm = createAgentLeadConfirmer({
      isInternal: () => false, syntheticSession: () => ({leadId: "fake", leadToken: "fake"}),
      createLead: async input => { transcript = input.transcript; return 1; },
      syncTranscript: async () => {}, signOdooLead: () => "fake",
    });
    let transcript;
    for (const raw of [payroll, "Annual payroll: CHF 40 per employee per month.", "Annual payroll: [[fee:payroll.perEmployeeMonthly]].",
      own, safe.join(" "), ...cardKeys.map(key => `${quantity}\n[[price-card:${key}]]\n${safe[0]}`),
      "[[price-card:starter]]\n".repeat(10)]) {
      const reply = displayReply(raw, locale);
      const messages = [{role: "user", content: payroll}, {role: "assistant", content: reply}] as const;
      assert.equal(renderReply(reply, locale), reply);
      assert.deepEqual(chatHistory([...messages]), messages);
      transcript = undefined;
      await confirm({messages: chatHistory([...messages]), leadOnly: true}, "", {pageLanguage: "fr"});
      assert.deepEqual(transcript, messages);
    }
  });

  test(`${locale}: rechecking actual FAQ and article replies is idempotent`, () => {
    const check = (text: string, label: string) => {
      const checked = renderReply(text, locale);
      assert.equal(renderReply(checked, locale), checked, label);
    };
    for (const [key, answer] of Object.entries(content(locale, "faq"))) {
      if (key.startsWith("Answer")) check(String(answer), key);
    }
    for (const name of ["incorporation", "accounting", "domiciliation"]) {
      const service = content(locale, name);
      for (const item of [...service.Faq.Questions, ...(service.Presentation?.CommonQuestions?.Questions ?? [])]) {
        if (item.Answer) check(item.Answer, name);
      }
    }
    for (const item of content(locale, "ressources").Articles) check(item.content, item.slug);
  });
}

test("no cross-service prices, spliced units, wrong VAT or visitor/notary bypass", () => {
  const fallback = content("en", "agent").Chat.UnverifiedPrice;
  for (const input of ["Price for a tax return: [[fee:opening]]", "The minimum share capital is [[fee:saFormation]]",
    "Price for a tax return: [[price-card:payroll]]", "Payroll [[price-card:starter]]", "Our fee is 999.",
    "Onboarding CHF 350.", "CHF 480–500 per year", "Employee entry/exit | CHF 350 per event"]) {
    assert.equal(renderReply(input, "en"), fallback, input);
  }
  for (const input of ["Your payroll costs CHF 999.", "Payroll costs 999 a month.",
 "Payroll costs CHF 999 including notary fees.",
    "Including notary fees, payroll costs CHF 999.", "Payroll **CHF 999** per year.", "Payroll 999/employee/month",
    "Payroll costs CHF 40 per employee per month per hour, VAT included.", "Payroll costs 999 francs."]) {
    assert.equal(renderReply(input, "en"), renderCard("payroll", "en"), input);
  }
  for (const input of ["Your payroll taxes are CHF 200.", "We invoice in CHF. Allow 1–3 weeks.", "Bank fees CHF 350 per year.",
    "Notary fees for Sàrl formation are CHF 200.", "12 employees, 3 entries, 1–3 weeks"]) {
    assert.equal(renderReply(input, "en"), input);
  }
  assert.equal(renderReply("Your turnover is CHF 76000 and payroll costs CHF 999.", "en"),
    "Your turnover is CHF 76000\n\n" + renderCard("payroll", "en"));
  assert.equal(renderReply("Payroll 350 Fr. Your taxes are CHF 275.", "en"),
    renderCard("payroll", "en") + "\n\nYour taxes are CHF 275.");
  assert.equal(renderReply("Payroll:\n[[price-card:starter]]", "en"), "Payroll:\n\n" + fallback);
  assert.equal(renderReply("First. Onboarding CHF 350. Last.", "en"), "First.\n\n" + fallback + "\n\nLast.");
});

test("strong switches control each turn, ambiguous Spanish follow-ups inherit the conversation", () => {
  const user = (content: string) => ({ role: "user" as const, content });
  const spanish = user("¿Cuánto cuesta la nómina?");
  for (const followUp of ["¿Y para mi empresa?", "¿Y la tarifa?", "Tarifa", "Empresa"]) {
    assert.equal(conversationLanguage([user(followUp)], "es"), "es");
    assert.equal(conversationLanguage([spanish, user(followUp)], "fr"), "es");
  }
  assert.equal(conversationLanguage([], "pt"), "pt");
  for (const [locale, { payroll }] of Object.entries(cases)) {
    assert.equal(conversationLanguage([user(payroll)], "de"), locale);
  }
  assert.match(buildAgentSystemPrompt("de"), /Answer only in de,/);
  const messages = [spanish, {role: "assistant" as const, content: "Payroll CHF 999."},
    user("What about onboarding?"), {role: "assistant" as const, content: "Our fee is CHF 900."}];
  assert.deepEqual(checkedTranscript(messages, "fr").map(m => m.content),
    [spanish.content, renderCard("payroll", "es"), messages[2].content, content("en", "agent").Chat.UnverifiedPrice]);
});

test("r9 and original r10 Starter replies survive transcript checks byte for byte in every locale", () => {
  for (const locale of locales) {
    for (const card of [historicalCards.r9[locale], historicalCards.r10[locale]]) {
      const saved = [{ role: "assistant" as const, content: `Starter\n\n${card}\n\n…` }];
      assert.deepEqual(checkedTranscript(saved, locale === "fr" ? "en" : "fr"), saved);
      assert.notEqual(displayReply(card, locale), card);
      const altered = card.replace("CHF 149", "CHF 999");
      const [checked] = checkedTranscript([{ role: "assistant", content: altered }], locale);
      assert.doesNotMatch(checked.content, /CHF 999/);
    }
  }
});

test("unvalidated v2 history never restores", () => {
  const saved = new Map([["ark-agent-chat-v2", "old"]]);
  const browser = { localStorage: { removeItem: key => saved.delete(key), getItem: key => saved.get(key) ?? null } };
  assert.equal(readChatStorage(browser), null);
  saved.set(STORAGE_KEY, "current");
  assert.equal(readChatStorage(browser), "current");
});
