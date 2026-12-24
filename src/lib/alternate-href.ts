/**
 * Path of this page in another language, read from the page's own
 * <link rel="alternate" hreflang> tags (the same map the sitemap and search
 * engines use). Service pages have a different slug per language
 * (/fr/services/comptabilite/ ↔ /de/services/accounting/), so swapping the
 * locale segment alone leads to a 404. Returns null outside the browser or
 * when the page declares no alternate for that language: a translation can
 * exist without being indexed (no hreflang), so the caller keeps its own rule.
 */
export function alternatePath(targetLocale: string): string | null {
  if (typeof document === "undefined") return null;
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel="alternate"][hreflang]');
  for (const link of Array.from(links)) {
    const lang = (link.getAttribute("hreflang") || "").toLowerCase();
    if (lang !== targetLocale && !lang.startsWith(`${targetLocale}-`)) continue;
    try {
      const url = new URL(link.href, window.location.href);
      return url.pathname;
    } catch {
      return null;
    }
  }
  return null;
}
