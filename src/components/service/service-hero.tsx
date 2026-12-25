import { StarterPrice } from "./starter-price";
import { odooListing } from "@/src/lib/structuredData";
import Image from "next/image";
import { Button } from "@/src/components/ui/button";
import TrackedLink from "@/src/components/ui/tracked-link";
import GoogleRating from "@/src/components/ui/google-rating";
import { tidyTitle, splitTitle } from "@/src/lib/typography";
import { agentHref, contactHref } from "@/src/lib/contact-service";
import type { Locale } from "@/src/lib/i18n";
import type { ServicePageConfig } from "@/src/lib/service-pages";
import { text, type T } from "./text";

export type HeroFacts = {
  /** Who the service is for: label (the long-form section title) and sentence. */
  audience?: { label: string; text: string };
  /** Price line of the registry (src/lib/offers.ts), with its conditions. */
  price?: string;
  estimate?: string;
  priceId?: string;
  /** What the price leaves out (registry sentence) and a link to the full scope block. */
  priceScope?: { text: string; linkLabel: string; href: string };
  /** What happens after the first contact. */
  nextStep?: string;
};

/**
 * Hero of a service page: H1, description, then, before the two actions, the
 * published price with what it leaves out and a link to the full scope (offer
 * pages); the actions (contact with the service preselected, instant quote);
 * then who it is for and the next step.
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
  const description = (
    <p className="mt-6 max-w-[58ch] text-base leading-8 text-muted-foreground sm:text-lg">
      {text(t, "Hero.Description") || hero.descriptionFallback}
    </p>
  );
  const hasFacts = Boolean(facts.audience || facts.nextStep);

  return (
    <section className="relative w-full bg-background px-5 py-12 sm:px-8 sm:py-16 lg:py-20">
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
          {!facts.priceId && description}
          {facts.price ? (
            <div data-price-facts id={facts.priceId} className="scroll-mt-24 mt-6 max-w-[58ch] border-l-2 border-primary pl-4">
              {config.offer === "accountingStarter" ? <StarterPrice locale={locale} /> : (
                <p className="text-base leading-6 text-foreground first-line:font-semibold sm:leading-7">{facts.price}</p>
              )}
              {facts.priceScope ? (
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {facts.priceScope.text}{" "}
                  <a
                    href={facts.priceScope.href}
                    className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
                  >
                    {facts.priceScope.linkLabel}
                  </a>
                </p>
              ) : null}
            </div>
          ) : null}
          {facts.estimate && <p className="mt-4 max-w-[58ch] text-sm leading-5 text-muted-foreground">{facts.estimate}</p>}
          <div className="mt-4 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              asChild
              size="lg"
              className="btn-main-cta w-full min-h-11 h-auto py-2 whitespace-normal text-center rounded-full bg-foreground px-6 text-base text-background transition-colors sm:w-auto"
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
              className="btn-secondary-cta w-full min-h-11 h-auto py-2 whitespace-normal text-center rounded-full px-6 text-base sm:w-auto"
            >
              <TrackedLink
                cta="service_hero_secondary"
                href={agentHref(localePrefix, config.id)}
                locale={locale}
                prefetch={false}
              >
                <span>{instantQuote}</span>
              </TrackedLink>
            </Button>
          </div>
          {facts.priceId && description}
          {hasFacts ? (
            <div data-decision-facts className="mt-5 max-w-[58ch] space-y-2">
              {facts.audience ? (
                <p className="text-sm leading-6 text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {facts.audience.label}
                    {locale === "fr" ? " : " : ": "}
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
                href={odooListing}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 rounded-full bg-surface-warm px-4 py-2 text-sm text-muted-foreground shadow-sm transition-colors hover:text-foreground"
              >
                <Image
                  src="/assets/partners/odoo-logo.svg"
                  className="h-6 w-auto"
                  alt={text(t, "Hero.OdooLogoAlt") || "Odoo"}
                  width={96}
                  height={32}
                  sizes="96px"
                  loading="lazy"
                  decoding="async"
                />
                <span>{text(t, "Hero.OdooListingBadge") || "Listed in Odoo’s accounting-firm directory"}</span>
              </a>
            </div>
          ) : null}
        </div>
        <div className="relative h-44 w-full overflow-hidden rounded-[28px] bg-muted/30 shadow-sm sm:h-auto sm:min-h-[420px] lg:min-h-[520px]">
          {/* Paysage suisse décoratif, sans rapport avec le service : alt vide, jamais traduit (WCAG 1.1.1). */}
          <Image
            src={hero.imageSrc}
            alt=""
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
