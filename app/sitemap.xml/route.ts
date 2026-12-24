import { NextResponse } from "next/server";
import { locales, type Locale } from "@/src/lib/i18n-locales";
import { localizePath } from "@/src/lib/paths";
import { hreflangFor } from "@/src/lib/hreflang";
import { teamMembers, getMemberSlug } from "@/src/lib/team";
import { getArticle, getArticles, getIndexableLocalesForSlug } from "@/src/lib/articles";
import lbaMeta from "@/src/lba/meta.json";

const BASE = "https://ark-fid.ch";
const LBA_BASE = "https://lba.ark-fid.ch";
const canonicalLocale: Locale = "fr";
// Bump manually when static-page content changes meaningfully; a build-time
// date would falsely mark every static URL as modified on each deploy.
const STATIC_LASTMOD = "2026-09-16";

function getPlaceholderLocales(): Set<string> {
  const raw = process.env.PLACEHOLDER_LOCALES || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

// static routes
const staticPaths = [
  "/",
  "/about",
  "/ai-profile",
  "/services",
  "/ressources",
  "/contact",
  "/team",
  "/partners",
  "/legal/terms",
  "/legal/privacy",
  "/legal/app-privacy",
  "/legal/cookies",
];

// dynamic routes
const servicePaths: PathEntry[] = [
  "/services/accounting",
  "/services/taxes",
  "/services/payroll",
  "/services/incorporation",
  "/services/outsourcing",
  "/services/corporate",
  "/services/domiciliation",
  // Per-page lastmod when one page changed meaningfully after STATIC_LASTMOD.
  { path: "/services/odoo", date: "2026-11-23" },
  { path: "/services/family-office", date: "2026-11-23" },
  "/services/mergers-acquisitions",
  "/services/immigration",
];

// Team member pages
const teamPaths = teamMembers.map((member) => `/team/${getMemberSlug(member)}`);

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
      const lastmod = pObj.dates?.[locale as Locale] || pObj.date || STATIC_LASTMOD;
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
