/**
 * Structured Data (JSON-LD) builder utilities.
 * Keep objects small & serialisable – we only assemble plain JSON here.
 * All functions return POJOs ready to be stringified.
 */

import type { Locale } from "./i18n-locales";
import { localizePath } from "./paths";
import { OFFERS, offerName, offerStatement, type OfferId } from "./offers";
import { WHATSAPP_PHONE_E164, WHATSAPP_URL } from "./whatsapp";

export interface FAQEntry {
  question: string;
  answer: string;
}

type JsonLdNode = Record<string, unknown>;

export function buildFAQPage(entries: FAQEntry[], limit?: number) {
  const list = entries
    .filter((e) => e.question && e.answer)
    .slice(0, limit || entries.length)
    .map((e) => ({
      "@type": "Question",
      name: e.question,
      acceptedAnswer: { "@type": "Answer", text: e.answer },
    }));
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: list,
  } as const;
}

export interface HowToStep {
  name: string;
  text?: string;
  /** Optional extra details (e.g. tools, supplies) appended for later enrichment */
  image?: string;
  url?: string;
  /** Estimated time in ISO 8601 duration (e.g. PT10M) */
  estimatedTime?: string;
}

export interface HowToConfig {
  name: string;
  description: string;
  steps: HowToStep[];
  /** Total estimated time (ISO 8601) */
  totalTime?: string;
  /** Tools used across the process */
  tools?: string[];
  /** Supplies / materials required */
  supplies?: string[];
  /** Overall cost description */
  estimatedCost?: { currency: string; value: string; name?: string };
}

export function buildHowTo(cfg: HowToConfig) {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: cfg.name,
    description: cfg.description,
    ...(cfg.totalTime ? { totalTime: cfg.totalTime } : {}),
    ...(cfg.estimatedCost
      ? {
          estimatedCost: {
            "@type": "MonetaryAmount",
            currency: cfg.estimatedCost.currency,
            value: cfg.estimatedCost.value,
            ...(cfg.estimatedCost.name ? { name: cfg.estimatedCost.name } : {}),
          },
        }
      : {}),
    ...(cfg.tools
      ? { tool: cfg.tools.map((t) => ({ "@type": "HowToTool", name: t })) }
      : {}),
    ...(cfg.supplies
      ? {
          supply: cfg.supplies.map((s) => ({
            "@type": "HowToSupply",
            name: s,
          })),
        }
      : {}),
    step: cfg.steps.map((s, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      name: s.name,
      ...(s.text ? { text: s.text } : {}),
      ...(s.image ? { image: s.image } : {}),
      ...(s.url ? { url: s.url } : {}),
      ...(s.estimatedTime ? { estimatedTime: s.estimatedTime } : {}),
    })),
  } as const;
}

export interface BreadcrumbItem {
  name: string;
  item: string; // absolute URL
}

export function buildBreadcrumbList(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.item,
    })),
  } as const;
}

export const odooListing = "https://www.odoo.com/accounting-firms/ark-fiduciaire-sa-11606819";
export const zefixEntry = "https://www.zefix.ch/fr/search/entity/list/firm/1498936";

export const arkOrganization = {
  name: "Ark Fiduciaire SA",
  legalName: "Ark Fiduciaire SA",
  url: "https://ark-fid.ch",
  logo: "https://ark-fid.ch/assets/arkfid--color.svg",
  telephone: "+41 22 512 50 50",
  email: "info@ark-fid.ch",
  taxID: "CHE-193.650.350",
  uidUrl: "https://www.uid.admin.ch/Detail.aspx?lang=fr&uid_id=CHE-193.650.350",
  address: {
    streetAddress: "26 Boulevard Georges-Favon",
    postalCode: "1204",
    addressLocality: "Genève",
    addressRegion: "GE",
    addressCountry: "CH",
  },
  geo: {
    latitude: 46.2021556,
    longitude: 6.1399595,
  },
  openingHours: {
    opens: "09:00",
    closes: "17:30",
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  },
  hasMap: "https://maps.google.com/?cid=14946625157719331801",
  sameAs: [
    "https://www.linkedin.com/company/ark-fiduciaire/",
    odooListing,
    "https://maps.google.com/?cid=14946625157719331801",
    zefixEntry,
    "https://www.facebook.com/profile.php?id=61591801622117",
    "https://www.wikidata.org/wiki/Q141877666",
  ],
  languages: ["fr", "en", "de", "es", "pt", "it"],
  knowsAbout: [
    "Odoo ERP",
    "Swiss Plan Comptable",
    "Geneva Cantonal Tax Law",
    "VAT/TVA Compliance",
    "LBA/AML Regulations",
    "Swiss Social Charges",
    "QR invoicing",
    "Swissdec payroll workflows",
    "Company incorporation in Switzerland",
    "SME accounting and reporting",
  ],
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer service",
    telephone: "+41 22 512 50 50",
    email: "info@ark-fid.ch",
    availableLanguage: ["fr", "en", "de", "es", "pt"],
  },
} as const;

