/**
 * Shared service page template (src/components/service/service-page-template.tsx):
 * one config per service, the price only where the registry publishes it, and
 * the long-form prose freed of repeated sentences without losing any sentence.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { SERVICE_PAGES, dedupeLongForm, readLongFormSections, splitSentences, AUDIENCE_TITLE, SEARCH_INTENT_TITLE } from "./service-pages.ts";
import { buildContactFormStrings } from "./contact-form-strings.ts";
import { CONTACT_SERVICE_IDS } from "./contact-service.ts";
import { servicePriceCard } from "./agent/fees.ts";
import { OFFER_LIST } from "./offers.ts";

const LOCALES = ["fr", "en", "de", "es", "pt"] as const;
const ROOT = process.cwd();
const read = (l: string, ns: string) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "src", "translations", l, `${ns}.json`), "utf8"));

test("shared contact form has localized disclosure, privacy link and field labels", () => {
  for (const locale of LOCALES) {
    const translate = (namespace: string) => {
      const data = read(locale, namespace);
      return (key: string) => key.split(".").reduce((obj, k) => obj?.[k], data);
    };
    const { labels } = buildContactFormStrings(locale, translate("contact"), translate("footer"));
    for (const key of ["dataUse", "privacy", "requiredFields", "extraDetails", "requestType", "general", "offer", "callback", "callbackPhone"] as const) {
      assert.ok(labels[key]?.trim(), `${locale}: missing ${key}`);
    }
    assert.equal(labels.privacyHref, `/${locale}/legal/privacy/`);
  }
});

test("one config per contact service id, pointing at a route that uses the template", () => {
  assert.deepEqual(Object.keys(SERVICE_PAGES).sort(), [...CONTACT_SERVICE_IDS].sort());
  for (const [id, config] of Object.entries(SERVICE_PAGES)) {
    assert.equal(config.id, id);
    const route = path.join(ROOT, "app", "[locale]", config.basePath.slice(1), "page.tsx");
    const source = fs.readFileSync(route, "utf8");
    assert.match(source, new RegExp(`SERVICE_PAGES\\["${id}"\\]`), `${route} must render the template`);
    assert.ok(fs.existsSync(path.join(ROOT, "public", config.hero.imageSrc)), `${config.hero.imageSrc} missing`);
  }
});

test("price only on the page the registry names", () => {
  for (const config of Object.values(SERVICE_PAGES)) {
    const offer = "offer" in config ? config.offer : undefined;
    const published = OFFER_LIST.find((o) => o.page === config.basePath);
    assert.equal(offer, published?.id, `${config.basePath}: offer must match src/lib/offers.ts`);
  }
});

test("dedupe drops repeated sentences only, keeps order and every distinct sentence", () => {
  const sections = [
    { title: "A", paragraphs: ["We keep the ledger up to date. We file the VAT return each quarter.", "We prepare the annual accounts."] },
    { title: "B", paragraphs: ["We file the VAT return each quarter. We reconcile the bank accounts each month.", "We keep the ledger up to date."] },
    { title: "C", paragraphs: ["We prepare the annual accounts."] },
  ];
  assert.deepEqual(dedupeLongForm(sections), [
    { title: "A", paragraphs: ["We keep the ledger up to date. We file the VAT return each quarter.", "We prepare the annual accounts."] },
    { title: "B", paragraphs: ["We reconcile the bank accounts each month."] },
  ]);
  assert.deepEqual(dedupeLongForm([{ title: "Who", paragraphs: ["SMEs and founders in Geneva.", "Subsidiaries of foreign groups too."] }], ["SMEs and founders in Geneva."]), [
    { title: "Who", paragraphs: ["Subsidiaries of foreign groups too."] },
  ]);
  // An abbreviation may split a sentence; the pieces still join back to the
  // same text and a short piece is never dropped as a repeat.
  const de = "Zum Beispiel z. B. eine GmbH gründen. Dann z. B. die AG umwandeln.";
  assert.equal(splitSentences(de).join(" "), de);
  assert.equal(dedupeLongForm([{ title: "", paragraphs: [de] }])[0].paragraphs[0], de);
});

test("every service page keeps each distinct long-form sentence, once", () => {
  for (const l of LOCALES) {
    for (const config of Object.values(SERVICE_PAGES)) {
      const raw = read(l, config.namespace).Presentation?.LongFormSections;
      const sections = readLongFormSections(raw);
      const before = new Set(sections.flatMap((s) => s.paragraphs.flatMap(splitSentences)));
      const after = dedupeLongForm(sections).flatMap((s) => s.paragraphs.flatMap(splitSentences));
      const long = after.filter((x) => x.length >= 25);
      assert.equal(long.length, new Set(long).size, `${l}/${config.namespace}: a sentence is still repeated`);
      assert.deepEqual(new Set(after), before, `${l}/${config.namespace}: a sentence was lost`);
    }
  }
});

test("the audience line comes from an existing 'who it is for' section", () => {
  const fr = readLongFormSections(read("fr", "accounting").Presentation.LongFormSections);
  assert.ok(fr.some((s) => AUDIENCE_TITLE.test(s.title)));
});

test("no keyword ('search intent') block reaches a service page", () => {
  for (const l of LOCALES) {
    for (const config of Object.values(SERVICE_PAGES)) {
      const sections = readLongFormSections(read(l, config.namespace).Presentation?.LongFormSections);
      assert.ok(!sections.some((s) => SEARCH_INTENT_TITLE.test(s.title)), `${l}/${config.namespace}: search-intent block shown`);
    }
  }
  assert.deepEqual(readLongFormSections([{ Title: "Intentions de recherche", Body: ["x"] }]), []);
});

test("hero landscapes are decorative: empty alt text, no translated alt that could describe another photo", () => {
  for (const config of Object.values(SERVICE_PAGES)) {
    for (const l of LOCALES) {
      const ns = read(l, config.namespace);
      // alt="" is rendered by ServiceHero itself (src/lib/service-hero-render.test.ts); no alt text kept around.
      assert.ok(!("ImageAlt" in ns), `${l}/${config.namespace}: unused ImageAlt describing the landscape`);
      assert.ok(!(ns.Hero ?? {}).ImageAlt, `${l}/${config.namespace}: Hero.ImageAlt would describe the landscape`);
    }
  }
  // The partners hero shows the corporate landscape; a missing key would render "Hero.ImageAlt".
  for (const l of LOCALES) assert.equal(read(l, "partners").Hero.ImageAlt, "", `${l}/partners: decorative hero needs alt=""`);
});

test("assistant estimates follow supported cards, including payroll processing", () => {
  const cards = Object.values(SERVICE_PAGES).flatMap(config => {
    const card = servicePriceCard(config);
    return card ? [[config.id, card]] : [];
  });
  assert.deepEqual(Object.fromEntries(cards), {
    accounting: "starter", domiciliation: "domiciliation", incorporation: "sarlFormation", payroll: "payroll",
  });
  const payroll = { fr: "paie", en: "payroll", de: "Lohnbuchhaltung", es: "nóminas", pt: "folha de salários" };
  for (const locale of LOCALES) {
    const agent = read(locale, "agent");
    assert.equal(read(locale, "metadata").pages["/agent"].description, agent.Scope);
    for (const text of [agent.Scope, agent.Subtitle]) assert.ok(text.includes(payroll[locale]), locale);
    assert.ok(agent.PayrollGuidance && agent.PayrollGuidance !== agent.Tailored);
    assert.ok(JSON.stringify(read(locale, "outsourcing")).includes(agent.Tailored), locale);
  }
});
