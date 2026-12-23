/** Real Google figures, refreshed weekly by .github/workflows/google-rating-weekly.yml. */
export interface GoogleRating {
  rating: number;
  count: number;
  fetchedAt: string;
  url: string;
}

export const GOOGLE_RATING_MAX_AGE_DAYS = 60;
export const GOOGLE_PROFILE_URL = "https://maps.google.com/?cid=14946625157719331801";

/**
 * Returns the stored rating, or null when it is missing, malformed or older than
 * 60 days: a figure we can no longer vouch for is not shown at all.
 */
export function resolveGoogleRating(
  raw: unknown,
  now: number = Date.now(),
): GoogleRating | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const rating = Number(r.rating);
  const count = Number(r.count);
  const fetched = Date.parse(String(r.fetchedAt ?? ""));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  if (!Number.isInteger(count) || count < 1) return null;
  if (!Number.isFinite(fetched) || fetched > now + 86_400_000) return null;
  if (now - fetched > GOOGLE_RATING_MAX_AGE_DAYS * 86_400_000) return null;
  const url = safeGoogleUrl(r.url) ?? GOOGLE_PROFILE_URL;
  return { rating, count, fetchedAt: String(r.fetchedAt), url };
}

const NUMBER_LOCALES: Record<string, string> = {
  fr: "fr-CH",
  de: "de-CH",
  en: "en-CH",
  es: "es-ES",
  pt: "pt-PT",
};

export function pluralCategory(count: number, locale: string): "One" | "Other" {
  return new Intl.PluralRules(NUMBER_LOCALES[locale] ?? "fr-CH").select(count) === "one" ? "One" : "Other";
}

export function formatRating(rating: number, locale: string): string {
  return new Intl.NumberFormat(NUMBER_LOCALES[locale] ?? "fr-CH", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rating);
}

/** One Google review as returned by the Places API (New), stored verbatim. */
export interface GoogleReview {
  author: string;
  /** Author's Google Maps contributor page; null when missing or not a Google URL. */
  authorUrl: string | null;
  rating: number;
  /** Original text, exactly as written (never translated, never edited). */
  text: string;
  /** Language the review was written in (BCP 47), or null when unknown. */
  lang: string | null;
  publishTime: string;
  /** The review on Google Maps; falls back to the place's profile. */
  url: string;
}

export const GOOGLE_REVIEWS_MAX = 5;
const GOOGLE_HOSTS = new Set(["google.com", "www.google.com", "maps.google.com"]);
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** Keeps a URL only when it is https on a Google host (no credentials, no other scheme). */
export function safeGoogleUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || !GOOGLE_HOSTS.has(u.hostname)) return null;
    return u.href;
  } catch {
    return null;
  }
}

/**
 * Returns the stored reviews that can be shown, or [] when there are none, when the
 * rating data itself is missing or stale (same 60-day guard), or when nothing valid is left.
 * Invalid entries are dropped one by one; the text is never altered beyond trimming the ends.
 */
export function resolveGoogleReviews(raw: unknown, now: number = Date.now()): GoogleReview[] {
  const rating = resolveGoogleRating(raw, now);
  if (!rating) return [];
  const list = (raw as Record<string, unknown>).reviews;
  if (!Array.isArray(list)) return [];
  const out: GoogleReview[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const author = typeof r.author === "string" ? r.author.trim() : "";
    const text = typeof r.text === "string" ? r.text.trim() : "";
    const stars = Number(r.rating);
    const published = Date.parse(String(r.publishTime ?? ""));
    if (!author || !text) continue;
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) continue;
    if (!Number.isFinite(published) || published > now + 86_400_000) continue;
    const lang = typeof r.lang === "string" && LANG_RE.test(r.lang) ? r.lang : null;
    out.push({
      author,
      authorUrl: safeGoogleUrl(r.authorUrl),
      rating: stars,
      text,
      lang,
      publishTime: new Date(published).toISOString(),
      url: safeGoogleUrl(r.url) ?? rating.url,
    });
    if (out.length === GOOGLE_REVIEWS_MAX) break;
  }
  return out;
}

/** Whitespace- and quote-insensitive form of a review text, to spot the same review twice. */
export function reviewFingerprint(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u00ab\u00bb]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const DATE_LOCALES: Record<string, string> = { fr: "fr-CH", de: "de-CH", en: "en-GB", es: "es-ES", pt: "pt-PT" };

export function formatReviewDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[locale] ?? "fr-CH", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Zurich",
  }).format(new Date(iso));
}
