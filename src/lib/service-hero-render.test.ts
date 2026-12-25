/**
 * Rendu serveur réel du héros des pages de service (même React que Next, scripts/tsx-test-loader.mjs) : la photo
 * de paysage est décorative, son attribut alt rendu est vide dans toutes les langues, quelles que soient les traductions.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DomUtils, parseDocument } from "htmlparser2";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";

import { StarterPreview } from "../components/service/starter-price.tsx";
import { getOfferScope, offerPrice, offerStatement } from "./offers.ts";
import { deadlineTable } from "./deadline-table.ts";
import { loadRessourcesData } from "./ressources.ts";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getTranslations } from "./i18n.ts";
import { buildOrganizationGraph, odooListing } from "./structuredData.ts";
import { SERVICE_PAGES } from "./service-pages.ts";

const { default: ServiceHero } = await import("../components/service/service-hero.tsx");

const LOCALES = ["fr", "en", "de", "es", "pt"] as const;

async function render(id: keyof typeof SERVICE_PAGES, locale: (typeof LOCALES)[number], t?: (key: string) => unknown) {
  const config = SERVICE_PAGES[id];
  const translate = t ?? (await getTranslations(locale, config.namespace));
  const stream = await renderToReadableStream(
    createElement(ServiceHero, { config, locale, t: translate, instantQuote: "", facts: {} }),
  );
  await stream.allReady;
  return new Response(stream).text();
}

/** Balise <img> de la photo du héros (celle chargée en priorité). */
const heroImg = (html: string) => {
  const tags = html.match(/<img\b[^>]*>/g) ?? [];
  const hero = tags.filter((tag) => tag.includes(`fetchPriority="high"`));
  assert.equal(hero.length, 1, "une seule photo de héros");
  return hero[0];
};

test("héros des pages de service : alt vide rendu, dans les 5 langues", async () => {
  for (const id of ["incorporation", "domiciliation"] as const) {
    for (const locale of LOCALES) {
      const img = heroImg(await render(id, locale));
      assert.match(img, /\salt=""/, `${locale}/${id}: ${img.slice(0, 80)}`);
      assert.ok(img.includes(SERVICE_PAGES[id].hero.imageSrc.replaceAll("/", "%2F")), `${locale}/${id}: photo du héros`);
    }
  }
});

test("héros des pages de service : une traduction d'alt ne peut pas réapparaître", async () => {
  const t = (key: string) => (/ImageAlt/.test(key) ? "Paysage décrit" : key);
  assert.match(heroImg(await render("incorporation", "fr", t)), /\salt=""/);
});

test("accounting heroes link to the Odoo accounting firm directory in every locale", async () => {
  for (const locale of LOCALES) {
    const t = await getTranslations(locale, "accounting");
    const html = await render("accounting", locale);
    assert.ok(html.includes(`href="${odooListing}"`), locale);
    assert.ok(html.includes(t("Hero.OdooListingBadge")), locale);
    assert.doesNotMatch(html, /\b(?:partner|partenaire|socio|parceiro)\b/i, locale);
  }
});

test("mobile accounting actions precede the complete Starter block, with pricing first from sm", async () => {
  for (const locale of LOCALES) {
    const price = offerPrice("accountingStarter", locale);
    const stream = await renderToReadableStream(createElement(ServiceHero, {
      config: SERVICE_PAGES.accounting, locale, t: await getTranslations(locale, "accounting"),
      instantQuote: "Estimate", facts: { price: offerStatement("accountingStarter", locale), priceId: "offer-scope-accounting" },
    }));
    const html = (await new Response(stream).text()).replaceAll("&#x27;", "'");
    const scope = getOfferScope("accounting", locale)!;
    assert.equal(html.split(price).length, 2);
    const block = html.slice(html.indexOf(price), html.indexOf("</dl>"));
    assert.equal(block.match(/<dt /g)?.length, 3);
    for (const line of [...scope.included, ...scope.excluded, scope.note!]) assert.ok(block.includes(line), line);
    const primary = html.indexOf("Estimate");
    const secondary = html.search(/contact\/?\?service=accounting/);
    assert.ok(primary > 0 && secondary > primary && secondary < html.indexOf("data-price-facts"), locale);
    assert.match(html, /data-price-facts[^>]+sm:order-first/);
    assert.doesNotMatch(block, /<details| hidden/);
  }
});

test("Starter preview shows the complete registry statement without disclosure", async () => {
  for (const locale of LOCALES) {
    const stream = await renderToReadableStream(createElement(StarterPreview, { locale }));
    const html = (await new Response(stream).text()).replaceAll("&#x27;", "'");
    assert.ok(html.includes(offerStatement("accountingStarter", locale)), locale);
    assert.doesNotMatch(html, /<details| hidden/);
  }
});

