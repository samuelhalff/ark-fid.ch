/**
 * Published commercial facts of Ark Fiduciaire: the only place where a price,
 * a cap or a fee is written. Every surface reads it from here:
 *
 * - translations: tokens filled when a namespace is loaded (src/lib/i18n.ts,
 *   src/lib/page-faq.ts, src/lib/public-pages.ts, app/api/translations), so
 *   the text is in the server-rendered HTML:
 *   `[[offer.<id>.price]]` formatted price, `[[offer.<id>.summary]]` price line,
 *   `[[offer.<id>.vat]]` "hors TVA", `[[offer.<id>.terms]]` conditions (Starter),
 *   `[[offer.<id>.statement]]` price line with every condition (offerStatement),
 *   `[[scope.<namespace>.included|excluded|note]]` scope as one sentence;
 * - the scope block of the offer pages (src/components/service/offer-scope.tsx);
 * - JSON-LD offers (src/lib/structuredData.ts buildOfferNode), only on the
 *   page that shows the price (`page`);
 * - /llms.txt (src/lib/llms.ts), the AI profile (ai-profile.json) and the
 *   assistant's system prompt (app/api/agent/chat/route.ts).
 *
 * Facts: Sam (24.12.2026) and the owner decisions of 24.12.2026 (Starter cap of
 * 200 entries a year, scope of the formation price, SA formation, domiciliation
 * CHF 2'500 per calendar year; its VAT treatment follows the other offers).
 * Guarded by src/lib/offers.test.ts (no price literal anywhere else).
 */
import type { Locale } from "./i18n-locales";
import { formation } from "./formation";
import { frenchSpacing } from "./typography";

type Localized = Record<Locale, string>;

export type OfferId = "accountingStarter" | "sarlFormation" | "saFormation" | "domiciliation";
export type OfferNamespace = "accounting" | "incorporation" | "domiciliation";

/** Fees billed on top of the Starter pack (CHF). */
export const FEES = {
  payrollPerEmployeeMonth: 40,
  fileOpening: 500,
} as const;

/** Accounting entries a year covered by the Pack Compta Starter. */
export const STARTER_ENTRIES_PER_YEAR = 200;

export type OfferFact = {
  id: OfferId;
  /** Offer name, as shown on the page. */
  name: Localized;
  /** Amount in CHF, excluding VAT. */
  amount: number;
  /** "from": minimum price (priceSpecification.minPrice); "fixed": exact price. */
  kind: "from" | "fixed";
  /** Billing period, when the price recurs ("year": per calendar year). */
  period?: "month" | "year";
  /** Base path of the page that shows the price (the only page with its Offer markup). */
  page: "/services/accounting" | "/services/incorporation" | "/services/domiciliation";
  /** Translation namespace of that page (its TypicalSituations.PriceNote and scope). */
  namespace: OfferNamespace;
  /** The price line, built from the formatted price. */
  summary: (price: string) => Localized;
  /** Conditions after the price, when the offer has some (`[[offer.<id>.terms]]`). */
  terms?: Localized;
};

/** "hors TVA": every published price excludes VAT. */
export const VAT_EXCLUDED: Localized = {
  fr: "hors TVA",
  en: "excluding VAT",
  de: "exkl. MWST",
  es: "IVA no incluido",
  pt: "IVA não incluído",
};

const N = STARTER_ENTRIES_PER_YEAR;
const STARTER_TERMS: Localized = {
  fr: `jusqu'à ${N} écritures par an, comptes annuels inclus`,
  en: `up to ${N} accounting entries a year, annual accounts included`,
  de: `bis zu ${N} Buchungen pro Jahr, Jahresabschluss inbegriffen`,
  es: `hasta ${N} asientos contables al año, cuentas anuales incluidas`,
  pt: `até ${N} lançamentos contabilísticos por ano, contas anuais incluídas`,
};