export const arkEntityIds = {
  graph: `${arkOrganization.url}/#graph`,
  organization: `${arkOrganization.url}/#organization`,
  website: `${arkOrganization.url}/#website`,
  place: `${arkOrganization.url}/#place-geneva-office`,
  areaGeneva: `${arkOrganization.url}/#area-geneve`,
  serviceAccounting: `${arkOrganization.url}/#service-accounting`,
  serviceOdoo: `${arkOrganization.url}/#service-odoo`,
  serviceIncorporation: `${arkOrganization.url}/#service-incorporation`,
  serviceDomiciliation: `${arkOrganization.url}/#service-domiciliation`,
} as const;

function buildAdministrativeAreaGeneva() {
  return {
    "@type": "AdministrativeArea",
    "@id": arkEntityIds.areaGeneva,
    name: "Genève",
    containedInPlace: {
      "@type": "Country",
      name: "Switzerland",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: arkOrganization.geo.latitude,
      longitude: arkOrganization.geo.longitude,
    },
  } as const;
}

/**
 * Offer of a published price (src/lib/offers.ts), for the Service markup of
 * the one page that shows it (OFFERS[id].page): its description is the price
 * line shown there (TypicalSituations.PriceNote) followed by the conditions of
 * the page's scope block (offerStatement). Never in the site-wide graph.
 */
export function buildOfferNode(id: OfferId, locale: Locale) {
  const offer = OFFERS[id];
  const amount = offer.amount; // schema.org price / minPrice: a Number
  return {
    "@type": "Offer",
    name: offerName(id, locale),
    description: offerStatement(id, locale),
    priceCurrency: "CHF",
    ...(offer.kind === "from"
      ? {
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            minPrice: amount,
            priceCurrency: "CHF",
            valueAddedTaxIncluded: false,
            ...(offer.period ? { unitText: offer.period } : {}),
          },
        }
      : {
          price: amount,
          priceSpecification: {
            "@type": offer.period ? "UnitPriceSpecification" : "PriceSpecification",
            price: amount,
            priceCurrency: "CHF",
            valueAddedTaxIncluded: false,
            ...(offer.period ? { unitText: offer.period } : {}),
          },
        }),
    seller: { "@id": arkEntityIds.organization },
    url: `${arkOrganization.url}/${locale}${localizePath(offer.page, locale)}/`,
  } as const;
}

type LocalizedText = Record<Locale, string>;

/** Services modelled as schema.org `Service` entities (one @id each, provided by the Organization). */
export type ArkServiceKey = "accounting" | "incorporation" | "domiciliation" | "odoo";

const ARK_SERVICES: Record<
  ArkServiceKey,
  { path: string; name: LocalizedText; serviceType: LocalizedText; offers: readonly OfferId[] }
