import { ArrowUpRight, Star } from "@phosphor-icons/react/dist/ssr";
import GoogleRating from "@/src/components/ui/google-rating";
import SectionHeading from "@/src/components/site/section-heading";
import { getTranslations, isValidLocale } from "@/src/lib/i18n";
import { formatReviewDate, resolveGoogleRating, resolveGoogleReviews } from "@/src/lib/google-rating";
import { cn } from "@/src/lib/utils";
import ratingData from "@/src/data/google-rating.json";

const FALLBACK = {
  Eyebrow: "Google reviews",
  Title: "What our clients write on Google",
  Description: "A selection of reviews from our Google profile, chosen and ordered by Google, shown as written in their original language.",
  Stars: "{rating} out of 5",
  ReadOnGoogle: "View the review on Google",
  AllReviews: "All our reviews on Google",
  Attribution: "Reviews and ratings: {source}",
  NewTab: "new tab",
};

const HEADING_ID = "google-reviews-heading";

function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          size={15}
          weight="fill"
          aria-hidden="true"
          className={i < rating ? "text-brand-hover dark:text-brand" : "text-brand-hover/20 dark:text-brand/25"}
        />
      ))}
    </span>
  );
}

/**
 * The reviews the Google Places API returns for the firm (at most five), shown verbatim in
 * their original language, with author, stars, date, a link to each review and the
 * "Google Maps" attribution. Data: src/data/google-rating.json (weekly workflow).
 * Renders nothing when there is no valid review or the data is older than 60 days.
 * Order and selection are Google's ("most relevant"), not ours.
 * No author photos (not hotlinked) and no Review / AggregateRating markup on purpose
 * (self-serving reviews, see google-rating.tsx).
 */
export default async function GoogleReviews({
  locale,
  variant = "section",
  className,
}: {
  locale: string;
  /** "section": standalone block with its own h2; "embedded": inside another section (h3). */
  variant?: "section" | "embedded";
  className?: string;
}) {
  const reviews = resolveGoogleReviews(ratingData);
  const place = resolveGoogleRating(ratingData);
  if (!reviews.length || !place) return null;

  const activeLocale = isValidLocale(locale) ? locale : "fr";
  const t = await getTranslations(activeLocale, "services");
  const tr = (key: keyof typeof FALLBACK) => {
    const full = `GoogleReviews.${key}`;
    const value = t(full);
    return typeof value === "string" && value !== full ? value : FALLBACK[key];
  };
  const newTab = `(${tr("NewTab")})`;
  const [attrBefore, attrAfter = ""] = tr("Attribution").split("{source}");
  const embedded = variant === "embedded";
  const Wrapper = embedded ? "div" : "section";

  return (
    <Wrapper
      aria-labelledby={HEADING_ID}
      data-google-reviews=""
      className={cn(
        embedded ? "mx-auto mt-14 w-full max-w-[1240px] px-5 sm:px-8" : "mx-auto mb-10 w-full max-w-[1240px] px-5 py-8 sm:px-8 xs:py-16",
        className,
      )}
    >
      {embedded ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <h3 id={HEADING_ID} className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {tr("Title")}
          </h3>
          <p className="max-w-2xl text-sm leading-6 text-foreground/75">{tr("Description")}</p>
          <GoogleRating locale={activeLocale} />
        </div>
      ) : (
        <SectionHeading
          eyebrow={tr("Eyebrow")}
          title={<span id={HEADING_ID}>{tr("Title")}</span>}
          description={tr("Description")}
          className="max-w-4xl"
        >
          <div className="flex justify-center">
            <GoogleRating locale={activeLocale} />
          </div>
        </SectionHeading>
      )}

      <ul role="list" className="mt-8 columns-1 gap-6 md:columns-2 lg:columns-3">
        {reviews.map((review, index) => {
          const stars = tr("Stars").replace("{rating}", String(review.rating));
          return (
            <li key={`${review.publishTime}-${index}`} className="mb-6 break-inside-avoid">
              <figure className="m-0 flex flex-col gap-4 rounded-[24px] bg-surface-warm p-6 shadow-sm dark:bg-card">
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                  <Stars rating={review.rating} label={stars} />
                  <time dateTime={review.publishTime}>{formatReviewDate(review.publishTime, activeLocale)}</time>
                </div>
                <blockquote
                  lang={review.lang ?? undefined}
                  cite={review.url}
                  className="m-0 whitespace-pre-line break-words text-[15px] leading-7 text-foreground/85"
                >
                  {review.text}
                </blockquote>
                <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 pt-4 text-sm">
                  <span className="min-w-0">
                    {review.authorUrl ? (
                      <a
                        href={review.authorUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="break-words font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        {review.author}
                        <span className="sr-only"> {newTab}</span>
                      </a>
                    ) : (
                      <span className="break-words font-semibold text-foreground">{review.author}</span>
                    )}
                  </span>
                  <a
                    href={review.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex min-h-11 items-center gap-1 text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:min-h-0"
                  >
                    {tr("ReadOnGoogle")}
                    <span className="sr-only"> {newTab}</span>
                    <ArrowUpRight aria-hidden="true" size={12} weight="bold" />
                  </a>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>

      <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-muted-foreground">
        <span>
          {attrBefore}
          {/* Google Maps text attribution: regular weight, Google grey (white in dark mode), never wrapped. */}
          <span translate="no" className="whitespace-nowrap font-normal text-[#5F6368] dark:text-white">
            Google Maps
          </span>
          {attrAfter}
        </span>
        <span aria-hidden="true">·</span>
        <a
          href={place.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {tr("AllReviews")}
          <span className="sr-only"> {newTab}</span>
          <ArrowUpRight aria-hidden="true" size={12} weight="bold" />
        </a>
      </p>
    </Wrapper>
  );
}
