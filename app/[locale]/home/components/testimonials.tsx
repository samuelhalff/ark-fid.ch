import dynamic from "next/dynamic";
import { getTranslations, getCurrentLocale, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import GoogleReviewsBadge from "@/src/components/ui/google-reviews-badge";
import SectionHeading from "@/src/components/site/section-heading";
import { GOOGLE_PROFILE_URL } from "@/src/lib/google-rating";
import { GOOGLE_REVIEWS, type ReviewLocale } from "@/src/lib/google-reviews";

// Dynamic import to avoid blocking first paint
const TestimonialsCarousel = dynamic(() => import("./testimonials-carousel"), {
  loading: () => (
    <div className="w-full overflow-hidden relative">
      <div className="flex gap-6">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="shrink-0 w-[350px] sm:w-[420px] lg:w-[480px] h-[180px] bg-muted/30 rounded-xl animate-pulse"
          />
        ))}
      </div>
    </div>
  ),
});

const DATE_LOCALES: Record<string, string> = { fr: "fr-CH", de: "de-CH", en: "en-GB", es: "es-ES", pt: "pt-PT" };

export default async function Testimonials() {
  const locale: Locale = await getCurrentLocale();
  const t = await getTranslations(locale, "testimonials");

  const eyebrow = (t("Eyebrow") as string) || "Client reviews";
  const title = (t("SectionTitle") as string) || "Testimonials";
  const googleLabel = (t("GoogleSource") as string) || "Google review";
  const readMore = (t("ReadMore") as string) || "Read more";
  const readLess = (t("ReadLess") as string) || "Show less";
  const monthYear = new Intl.DateTimeFormat(DATE_LOCALES[locale] ?? "fr-CH", { month: "short", year: "numeric", timeZone: "UTC" });
  // Real Google reviews only (src/lib/google-reviews.ts): the original text is
  // always shown; other languages get a labelled translation under it.
  // Reviews written in the page language first; the sort is stable, so the
  // order of GOOGLE_REVIEWS is kept within each group.
  const ordered = [...GOOGLE_REVIEWS].sort((a, b) => Number(b.lang === locale) - Number(a.lang === locale));
  const items = ordered.map((review) => {
    const translation = review.lang !== locale ? review.translations[locale as ReviewLocale] : undefined;
    const fromKey = `TranslatedFrom.${review.lang}`;
    const fromLabel = t(fromKey);
    const hasLabel = typeof fromLabel === "string" && fromLabel !== fromKey;
    return {
      name: review.name,
      rating: review.rating,
      ratingLabel: (t("StarsAria") as string).replace("{rating}", String(review.rating)),
      reviewLabel: (t("ReviewBy") as string).replace("{name}", review.name),
      text: review.text,
      lang: review.lang !== locale ? review.lang : undefined,
      sourceLabel: googleLabel,
      sourceUrl: GOOGLE_PROFILE_URL,
      dateLabel: monthYear.format(new Date(`${review.date}-01T00:00:00Z`)),
      translation: translation && hasLabel ? translation : undefined,
      translationNote: translation && hasLabel ? (fromLabel as string) : undefined,
    };
  });

  return (
    <section
      id="testimonials"
      className="w-full py-10 lg:py-14"
      aria-labelledby="testimonials-heading"
    >
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <div className="mb-12 max-w-4xl">
          <SectionHeading
            align="left"
            titleId="testimonials-heading"
            eyebrow={eyebrow}
            title={tidyTitle(title)}
          />
        </div>
      </div>

      <div>
        <TestimonialsCarousel
          testimonials={items}
          label={title}
          readMore={readMore}
          readLess={readLess}
        />
      </div>

      {/* Google Reviews badge — social proof */}
      <div className="flex justify-center mt-8">
        <GoogleReviewsBadge locale={locale} />
      </div>
    </section>
  );
}