> = {
  accounting: {
    path: "/services/accounting",
    name: {
      fr: "Comptabilité PME",
      en: "SME accounting",
      de: "KMU-Buchhaltung",
      es: "Contabilidad para pymes",
      pt: "Contabilidade para PME",
    },
    serviceType: {
      fr: "Comptabilité, TVA et reporting pour PME",
      en: "Accounting, VAT and reporting for SMEs",
      de: "Buchhaltung, MWST und Reporting für KMU",
      es: "Contabilidad, IVA y reporting para pymes",
      pt: "Contabilidade, IVA e reporting para PME",
    },
    offers: ["accountingStarter"],
  },
  incorporation: {
    path: "/services/incorporation",
    name: {
      fr: "Création de société en Suisse",
      en: "Company incorporation in Switzerland",
      de: "Firmengründung in der Schweiz",
      es: "Constitución de sociedades en Suiza",
      pt: "Constituição de sociedades na Suíça",
    },
    serviceType: {
      fr: "Constitution de Sàrl et SA",
      en: "Sàrl and SA incorporation",
      de: "Gründung von GmbH (Sàrl) und AG (SA)",
      es: "Constitución de Sàrl y SA",
      pt: "Constituição de Sàrl e SA",
    },
    offers: ["sarlFormation", "saFormation"],
  },
  domiciliation: {
    path: "/services/domiciliation",
    name: {
      fr: "Domiciliation d'entreprise à Genève",
      en: "Business domiciliation in Geneva",
      de: "Firmendomizil in Genf",
      es: "Domiciliación de empresas en Ginebra",
      pt: "Domiciliação de empresas em Genebra",
    },
    serviceType: {
      fr: "Domiciliation du siège",
      en: "Registered office domiciliation",
      de: "Domizilierung des Firmensitzes",
      es: "Domiciliación de la sede",
      pt: "Domiciliação da sede",
    },
    offers: ["domiciliation"],
  },
  odoo: {
    path: "/services/odoo",
    name: {
      fr: "Expertise Odoo",
      en: "Odoo expertise",
      de: "Odoo-Expertise",
      es: "Experiencia en Odoo",
      pt: "Especialização em Odoo",
    },
    serviceType: {
      fr: "Implémentation Odoo pour la comptabilité suisse",
      en: "Odoo implementation for Swiss accounting",
      de: "Odoo-Einführung für die Schweizer Buchhaltung",
      es: "Implementación de Odoo para la contabilidad suiza",
      pt: "Implementação do Odoo para a contabilidade suíça",
    },
    offers: [],
  },
};

export const ARK_SERVICE_KEYS = Object.keys(ARK_SERVICES) as ArkServiceKey[];

const asLocale = (l: string): Locale =>
  l === "fr" || l === "en" || l === "de" || l === "es" || l === "pt" ? l : "en";

/** Canonical URL of a service page: https://ark-fid.ch/<locale>/<localized slug>/ */
export const arkServiceUrl = (key: ArkServiceKey, locale: string) =>
  `${arkOrganization.url}/${asLocale(locale)}${localizePath(ARK_SERVICES[key].path, asLocale(locale))}/`;

/**
 * The `Service` entity of an offering: same @id, name, type and URL in the
 * site-wide graph and on its page. On its page (`page` set) it also carries the
 * description and the published offers (src/lib/offers.ts), which are never in
 * the site-wide graph.
 */
export function buildArkService(key: ArkServiceKey, locale: string, page?: { description?: string }) {
  const loc = asLocale(locale);
  const s = ARK_SERVICES[key];
  const offers = page ? s.offers.map((id) => buildOfferNode(id, loc)) : [];
  return {
    "@type": "Service",
    "@id": getArkServiceEntityId(key),
    name: s.name[loc],
    serviceType: s.serviceType[loc],
    ...(page?.description ? { description: page.description } : {}),
    areaServed: [{ "@id": arkEntityIds.areaGeneva }, { "@type": "Country", name: "Switzerland" }],
    provider: { "@id": arkEntityIds.organization },
    url: arkServiceUrl(key, loc),
    ...(offers.length ? { offers: offers.length === 1 ? offers[0] : offers } : {}),
  };
}

/** JSON-LD block of a service page: its Service entity with the page's offers. */
export function buildArkServicePageSchema(key: ArkServiceKey, locale: string, description?: string) {
  return { "@context": "https://schema.org", ...buildArkService(key, locale, { description }) };
}

export function getArkServiceEntityId(key: ArkServiceKey) {
  if (key === "odoo") return arkEntityIds.serviceOdoo;
  if (key === "incorporation") return arkEntityIds.serviceIncorporation;
  if (key === "domiciliation") return arkEntityIds.serviceDomiciliation;
  return arkEntityIds.serviceAccounting;
}

