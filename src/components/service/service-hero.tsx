import Image from "next/image";
import { Button } from "@/src/components/ui/button";
import TrackedLink from "@/src/components/ui/tracked-link";
import GoogleRating from "@/src/components/ui/google-rating";
import DirectAnswer from "@/src/components/site/direct-answer";
import { tidyTitle, splitTitle } from "@/src/lib/typography";
import { contactHref } from "@/src/lib/contact-service";
import type { Locale } from "@/src/lib/i18n";
import type { ServicePageConfig } from "@/src/lib/service-pages";
import { text, type T } from "./text";

export type HeroFacts = {
  /** Who the service is for: label (the long-form section title) and sentence. */
  audience?: { label: string; text: string };
  /** Price line of the registry (src/lib/offers.ts), with its conditions. */
  price?: string;
  /** What happens after the first contact. */
  nextStep?: string;
};

/**
 * Hero of a service page: H1, description, direct answer, the two actions
 * (contact with the service preselected, instant quote) and, right under
 * them, the facts that decide (audience, price where published, next step).
 */
export default function ServiceHero({
  config,
  locale,
  t,
  instantQuote,
  facts,
}: {
  config: ServicePageConfig;
  locale: Locale;
  t: T;
  instantQuote: string;
  facts: HeroFacts;
}) {
  const { hero } = config;
  const localePrefix = `/${locale}`;
  const { title, subtitle } = splitTitle(text(t, "Hero.Title") || hero.titleFallback);
  const altText = text(t, "ImageAlt") || hero.imageAlt;
  const hasFacts = Boolean(facts.audience || facts.price || facts.nextStep);

  return (
    <section className="relative w-full bg-background px-5 py-12 sm:px-8 sm:py-16 lg:py-20">
      <link rel="preload" as="image" href={hero.imageSrc} />
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.8fr)] lg:items-center">
        <div className="min-w-0 max-w-3xl">
          <h1 className="mt-7 text-balance text-[clamp(2rem,9vw,3rem)] hyphens-manual [overflow-wrap:break-word] sm:max-w-[14ch] font-bold leading-[0.98] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
            {tidyTitle(title)}
          </h1>
          {subtitle ? (
            <p className="mt-4 max-w-[36ch] text-xl font-semibold leading-8 text-muted-foreground sm:text-2xl">
              {tidyTitle(subtitle)}
            </p>
          ) : null}
          <p className="mt-7 max-w-[58ch] text-base leading-8 text-muted-foreground sm:text-lg">
            {text(t, "Hero.Description") || hero.descriptionFallback}
          </p>
          <DirectAnswer locale={locale} className="mt-4" />
          <div className="mt-10 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            <Button
              asChild
              size="lg"
              className="btn-main-cta w-full rounded-full bg-foreground px-6 text-base text-background transition-colors hover:text-white sm:w-auto"
            >
              <TrackedLink
                cta="service_hero_primary"
                href={contactHref(localePrefix, config.id)}
                locale={locale}
                prefetch={false}
              >
                <span>{text(t, "Hero.CTA") || hero.ctaFallback}</span>
              </TrackedLink>
            </Button>
            <Button
              asChild
              size="lg"
              variant="secondary"
              className="btn-secondary-cta w-full rounded-full px-6 text-base sm:w-auto"
            >
              <TrackedLink
                cta="service_hero_secondary"
                href={`${localePrefix}/agent/`}
                locale={locale}
                prefetch={false}
              >
                <span>{instantQuote}</span>
              </TrackedLink>
            </Button>
          </div>
          {hasFacts ? (
            <div data-decision-facts className="mt-5 max-w-[58ch] space-y-2">
              {facts.price ? (
                <p className="text-base font-medium leading-7 text-foreground">{facts.price}</p>
              ) : null}
              {facts.audience ? (
                <p className="text-sm leading-6 text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {facts.audience.label}
                    {locale === "fr" ? " : " : ": "}
                  </span>
                  {facts.audience.text}
                </p>
              ) : null}
              {facts.nextStep ? (
                <p className="text-sm leading-6 text-muted-foreground">{facts.nextStep}</p>
              ) : null}
            </div>
          ) : null}
          <GoogleRating locale={locale} className="mt-6" />
          {hero.odooBadge ? (
            <div className="mt-8">
              <a
                href="https://www.odoo.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 rounded-full bg-surface-warm px-4 py-2 text-sm text-muted-foreground shadow-sm transition-colors hover:text-foreground"
              >
                <Image
                  src="/assets/partners/odoo-logo.svg"
                  className="h-6 w-auto"
                  alt="Odoo Logo"
                  width={96}
                  height={32}
                  sizes="96px"
                  loading="lazy"
                  decoding="async"
                />
                <span>{text(t, "Hero.OdooPartnerBadge") || "Official Odoo Partner"}</span>
              </a>
            </div>
          ) : null}
        </div>
        <div className="relative min-h-[320px] w-full overflow-hidden rounded-[28px] bg-muted/30 shadow-sm sm:min-h-[420px] lg:min-h-[520px]">
          <Image
            src={hero.imageSrc}
            alt={altText}
            className="object-cover"
            sizes="(min-width:1024px) 520px, 90vw"
            priority
            fetchPriority="high"
            quality={60}
            fill
          />
        </div>
      </div>
    </section>
  );
}
