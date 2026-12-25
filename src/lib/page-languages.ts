import { locales, type Locale } from "./i18n-locales";

// Languages a page really exists in, for the JSON-LD of that page. Mirrors the
// sitemap: the AI profile and the app privacy notice exist in French and
// English only; an article lists only its indexable translations.
const FR_EN_ONLY = new Set(["ai-profile", "legal/app-privacy"]);
const ORDER: readonly Locale[] = ["fr", "en", "de", "es", "pt"];

export function pageLanguages(
  pathname: string,
  articleLocales?: (slug: string) => readonly Locale[],
): Locale[] {
  const parts = pathname.split("?")[0].split("/").filter(Boolean);
  const rest = (locales as readonly string[]).includes(parts[0] ?? "") ? parts.slice(1) : parts;
  const key = rest.join("/");
  if (FR_EN_ONLY.has(key)) return ["fr", "en"];
  if (rest[0] === "ressources" && rest[1] === "articles" && rest[2] && articleLocales) {
    const found = articleLocales(rest[2]);
    if (found.length) return ORDER.filter((l) => found.includes(l));
  }
  return [...ORDER];
}