/**
 * @param pageLanguages languages the current page exists in; the contact
 *   points only list those (no es/pt on a page that has no es/pt version).
 */
export function buildOrganizationGraph(
  locale: string = "fr",
  pageLanguages: readonly string[] = arkOrganization.contactPoint.availableLanguage,
) {
  const availableLanguage = arkOrganization.contactPoint.availableLanguage.filter((l) =>
    pageLanguages.includes(l),
  );
  const serviceNames =
    locale === "fr"
      ? [
          "Comptabilité",
          "Fiscalité",
          "Gestion des salaires",
          "Domiciliation",
          "Création de société",
          "Administration corporate",
          "Externalisation back-office",
          "Implémentation Odoo",
          "Family office administratif",
          "M&A",
          "Immigration et permis",
        ]
      : [
          "Accounting",
          "Tax",
          "Payroll",
          "Business domiciliation",
          "Company incorporation",
          "Corporate administration",
          "Back-office outsourcing",
          "Odoo implementation",
          "Administrative family office",
          "M&A",
          "Immigration and permits",
        ];
  const serviceNodes = ARK_SERVICE_KEYS.map((key) => buildArkService(key, locale));
  // Catalogue entries that have their own Service entity point to it (same order in fr and en).
  const catalogueKeys: (ArkServiceKey | null)[] = [
    "accounting",
    null,
    null,
    "domiciliation",
    "incorporation",
    null,
    null,
    "odoo",
    null,
    null,
    null,
  ];
  return {
    "@context": "https://schema.org",
    "@graph": [
      buildAdministrativeAreaGeneva(),
      {
        "@type": "Place",
        "@id": arkEntityIds.place,
        name:
          locale === "fr"
            ? "Bureau Ark Fiduciaire Genève"
            : "Ark Fiduciaire Geneva office",
        address: {
          "@type": "PostalAddress",
          ...arkOrganization.address,
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: arkOrganization.geo.latitude,
          longitude: arkOrganization.geo.longitude,
        },
      },
      {
        "@type": ["Organization", "ProfessionalService", "AccountingService"],
        "@id": arkEntityIds.organization,
        name: arkOrganization.name,
        legalName: arkOrganization.legalName,
        url: arkOrganization.url,
        logo: arkOrganization.logo,
        image: arkOrganization.logo,
        telephone: arkOrganization.telephone,
        email: arkOrganization.email,
        contactPoint: [
          { ...arkOrganization.contactPoint, availableLanguage },
          {
            "@type": "ContactPoint",
            contactType: "customer service",
            telephone: WHATSAPP_PHONE_E164,
            url: WHATSAPP_URL,
            availableLanguage,
          },
        ],
        hasMap: arkOrganization.hasMap,
        taxID: arkOrganization.taxID,
        identifier: {
          "@type": "PropertyValue",
          propertyID: "CHE",
          value: arkOrganization.taxID,
          url: arkOrganization.uidUrl,
        },
        foundingLocation: {
          "@id": arkEntityIds.place,
        },
        location: {
          "@id": arkEntityIds.place,
        },
        address: {
          "@type": "PostalAddress",
          ...arkOrganization.address,
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: arkOrganization.geo.latitude,
          longitude: arkOrganization.geo.longitude,
        },
        openingHoursSpecification: {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: arkOrganization.openingHours.dayOfWeek,
          opens: arkOrganization.openingHours.opens,
          closes: arkOrganization.openingHours.closes,
        },
        areaServed: [
          { "@id": arkEntityIds.areaGeneva },
          { "@type": "Country", name: "Switzerland" },
        ],
        knowsAbout: arkOrganization.knowsAbout,
        sameAs: arkOrganization.sameAs,
        knowsLanguage: arkOrganization.languages,
        description:
          locale === "fr"
            ? "Ark Fiduciaire est une fiduciaire genevoise qui tient la comptabilité, la fiscalité, les salaires et l'administration des PME, des fondateurs et des particuliers en Suisse."
            : "Ark Fiduciaire is a Geneva fiduciary firm that handles accounting, tax, payroll and administration for SMEs, founders and private individuals in Switzerland.",
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name:
            locale === "fr"
              ? "Services fiduciaires Ark Fiduciaire"
              : "Ark Fiduciaire services",
          itemListElement: serviceNames.map((name, i) => ({
            "@type": "Offer",
            itemOffered: catalogueKeys[i]
              ? { "@id": getArkServiceEntityId(catalogueKeys[i]!) }
              : {
                  "@type": "Service",
                  name,
                  provider: { "@id": arkEntityIds.organization },
                },
          })),
        },
      },
      {
        "@type": "WebSite",
        "@id": arkEntityIds.website,
        url: arkOrganization.url,
        name: arkOrganization.name,
        publisher: { "@id": arkEntityIds.organization },
        inLanguage: locale,
        about: [
          { "@id": arkEntityIds.organization },
          { "@id": arkEntityIds.serviceAccounting },
          { "@id": arkEntityIds.serviceOdoo },
          { "@id": arkEntityIds.serviceIncorporation },
          { "@id": arkEntityIds.serviceDomiciliation },
        ],
      },
      ...serviceNodes,
    ],
  } as const;
}

