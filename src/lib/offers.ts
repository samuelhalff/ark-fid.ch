/**
 * Published commercial facts of Ark Fiduciaire: the only place where a price
 * is written. Every surface reads it from here:
 *
 * - translations: tokens `[[offer.<id>.price]]` (formatted price) and
 *   `[[offer.<id>.summary]]` (the price line) in src/translations/<locale>/*.json,
 *   filled when a namespace is loaded (src/lib/i18n.ts, src/lib/page-faq.ts,
 *   src/lib/public-pages.ts, app/api/translations), so the text is in the
 *   server-rendered HTML;
 * - JSON-LD offers (src/lib/structuredData.ts buildOfferNode), only on the
 *   page that shows the price (`page`);
 * - /llms.txt (src/lib/llms.ts), the AI profile (ai-profile.json) and the
 *   assistant's system prompt (app/api/agent/chat/route.ts).
 *
 * Facts given by Sam on 24.12.2026. The cap on accounting entries of the Pack
 * Compta Starter is not known: never write a number for it.
 * Guarded by src/lib/offers.test.ts (no price literal anywhere else).
 */
import type { Locale } from "./i18n-locales";

type Localized = Record<Locale, string>;

export type OfferId = "accountingStarter" | "sarlFormation";

export type OfferFact = {
  id: OfferId;
  /** Offer name, as shown on the page. */
  name: Localized;
  /** Amount in CHF. */
  amount: number;
  /** "from": minimum price (priceSpecification.minPrice); "fixed": exact price. */
  kind: "from" | "fixed";
  /** Billing period, when the price recurs. */
  period?: "month";
  /** Base path of the page that shows the price (the only page with its Offer markup). */
  page: "/services/accounting" | "/services/incorporation";
  /** Translation namespace of that page (its TypicalSituations.PriceNote). */
  namespace: "accounting" | "incorporation";
  /** The price line, built from the formatted price. */
  summary: (price: string) => Localized;
};

export const OFFERS: Record<OfferId, OfferFact> = {
  accountingStarter: {
    id: "accountingStarter",
    name: { fr: "Pack Compta Starter", en: "Pack Compta Starter", de: "Pack Compta Starter", es: "Pack Compta Starter", pt: "Pack Compta Starter" },
    amount: 149,
    kind: "from",
    period: "month",
    page: "/services/accounting",
    namespace: "accounting",
    summary: (p) => ({
      fr: `Pack Compta Starter : dès ${p} par mois, nombre d'écritures limité.`,
      en: `Pack Compta Starter: from ${p} per month, limited number of accounting entries.`,
      de: `Pack Compta Starter: ab ${p} pro Monat, begrenzte Anzahl Buchungen.`,
      es: `Pack Compta Starter: desde ${p} al mes, número de asientos contables limitado.`,
      pt: `Pack Compta Starter: a partir de ${p} por mês, número de lançamentos contabilísticos limitado.`,
    }),
  },
  sarlFormation: {
    id: "sarlFormation",
    name: {
      fr: "Création d'une Sàrl",
      en: "Sàrl formation",
      de: "Gründung einer GmbH (Sàrl)",
      es: "Constitución de una Sàrl",
      pt: "Constituição de uma Sàrl",
    },
    amount: 2750,
    kind: "fixed",
    page: "/services/incorporation",
    namespace: "incorporation",
    summary: (p) => ({
      fr: `Création d'une Sàrl : ${p}, frais de notaire inclus.`,
      en: `Sàrl (limited liability company) formation: ${p}, notary fees included.`,
      de: `Gründung einer GmbH (Sàrl): ${p}, Notariatskosten inbegriffen.`,
      es: `Constitución de una Sàrl: ${p}, honorarios notariales incluidos.`,
      pt: `Constituição de uma Sàrl: ${p}, honorários notariais incluídos.`,
    }),
  },
};

export const OFFER_LIST: readonly OfferFact[] = Object.values(OFFERS);

/** Thousands separator as written on the site: 2'750 (fr, de), 2,750 (en), 2.750 (es, pt). */
const SEPARATOR: Record<Locale, string> = { fr: "'", de: "'", en: ",", es: ".", pt: "." };

export function formatChf(amount: number, locale: Locale): string {
  const digits = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, SEPARATOR[locale] ?? "'");
  return `CHF ${digits}`;
}

export const offerPrice = (id: OfferId, locale: Locale) => formatChf(OFFERS[id].amount, locale);

export const offerSummary = (id: OfferId, locale: Locale) => OFFERS[id].summary(offerPrice(id, locale))[locale];

export const offerName = (id: OfferId, locale: Locale) => OFFERS[id].name[locale];

/** Organization priceRange (site-wide, English like the rest of the graph's fixed labels). */
export function organizationPriceRange(): string {
  const o = OFFERS.accountingStarter;
  return `From ${formatChf(o.amount, "en")} per month (${o.name.en})`;
}

// ---- translation tokens ----

const TOKEN = /\[\[offer\.([A-Za-z]+)\.(price|summary)\]\]/g;

const isLocale = (l: string): l is Locale => l === "fr" || l === "en" || l === "de" || l === "es" || l === "pt";

/** Replaces the offer tokens of a string. An unknown token throws: the build fails rather than show it. */
export function fillOfferTokensInString(text: string, locale: string): string {
  if (!text.includes("[[offer.")) return text;
  const loc: Locale = isLocale(locale) ? locale : "en";
  return text.replace(TOKEN, (match, id: string, field: string) => {
    if (!(id in OFFERS)) throw new Error(`Unknown offer token ${match}`);
    return field === "price" ? offerPrice(id as OfferId, loc) : offerSummary(id as OfferId, loc);
  });
}

/** Deep copy of a parsed translation file with its offer tokens filled. */
export function fillOfferTokens<T>(value: T, locale: string): T {
  if (typeof value === "string") return fillOfferTokensInString(value, locale) as T;
  if (Array.isArray(value)) return value.map((v) => fillOfferTokens(v, locale)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = fillOfferTokens(v, locale);
    return out as T;
  }
  return value;
}

/** Facts for the assistant's system prompt, in English. */
export function offerFactsForAssistant(): string {
  const lines = OFFER_LIST.map((o) => `- ${offerSummary(o.id, "en")}`);
  return ["Prices published on ark-fid.ch (quote only these, with their conditions; never state any other price):", ...lines].join("\n");
}
