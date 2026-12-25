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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { DomUtils, parseDocument } from "htmlparser2";
import { parseFaq, parseHomeFaq } from "./page-faq.ts";
import { formation } from "./formation.ts";
import { servicePriceCard } from "./agent/fees.ts";
import { SERVICE_PAGES } from "./service-pages.ts";
import { fillOfferTokens, payrollStatement } from "./offers.ts";
import { normalizeArticleUiLabels } from "./article-labels.ts";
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

// Independent oracle: read the rendered Markdown DOM, including list items in
// older supplementary FAQs, rather than using extracted entries as expectations.
function renderedFaq(html: string) {
  const visible: { question: string; answer: string }[] = [];
  let inSection = false;
  let current: (typeof visible)[number] | undefined;
  for (const block of parseDocument(html).children.filter(DomUtils.isTag)) {
    const text = DomUtils.textContent(block).trim();
    if (["h1", "h2", "hr"].includes(block.name)) {
      current = undefined;
      inSection = block.name === "h2" &&
        /\bFAQs?\b|questions fréquentes|frequently asked questions|häufige fragen|preguntas frecuentes|perguntas frequentes/i.test(text);
    } else if (inSection && block.name === "h3") {
      current = text.endsWith("?") ? { question: text, answer: "" } : undefined;
      if (current) visible.push(current);
    } else if (inSection) {
      const items = block.name === "ol" ? DomUtils.getElementsByTagName("li", block) : [block];
      for (const item of items) {
        const body = DomUtils.textContent(item).trim();
        const bold = DomUtils.getElementsByTagName("strong", item)[0];
        const question = bold && DomUtils.textContent(bold).trim();
        if (question?.endsWith("?") && body.startsWith(question)) {
          current = { question, answer: body.slice(question.length) };
          visible.push(current);
        } else if (current) {
          current.answer += " " + body;
        }
      }
    }
  }
  return visible.map(({ question, answer }) => ({ question, answer: answer.trim().replace(/[ \n\t\r]+/g, " ") }));
}

test("article FAQPage matches rendered questions and answers in every section", () => {
  for (const locale of LOCALES) {
    const resources = fillOfferTokens(read(locale, "ressources"), locale);
    for (const { slug, content: source } of resources.Articles) {
      const content = normalizeArticleUiLabels(source, resources.ArticleUiLabels);
      const html = renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, content));
      const expected = renderedFaq(html);
      const ld = buildFAQPage(extractFaqFromContent(content));
      const actual = ld.mainEntity.map(({ name, acceptedAnswer }) => ({ question: name, answer: acceptedAnswer.text }));
      assert.deepEqual(actual, expected, locale + "/" + slug);
      if (slug === "registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026") {
        assert.equal(actual.length, { fr: 13, en: 11, de: 10, es: 10, pt: 10 }[locale], locale);
      }
    }
  }
});

test("literal underscores, comparisons and inline punctuation survive Markdown formatting", () => {
  const source = "## FAQ\n\n### Which **case**?\n\n[9C_606/2025](/case), **> 30 jours** and `a_b`.";
  const html = renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, source));
  const [question] = buildFAQPage(extractFaqFromContent(source)).mainEntity;
  assert.equal(question.acceptedAnswer.text, renderedFaq(html)[0].answer);
  assert.equal(question.acceptedAnswer.text, "9C_606/2025, > 30 jours and a_b.");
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
    assert.match(raw.Answer15, /\[\[offer\.accountingStarter\.statement\]\]/, locale);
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

test("only the published offers feature in price prompts", () => {
  for (const locale of LOCALES) {
    const agent = read(locale, "agent");
    const resources = read(locale, "ressources");
    assert.ok(agent.Subtitle.startsWith(agent.Guidance + " "), locale);
    assert.ok(agent.Subtitle.includes("Pack Compta Starter"), locale);
    assert.equal(resources.AssistantBlock.Description, agent.Guidance + " " + agent.Intro, locale);
    assert.match(agent.Suggestions.Items[0].question, /Pack Compta Starter/);
    const priced = Object.values(SERVICE_PAGES).filter(servicePriceCard).map(page => page.id);
    const starters = agent.Suggestions.Items;
    assert.deepEqual([...new Set(starters.map((item: { service: string }) => item.service))].sort(), priced.sort());
    for (const service of ["accounting", "incorporation"]) {
      const forms = starters.filter((item: { service: string }) => item.service === service);
      assert.deepEqual(forms.map((item: { question: string }) => item.question.match(/Sàrl|GmbH|\bSA\b|\bAG\b/)?.[0]),
        locale === "de" ? ["GmbH", "AG"] : ["Sàrl", "SA"], locale);
    }
    for (const { label, question } of [...agent.Suggestions.Items, ...agent.Suggestions.ServiceItems]) {
      assert.ok(label.length > 0 && label.length <= 26 && question.endsWith("?"), label);
    }
    for (const { question: prompt } of agent.Suggestions.ServiceItems) {
      assert.ok(prompt.includes("{service}"), locale);
      assert.doesNotMatch(prompt, /budget|coût|price|cost|kostet|presupuesto|orçamento/i);
    }
  }
});

test("the Geneva VAT reform article and FAQ date the rates separately from filing changes", () => {
  const dates = { fr: "1er janvier 2024", en: "1 January 2024", de: "1. Januar 2024", es: "1 de enero de 2024", pt: "1 de janeiro de 2024" };
  for (const locale of LOCALES) {
    const article = read(locale, "ressources").Articles.find((a: { slug: string }) => a.slug === "impacts-tva-2025-geneve-pme");
    const rates = article.content.split("\n").filter((line: string) => /8[.,]1\s*%/.test(line));
    assert.equal(rates.length, 2, locale);
    for (const line of rates) assert.ok(line.includes(dates[locale]), locale);
    assert.doesNotMatch(article.content, /1\.1\.2025/);
    // E-filing: only the verified legal basis (art. 65a), no unsourced start date.
    assert.doesNotMatch(article.content, /2025[^\n]{0,80}(?:en ligne|electronic|elektronisch|electrónica|eletrónica)/i, locale);
    assert.ok(extractFaqFromContent(article.content).some(entry => /65a/.test(entry.answer)), locale);
    assert.doesNotMatch(article.content, /Q4|profil|perfi|fourth quarter|quatrième trimestre|vierten Quartal|cuarto trimestre|quarto trimestre/i);
    assert.match(article.content, /fedlex\.admin\.ch\/eli\/cc\/2009\/615\/(?:fr|de)#art_65a/);
    const guide = read(locale, "ressources").Articles.find((a: { slug: string }) => a.slug.startsWith("optimiser-declaration-tva-suisse-2026"));
    assert.doesNotMatch(guide.content, /2027|2031/);
    assert.match(guide.content, /3[.,]8 ?%.*estv\.admin\.ch/);
  }
});

test("payroll FAQs distinguish processing from unpriced services", () => {
  for (const locale of LOCALES) {
    const payroll = fillOfferTokens(read(locale, "payroll"), locale);
    assert.ok(payroll.Faq.Questions.at(-1).Answer.startsWith(payrollStatement(locale)), locale);
  }
});