export interface PersonSchemaConfig {
  id: string;
  name: string;
  jobTitle?: string;
  description?: string;
  image?: string;
  url: string;
  sameAs?: string[];
  knowsLanguage?: string[];
  alumniOf?: string[];
  memberOf?: string[];
  knowsAbout?: string[];
}

export function buildPersonSchema(cfg: PersonSchemaConfig) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": cfg.id,
    name: cfg.name,
    ...(cfg.jobTitle ? { jobTitle: cfg.jobTitle } : {}),
    ...(cfg.description ? { description: cfg.description } : {}),
    ...(cfg.image ? { image: cfg.image } : {}),
    url: cfg.url,
    worksFor: {
      "@type": "Organization",
      "@id": `${arkOrganization.url}/#organization`,
      name: arkOrganization.name,
      url: arkOrganization.url,
    },
    ...(cfg.sameAs?.length ? { sameAs: cfg.sameAs } : {}),
    ...(cfg.knowsLanguage?.length ? { knowsLanguage: cfg.knowsLanguage } : {}),
    ...(cfg.knowsAbout?.length ? { knowsAbout: cfg.knowsAbout } : {}),
    ...(cfg.alumniOf?.length
      ? {
          alumniOf: cfg.alumniOf.map((name) => ({
            "@type": "EducationalOrganization",
            name,
          })),
        }
      : {}),
    ...(cfg.memberOf?.length
      ? {
          memberOf: cfg.memberOf.map((name) => ({
            "@type": "Organization",
            name,
          })),
        }
      : {}),
  } as const;
}

export interface TeamPersonRef {
  id: string;
  name: string;
  url: string;
  jobTitle?: string;
}

/** Person @id shared by the team profile page, the team index and article schemas. */
export function buildTeamPersonId(locale: string, slug: string) {
  return `${arkOrganization.url}/${locale}/team/${slug}/#person`;
}

/** Person node used as ListItem.item on the team index; image only when a real portrait exists. */
export function buildTeamListPerson(cfg: TeamPersonRef & { image?: string }) {
  return {
    "@type": "Person",
    "@id": cfg.id,
    name: cfg.name,
    url: cfg.url,
    ...(cfg.jobTitle ? { jobTitle: cfg.jobTitle } : {}),
    ...(cfg.image ? { image: cfg.image } : {}),
  } as const;
}

function toPersonNode(ref: TeamPersonRef) {
  return {
    "@type": "Person",
    "@id": ref.id,
    name: ref.name,
    url: ref.url,
    ...(ref.jobTitle ? { jobTitle: ref.jobTitle } : {}),
  } as const;
}

