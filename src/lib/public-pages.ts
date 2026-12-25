/**
 * Public pages of ark-fid.ch in French and English, read from the same
 * translation files the pages render. Shared by the Markdown extracts and
 * per-page Open Graph images. Excludes noindex articles and private forms.
 */
import fs from "fs";
import path from "path";
import { delocalizePath, localizePath } from "./paths";
import type { Locale } from "./i18n-locales";
import { arkOrganization } from "./structuredData";
import { frenchSpacing } from "./typography";
import { fillOfferTokens, getOfferScope, offerStatement, offersOfNamespace } from "./offers";
import { normalizeArticleUiLabels, type ArticleUiLabels } from "./article-labels";
import { estimateReadingTime } from "./readingTime";
import { buildResourceCategories, type ResourceCategoryLabels } from "./resourceCategories";
import { teamMembers, getMemberSlug, findMemberBySlug } from "./team";
import { getArticles, getIndexableLocalesForSlug } from "./articles";
import { homeDirectAnswer, homeRenderedData } from "./home-content";

export const SITE_URL = "https://ark-fid.ch";
export type PublicLocale = "fr" | "en";
export const PUBLIC_LOCALES: readonly PublicLocale[] = ["fr", "en"];

export type PublicPage = {
  /** Base path, e.g. "/services/accounting" (not localized). */
  path: string;
  locale: PublicLocale;
  url: string;
  title: string;
  /** Short section label shown above the title on the share image. */
  rubric: string;
  updated?: string;
  /** One-sentence summary (meta description), for llms.txt. */
  description?: string;
  /** Markdown body (without the title), built on demand. */
  body: () => string;
};

type Json = Record<string, unknown>;

const jsonCache = new Map<string, Json | null>();
function readNs(locale: PublicLocale, ns: string): Json | null {
  const key = `${locale}/${ns}`;
  if (jsonCache.has(key)) return jsonCache.get(key)!;
  let value: Json | null = null;
  try {
    const file = path.join(process.cwd(), "src", "translations", locale, `${ns}.json`);
    value = fillOfferTokens(JSON.parse(fs.readFileSync(file, "utf8")) as Json, locale); // prices: src/lib/offers.ts
  } catch {
    value = null;
  }
  jsonCache.set(key, value);
  return value;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const get = (o: unknown, dotted: string): unknown =>
  dotted.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Json)[k] : undefined), o);

export const pageUrl = (p: string, locale: PublicLocale) => {
  const localized = localizePath(p, locale);
  return `${SITE_URL}/${locale}${localized === "/" ? "" : localized}/`;
};

