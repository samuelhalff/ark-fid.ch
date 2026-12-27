/**
 * Rendu serveur réel du héros des pages de service (même React que Next, scripts/tsx-test-loader.mjs) : la photo
 * de paysage est décorative, son attribut alt rendu est vide dans toutes les langues, quelles que soient les traductions.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DomUtils, parseDocument } from "htmlparser2";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";

import { servicePriceCard } from "./agent/fees.ts";
import { FEES, formatChf, getOfferScope, offerPrice, offerStatement, STARTER_ENTRIES_PER_YEAR, starterFirstYearTotal, VAT_EXCLUDED } from "./offers.ts";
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
    createElement(ServiceHero, { config, locale, t: translate, agent: await getTranslations(locale, "agent"), facts: {} }),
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

test("accounting heroes show the Odoo Official Partner badge, linked, in every locale", async () => {
  for (const locale of LOCALES) {
    const t = await getTranslations(locale, "accounting");
    const html = await render("accounting", locale);
    assert.ok(html.includes(`href="${odooListing}"`), locale);
    assert.ok(html.includes(t("Hero.OdooListingBadge")), locale);
    assert.equal(t("Hero.OdooListingBadge"), "Odoo Official Partner", locale);
  }
});

test("mobile accounting actions sit between registry figures and full Starter conditions", async () => {
  for (const locale of LOCALES) {
    const price = offerPrice("accountingStarter", locale);
    const stream = await renderToReadableStream(createElement(ServiceHero, {
      config: SERVICE_PAGES.accounting, locale, t: await getTranslations(locale, "accounting"),
      agent: () => "Estimate", facts: { price: offerStatement("accountingStarter", locale), priceId: "offer-scope-accounting" },
    }));
    const html = (await new Response(stream).text()).replaceAll("&#x27;", "'");
    const scope = getOfferScope("accounting", locale)!;
    const preview = html.slice(0, html.indexOf("Estimate"));
    for (const fact of [price, starterFirstYearTotal(locale), String(STARTER_ENTRIES_PER_YEAR), VAT_EXCLUDED[locale]]) {
      assert.ok(preview.includes(fact), locale + fact);
    }
    const block = html.slice(html.indexOf("<dl"), html.indexOf("</dl>"));
    assert.equal(block.match(/<dt /g)?.length, 3);
    for (const line of [...scope.included, ...scope.excluded, scope.note!]) assert.ok(block.includes(line), line);
    const primary = html.indexOf("Estimate");
    const secondary = html.search(/contact\/?\?service=accounting/);
    assert.ok(primary > 0 && secondary > primary && secondary < html.indexOf("data-price-facts"), locale);
    assert.match(html, /data-price-facts[^>]+sm:order-first/);
    assert.doesNotMatch(block, /<details| hidden/);
  }
});

test("the services directory links compact registry prices to the service pages", async () => {
  const { default: Services } = await import("../../app/[locale]/home/components/services.tsx");
  for (const locale of LOCALES) {
    const stream = await renderToReadableStream(await Services({ locale, flush: true, showHeading: false }));
    await stream.allReady;
    const doc = parseDocument(await new Response(stream).text());
    const cards = DomUtils.getElementsByTagName("a", doc).filter(el => "data-service-card" in el.attribs);
    assert.equal(cards.length, Object.keys(SERVICE_PAGES).length);
    const text = cards.map(el => DomUtils.textContent(el));
    assert.doesNotMatch(text.join(" "), /Directory\./);
    assert.ok(text[0].includes(offerPrice("accountingStarter", locale)));
    assert.ok(text[0].includes(starterFirstYearTotal(locale)));
    assert.ok(text[0].includes(formatChf(FEES.fileOpening, locale)));
    assert.ok(text[0].includes(String(STARTER_ENTRIES_PER_YEAR)));
    assert.ok(text[2].includes(formatChf(FEES.payrollPerEmployeeMonth, locale)));
    for (const id of ["sarlFormation", "saFormation"] as const) assert.ok(text[3].includes(offerPrice(id, locale)));
    assert.ok(text[8].includes(offerPrice("domiciliation", locale)));
    for (const i of [0, 2, 3, 8]) assert.ok(text[i].includes(VAT_EXCLUDED[locale]));
    for (const line of getOfferScope("accounting", locale)!.excluded) assert.ok(!text[0].includes(line));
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


test("all service heroes rank contextual links by registry card, including payroll", async () => {
  for (const locale of LOCALES) {
    const agent = await getTranslations(locale, "agent");
    for (const config of Object.values(SERVICE_PAGES)) {
      const { id } = config;
      const html = await render(id, locale);
      if (id === "accounting" || id === "outsourcing") assert.doesNotMatch(html, /fetchPriority="high"/);
      const links = DomUtils.getElementsByTagName("a", parseDocument(html)).filter(el => el.attribs.href.includes("?service="));
      const expected = servicePriceCard(config)
        ? [["agent", "Action"], ["contact", "WrittenOffer"]]
        : [["contact", "WrittenOffer"], ["agent", "AskQuestion"]];
      assert.equal(links.length, 2, id);
      for (const [i, [path, key]] of expected.entries()) {
        const link = links[i];
        assert.equal(link.attribs.href.replace("/?", "?"), `/${locale}/${path}?service=${id}${path === "contact" ? "&intent=offer" : ""}`);
        assert.equal(link.attribs.class.includes("btn-main-cta"), i === 0);
        assert.notEqual(agent(key), key);
        assert.equal(DomUtils.textContent(link), agent(key), locale + id);
      }
    }
  }
});

test("the static example links its monthly and first-year prices to the full accounting terms", async () => {
  const { default: EstimateExample } = await import("../components/agent/estimate-example.tsx");
  for (const locale of LOCALES) {
    const t = await getTranslations(locale, "agent");
    const stream = await renderToReadableStream(createElement(EstimateExample, { locale }));
    const html = await new Response(stream).text();
    const content = DomUtils.textContent(parseDocument(html));
    const scope = getOfferScope("accounting", locale)!;
    assert.ok(content.includes(t("Example")) && content.includes(t("ExampleQuestion")));
    assert.equal(content.split(offerPrice("accountingStarter", locale)).length, 2);
    assert.ok(content.includes(starterFirstYearTotal(locale)) && content.includes(VAT_EXCLUDED[locale]));
    for (const line of [...scope.excluded, scope.note!]) assert.ok(!content.includes(line), line);
    assert.match(html, /href="[^"]+#offer-scope-accounting"/);
    assert.doesNotMatch(html, /<form|<button|<input|<details/);
  }
});

test("lazy and direct contact forms guard early activation without dimming the button", async () => {
  const { default: InlineForm } = await import("../components/ui/lazy-contact-form.tsx");
  const { default: ContactForm } = await import("../components/ui/contact-form.tsx");
  const { buildContactFormStrings } = await import("./contact-form-strings.ts");
  for (const locale of LOCALES) {
    const strings = buildContactFormStrings(locale, await getTranslations(locale, "contact"), await getTranslations(locale, "footer"));
    for (const element of [createElement(InlineForm, { locale, strings }), createElement(ContactForm, { strings })]) {
      const stream = await renderToReadableStream(element);
      const html = await new Response(stream).text();
      assert.doesNotMatch(html, /<div hidden|<template|animate-pulse|min-h-96/);
      const doc = parseDocument(html);
      const [fallback] = DomUtils.getElementsByTagName("noscript", doc);
      for (const message of [strings.fallback.noScript, strings.fallback.loadError]) {
        assert.ok(message?.trim() && !message.startsWith("Form."), locale);
      }
      assert.ok(DomUtils.textContent(fallback).includes(strings.fallback.noScript));
      assert.deepEqual(DomUtils.getElementsByTagName("a", fallback).map(a => a.attribs.href),
        ["tel:+41225125050", "mailto:info@ark-fid.ch"]);
      assert.match(DomUtils.textContent(fallback), /#contact-form\[method="dialog"\] \{ display: none;/);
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
      for (const [name, token, mode] of [
        ["firstName", "given-name", "text"], ["lastName", "family-name", "text"],
        ["email", "email", "email"], ["companyName", "organization", "text"], ["phone", "tel", "tel"],
      ]) {
        const field = DomUtils.findOne(el => el.attribs.name === name, form.children);
        assert.equal(field?.attribs.autocomplete, token, name);
        assert.equal(field?.attribs.inputmode, mode, name);
      }
      for (const name of ["firstName", "email", "message", "consent"]) {
        const field = DomUtils.findOne(el => el.attribs.name === name, form.children);
        assert.ok(field && "required" in field.attribs, name);
      }
      const [fieldset] = DomUtils.getElementsByTagName("fieldset", form);
      assert.equal(DomUtils.textContent(DomUtils.getElementsByTagName("legend", fieldset)[0]), strings.labels.requestType);
      const choices = DomUtils.getElementsByTagName("input", fieldset).filter(el => el.attribs.name === "leadIntent");
      assert.deepEqual(choices.map(el => el.attribs.value), ["general", "offer", "callback"]);
      assert.ok(choices.every(el => "disabled" in el.attribs));
      assert.deepEqual(choices.map(el => "checked" in el.attribs), [false, false, false]);
      assert.ok(choices.every(el => "required" in el.attribs));
      for (const key of ["messageHelp", "accountingHelp", "payrollHelp", "outsourcingHelp", "callbackHelp"] as const) {
        assert.ok(strings.labels[key]?.trim() && !strings.labels[key].startsWith("Form."), locale + key);
      }
      const [submit] = DomUtils.getElementsByTagName("button", form);
      assert.ok(html.indexOf('name="leadIntent"') < html.indexOf('name="message"'));
      assert.equal(form.attribs.method, "dialog");
      if (locale === "fr") assert.match(DomUtils.textContent(submit), /Envoyer/);
      assert.equal(submit.attribs.type, "button");
      assert.equal(submit.attribs["aria-disabled"], "true");
      assert.ok("data-contact-pending" in submit.attribs);
      assert.ok(!("disabled" in submit.attribs));
      assert.match(submit.attribs.class, /bg-brand/);
      const notice = DomUtils.findOne(el => el.attribs.id === submit.attribs["aria-describedby"], form.children);
      assert.ok(notice && "hidden" in notice.attribs && notice.attribs.role === "status");
      assert.equal(DomUtils.textContent(notice), strings.labels.loading);
      assert.notEqual(strings.labels.loading, "Form.Loading");
      if (locale === "fr") assert.equal(strings.labels.loading, "Chargement du formulaire…");
      assert.ok(DomUtils.textContent(submit).includes(strings.labels.submit));
    }
  }
});

test("Italian is a team language only, for both customer service channels", () => {
  const org = buildOrganizationGraph()["@graph"].find(node => "contactPoint" in node)!;
  assert.ok(org.knowsLanguage.includes("it"));
  assert.equal(org.contactPoint.length, 2);
  for (const channel of org.contactPoint) assert.deepEqual(channel.availableLanguage, LOCALES);
});

test("the home scope lists the supported cards and a separate written-offer route", async () => {
  const { EstimateScope } = await import("../components/agent/estimate-scope.tsx");
  const { cardKeys } = await import("./agent/fees.ts");
  for (const locale of LOCALES) {
    const stream = await renderToReadableStream(createElement(EstimateScope, { locale }));
    const doc = parseDocument(await new Response(stream).text());
    const descriptions = DomUtils.getElementsByTagName("dd", doc);
    assert.equal(descriptions.length, 2);
    const links = DomUtils.getElementsByTagName("a", descriptions[0]);
    const { buildInternalUrl } = await import("./paths.ts");
    const pages = ["payroll", "accounting", "domiciliation", "incorporation"];
    assert.deepEqual(links.map(a => a.attribs.href), pages.map(page => buildInternalUrl(`/services/${page}`, locale)));
    const labels = links.flatMap(a => DomUtils.textContent(a).split(" · "));
    assert.ok(labels.every(name => name.trim().length > 0));
    assert.equal(new Set(labels).size, cardKeys.length);
    assert.ok(labels.includes("Pack Compta Starter"));
    assert.ok(DomUtils.textContent(descriptions[1]).trim());
  }
});
