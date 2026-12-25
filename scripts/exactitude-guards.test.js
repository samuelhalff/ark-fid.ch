"use strict";

// Guards for claims the site must not make again (PR fix/exactitude-sure):
// - no visible "search intent" sections or keyword lists in service pages and
//   articles (model-written keyword padding);
// - no star rating invented for a testimonial that has none;
// - no FAQPage JSON-LD on the services hub, which shows no FAQ.
// The rendered-site counterpart is scripts/check-site-links.mjs.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const TRANSLATIONS = path.join(ROOT, "src", "translations");
const SEO_INTENT_TITLES = new Set([
  "Intentions de recherche",
  "Search intent snapshot",
  "Suchintention im Überblick",
  "Intención de búsqueda",
  "Intenção de pesquisa",
]);

function collectTitles(value, out) {
  if (Array.isArray(value)) value.forEach((v) => collectTitles(v, out));
  else if (value && typeof value === "object") {
    if (typeof value.Title === "string") out.push(value.Title);
    Object.values(value).forEach((v) => collectTitles(v, out));
  }
  return out;
}

test("no search-intent section in any translation", () => {
  const offenders = [];
  for (const locale of fs.readdirSync(TRANSLATIONS)) {
    const dir = path.join(TRANSLATIONS, locale);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const data = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      for (const title of collectTitles(data, [])) {
        if (SEO_INTENT_TITLES.has(title)) offenders.push(`${locale}/${file}: ${title}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

// Keyword-padding headings and paragraphs found in articles (Dec. 2026).
const ARTICLE_KEYWORD_BLOCK =
  /^(#{1,6}\s*(Mots clés à surveiller|Trending keywords|Keywords to watch|Trend-Schlagwörter|Stichworte|Palabras clave tendencia|Palabras clave a vigilar|Palavras-chave em destaque|Palavras-chave a acompanhar)\b|\*\*(Key terms to highlight|Wichtige Schlüsselbegriffe|Palabras clave a valorar|Palavras-chave a valorizar|Trending keywords|Trendthemen|Palabras clave en tendencia|Palavras-chave em tendência):?\*\*|\*\*(Palabras clave|Palavras-chave)\s*$|Relevante Suchbegriffe)/im;

test("no keyword-padding block in any article", () => {
  const offenders = [];
  for (const locale of fs.readdirSync(TRANSLATIONS)) {
    const file = path.join(TRANSLATIONS, locale, "ressources.json");
    if (!fs.existsSync(file)) continue;
    const { Articles = [] } = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const article of Articles) {
      const match = String(article.content || "").match(ARTICLE_KEYWORD_BLOCK);
      if (match) offenders.push(`${locale}/${article.slug}: ${match[0]}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("the SEO updater no longer writes visible sections", () => {
  const source = fs.readFileSync(path.join(__dirname, "ai-update-service-seo.js"), "utf8");
  assert.doesNotMatch(source, /sections\.push\(/);
  assert.doesNotMatch(source, /sectionBody/);
});

test("testimonials never default to a star rating", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "app", "[locale]", "home", "components", "testimonials-carousel.tsx"),
    "utf8",
  );
  assert.doesNotMatch(source, /rating\s*\?\?/);
  assert.doesNotMatch(source, /rating\s*\|\|\s*\d/);
});

test("services hub emits no FAQPage JSON-LD", () => {
  const source = fs.readFileSync(path.join(ROOT, "app", "[locale]", "services", "page.tsx"), "utf8");
  assert.doesNotMatch(source, /buildFAQPage|FAQPage/);
});
