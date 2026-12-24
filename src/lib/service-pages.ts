/**
 * Per-service configuration of the shared service page template
 * (src/components/service/service-page-template.tsx). Every service page
 * renders the same blocks in the same order; this file only says where each
 * page reads its texts (translation namespace, optional keys) and which offer
 * of the registry (src/lib/offers.ts) it shows. No visible text lives here
 * except the hero fallbacks, used only if a translation is missing.
 */
import type { ContactServiceId } from "./contact-service";
import type { OfferId } from "./offers";

export type ServicePageConfig = {
  /** Contact form subject (?service=<id>, src/lib/contact-service.ts). */
  id: ContactServiceId;
  /** Translation namespace (src/translations/<locale>/<namespace>.json). */
  namespace: string;
  /** Base path, localized by src/lib/paths.ts. */
  basePath: `/services/${string}`;
  hero: {
    imageSrc: string;
    imageAlt: string;
    titleFallback: string;
    descriptionFallback: string;
    ctaFallback: string;
    /** Official Odoo partner link under the hero CTAs. */
    odooBadge?: boolean;
  };
  /** Offer of the registry whose price line is shown (hero decision facts). */
  offer?: OfferId;
  /**
   * Detail blocks of the scope section, read under "Presentation.<key>"
   * ({ Title, Desc, List?, Followup? }).
   */
  detailKeys?: readonly string[];
  /** Link to a sibling service after the deliverables ({ Text, LinkLabel }). */
  crossLink?: { key: string; basePath: `/services/${string}` };
};

export const SERVICE_PAGES = {
  accounting: {
    id: "accounting",
    namespace: "accounting",
    basePath: "/services/accounting",
    hero: {
      imageSrc: "/assets/hero/services/accounting-hero.optimized.webp",
      imageAlt: "Zurich old town and Lake Zurich at sunrise, Switzerland",
      titleFallback: "Expert Accounting Services for Your Success",
      descriptionFallback:
        "From bookkeeping to financial strategy, we provide comprehensive accounting services to help your business thrive in Switzerland.",
      ctaFallback: "Contact us",
      odooBadge: true,
    },
    offer: "accountingStarter",
    detailKeys: ["General", "Analytic", "Periodic", "Dashboards"],
  },
  corporate: {
    id: "corporate",
    namespace: "corporate",
    basePath: "/services/corporate",
    hero: {
      imageSrc: "/assets/hero/services/corporate-hero.optimized.webp",
      imageAlt: "Matterhorn peak at sunrise with alpine skyline, Switzerland",
      titleFallback: "Strategic Corporate Services for Your Success",
      descriptionFallback:
        "From company formation to business restructuring, we provide comprehensive corporate services to help your business thrive in Switzerland.",
      ctaFallback: "Contact us",
    },
  },
  domiciliation: {
    id: "domiciliation",
    namespace: "domiciliation",
    basePath: "/services/domiciliation",
    hero: {
      imageSrc: "/assets/hero/services/domiciliation-hero.optimized.webp",
      imageAlt: "Mountain ridge emerging above clouds in the Swiss Alps",
      titleFallback: "Professional Domiciliation Services",
      descriptionFallback:
        "Domiciliation services provide businesses with a registered address. These services are ideal for companies looking to establish a presence in Switzerland.",
      ctaFallback: "Contact us",
    },
  },
  "family-office": {
    id: "family-office",
    namespace: "family-office",
    basePath: "/services/family-office",
    hero: {
      imageSrc: "/assets/hero/services/family-office-hero.optimized.webp",
      imageAlt: "Swiss Alps landscape with family estate, Switzerland",
      titleFallback: "Family Office Services",
      descriptionFallback:
        "Comprehensive family office services for high-net-worth individuals and families, including wealth management, estate planning, tax optimization, and succession planning.",
      ctaFallback: "Secure your legacy",
    },
  },
  immigration: {
    id: "immigration",
    namespace: "immigration",
    basePath: "/services/immigration",
    hero: {
      imageSrc: "/assets/hero/services/immigration-hero.optimized.webp",
      imageAlt: "Aile d'avion avec croix suisse au-dessus des nuages",
      titleFallback: "Immigration et permis de travail en Suisse",
      descriptionFallback:
        "Accompagnement clair pour les permis L, B, C et les dossiers ANobAG en Suisse romande.",
      ctaFallback: "Parler à un spécialiste",
    },
  },
  incorporation: {
    id: "incorporation",
    namespace: "incorporation",
    basePath: "/services/incorporation",
    hero: {
      imageSrc: "/assets/hero/services/home-hero.avif",
      imageAlt: "Modern office building viewed from below",
      titleFallback: "Company Incorporation Services",
      descriptionFallback:
        "Expert guidance for seamless company formation and registration in Switzerland.",
      ctaFallback: "Contact us",
    },
    offer: "sarlFormation",
  },
  "mergers-acquisitions": {
    id: "mergers-acquisitions",
    namespace: "mna",
    basePath: "/services/mergers-acquisitions",
    hero: {
      imageSrc: "/assets/hero/services/mna-hero.optimized.webp",
      imageAlt: "Morning light over Lake Blausee in the Swiss Alps",
      titleFallback: "Mergers & acquisitions advisory",
      descriptionFallback:
        "Advisory support for Swiss founders, investors, and SMEs across the full deal lifecycle.",
      ctaFallback: "Talk to our M&A team",
    },
  },
  odoo: {
    id: "odoo",
    namespace: "odoo",
    basePath: "/services/odoo",
    hero: {
      imageSrc: "/assets/hero/services/odoo-hero.optimized.webp",
      imageAlt: "Red train crossing a high alpine viaduct in winter, Switzerland",
      titleFallback: "Professional Odoo implementation & Configuration",
      descriptionFallback:
        "We are official Odoo partners providing full implementation and configuration services to streamline your business operations.",
      ctaFallback: "Contact us",
    },
  },
  outsourcing: {
    id: "outsourcing",
    namespace: "outsourcing",
    basePath: "/services/outsourcing",
    hero: {
      imageSrc: "/assets/hero/services/outsourcing-hero.optimized.webp",
      imageAlt: "Aerial view of lush forest meeting turquoise Swiss lake",
      titleFallback: "Streamline Your Business Operations",
      descriptionFallback:
        "Focus on your core business while we handle your back office operations with Swiss precision and reliability.",
      ctaFallback: "Contact us",
    },
    crossLink: { key: "Presentation.PayrollCrossLink", basePath: "/services/payroll" },
  },
  payroll: {
    id: "payroll",
    namespace: "payroll",
    basePath: "/services/payroll",
    hero: {
      imageSrc: "/assets/hero/services/payroll-hero.optimized.webp",
      imageAlt: "Historic blue tram on snowy tracks under clear winter sky, Switzerland",
      titleFallback: "Professional Payroll & HR Services",
      descriptionFallback:
        "We manage payroll processing, including salary calculations, payslip generation, and compliance with Swiss labor laws.",
      ctaFallback: "Contact us",
    },
  },
  taxes: {
    id: "taxes",
    namespace: "taxes",
    basePath: "/services/taxes",
    hero: {
      imageSrc: "/assets/hero/services/taxes-hero.optimized.webp",
      imageAlt: "Aerial view of winding mountain pass road in Switzerland",
      titleFallback: "Expert Tax services for Companies and Individuals",
      descriptionFallback:
        "We handle all aspects of tax compliance and optimization, including VAT registration, corporate taxes, and personal tax planning.",
      ctaFallback: "Contact us",
    },
  },
} as const satisfies Record<ContactServiceId, ServicePageConfig>;

