import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { isValidLocale, type Locale } from "@/src/lib/i18n";
import { getArticle, isArticleRenderable } from "@/src/lib/articles";

// Route Segment Config
export const runtime = "nodejs";
// Cache for 1 day as article titles seldom change. Adjust if editing frequency differs.
export const revalidate = 86400; // 60 * 60 * 24 = 24h
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Dynamic Open Graph image for article pages.
 * Displays localized title, brand mark, and subtle background.
 * Returns 404 for non-existent or duplicate articles to match page behavior.
 */
export default async function Image({
  params,
}: {
  params: { slug: string; locale: string };
}) {
  const { slug } = params;
  const locale: Locale = isValidLocale(params.locale) ? params.locale : "fr";
  
  // Same rule as the article page: 404 exactly when the page is a 404, and
  // the French article for a locale without its own version.
  if (!isArticleRenderable(locale, slug)) notFound();
  const article = getArticle(locale, slug) ?? getArticle("fr", slug);
  if (!article) notFound();

  const brand = "Ark Fiduciaire";
  const bg =
    locale === "fr"
      ? "linear-gradient(135deg,#0f172a,#1e293b)"
      : "linear-gradient(135deg,#1e293b,#334155)";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: bg,
          padding: 64,
          color: "white",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            fontSize: 48,
            lineHeight: 1.15,
            fontWeight: 600,
            whiteSpace: "pre-wrap",
            display: "flex",
          }}
        >
          {article.title.length > 120
            ? article.title.slice(0, 117) + "…"
            : article.title}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ fontSize: 28, fontWeight: 500, display: "flex" }}>
            {brand}
          </div>
          <div style={{ fontSize: 20, opacity: 0.85, display: "flex" }}>
            {locale.toUpperCase()}
            {/* Year of the article's own date, never the render date. */}
            {/^\d{4}/.test(article.updated ?? article.date ?? "")
              ? ` · ${(article.updated ?? article.date ?? "").slice(0, 4)}`
              : ""}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      headers: {
        "X-Robots-Tag": "noindex, nofollow, noimageindex",
      },
    }
  );
}
