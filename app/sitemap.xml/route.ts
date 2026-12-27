import { NextResponse } from "next/server";
import { locales, type Locale } from "@/src/lib/i18n-locales";
import { localizePath } from "@/src/lib/paths";
import { hreflangFor } from "@/src/lib/hreflang";
import { teamMembers, getMemberSlug } from "@/src/lib/team";
import { getArticle, getArticles, getIndexableLocalesForSlug } from "@/src/lib/articles";
import lbaMeta from "@/src/lba/meta.json";
import { MODELES_LASTMOD, MODELES_LOCALES, modeleSlugs } from "@/src/lib/modeles";
import barometre from "@/public/assets/data/barometre/barometre-ge-vd.json";

const BASE = "https://ark-fid.ch";
const LBA_BASE = "https://lba.ark-fid.ch";
const canonicalLocale: Locale = "fr";
// lastmod = date of the last meaningful change of each page's content (its
// French translation file, git history), never the build date. Update the
// page's date in the same commit as a substantive content change.
// Team member pages: src/translations/fr/team-bios.json and team-details.json.
const TEAM_LASTMOD = "2026-12-27"; // team-details.json, team-bios.json (member FAQs, short bios)

function getPlaceholderLocales(): Set<string> {
  const raw = process.env.PLACEHOLDER_LOCALES || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

// static routes (content date in brackets: source translation file)
const staticPaths: PathEntry[] = [
  { path: "/", date: "2026-12-27" }, // home.json, faq.json
  { path: "/about", date: "2026-12-24" }, // about-us.json (tools described concretely)
  // Real profiles exist in French and English only (ai-profile.json); the other
  // languages fall back to English, so they are not listed.
  { path: "/ai-profile", date: "2026-12-24", locales: ["fr", "en"] }, // domiciliation price added
  { path: "/services", date: "2026-12-25" }, // services.json, Starter and contact form
  { path: "/ressources", date: "2026-12-25" }, // ressources.json, article summaries
  { path: "/ressources/articles", date: "2026-12-22" }, // ressources.json (article index)
  { path: "/contact", date: "2026-12-27" }, // contact and estimate options
  { path: "/agent", date: "2026-12-25" }, // agent.json, estimate and written offer
  { path: "/team", date: "2026-12-27" }, // team.json, team-bios.json, team-details.json (qualifications on the list)
  { path: "/partners", date: "2026-11-23" }, // partners.json
  { path: "/legal/terms", date: "2026-12-08" }, // legal.json
  { path: "/legal/privacy", date: "2026-12-24" }, // privacy.json, legal.json (attribution after Refuser)
  // legal.json; written in French and English only, the other languages show
  // the English text, so they are not listed.
  { path: "/legal/app-privacy", date: "2026-12-08", locales: ["fr", "en"] },
  { path: "/legal/cookies", date: "2026-11-23" }, // cookie.json
  // data/echeances-2027.json (fr/en/de only)
  { path: "/calendrier-fiscal-social-2027-geneve-vaud", date: "2026-12-25", locales: ["fr", "en", "de"] },
];

// dynamic routes
const servicePaths: PathEntry[] = [
  { path: "/services/accounting", date: "2026-12-25" },
  { path: "/services/taxes", date: "2026-12-24" },
  { path: "/services/payroll", date: "2026-12-24" },
  { path: "/services/incorporation", date: "2026-12-25" },
  { path: "/services/outsourcing", date: "2026-12-25" },
  { path: "/services/corporate", date: "2026-12-24" },
  { path: "/services/domiciliation", date: "2026-12-25" },
  { path: "/services/odoo", date: "2026-12-24" },
  { path: "/services/family-office", date: "2026-11-23" },
  { path: "/services/mergers-acquisitions", date: "2026-11-23" }, // mna.json
  { path: "/services/immigration", date: "2026-12-24" },
];

// Barometer (fr/en/de): lastmod = date the monthly data last changed
// (public/assets/data/barometre/barometre-ge-vd.json, written by scripts/barometre/build.mjs).
const dataPaths: PathEntry[] = [
  { path: "/barometre-entreprises-geneve-vaud", date: barometre.updated, locales: ["fr", "en", "de"] },
];

// Free templates (src/data/modeles/<locale>.json): written in fr, en and de only.
const modelePaths: PathEntry[] = ["/modeles", ...modeleSlugs().map((s) => `/modeles/${s}`)].map((path) => ({
  path,
  date: MODELES_LASTMOD,
  locales: [...MODELES_LOCALES],
}));

// Team member pages
const teamPaths: PathEntry[] = teamMembers.map((member) => ({
  path: `/team/${getMemberSlug(member)}`,
  date: TEAM_LASTMOD,
}));

type SitemapPath = {
  path: string;
  date?: string;
  dates?: Partial<Record<Locale, string>>;
  locales?: Locale[];
};
type PathEntry = SitemapPath | string;
const toPathEntry = (p: PathEntry) => (typeof p === "string" ? { path: p } : p);

function getSitemapLocales() {
  const placeholderLocales = getPlaceholderLocales();
  return locales.filter((locale) => !placeholderLocales.has(locale as any));
}

function getSitemapPaths(sitemapLocales: readonly Locale[]) {
  const canonicalArticles = getArticles(canonicalLocale);
  const articles = canonicalArticles.length ? canonicalArticles : getArticles("en");
  const ressourcesArticles = articles.map((article) => ({
    path: `/ressources/articles/${article.slug}`,
    date: article.updated ?? article.date,
    // Each translation has its own revision date (the page's dateModified);
    // the French date is only the fallback.
    dates: Object.fromEntries(
      sitemapLocales.flatMap((locale) => {
        const local = getArticle(locale, article.slug);
        const date = local?.updated ?? local?.date;
        return date ? [[locale, date]] : [];
      }),
    ) as Partial<Record<Locale, string>>,
    locales: getIndexableLocalesForSlug(article.slug).filter((locale) =>
      sitemapLocales.includes(locale),
    ),
  }));

  return [
    ...staticPaths.map(toPathEntry),
    ...servicePaths.map(toPathEntry),
    ...modelePaths.map(toPathEntry),
    ...dataPaths.map(toPathEntry),
    ...teamPaths.map(toPathEntry),
    ...ressourcesArticles,
  ] as SitemapPath[];
}

function escapeXml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// lba.ark-fid.ch has its own small sitemap (pages built by scripts/build-lba.mjs).
function lbaSitemap(): string {
  const lbaLocales = Object.keys(lbaMeta.locales);
  const alternates = [
    ...lbaLocales.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${LBA_BASE}/${l}/"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${LBA_BASE}/${lbaMeta.defaultLocale}/"/>`,
  ].join("\n");
  const urls = lbaLocales
    .map((l) => `  <url>\n    <loc>${LBA_BASE}/${l}/</loc>\n    <lastmod>${lbaMeta.updated}</lastmod>\n${alternates}\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>`;
}

export async function GET(request: Request) {
  if ((request.headers.get("host") || "").startsWith("lba.")) {
    return new NextResponse(lbaSitemap(), {
      headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" },
    });
  }
  const sitemapLocales = getSitemapLocales();
  const paths = getSitemapPaths(sitemapLocales);

  const urlEntries = paths.flatMap((pObj) => {
    const p = pObj.path;
    const pathLocales = (
      pObj.locales?.length ? pObj.locales : sitemapLocales
    ).filter((locale) => sitemapLocales.includes(locale as any));
    // build per-locale entries and optionally a non-prefixed default locale entry
    return pathLocales.map((locale) => {
      const basePath = p === "/" ? "" : p;
      const localized = basePath ? localizePath(basePath, locale as any) : "";
      // Add trailing slash to match trailingSlash: true in next.config.js
      const loc = `${BASE}/${locale}${localized}/`;
      const lastmod = pObj.dates?.[locale as Locale] || pObj.date || TEAM_LASTMOD;
      // No changefreq/priority: Google ignores both; loc + lastmod + alternates only.
      // build alternates block
      const alternates = [
        ...pathLocales.map((alt) => {
          const altPathBase = p === "/" ? "" : p;
          const altLocalized = altPathBase
            ? localizePath(altPathBase, alt as any)
            : "";
          // Add trailing slash to alternate hrefs
          const href = `${BASE}/${alt}${altLocalized}/`;
          const hreflang = hreflangFor(alt as Locale);
          return `    <xhtml:link rel="alternate" hreflang="${escapeXml(
            hreflang
          )}" href="${escapeXml(href)}"/>`;
        }),
        // x-default points to FR per canonical policy
        (() => {
          const xDefaultLocale = pathLocales.includes(canonicalLocale)
            ? canonicalLocale
            : pathLocales[0];
          const altPathBase = p === "/" ? "" : p;
          const altLocalized = altPathBase
            ? localizePath(altPathBase, xDefaultLocale as any)
            : "";
          // Add trailing slash to x-default href
          const href = `${BASE}/${xDefaultLocale}${altLocalized}/`;
          return `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(
            href
          )}"/>`;
        })(),
      ].join("\n");
      return `  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${lastmod}</lastmod>
${alternates}
  </url>`;
    });
  });

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries.join("\n")}
</urlset>`;

  return new NextResponse(sitemap, {
    headers: {
      "Content-Type": "application/xml",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