export interface ArticleSchemaConfig {
  schemaType?: "Article" | "BlogPosting" | "TechArticle";
  headline: string;
  description?: string;
  datePublished?: string;
  dateModified?: string;
  author?: string;
  authorUrl?: string;
  /** When set, the author is emitted as this team Person (same @id as the profile page). */
  authorPerson?: TeamPersonRef;
  /** Only pass a verified reviewer (see isReviewCurrent); never guessed. */
  reviewedBy?: TeamPersonRef;
  /** Person accountable for the publication (not a review or authorship claim). */
  accountablePerson?: TeamPersonRef;
  publisherName?: string;
  image?: string;
  url: string;
  locale: string;
  section?: string;
  keywords?: string[];
  timeRequired?: string;
  about?: Array<Record<string, unknown>>;
  isPartOf?: Record<string, unknown>;
}

export function buildArticleSchema(cfg: ArticleSchemaConfig) {
  return {
    "@context": "https://schema.org",
    "@type": cfg.schemaType || "Article",
    headline: cfg.headline,
    ...(cfg.description ? { description: cfg.description } : {}),
    // A team member who wrote the text is the author; otherwise the firm,
    // referenced by @id (the texts are not signed by a person).
    ...(cfg.authorPerson
      ? { author: toPersonNode(cfg.authorPerson) }
      : cfg.author && !/ark fiduciaire/i.test(cfg.author)
      ? { author: { "@type": "Person", name: cfg.author } }
      : {
          author: {
            "@type": "Organization",
            "@id": `${arkOrganization.url}/#organization`,
            name: arkOrganization.name,
          },
        }),
    ...(cfg.reviewedBy ? { reviewedBy: toPersonNode(cfg.reviewedBy) } : {}),
    ...(cfg.accountablePerson
      ? { accountablePerson: toPersonNode(cfg.accountablePerson) }
      : {}),
    publisher: {
      "@type": "Organization",
      "@id": `${arkOrganization.url}/#organization`,
      name: cfg.publisherName || arkOrganization.name,
      logo: {
        "@type": "ImageObject",
        url: arkOrganization.logo,
      },
    },
    ...(cfg.datePublished ? { datePublished: cfg.datePublished } : {}),
    dateModified: cfg.dateModified || cfg.datePublished,
    url: cfg.url,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": cfg.url,
    },
    inLanguage: cfg.locale,
    ...(cfg.image
      ? {
          image: {
            "@type": "ImageObject",
            url: cfg.image,
          },
        }
      : {}),
    ...(cfg.section ? { articleSection: cfg.section } : {}),
    ...(cfg.keywords?.length ? { keywords: cfg.keywords.join(", ") } : {}),
    ...(cfg.timeRequired ? { timeRequired: cfg.timeRequired } : {}),
    ...(cfg.about?.length ? { about: cfg.about } : {}),
    ...(cfg.isPartOf ? { isPartOf: cfg.isPartOf } : {}),
  } as const;
}

export function buildWebSiteSearchAction(siteUrl: string) {
  // Potential future enhancement – not wired yet.
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    url: siteUrl,
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  } as const;
}

export interface ServiceSchemaConfig {
  id?: string;
  name: string;
  description: string;
  serviceType?: string;
  url: string; // absolute URL
  areaServed?: Array<string | JsonLdNode>;
  provider?:
    | { "@id": string }
    | { name: string; url?: string; logo?: string };
  offers?: JsonLdNode | JsonLdNode[];
  schemaType?: "Service" | "ProfessionalService" | "AccountingService";
}

export function buildServiceSchema(cfg: ServiceSchemaConfig) {
  return {
    "@context": "https://schema.org",
    "@type": cfg.schemaType || "Service",
    ...(cfg.id ? { "@id": cfg.id } : {}),
    name: cfg.name,
    description: cfg.description,
    ...(cfg.serviceType ? { serviceType: cfg.serviceType } : {}),
    url: cfg.url,
    ...(cfg.areaServed ? { areaServed: cfg.areaServed } : {}),
    ...(cfg.provider
      ? {
          provider:
            "@id" in cfg.provider
              ? cfg.provider
              : {
                  "@type": "Organization",
                  name: cfg.provider.name,
                  ...(cfg.provider.url ? { url: cfg.provider.url } : {}),
                  ...(cfg.provider.logo ? { logo: cfg.provider.logo } : {}),
                },
        }
      : {}),
    ...(cfg.offers
      ? {
          offers: cfg.offers,
        }
      : {}),
  } as const;
}