const SITE_LOCALES: readonly Locale[] = ["fr", "en", "de", "es", "pt"];
const INTERNAL_HOST = /^(?:https?:)?\/\/(?:www\.)?ark-fid\.ch(?=[/?#]|$)/i;

/**
 * Canonical URL of an internal link, as the page declares it (canonical and
 * hreflang): https://ark-fid.ch/<locale>/<localized slug>/, fragment kept, query
 * dropped. Root-relative and unprefixed links ("/services/accounting") take the
 * locale of the text; English route names under a locale ("/fr/services/accounting")
 * become the localized slug; an article link points to a version that is indexed.
 * Files (/assets/…, /llms.txt) and external links are returned unchanged.
 */
export function canonicalUrl(href: string, locale: PublicLocale | Locale): string {
  const internal = INTERNAL_HOST.test(href) ? href.replace(INTERNAL_HOST, "") || "/" : href.startsWith("/") && !href.startsWith("//") ? href : null;
  if (internal === null) return href;
  const hashAt = internal.indexOf("#");
  const hash = hashAt >= 0 ? internal.slice(hashAt) : "";
  const pathOnly = (hashAt >= 0 ? internal.slice(0, hashAt) : internal).split("?")[0] || "/";
  if (/\.[a-z0-9]{1,8}$/i.test(pathOnly) || pathOnly.startsWith("/assets/") || pathOnly.startsWith("/api/")) {
    return `${SITE_URL}${internal}`;
  }
  const m = pathOnly.match(/^\/(fr|en|de|es|pt)(\/.*)?$/);
  let loc: Locale = m ? (m[1] as Locale) : locale;
  const rest = m ? m[2] || "/" : pathOnly;
  const base = rest === "/" ? "/" : delocalizePath(rest, loc);
  const article = base.match(/^\/ressources\/articles\/([^/]+)$/);
  if (article) {
    const indexed = getIndexableLocalesForSlug(article[1]);
    if (indexed.length && !indexed.includes(loc)) loc = (SITE_LOCALES.find((l) => indexed.includes(l)) ?? loc) as Locale;
  }
  const localized = base === "/" ? "" : localizePath(base, loc);
  return `${SITE_URL}/${loc}${localized}/${hash}`;
}

/** Internal links of a Markdown text (link targets and bare URLs) as canonical URLs: the file is read off-site. */
export function canonicalLinks(md: string, locale: PublicLocale): string {
  return md
    .replace(/\]\(([^)\s]+)\)/g, (all, href: string) => `](${canonicalUrl(href, locale)})`)
    // Bare URLs too (link targets already canonical are left as they are: canonicalUrl is idempotent).
    .replace(/(^|[^\w/.-])(https?:\/\/(?:www\.)?ark-fid\.ch(?![\w.-]*\w)(?:[/?#][^\s)\]>"'`*]*)?)/gi, (all, pre: string, url: string) => {
      const trail = url.match(/[.,;:!?]+$/)?.[0] ?? "";
      return `${pre}${canonicalUrl(url.slice(0, url.length - trail.length), locale)}${trail}`;
    });
}

const clean = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();

/* UI strings that are not page content (buttons, badges, form fields, alt texts, links). */
const SKIP_EXACT = new Set(["meta", "alt", "form", "error", "errors", "success", "sending", "lastupdated", "eyebrow", "scrollhint", "readmore", "showmore", "showless", "website", "logo", "visitwebsite", "icon", "href", "url"]);
/* Sections present in the JSON files but not rendered on the pages (never published here). */
const NOT_RENDERED = new Set(["commonquestions", "usecases", "whothisisfor", "processtimeline", "memberfaq"]);
const SKIP_PART = ["cta", "button", "badge", "imagealt", "logoalt", "placeholder", "label", "calltoaction"];
const skipKey = (k: string) => {
  const l = k.toLowerCase();
  return SKIP_EXACT.has(l) || NOT_RENDERED.has(l) || SKIP_PART.some((p) => l.includes(p)) || l.startsWith("map");
};
const isTitleKey = (k: string) => /^(title|name|question\d*)$/i.test(k);
const isSubHeadingKey = (k: string) => /.title$/i.test(k) && !/^subtitle$/i.test(k);
const heading = (depth: number, text: string) => `${"#".repeat(Math.min(Math.max(depth, 2), 4))} ${text}`;

/** Translation JSON to Markdown: titles become headings, string arrays bullets, the rest paragraphs. */
function jsonToMarkdown(node: unknown, depth: number, out: string[]) {
  if (typeof node === "string") {
    const t = clean(node);
    if (t) out.push(t, "");
    return;
  }
  if (Array.isArray(node)) {
    if (node.every((x) => typeof x === "string")) {
      const items = node.map((x) => clean(x as string)).filter(Boolean);
      if (!items.length) return;
      // Long items are paragraphs on the page, short ones a list.
      const long = items.reduce((n, x) => n + x.length, 0) / items.length > 160;
      if (long) out.push(...items.flatMap((x) => [x, ""]));
      else out.push(...items.map((x) => `- ${x}`), "");
      return;
    }
    for (const x of node) jsonToMarkdown(x, depth, out);
    return;
  }
  if (!node || typeof node !== "object") return;
  const entries = Object.entries(node as Json).filter(([k]) => !skipKey(k));
  const titleEntry = entries.find(([k, v]) => isTitleKey(k) && typeof v === "string");
  if (titleEntry) out.push(heading(depth, clean(titleEntry[1] as string)), "");
  for (const [k, v] of entries) {
    if (titleEntry && k === titleEntry[0]) continue;
    if (typeof v === "string" && /^question\d*$/i.test(k)) {
      out.push(heading(depth + 1, clean(v)), "");
      continue;
    }
    if (typeof v === "string" && isSubHeadingKey(k)) {
      out.push(heading(depth + 1, clean(v)), "");
      continue;
    }
    jsonToMarkdown(v, depth + 1, out);
  }
}

/** Label put before each exported scenario: the page marks them as fictional (services:TypicalSituations.Disclaimer). */
const FICTIONAL_EXAMPLE: Record<PublicLocale, string> = { fr: "Exemple fictif", en: "Fictional example" };

/**
 * TypicalSituations as the page shows them (src/components/ui/service-typical-situations.tsx):
 * shared title and disclaimer, then each case, here labelled as a fictional example so the
 * label stays with the scenario when a passage is quoted on its own.
 */
function typicalSituationsForExport(locale: PublicLocale, block: Json): Json {
  const cases = Array.isArray(block.Cases) ? (block.Cases as Json[]).filter((c) => str(c?.Situation) && str(c?.WhatWeDo)) : [];
  if (!cases.length) return block;
  const shared = (get(readNs(locale, "services"), "TypicalSituations") ?? {}) as Json;
  const colon = locale === "fr" ? "\u202f: " : ": ";
  const label = (k: string) => (str(shared[k]) ? `${str(shared[k])}${colon}` : "");
  const { Cases: _cases, ...rest } = block;
  void _cases;
  return {
    Title: str(shared.Title),
    Disclaimer: str(shared.Disclaimer),
    Cases: cases.map(
      (c, i) =>
        `**${FICTIONAL_EXAMPLE[locale]} ${i + 1}.** ${label("SituationLabel")}${str(c.Situation)} ${label("WhatWeDoLabel")}${str(c.WhatWeDo)}`,
    ),
    ...rest,
  };
}

function nsMarkdown(locale: PublicLocale, ns: string, pick?: string, only?: string[]) {
  // home.json: only what the home page renders (src/lib/home-content.ts).
  let data: unknown = ns === "home" ? homeRenderedData(readNs(locale, ns)) : readNs(locale, ns);
  if (ns === "home" && data) {
    const home = data as Json;
    // The affiliations precede the directory and have their own heading.
    data = {
      Hero: home.Hero,
      Trust: { Title: get(home, "Trust.Eyebrow"), ...(home.Trust as Json) },
      Services: { Title: get(home, "Services.Title"), ...readNs(locale, "servicesItems") },
      About: home.About,
    };
  }
  if (ns === "ai-profile" && data) {
    const profile = data as Json;
    const links = (profile.CanonicalLinks as Json[]).map(({ Label, Href }) =>
      `[${str(Label)}](${canonicalUrl(str(Href), locale)})`
    );
    data = { ...profile, CanonicalLinks: links };
  }
  const situations = get(data, "TypicalSituations");
  if (situations && typeof situations === "object" && !Array.isArray(situations)) {
    data = { ...(data as Json), TypicalSituations: typicalSituationsForExport(locale, situations as Json) };
  }
  if (pick) data = get(data, pick);
  // Reassemble sentences split around anchors in the legal page templates.
  if (ns === "legal" && data) {
    const { SoFitAffiliation, SoFitAffiliationSuffix, ...page } = data as Json;
    if (SoFitAffiliation) {
      page.Affiliation = `${SoFitAffiliation} [SO-FIT](https://so-fit.ch) ${str(SoFitAffiliationSuffix).trim()}`;
    }
    for (const [key, target] of [["AppLink", "/legal/app-privacy"], ["Supplement", "/legal/privacy"]]) {
      if (!page[key]) continue;
      const { Before, Link, After } = page[key] as Json;
      page[key] = `${str(Before).trim()} [${Link}](${pageUrl(target, locale)})${str(After) || "."}`;
    }
    data = page;
  }
  if (only && data && typeof data === "object") {
    data = Object.fromEntries(Object.entries(data as Json).filter(([k]) => only.includes(k)));
  }
  const out: string[] = [];
  jsonToMarkdown(data, 1, out);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/(?<![\w/])\/agent(?=\s)/g, pageUrl("/agent", locale)).trim();
}

/** Meta description of a static page (lead paragraph). */
function metaDescription(locale: PublicLocale, p: string): string {
  if (p === "/agent") return assistantSummary(locale);
  const pages = (readNs(locale, "metadata")?.pages ?? {}) as Record<string, { description?: string }>;
  return clean(str(pages[p]?.description));
}

/** Page title from metadata.json without the trailing brand. */
function metaTitle(locale: PublicLocale, p: string): string {
  const meta = readNs(locale, "metadata");
  const pages = (meta?.pages ?? {}) as Record<string, { title?: string }>;
  const raw = str(pages[p]?.title);
  return raw.replace(/\s+[|–-]\s+Ark Fiduciaire[^|–]*$/i, "").trim() || "Ark Fiduciaire";
}

const nav = (locale: PublicLocale, key: string) => str(readNs(locale, "navbar")?.[key]);

/** Same anonymous guidance and optional follow-up as the assistant banner. */
export function assistantSummary(l: PublicLocale): string {
  const agent = readNs(l, "agent");
  return [str(agent?.Subtitle), str(agent?.Intro)].join(" ");
}

const ORG = arkOrganization;
const postal = `${ORG.address.streetAddress}, ${ORG.address.postalCode} ${ORG.address.addressLocality}`;
export const contactRequirements = {
  fr: "Le formulaire de contact exige votre nom, votre e-mail, un message et votre accord pour être contacté. Choisissez une question, une offre écrite ou un rappel. Le téléphone est obligatoire uniquement pour un rappel.",
  en: "The contact form requires your name, email, message and consent to be contacted. Choose a general enquiry, a written offer or a callback. A phone number is required only for a callback.",
};

function contactLead(l: PublicLocale): string {
  const assistant = pageUrl("/agent", l);
  const response = str(readNs(l, "contact")?.Subtitle);
  return l === "fr"
    ? frenchSpacing(`${contactRequirements[l]} ${response} Assistant en ligne (${assistant}) : ${assistantSummary(l)} Téléphone : ${ORG.telephone}. E-mail : ${ORG.email}. Adresse : ${postal}.`)
    : `${contactRequirements[l]} ${response} Online assistant (${assistant}): ${assistantSummary(l)} Phone: ${ORG.telephone}. Email: ${ORG.email}. Address: ${postal}.`;
}

function agentLead(l: PublicLocale): string {
  const contact = pageUrl("/contact", l);
  const alternative = l === "fr"
    ? `Vous pouvez aussi utiliser le formulaire de contact (${contact}).`
    : `You can also use the contact form (${contact}).`;
  return [str(readNs(l, "agent")?.EstimateTips), alternative].join(" ");
}

type Spec = {
  path: string;
  rubric: (l: PublicLocale) => string;
  /** Text shown under the H1 before the sections (the home page's direct answer). */
  lead?: (l: PublicLocale) => string;
  sections: { ns: string; pick?: string; only?: string[] }[];
  /** Text rendered after the sections (the offer scope block of priced service pages). */
  after?: (l: PublicLocale) => string;
};

/** The price scope block of an offer page (src/components/service/offer-scope.tsx), as Markdown. */
function offerScopeMarkdown(ns: string, l: PublicLocale): string {
  if (ns === "accounting") return ""; // The full statement is already in PriceNote.
  const scope = getOfferScope(ns, l);
  const offers = offersOfNamespace(ns);
  if (!scope || !offers.length) return "";
  const md = [
    `## ${scope.title}`,
    "",
    ...offers.map((o) => `- ${offerStatement(o.id, l)}`),
    "",
    `### ${scope.includedTitle}`,
    "",
    ...scope.included.map((i) => `- ${i}`),
    "",
    `### ${scope.excludedTitle}`,
    "",
    ...scope.excluded.map((i) => `- ${i}`),
    ...(scope.note ? ["", scope.note] : []),
  ].join("\n");
  return l === "fr" ? frenchSpacing(md) : md;
}

const SERVICES: [string, string][] = [
  ["/services/accounting", "accounting"],
  ["/services/taxes", "taxes"],
  ["/services/payroll", "payroll"],
  ["/services/incorporation", "incorporation"],
  ["/services/outsourcing", "outsourcing"],
  ["/services/corporate", "corporate"],
  ["/services/domiciliation", "domiciliation"],
  ["/services/odoo", "odoo"],
  ["/services/family-office", "family-office"],
  ["/services/mergers-acquisitions", "mna"],
  ["/services/immigration", "immigration"],
];

const SPECS: Spec[] = [
  { path: "/", rubric: (l) => str(get(readNs(l, "home"), "Hero.Badge")), lead: (l) => [homeDirectAnswer(l), assistantSummary(l)].join(" "), sections: [{ ns: "home", only: ["Hero", "Services", "Trust", "About"] }, { ns: "faq" }] },
  { path: "/about", rubric: (l) => nav(l, "About"), sections: [{ ns: "about-us" }] },
  { path: "/ai-profile", rubric: (l) => nav(l, "About"), sections: [{ ns: "ai-profile" }] },
  { path: "/services", rubric: (l) => nav(l, "Services"), lead: (l) => [offerStatement("accountingStarter", l), assistantSummary(l)].join(" "), sections: [{ ns: "servicesItems" }] },
  ...SERVICES.map(([p, ns]): Spec => ({ path: p, rubric: (l) => nav(l, "Services"), sections: [{ ns }], after: (l) => offerScopeMarkdown(ns, l) })),
  { path: "/partners", rubric: (l) => nav(l, "Our partners"), sections: [{ ns: "partners" }] },
  { path: "/contact", rubric: (l) => nav(l, "Contact"), lead: (l) => contactLead(l), sections: [{ ns: "contact", only: ["Title"] }] },
  { path: "/agent", rubric: (l) => nav(l, "Contact"), lead: (l) => agentLead(l), sections: [] },
  { path: "/ressources", rubric: (l) => nav(l, "Ressources"), sections: [{ ns: "ressources", only: ["IntroLead", "IntroText"] }],
    after: (l) => `[${str(readNs(l, "ressources")?.ArticlesTitle)}](${pageUrl("/ressources/articles", l)})` },
  { path: "/legal/terms", rubric: () => "", sections: [{ ns: "legal", pick: "Terms" }] },
  { path: "/legal/privacy", rubric: () => "", sections: [{ ns: "legal", pick: "Privacy" }] },
  { path: "/legal/cookies", rubric: () => "", sections: [{ ns: "legal", pick: "Cookies" }] },
  { path: "/legal/app-privacy", rubric: () => "", sections: [{ ns: "legal", pick: "AppPrivacy" }] },
];

function teamPages(locale: PublicLocale): PublicPage[] {
  const team = readNs(locale, "team");
  const bios = readNs(locale, "team-bios");
  const details = readNs(locale, "team-details");
  const role = (r: string) => str(get(team, `Role.${r}`)) || r;
  const label = (k: string) => str(get(team, `Labels.${k}`)) || k;

  const index: PublicPage = {
    path: "/team",
    locale,
    url: pageUrl("/team", locale),
    title: metaTitle(locale, "/team"),
    rubric: nav(locale, "Team"),
    body: () => {
      const out = [str(team?.Subtitle), ""];
      for (const m of teamMembers) {
        const slug = getMemberSlug(m);
        out.push(`## ${m.name}`, "", role(m.role), "", clean(str(get(bios, `Bios.${slug}.short`)) || m.bioShort), "", `${pageUrl(`/team/${slug}`, locale)}`, "");
      }
      return out.join("\n").trim();
    },
  };

  const members = teamMembers.map((m): PublicPage => {
    const slug = getMemberSlug(m);
    const p = `/team/${slug}`;
    return {
      path: p,
      locale,
      url: pageUrl(p, locale),
      title: m.name,
      rubric: nav(locale, "Team"),
      body: () => {
        const bio = str(get(bios, `Bios.${slug}.long`)) || m.bioLong || str(get(bios, `Bios.${slug}.short`)) || m.bioShort;
        const out = [role(m.role), "", ...clean(bio).split(/\n+/).flatMap((x) => [x, ""])];
        for (const k of ["education", "languages", "memberships", "credentials"] as const) {
          const fromJson = get(details, `Details.${slug}.${k}`);
          const items = Array.isArray(fromJson) ? (fromJson as string[]) : (m[k] ?? []);
          if (items.length) out.push(`## ${label(k.charAt(0).toUpperCase() + k.slice(1))}`, "", ...items.map((x) => `- ${clean(x)}`), "");
        }
        return out.join("\n").trim();
      },
    };
  });
  return [index, ...members];
}

/** Some articles retain empty Markdown bullets where references were removed. */
function articleText(content: string) {
  return content
    .replace(/^(?:## |\*\*)?(?:Sources|Official sources|Official references|Références officielles)[^\n]*\n(?:-[ \t]*\n)+(?=\n|$)/gim, "")
    .replace(/^-[ \t]*$/gm, "")
    .trim();
}

function articlePages(locale: PublicLocale): PublicPage[] {
  const resources = readNs(locale, "ressources")!;
  const articles = getArticles(locale).filter((a) => getIndexableLocalesForSlug(a.slug).includes(locale));
  const { items, bySlug } = buildResourceCategories(articles, resources.Categories as ResourceCategoryLabels);
  const responsible = findMemberBySlug("samuel-halff");
  const rubric = nav(locale, "Ressources");
  const indexPath = "/ressources/articles";
  const url = (slug: string) => pageUrl(`${indexPath}/${slug}`, locale);
  const index: PublicPage = {
    path: indexPath,
    locale,
    url: pageUrl(indexPath, locale),
    title: str(resources.ArticlesTitle),
    rubric,
    body: () => items.map(({ id, label }) => {
      const links = articles.filter((a) => bySlug[a.slug] === id).map((a) => `- [${a.title}](${url(a.slug)})`);
      return [`## ${label}`, "", ...links].join("\n");
    }).join("\n\n"),
  };
  const entries = articles.map((a): PublicPage => {
    const category = items.find((item) => item.id === bySlug[a.slug])?.label;
    const description = clean(a.description ?? "");
    return {
      path: `${indexPath}/${a.slug}`,
      locale,
      url: url(a.slug),
      title: a.title,
      rubric,
      updated: a.updated ?? a.date,
      description,
      body: () => {
        const content = normalizeArticleUiLabels(a.content ?? "", resources.ArticleUiLabels as ArticleUiLabels);
        const reading = estimateReadingTime(content);
        const credit = responsible && resources.PublicationResponsible
          ? `${resources.PublicationResponsible}${locale === "fr" ? " : " : ": "}[${responsible.name}](${pageUrl(`/team/${getMemberSlug(responsible)}`, locale)})`
          : "";
        const meta = [category, a.author && `${resources.By} ${a.author}`, credit,
          reading && str(resources.ReadingTimeValue).replace("{minutes}", String(reading.minutes))];
        return [meta.filter(Boolean).join(" · "), description, articleText(content)].filter(Boolean).join("\n\n");
      },
    };
  });
  return [index, ...entries];
}

const pagesCache = new Map<PublicLocale, PublicPage[]>();

/** Every public page of a locale: static pages, services, team, then articles. */
export function publicPages(locale: PublicLocale): PublicPage[] {
  const cached = pagesCache.get(locale);
  if (cached) return cached;
  const statics = SPECS.map(
    (s): PublicPage => ({
      path: s.path,
      locale,
      url: pageUrl(s.path, locale),
      title: metaTitle(locale, s.path),
      description: metaDescription(locale, s.path),
      rubric: s.rubric(locale),
      body: () =>
        [metaDescription(locale, s.path), s.lead?.(locale) ?? "", ...s.sections.map((x) => nsMarkdown(locale, x.ns, x.pick, x.only)), s.after?.(locale) ?? ""]
          .filter(Boolean)
          .join("\n\n"),
    }),
  );
  const team = teamPages(locale);
  // Team pages sit after the static pages, before legal pages.
  const legalStart = statics.findIndex((p) => p.path.startsWith("/legal/"));
  const pages = [...statics.slice(0, legalStart), ...team, ...statics.slice(legalStart), ...articlePages(locale)];
  pagesCache.set(locale, pages);
  return pages;
}

/* ---- Open Graph images ---- */

/** "/" -> "fr", "/services/accounting" -> "fr--services--accounting". */
export const ogKey = (locale: PublicLocale, p: string) => (p === "/" ? locale : `${locale}${p.replace(/\/+$/, "").replace(/\//g, "--")}`);

const shortHash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

let ogIndex: Map<string, PublicPage> | null = null;
export function ogPages(): Map<string, PublicPage> {
  if (ogIndex) return ogIndex;
  // Team member pages already share the member's photo (app/[locale]/team/[slug]).
  ogIndex = new Map(
    PUBLIC_LOCALES.flatMap((l) =>
      publicPages(l)
        .filter((p) => !p.path.startsWith("/team/") && p.path !== "/ressources/articles")
        .map((p) => [ogKey(l, p.path), p] as const),
    ),
  );
  return ogIndex;
}

/**
 * Share image of a page, or null when it has none (DE/ES/PT, pages outside
 * the sitemap): callers then keep the per-language image. The query string
 * changes with the title, so caches drop an outdated image.
 */
export function ogImageFor(locale: string, p: string): string | null {
  if (locale !== "fr" && locale !== "en") return null;
  const normalized = p === "/" ? "/" : p.replace(/\/+$/, "");
  const key = ogKey(locale, normalized);
  const page = ogPages().get(key);
  return page ? `/assets/og-pages/${key}.webp?v=${shortHash(page.title + page.rubric)}` : null;
}
