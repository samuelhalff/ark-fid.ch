import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { Locale } from "./i18n-locales";
import { fillOfferTokens } from "./offers";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type ArticleReference = {
  labelKey: string;
  url: string;
};

export type RessourceArticle = {
  slug: string;
  title: string;
  description?: string;
  /** Optional SERP title (<= 60 chars). Replaces the branded template when set. */
  metaTitle?: string;
  /** Optional SERP description (<= 155 chars). Replaces the templated description when set. */
  metaDescription?: string;
  /** Emit FAQPage JSON-LD from the article's visible "## FAQ" section. */
  faqSchema?: boolean;
  content?: string;
  date?: string;
  updated?: string;
  author?: string;
  authorUrl?: string;
  /** Team slug of the reviewer; only shown when reviewedAt covers the current version. */
  reviewedBy?: string;
  /** YYYY-MM-DD */
  reviewedAt?: string;
  image?: string;
  references?: ArticleReference[];
  category?: string;
  tags?: string[];
  /** Reserved data-report series (deterministic, never LLM-edited), e.g. "sogc-creations-romandie". */
  series?: string;
  /** Data period covered by a data report, YYYY-MM. */
  reportMonth?: string;
};

export type RessourcesData = Record<string, unknown> & {
  Articles: RessourceArticle[];
};

function resolveTranslationsDir() {
  const candidates = [
    path.join(process.cwd(), "src", "translations"),
    path.join(process.cwd(), "translations"),
    path.join(__dirname, "..", "translations"),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }

  return candidates[0];
}

function normalizeArticles(input: unknown): RessourceArticle[] {
  if (!Array.isArray(input)) return [];
  return input.filter((article): article is RessourceArticle => {
    if (!article || typeof article !== "object") return false;
    const candidate = article as Partial<RessourceArticle>;
    return Boolean(candidate.slug && candidate.title);
  });
}

function readRessourcesFile(locale: Locale): RessourcesData | null {
  const filePath = path.join(
    resolveTranslationsDir(),
    locale,
    "ressources.json",
  );

  if (!fs.existsSync(filePath)) return null;

  // Prices come from src/lib/offers.ts ([[offer.*]] / [[scope.*]] tokens).
  const data = fillOfferTokens(
    JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>,
    locale,
  );

  return {
    ...data,
    Articles: normalizeArticles(data.Articles),
  };
}

export function loadRessourcesData(locale: Locale): RessourcesData {
  const primary = readRessourcesFile(locale);
  if (primary) return primary;

  if (locale !== "fr") {
    const fallback = readRessourcesFile("fr");
    if (fallback) return fallback;
  }

  throw new Error(`Missing ressources translations for locale "${locale}"`);
}