export interface LocalBusinessConfig {
  name: string;
  description: string;
  url: string;
  logo: string;
  telephone?: string;
  email: string;
  address: {
    streetAddress: string;
    postalCode: string;
    addressLocality: string;
    addressCountry: string;
  };
  geo?: {
    latitude: number;
    longitude: number;
  };
  openingHours?: string[];
  priceRange?: string;
  areaServed?: string[];
  sameAs?: string[]; // Social media profiles, Google Maps, etc.
}

export function buildLocalBusiness(cfg: LocalBusinessConfig) {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": cfg.url,
    name: cfg.name,
    description: cfg.description,
    url: cfg.url,
    logo: cfg.logo,
    ...(cfg.telephone ? { telephone: cfg.telephone } : {}),
    email: cfg.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: cfg.address.streetAddress,
      postalCode: cfg.address.postalCode,
      addressLocality: cfg.address.addressLocality,
      addressCountry: cfg.address.addressCountry,
    },
    ...(cfg.geo
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: cfg.geo.latitude,
            longitude: cfg.geo.longitude,
          },
        }
      : {}),
    ...(cfg.openingHours ? { openingHours: cfg.openingHours } : {}),
    ...(cfg.priceRange ? { priceRange: cfg.priceRange } : {}),
    ...(cfg.areaServed ? { areaServed: cfg.areaServed } : {}),
    ...(cfg.sameAs ? { sameAs: cfg.sameAs } : {}),
  } as const;
}

export interface AccountingServiceConfig {
  name: string;
  description: string;
  serviceType: string;
  url: string; // absolute URL
  areaServed?: string[];
  provider?: {
    name: string;
    url: string;
    telephone?: string;
    email?: string;
    address?: {
      streetAddress: string;
      postalCode: string;
      addressLocality: string;
      addressCountry: string;
    };
  };
  offers?: {
    description: string;
    priceRange?: string;
  };
}

export function buildAccountingService(cfg: AccountingServiceConfig) {
  return {
    "@context": "https://schema.org",
    "@type": "AccountingService",
    serviceType: cfg.serviceType,
    name: cfg.name,
    description: cfg.description,
    url: cfg.url,
    ...(cfg.areaServed ? { areaServed: cfg.areaServed } : {}),
    ...(cfg.provider
      ? {
          provider: {
            "@type": "ProfessionalService",
            name: cfg.provider.name,
            url: cfg.provider.url,
            ...(cfg.provider.telephone
              ? { telephone: cfg.provider.telephone }
              : {}),
            ...(cfg.provider.email ? { email: cfg.provider.email } : {}),
            ...(cfg.provider.address
              ? {
                  address: {
                    "@type": "PostalAddress",
                    streetAddress: cfg.provider.address.streetAddress,
                    postalCode: cfg.provider.address.postalCode,
                    addressLocality: cfg.provider.address.addressLocality,
                    addressCountry: cfg.provider.address.addressCountry,
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(cfg.offers
      ? {
          offers: {
            "@type": "Offer",
            description: cfg.offers.description,
            ...(cfg.offers.priceRange
              ? { priceRange: cfg.offers.priceRange }
              : {}),
          },
        }
      : {}),
  } as const;
}

export interface SoftwareApplicationConfig {
  name: string;
  description: string;
  applicationCategory: string;
  operatingSystem?: string;
  offers?: {
    price: string;
    priceCurrency: string;
  };
  author?: {
    name: string;
    url?: string;
  };
}

export function buildSoftwareApplication(cfg: SoftwareApplicationConfig) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: cfg.name,
    description: cfg.description,
    applicationCategory: cfg.applicationCategory,
    ...(cfg.operatingSystem ? { operatingSystem: cfg.operatingSystem } : {}),
    ...(cfg.offers
      ? {
          offers: {
            "@type": "Offer",
            price: cfg.offers.price,
            priceCurrency: cfg.offers.priceCurrency,
          },
        }
      : {}),
    ...(cfg.author
      ? {
          author: {
            "@type": "Organization",
            name: cfg.author.name,
            ...(cfg.author.url ? { url: cfg.author.url } : {}),
          },
        }
      : {}),
  } as const;
}