/** Formation price conditions (owner decision): notary included, commercial register fees on top. */
const RC_EXTRA: Localized = {
  fr: "frais de notaire inclus, émoluments du registre du commerce en sus",
  en: "notary fees included, commercial register fees charged on top",
  de: "Notariatskosten inbegriffen, Handelsregistergebühren zusätzlich",
  es: "honorarios notariales incluidos, tasas del registro mercantil aparte",
  pt: "honorários notariais incluídos, emolumentos do registo comercial à parte",
};

const starterHeadlines = (p: string): Localized => ({
  fr: `Pack Compta Starter : dès ${p} par mois (${VAT_EXCLUDED.fr})`,
  en: `Pack Compta Starter: from ${p} per month (${VAT_EXCLUDED.en})`,
  de: `Pack Compta Starter: ab ${p} pro Monat (${VAT_EXCLUDED.de})`,
  es: `Pack Compta Starter: desde ${p} al mes (${VAT_EXCLUDED.es})`,
  pt: `Pack Compta Starter: a partir de ${p} por mês (${VAT_EXCLUDED.pt})`,
});

export const starterHeadline = (locale: Locale) => starterHeadlines(offerPrice("accountingStarter", locale))[locale];

export const starterFirstYearTotal = (locale: Locale) =>
  formatChf(12 * OFFERS.accountingStarter.amount + FEES.fileOpening, locale);

/** Twelve monthly instalments and one opening fee, before other services. */
export function starterFirstYear(locale: Locale): string {
  const total = starterFirstYearTotal(locale);
  const opening = formatChf(FEES.fileOpening, locale);
  const vat = VAT_EXCLUDED[locale];
  return {
    fr: `Dès ${total} pour les 12 premiers mois (${vat}), dont ${opening} d’ouverture de dossier.`,
    en: `From ${total} for the first 12 months (${vat}), including the ${opening} file opening fee.`,
    de: `Ab ${total} für die ersten 12 Monate (${vat}), davon ${opening} für die Dossiereröffnung.`,
    es: `Desde ${total} por los primeros 12 meses (${vat}), incluidos ${opening} de apertura del expediente.`,
    pt: `A partir de ${total} pelos primeiros 12 meses (${vat}), incluindo ${opening} de abertura do processo.`,
  }[locale];
}