// ---- long-form prose ----

export type LongFormSection = { title: string; paragraphs: string[] };

/** Splits a paragraph into sentences (end punctuation followed by a capital, digit or quote). */
export function splitSentences(paragraph: string): string[] {
  return paragraph
    .trim()
    .split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}«"“(])/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Shorter pieces (an abbreviation cut like "z.") are never treated as a repeated sentence. */
const MIN_SENTENCE = 25;

/**
 * Removes the sentences already said earlier on the page (exact repeats only,
 * so no information is lost): several long-form translations repeat whole
 * paragraphs and sentences. `seen` holds text shown before the long form
 * (e.g. the audience line of the hero). Paragraphs left empty are dropped,
 * then sections left without paragraphs.
 */
export function dedupeLongForm(sections: LongFormSection[], seen: string[] = []): LongFormSection[] {
  const said = new Set<string>();
  for (const text of seen) for (const s of splitSentences(text)) said.add(norm(s));
  const out: LongFormSection[] = [];
  for (const section of sections) {
    const paragraphs: string[] = [];
    for (const paragraph of section.paragraphs) {
      const kept = splitSentences(paragraph).filter((s) => {
        const key = norm(s);
        if (key.length < MIN_SENTENCE) return true;
        if (said.has(key)) return false;
        said.add(key);
        return true;
      });
      if (kept.length) paragraphs.push(kept.join(" "));
    }
    if (paragraphs.length) out.push({ title: section.title, paragraphs });
  }
  return out;
}

/** Long-form section that says who the service is for (title match, all locales). */
export const AUDIENCE_TITLE = /^(pour qui|qui nous accompagnons|who (it is for|we support)|für wen|para quién|para quem)\b/i;

/**
 * Keyword blocks ("search intent" sections written by scripts/ai-update-service-seo.js)
 * are never shown: they describe what people search for, not the service.
 */
export const SEARCH_INTENT_TITLE = /^(intentions? de recherche|search intent|suchintention|intenci[oó]n de b[uú]squeda|inten[cç][aã]o de pesquisa)/i;

/** Long-form sections from the raw "Presentation.LongFormSections" value (keyword blocks dropped). */
export function readLongFormSections(raw: unknown): LongFormSection[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s) => {
    const title = typeof s?.Title === "string" ? s.Title.trim() : "";
    if (SEARCH_INTENT_TITLE.test(title)) return [];
    const paragraphs = Array.isArray(s?.Body)
      ? (s.Body as unknown[]).filter((p): p is string => typeof p === "string" && p.trim() !== "")
      : [];
    return paragraphs.length ? [{ title, paragraphs }] : [];
  });
}
