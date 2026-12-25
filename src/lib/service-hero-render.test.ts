/**
 * Rendu serveur réel du héros des pages de service (même React que Next, scripts/tsx-test-loader.mjs) : la photo
 * de paysage est décorative, son attribut alt rendu est vide dans toutes les langues, quelles que soient les traductions.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";

import { getTranslations } from "./i18n.ts";
import { odooListing } from "./structuredData.ts";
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
  for (const id of ["accounting", "domiciliation"] as const) {
    for (const locale of LOCALES) {
      const img = heroImg(await render(id, locale));
      assert.match(img, /\salt=""/, `${locale}/${id}: ${img.slice(0, 80)}`);
      assert.ok(img.includes(SERVICE_PAGES[id].hero.imageSrc.replaceAll("/", "%2F")), `${locale}/${id}: photo du héros`);
    }
  }
});

test("héros des pages de service : une traduction d'alt ne peut pas réapparaître", async () => {
  const t = (key: string) => (/ImageAlt/.test(key) ? "Paysage décrit" : key);
  assert.match(heroImg(await render("accounting", "fr", t)), /\salt=""/);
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
