/**
 * FAQ content checks: every page FAQ ("Faq" / team.json "MemberFaq") and
 * every article FAQ must give valid FAQPage JSON-LD (name + acceptedAnswer
 * text), built from the exact text the page shows. Typography (U+202F,
 * no em dash) is enforced on page FAQs; article text keeps its own history.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { parseFaq, parseHomeFaq } from "./page-faq.ts";
import { formation } from "./formation.ts";
import { fillOfferTokens } from "./offers.ts";
import { extractFaqFromContent } from "./articleFaq.ts";
import { buildFAQPage } from "./structuredData.ts";

const LOCALES = ["fr", "en", "de", "es", "pt"] as const;
const dir = (l: string) => path.join(process.cwd(), "src", "translations", l);
const read = (l: string, ns: string) => JSON.parse(fs.readFileSync(path.join(dir(l), `${ns}.json`), "utf8"));

function checkEntries(where: string, locale: string, entries: { question: string; answer: string }[], min: number, max: number, style = true) {
  assert.ok(entries.length >= min && entries.length <= max, `${where}: ${entries.length} questions`);
  const ld = JSON.parse(JSON.stringify(buildFAQPage(entries)));
  assert.equal(ld["@type"], "FAQPage");
  ld.mainEntity.forEach((q: { name: string; acceptedAnswer: { text: string } }, i: number) => {
    assert.equal(q.name, entries[i].question, `${where}: JSON-LD question differs from visible text`);
    assert.equal(q.acceptedAnswer.text, entries[i].answer, `${where}: JSON-LD answer differs from visible text`);
    assert.match(q.name, /\?$/, `${where}: question without "?": ${q.name}`);
    if (style) assert.ok(!/—/.test(q.name + q.acceptedAnswer.text), `${where}: em dash`);
    if (style && locale === "fr") assert.ok(!/ [?!:;]/.test(q.name + " " + q.acceptedAnswer.text), `${where}: plain space before ?!:; (needs U+202F)`);
  });
}

test("page FAQs are complete and valid in every locale", () => {
  let pages = 0;
  for (const locale of LOCALES) {
    for (const file of fs.readdirSync(dir(locale)).filter((f) => f.endsWith(".json"))) {
      const ns = file.replace(/\.json$/, "");
      const data = fillOfferTokens(read(locale, ns), locale);
      if (data.Faq) {
        const faq = parseFaq(data.Faq);
        assert.ok(faq, `${locale}/${ns}: Faq unreadable`);
        checkEntries(`${locale}/${ns}`, locale, faq.entries, 3, 6);
        pages++;
      }
      for (const [slug, raw] of Object.entries(data.MemberFaq ?? {})) {
        const faq = parseFaq(raw);
        assert.ok(faq, `${locale}/${ns}/${slug}: MemberFaq unreadable`);
        checkEntries(`${locale}/team/${slug}`, locale, faq.entries, 3, 6);
        pages++;
      }
    }
  }
  assert.ok(pages > 0);
});

test("every locale has the same page FAQs as French", () => {
  const keys = (l: string) =>
    fs.readdirSync(dir(l)).filter((f) => f.endsWith(".json")).flatMap((f) => {
      const d = read(l, f.replace(/\.json$/, ""));
      return [...(d.Faq ? [f] : []), ...Object.keys(d.MemberFaq ?? {}).map((s) => `${f}:${s}`)];
    }).sort();
  const has = (l: string) => new Set(fs.readdirSync(dir(l)));
  for (const l of LOCALES) {
    // Compare only namespaces the locale has (ai-profile exists in fr/en only).
    const own = has(l);
    const expected = keys("fr").filter((k) => own.has(k.split(":")[0]));
    assert.deepEqual(keys(l), expected, `${l}: FAQ pages differ from fr`);
  }
});

test("article FAQs give valid FAQPage JSON-LD", () => {
  for (const locale of LOCALES) {
    for (const a of fillOfferTokens(read(locale, "ressources").Articles, locale) as { slug: string; content?: string }[]) {
      const entries = extractFaqFromContent(a.content ?? "");
      if (entries.length >= 3) checkEntries(`${locale}/${a.slug}`, locale, entries, 3, 12, false);
    }
  }
});

test("home FAQ: all locales have the same 16 question and answer IDs", () => {
  const ids = Array.from({ length: 16 }, (_, i) => i + 1);
  for (const locale of LOCALES) {
    const raw = read(locale, "faq");
    for (const prefix of ["Question", "Answer"]) {
      const keys = Object.keys(raw).filter((key) => key.startsWith(prefix));
      assert.deepEqual(keys.sort(), ids.map((id) => prefix + id).sort(), locale);
    }
    assert.equal(parseHomeFaq(raw)?.entries.length, ids.length, locale);
    assert.match(raw.Answer15, /\[\[offer\.accountingStarter\.price\]\]/, locale);
  }
});

test("home FAQ: JSON-LD built from the visible entries", () => {
  for (const locale of LOCALES) {
    const raw = fillOfferTokens(read(locale, "faq"), locale);
    const faq = parseHomeFaq(raw);
    assert.ok(faq, `${locale}/faq: unreadable`);
    // Every QuestionN with its AnswerN is shown (and marked up), none dropped.
    const pairs = Object.keys(raw).filter((k) => /^Question\d+$/.test(k) && raw[k.replace("Question", "Answer")]);
    assert.equal(faq.entries.length, pairs.length, `${locale}/faq: entries not all shown`);
    checkEntries(`${locale}/faq`, locale, faq.entries, 3, 16, false);
  }
});

test("formation guidance is shared across the five locales, including article FAQs", () => {
  const guides = [
    "creer-entreprise-suisse",
    "registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026",
    "creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026",
  ];
  const range = /\b\d+\s*(?:[-–]|à|a|to|bis|et|and|und|y|e)\s*\d+\s*(?:business |working )?(?:jours?|days?|(?:Arbeits)?tage?|d[ií]as?|semaines?|weeks?|wochen|semanas?)\b/i;
  for (const locale of LOCALES) {
    const home = fillOfferTokens(read(locale, "faq"), locale);
    const service = read(locale, "incorporation");
    const answers = parseFaq(fillOfferTokens(service.Faq, locale))!.entries.map((entry) => entry.answer);
    assert.equal(home.Answer11, formation.timing[locale]);
    assert.ok(home.Answer10.startsWith(formation.founders[locale]));
    assert.equal(home.Answer12, formation.bank[locale]);
    for (const fact of Object.values(formation)) assert.ok(answers.includes(fact[locale]), locale);
    const articles = read(locale, "ressources").Articles as { slug: string; content: string }[];
    for (const slug of guides) {
      const content = articles.find((a) => a.slug === slug)?.content ?? "";
      assert.ok(content.includes("[[formation.timing]]"), locale + slug);
      assert.doesNotMatch(content, range, locale + slug);
    }
    assert.doesNotMatch(JSON.stringify(service), range, locale);
    for (const file of fs.readdirSync(dir(locale)).filter((name) => name.endsWith(".json"))) {
      const raw = fs.readFileSync(path.join(dir(locale), file), "utf8");
      assert.doesNotMatch(raw, /(?:Swiss|suisse|suizo|suíço|Schweiz)[- ]+(?:or|ou|o|oder) (?:EU|UE)\/(?:EFTA|AELE).{0,50}(?:work|travail|trabajo|trabalho|Arbeits)/i, locale + file);
      assert.doesNotMatch(raw, /devis instantané|instant (?:online )?quote|Sofortangebot|Sofortofferte|presupuesto instantáneo|orçamento (?:instantâneo|imediato)/i, locale + file);
    }
  }
});