test("each liquidation deadline cell carries its own translated column heading", async () => {
  for (const locale of LOCALES) {
    const article = loadRessourcesData(locale).Articles?.find((a) => a.slug === "liquidation-societe-suisse");
    const refs = [...article!.content.matchAll(/\[([^\]]+)\]\([^)]*#art_(74[56])\)/g)];
    assert.deepEqual(refs.slice(-2).map(m => m[2]), ["745", "746"], locale);
    assert.equal(refs.at(-1)?.[1], locale === "de" ? "Art. 746 OR" : "art. 746 CO");
    const stream = await renderToReadableStream(createElement(ReactMarkdown, {
      remarkPlugins: [remarkGfm], rehypePlugins: [deadlineTable],
    }, article!.content));
    const html = await new Response(stream).text();
    const headers = [...html.matchAll(/<th role="columnheader" scope="col">([^<]+)<\/th>/g)].map((m) => m[1]);
    assert.equal(headers.length, 3);
    assert.deepEqual([...html.matchAll(/<td role="cell" data-label="([^"]+)"/g)].map((m) => m[1]), Array(5).fill(headers).flat());
    assert.match(html, /<table class="deadline-table" role="table">/);
    assert.equal(html.match(/<t(?:head|body) role="rowgroup">/g)?.length, 2);
    assert.equal(html.match(/<tr role="row">/g)?.length, 6);
  }
});

test("the resource selector has a localized name distinct from its All option", async () => {
  const { default: Grid } = await import("../../app/[locale]/ressources/components/ProgressiveResourceGrid.tsx");
  for (const locale of LOCALES) {
    const t = await getTranslations(locale, "ressources");
    const categories = t("Categories");
    const label = t("CategoryFilter");
    assert.ok(label && label !== "CategoryFilter" && label !== categories.all);
    assert.ok(categories.general);
    const stream = await renderToReadableStream(createElement(Grid, {
      articles: [{ slug: "example", title: "Example", description: "" }],
      locale, categoryFilter: label, categoryLabels: categories,
      loadMoreLabel: t("LoadMoreArticles"), showAllLabel: t("ShowAllArticles"),
    }));
    const doc = parseDocument(await new Response(stream).text());
    const [select] = DomUtils.getElementsByTagName("select", doc);
    assert.equal(select.attribs["aria-label"], label, locale);
    const option = DomUtils.getElementsByTagName("option", select).find((o) => o.attribs.value === "general");
    assert.ok(option, locale);
    assert.equal(DomUtils.textContent(option), `${categories.general} (1)`, locale);
  }
});


test("service heroes put the contextual assistant first and omit decorative photos on split layouts", async () => {
  for (const locale of LOCALES) {
    for (const id of ["accounting", "outsourcing"] as const) {
      const html = await render(id, locale);
      assert.doesNotMatch(html, /fetchPriority="high"/);
      const normalized = html.replaceAll("/?service=", "?service=");
      const agent = normalized.indexOf(`/${locale}/agent?service=${id}`);
      const contact = normalized.indexOf(`/${locale}/contact?service=${id}`);
      assert.ok(agent > 0 && contact > agent, locale + id);
    }
  }
});

test("the assistant example is static and carries one complete Starter offer", async () => {
  const { default: EstimateExample } = await import("../components/agent/estimate-example.tsx");
  for (const locale of LOCALES) {
    const t = await getTranslations(locale, "agent");
    const stream = await renderToReadableStream(createElement(EstimateExample, { locale }));
    const html = await new Response(stream).text();
    const content = DomUtils.textContent(parseDocument(html));
    const scope = getOfferScope("accounting", locale)!;
    assert.ok(content.includes(t("Example")) && content.includes(t("ExampleQuestion")));
    assert.equal(content.split(offerPrice("accountingStarter", locale)).length, 2);
    for (const line of [...scope.included, ...scope.excluded, scope.note!]) assert.ok(content.includes(line), line);
    assert.doesNotMatch(html, /<form|<button|<input|<details/);
  }
});

test("home and services each start with one readable, guarded form", async () => {
  const { default: InlineForm } = await import("../components/ui/lazy-contact-form.tsx");
  const { buildContactFormStrings } = await import("./contact-form-strings.ts");
  const cases = LOCALES.flatMap(locale => [true, false].map(secondary => ({ locale, secondary })));
  for (const { locale, secondary } of cases) {
    const strings = buildContactFormStrings(locale, await getTranslations(locale, "contact"), await getTranslations(locale, "footer"));
    const stream = await renderToReadableStream(createElement(InlineForm, { locale, strings, secondary }));
    const html = await new Response(stream).text();
    assert.doesNotMatch(html, /<div hidden|<template|animate-pulse|min-h-96/);
    const doc = parseDocument(html);
    const forms = DomUtils.getElementsByTagName("form", doc);
    assert.equal(forms.length, 1);
    const [form] = forms;
    assert.equal(form.attribs["aria-busy"], "true");
    assert.equal(form.attribs.id, "contact-form");
    for (const [name, label] of Object.entries({
      firstName: strings.labels.name, email: strings.labels.email,
      message: strings.labels.message, consent: strings.labels.consent,
    })) {
      const field = DomUtils.findOne(el => el.attribs.name === name, form.children);
      assert.ok(field && ("readonly" in field.attribs || "disabled" in field.attribs), name);
      assert.ok(field.parent && DomUtils.textContent(field.parent).includes(label), label);
    }
    const choices = DomUtils.getElementsByTagName("input", form).filter(el => el.attribs.name === "leadIntent");
    assert.deepEqual(choices.map(el => el.attribs.value), ["offer", "callback"]);
    assert.ok(choices.every(el => "disabled" in el.attribs));
    const [submit] = DomUtils.getElementsByTagName("button", form);
    assert.equal(submit.attribs.type, "submit");
    assert.ok("disabled" in submit.attribs);
    assert.ok(DomUtils.textContent(submit).includes(strings.labels.submit));
    assert.ok(DomUtils.findOne(el => el.attribs.role === "status", doc.children));
  }
});

test("Italian is a team language only, for both customer service channels", () => {
  const org = buildOrganizationGraph()["@graph"].find(node => "contactPoint" in node)!;
  assert.ok(org.knowsLanguage.includes("it"));
  assert.equal(org.contactPoint.length, 2);
  for (const channel of org.contactPoint) assert.deepEqual(channel.availableLanguage, LOCALES);
});