export const OFFERS: Record<OfferId, OfferFact> = {
  accountingStarter: {
    id: "accountingStarter",
    name: { fr: "Pack Compta Starter", en: "Pack Compta Starter", de: "Pack Compta Starter", es: "Pack Compta Starter", pt: "Pack Compta Starter" },
    amount: 149,
    kind: "from",
    period: "month",
    page: "/services/accounting",
    namespace: "accounting",
    terms: STARTER_TERMS,
    summary: (p) => {
      const headline = starterHeadlines(p);
      return {
        fr: `${headline.fr}, ${STARTER_TERMS.fr}. ${starterFirstYear("fr")}`,
        en: `${headline.en}, ${STARTER_TERMS.en}. ${starterFirstYear("en")}`,
        de: `${headline.de}, ${STARTER_TERMS.de}. ${starterFirstYear("de")}`,
        es: `${headline.es}, ${STARTER_TERMS.es}. ${starterFirstYear("es")}`,
        pt: `${headline.pt}, ${STARTER_TERMS.pt}. ${starterFirstYear("pt")}`,
      };
    },
  },
  // Sàrl before SA: the incorporation page's main offer (src/lib/service-pages.ts).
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
      fr: `Création d'une Sàrl : ${p} (${VAT_EXCLUDED.fr}), ${RC_EXTRA.fr}.`,
      en: `Sàrl (limited liability company) formation: ${p} (${VAT_EXCLUDED.en}), ${RC_EXTRA.en}.`,
      de: `Gründung einer GmbH (Sàrl): ${p} (${VAT_EXCLUDED.de}), ${RC_EXTRA.de}.`,
      es: `Constitución de una Sàrl: ${p} (${VAT_EXCLUDED.es}), ${RC_EXTRA.es}.`,
      pt: `Constituição de uma Sàrl: ${p} (${VAT_EXCLUDED.pt}), ${RC_EXTRA.pt}.`,
    }),
  },
  saFormation: {
    id: "saFormation",
    name: {
      fr: "Création d'une SA",
      en: "SA formation",
      de: "Gründung einer AG (SA)",
      es: "Constitución de una SA",
      pt: "Constituição de uma SA",
    },
    amount: 3500,
    kind: "fixed",
    page: "/services/incorporation",
    namespace: "incorporation",
    summary: (p) => ({
      fr: `Création d'une SA : ${p} (${VAT_EXCLUDED.fr}), ${RC_EXTRA.fr}.`,
      en: `SA (company limited by shares) formation: ${p} (${VAT_EXCLUDED.en}), ${RC_EXTRA.en}.`,
      de: `Gründung einer AG (SA): ${p} (${VAT_EXCLUDED.de}), ${RC_EXTRA.de}.`,
      es: `Constitución de una SA: ${p} (${VAT_EXCLUDED.es}), ${RC_EXTRA.es}.`,
      pt: `Constituição de uma SA: ${p} (${VAT_EXCLUDED.pt}), ${RC_EXTRA.pt}.`,
    }),
  },
  // Domiciliation at the Geneva address (owner decision, 24.12.2026): one yearly price.
  domiciliation: {
    id: "domiciliation",
    name: {
      fr: "Domiciliation à Genève",
      en: "Domiciliation in Geneva",
      de: "Domizilierung in Genf",
      es: "Domiciliación en Ginebra",
      pt: "Domiciliação em Genebra",
    },
    amount: 2500,
    kind: "fixed",
    period: "year",
    page: "/services/domiciliation",
    namespace: "domiciliation",
    summary: (p) => ({
      fr: `Domiciliation à Genève\u202f: ${p} par année civile (${VAT_EXCLUDED.fr}).`,
      en: `Domiciliation in Geneva: ${p} per calendar year (${VAT_EXCLUDED.en}).`,
      de: `Domizilierung in Genf: ${p} pro Kalenderjahr (${VAT_EXCLUDED.de}).`,
      es: `Domiciliación en Ginebra: ${p} por año natural (${VAT_EXCLUDED.es}).`,
      pt: `Domiciliação em Genebra: ${p} por ano civil (${VAT_EXCLUDED.pt}).`,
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

/** Offers shown on a page, in registry order. */
export const offersOfNamespace = (ns: string) => OFFER_LIST.filter((o) => o.namespace === ns);

// ---- scope: what the price includes and what is billed on top ----

/** Offer pages with a scope block (what the price includes and leaves out). */
export type ScopeNamespace = "accounting" | "incorporation";

export type OfferScope = {
  namespace: ScopeNamespace;
  title: string;
  includedTitle: string;
  included: string[];
  excludedTitle: string;
  excluded: string[];
  note?: string;
};

type ScopeSource = {
  title: Localized;
  includedTitle: Localized;
  included: Localized[];
  excludedTitle: Localized;
  excluded: Localized[];
  note?: Localized;
};

const INCLUDED: Localized = { fr: "Compris", en: "Included", de: "Inbegriffen", es: "Incluido", pt: "Incluído" };

const scopeSources = (locale: Locale): Record<ScopeNamespace, ScopeSource> => {
  const payroll = formatChf(FEES.payrollPerEmployeeMonth, locale);
  const opening = formatChf(FEES.fileOpening, locale);
  return {
    accounting: {
      title: {
        fr: "Ce que comprend le Pack Compta Starter",
        en: "What the Pack Compta Starter includes",
        de: "Was der Pack Compta Starter umfasst",
        es: "Qué incluye el Pack Compta Starter",
        pt: "O que inclui o Pack Compta Starter",
      },
      includedTitle: INCLUDED,
      included: [
        {
          fr: `Tenue de la comptabilité, jusqu'à ${N} écritures par an`,
          en: `Bookkeeping, up to ${N} accounting entries a year`,
          de: `Buchführung, bis zu ${N} Buchungen pro Jahr`,
          es: `Contabilidad, hasta ${N} asientos contables al año`,
          pt: `Contabilidade, até ${N} lançamentos contabilísticos por ano`,
        },
        { fr: "Comptes annuels", en: "Annual accounts", de: "Jahresabschluss", es: "Cuentas anuales", pt: "Contas anuais" },
      ],
      excludedTitle: { fr: "Hors forfait mensuel", en: "Outside the monthly fee", de: "Ausserhalb der Monatspauschale", es: "Fuera de la cuota mensual", pt: "Fora da mensalidade" },
      excluded: [
        { fr: "Décomptes de TVA", en: "VAT returns", de: "MWST-Abrechnungen", es: "Declaraciones de IVA", pt: "Declarações de IVA" },
        {
          fr: "Déclaration d'impôt de la société",
          en: "Company tax return",
          de: "Steuererklärung der Gesellschaft",
          es: "Declaración de impuestos de la sociedad",
          pt: "Declaração fiscal da sociedade",
        },
        {
          fr: `Salaires (${payroll} par employé et par mois)`,
          en: `Payroll (${payroll} per employee per month)`,
          de: `Lohnbuchhaltung (${payroll} pro Mitarbeitende und Monat)`,
          es: `Nóminas (${payroll} por empleado y mes)`,
          pt: `Salários (${payroll} por colaborador e por mês)`,
        },
        {
          fr: `Ouverture du dossier (${opening} une seule fois, déjà inclus dans le total de la première année)`,
          en: `File opening (one-time fee of ${opening}, already included in the first-year total)`,
          de: `Dossiereröffnung (einmalig ${opening}, bereits im Gesamtbetrag für das erste Jahr enthalten)`,
          es: `Apertura del expediente (${opening} una sola vez, ya incluidos en el total del primer año)`,
          pt: `Abertura do processo (${opening} uma única vez, já incluídos no total do primeiro ano)`,
        },
      ],
      note: {
        fr: `Au-delà de ${N} écritures par an, les honoraires sont adaptés pour les périodes suivantes, après préavis.`,
        en: `Above ${N} entries a year, the fee is adjusted for future periods, after notice.`,
        de: `Bei mehr als ${N} Buchungen pro Jahr wird das Honorar für die folgenden Perioden nach Vorankündigung angepasst.`,
        es: `Por encima de ${N} asientos al año, los honorarios se ajustan para los periodos siguientes, previo aviso.`,
        pt: `Acima de ${N} lançamentos por ano, os honorários são ajustados para os períodos seguintes, mediante aviso prévio.`,
      },
    },
    incorporation: {
      title: {
        fr: "Ce que comprend le prix de création (Sàrl ou SA)",
        en: "What the formation price includes (Sàrl or SA)",
        de: "Was der Gründungspreis umfasst (GmbH oder AG)",
        es: "Qué incluye el precio de constitución (Sàrl o SA)",
        pt: "O que inclui o preço de constituição (Sàrl ou SA)",
      },
      includedTitle: INCLUDED,
      included: [
        {
          fr: "Statuts standard et documents de fondation",
          en: "Standard articles of association and founding documents",
          de: "Standardstatuten und Gründungsdokumente",
          es: "Estatutos estándar y documentos de constitución",
          pt: "Estatutos padrão e documentos de constituição",
        },
        {
          fr: "Acte notarié et coordination avec le notaire",
          en: "Notarial deed and coordination with the notary",
          de: "Öffentliche Urkunde und Koordination mit dem Notariat",
          es: "Escritura notarial y coordinación con el notario",
          pt: "Escritura notarial e coordenação com o notário",
        },
        {
          fr: "Dépôt au registre du commerce",
          en: "Filing with the commercial register",
          de: "Anmeldung beim Handelsregister",
          es: "Presentación en el registro mercantil",
          pt: "Pedido de registo no registo comercial",
        },
        {
          fr: "Aide à l'ouverture du compte de consignation du capital",
          en: "Help opening the capital consignation account",
          de: "Hilfe bei der Eröffnung des Kapitaleinzahlungskontos",
          es: "Ayuda para abrir la cuenta de consignación del capital",
          pt: "Ajuda na abertura da conta de consignação do capital",
        },
        {
          fr: "Accompagnement pour l'affiliation AVS et l'inscription à la TVA",
          en: "Support with AVS affiliation and VAT registration",
          de: "Begleitung bei AHV-Anschluss und MWST-Registrierung",
          es: "Acompañamiento en la afiliación AVS y el registro del IVA",
          pt: "Acompanhamento na inscrição AVS e no registo do IVA",
        },
      ],
      excludedTitle: { fr: "Non compris", en: "Not included", de: "Nicht inbegriffen", es: "No incluido", pt: "Não incluído" },
      excluded: [
        {
          fr: "Le capital social, qui reste l'argent de la société",
          en: "The share capital, which remains the company's money",
          de: "Das Gesellschaftskapital, das Geld der Gesellschaft bleibt",
          es: "El capital social, que sigue siendo dinero de la sociedad",
          pt: "O capital social, que continua a ser dinheiro da sociedade",
        },
        {
          fr: "Les émoluments du registre du commerce, en sus",
          en: "Commercial register fees, charged on top",
          de: "Handelsregistergebühren, zusätzlich",
          es: "Las tasas del registro mercantil, aparte",
          pt: "Os emolumentos do registo comercial, à parte",
        },
        { fr: "Les frais bancaires", en: "Bank fees", de: "Bankgebühren", es: "Las comisiones bancarias", pt: "As despesas bancárias" },
        {
          fr: "Des statuts sur mesure, au temps passé",
          en: "Custom articles of association, billed by the hour",
          de: "Individuelle Statuten, nach Aufwand",
          es: "Estatutos a medida, por horas",
          pt: "Estatutos personalizados, à hora",
        },
      ],
    },
  };
};

export function getOfferScope(ns: string, locale: Locale): OfferScope | null {
  if (ns !== "accounting" && ns !== "incorporation") return null;
  const s = scopeSources(locale)[ns];
  return {
    namespace: ns,
    title: s.title[locale],
    includedTitle: s.includedTitle[locale],
    included: s.included.map((i) => i[locale]),
    excludedTitle: s.excludedTitle[locale],
    excluded: s.excluded.map((i) => i[locale]),
    ...(s.note ? { note: s.note[locale] } : {}),
  };
}

/** "Label : a ; b ; c." (fr typography: narrow no-break space before : and ;). */
function asSentence(label: string, items: string[], locale: Locale): string {
  const lower = (s: string) => (locale !== "de" && /^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
  const colon = locale === "fr" ? " : " : ": ";
  const sep = locale === "fr" ? " ; " : "; ";
  return `${label}${colon}${items.map(lower).join(sep)}.`;
}

export function scopeSentence(ns: string, part: "included" | "excluded" | "note", locale: Locale): string {
  const scope = getOfferScope(ns, locale);
  if (!scope) throw new Error(`No offer scope for ${ns}`);
  if (part === "note") {
    if (!scope.note) throw new Error(`No note in the ${ns} offer scope`);
    return scope.note;
  }
  return part === "included"
    ? asSentence(scope.includedTitle, scope.included, locale)
    : asSentence(scope.excludedTitle, scope.excluded, locale);
}

// ---- price with its conditions ----

/**
 * Conditions that go with an offer's price wherever it is quoted out of its page's
 * scope block (FAQ, JSON-LD offer, AI profile, llms.txt, assistant): Starter cap,
 * fees billed on top and the rule above the cap. The formation and domiciliation
 * summaries already carry theirs (notary included, register fees on top; per
 * calendar year, excluding VAT).
 */
export function offerConditions(id: OfferId, locale: Locale): string[] {
  if (id === "accountingStarter") {
    return [scopeSentence("accounting", "excluded", locale), scopeSentence("accounting", "note", locale)];
  }
  return [];
}

/** Price line followed by its conditions (`[[offer.<id>.statement]]`). */
export const offerStatement = (id: OfferId, locale: Locale) =>
  [offerSummary(id, locale), ...offerConditions(id, locale)].join(" ");

/** The processing fee is separate from Starter. No per-event fee is published. */
export function payrollStatement(locale: Locale): string {
  const price = formatChf(FEES.payrollPerEmployeeMonth, locale);
  const vat = VAT_EXCLUDED[locale];
  return {
    fr: `Le traitement de la paie coûte ${price} par employé et par mois (${vat}), hors Pack Compta Starter. Le conseil RH fait l’objet d’une offre séparée. Pour les entrées et sorties, demandez un devis, car aucun tarif n’est publié.`,
    en: `Payroll processing costs ${price} per employee per month (${vat}), separate from Pack Compta Starter. HR advice is quoted separately. Ask for a quote for employee onboarding and offboarding, as no price is published for either.`,
    de: `Die Lohnabrechnung kostet ${price} pro Person und Monat (${vat}) und wird separat vom Pack Compta Starter verrechnet. Für die Personalberatung erstellen wir eine eigene Offerte. Für Ein- und Austritte gibt es keinen veröffentlichten Tarif. Bitte fragen Sie nach einer Offerte.`,
    es: `El procesamiento de nóminas cuesta ${price} por empleado y mes (${vat}), aparte del Pack Compta Starter. La asesoría de personal se presupuesta por separado. Para altas y bajas, solicite un presupuesto, ya que no hay tarifa publicada.`,
    pt: `O processamento salarial custa ${price} por colaborador e por mês (${vat}), à parte do Pack Compta Starter. A consultoria de RH tem orçamento próprio. Para admissões e saídas, peça um orçamento, pois não há preço publicado.`,
  }[locale];
}

// ---- translation tokens ----

const TOKEN = /\[\[(offer|scope)\.([A-Za-z]+)\.([A-Za-z]+)\]\]/g;

const isLocale = (l: string): l is Locale => l === "fr" || l === "en" || l === "de" || l === "es" || l === "pt";

function resolveToken(match: string, kind: string, key: string, field: string, loc: Locale): string {
  if (kind === "scope") {
    if (field !== "included" && field !== "excluded" && field !== "note") throw new Error(`Unknown token ${match}`);
    return scopeSentence(key, field, loc);
  }
  if (key === "payroll" && field === "statement") return payrollStatement(loc);
  if (!(key in OFFERS)) throw new Error(`Unknown offer token ${match}`);
  const id = key as OfferId;
  if (field === "price") return offerPrice(id, loc);
  if (field === "summary") return offerSummary(id, loc);
  if (field === "vat") return VAT_EXCLUDED[loc];
  if (field === "statement") return offerStatement(id, loc);
  if (field === "terms" && OFFERS[id].terms) return OFFERS[id].terms![loc];
  throw new Error(`Unknown offer token ${match}`);
}

/**
 * Replaces the offer tokens of a string. An unknown token throws: the build fails rather than show it.
 * French text also gets its punctuation spacing (src/lib/typography.ts frenchSpacing): every loader
 * of translations goes through here, so pages, FAQ JSON-LD, llms-full and articles agree.
 */
export function fillOfferTokensInString(text: string, locale: string): string {
  const filled =
    !text.includes("[[")
      ? text
      : text.replace(/\[\[formation\.(\w+)\]\]/g, (match, key: string) => {
          if (!Object.hasOwn(formation, key)) throw new Error(`Unknown token ${match}`);
          return formation[key as keyof typeof formation][isLocale(locale) ? locale : "en"];
        }).replace(TOKEN, (match, kind: string, key: string, field: string) =>
          resolveToken(match, kind, key, field, isLocale(locale) ? locale : "en"),
        );
  return locale === "fr" ? frenchSpacing(filled) : filled;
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

/** Published facts in English: /llms.txt and the assistant's system prompt. */
export function offerFactLines(): string[] {
  return [
    ...OFFER_LIST.map((o) => offerStatement(o.id, "en")),
    payrollStatement("en"),
    `Formation price, ${scopeSentence("incorporation", "included", "en").replace(/^Included/, "included")}`,
    `Formation price, ${scopeSentence("incorporation", "excluded", "en").replace(/^Not included/, "not included")}`,
  ];
}

/** Facts for the assistant's system prompt, in English. */
export function offerFactsForAssistant(): string {
  return [
    "Ark fees published on ark-fid.ch (quote with their conditions):",
    ...offerFactLines().map((l) => `- ${l}`),
  ].join("\n");
}
