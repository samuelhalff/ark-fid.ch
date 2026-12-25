/**
 * /llms-full.txt: selected public content in French and English, as
 * Markdown, built once at build time (app/llms-full.txt/route.ts).
 * Page list and content: src/lib/public-pages.ts.
 */
import { PUBLIC_LOCALES, SITE_URL, canonicalLinks, publicPages, type PublicPage } from "./public-pages";
import { LLMS_INTRO as INTRO } from "./llms";

function pageBlock(p: PublicPage): string {
  const head = [`# ${p.title}`, "", `URL: ${p.url}`];
  if (p.updated) head.push(p.locale === "fr" ? `Mis à jour le ${p.updated}` : `Updated: ${p.updated}`);
  // Every internal link as the canonical URL of its page (src/lib/public-pages.ts canonicalUrl).
  const body = canonicalLinks(p.body().trim(), p.locale);
  return [...head, "", body, ""].join("\n");
}

export function llmsFullTxt(): string {
  const lines = [
    "# Ark Fiduciaire SA: French and English page extracts",
    "",
    `> ${INTRO}`,
    "",
    "Selected content from ark-fid.ch in French, then English. Each extract starts with the page title and canonical URL. Consult the linked pages for full details.",
    "",
    `Index: ${SITE_URL}/llms.txt`,
    "",
  ];
  for (const locale of PUBLIC_LOCALES) {
    for (const page of publicPages(locale)) lines.push("---", "", pageBlock(page));
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}
