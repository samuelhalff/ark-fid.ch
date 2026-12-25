import { StarterPreview, StarterPrice } from "./starter-price";
import { odooListing } from "@/src/lib/structuredData";
import Image from "next/image";
import { Button } from "@/src/components/ui/button";
import TrackedLink from "@/src/components/ui/tracked-link";
import GoogleRating from "@/src/components/ui/google-rating";
import { tidyTitle, splitTitle } from "@/src/lib/typography";
import { offerName } from "@/src/lib/offers";
import { servicePriceCard } from "@/src/lib/agent/fees";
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

/** Use the offer or the scope of a custom mandate as the second column. */
export default function ServiceHero({
  config,
  locale,
  t,
  agent,
  facts,
}: {
  config: ServicePageConfig;
  locale: Locale;
  t: T;
  agent: T;
  facts: HeroFacts;
}) {
  const { hero } = config;
  const localePrefix = `/${locale}`;
  const priced = Boolean(servicePriceCard(config));
  const assistant = {
    href: agentHref(localePrefix, config.id),
    label: text(agent, priced ? "Action" : "AskQuestion"),
  };
  const contact = {
    href: contactHref(localePrefix, config.id, "offer"),
    label: text(agent, "WrittenOffer"),
  };
  const [primary, secondary] = priced ? [assistant, contact] : [contact, assistant];
  const { title, subtitle } = splitTitle(text(t, "Hero.Title") || hero.titleFallback);
  const split = config.id === "accounting" || config.id === "outsourcing";
  const starter = config.offer === "accountingStarter";
  const description = (
    <p className="mt-3 max-w-[58ch] text-sm leading-5 text-muted-foreground sm:mt-5 sm:text-lg sm:leading-7">
      {text(t, "Hero.Description") || hero.descriptionFallback}
    </p>
  );
  const hasFacts = Boolean(facts.audience || facts.nextStep);

  const priceBlock = facts.price ? (
    <div
      data-price-facts
      id={facts.priceId}
      className={
        starter
          ? "scroll-mt-24 mt-4 sm:order-first sm:mt-0"
          : split ? "scroll-mt-24" : "scroll-mt-24 max-w-[58ch] border-l-2 border-primary pl-4"
      }
    >
      {starter ? (
        <StarterPrice locale={locale} />
      ) : (
        <p className="text-base leading-6 text-foreground first-line:font-semibold sm:leading-7">
          {facts.price}
        </p>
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
  ) : null;

  return (
    <section className="mx-auto grid w-full max-w-[1240px] items-center gap-5 px-5 py-8 sm:px-8 lg:grid-cols-2 lg:gap-x-12 lg:gap-y-4 lg:py-14">
      <div className="min-w-0 lg:self-end">
        <h1 className="text-balance text-[clamp(2rem,9vw,3rem)] hyphens-manual [overflow-wrap:break-word] font-semibold leading-[1.04] tracking-tight text-foreground sm:text-6xl">
          {tidyTitle(title)}
        </h1>
        {subtitle ? (
          <p className="mt-4 max-w-[36ch] text-xl font-semibold leading-8 text-muted-foreground sm:text-2xl">
            {tidyTitle(subtitle)}
          </p>
        ) : null}
        {description}
      </div>
      <div
        className={
          split
            ? "min-w-0 flex flex-col rounded-2xl bg-surface-warm p-4 sm:p-7 lg:col-start-2 lg:row-start-1 lg:row-span-2 dark:bg-card"
            : "min-w-0"
        }
      >
        {config.id === "outsourcing" && facts.audience && (
          <p className="mb-4 text-base leading-7">
            <strong>{facts.audience.label}</strong>
            <br />
            {facts.audience.text}
          </p>
        )}
        {!starter && priceBlock}
        {!config.offer && facts.estimate && (
          <p className="text-sm leading-6 text-muted-foreground">{facts.estimate}</p>
        )}
        {starter && facts.price && (
          <div className="mb-3 text-sm leading-5 sm:hidden">
            <span className="font-semibold">{offerName("accountingStarter", locale)}</span>
            <StarterPreview locale={locale} />
          </div>
        )}
        <div className={`${starter ? "sm:mt-4" : "mt-4"} flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center`}>
          <Button
            asChild
            size="lg"
            variant="brand"
            className="btn-main-cta h-auto min-h-11 whitespace-normal rounded-full px-6 py-2 text-center text-base"
          >
            <TrackedLink
              cta="service_hero_primary"
              href={primary.href}
              locale={locale}
              prefetch={false}
            >
              <span>{primary.label}</span>
            </TrackedLink>
          </Button>
          <TrackedLink
            className="inline-flex min-h-11 items-center justify-center px-2 text-sm underline underline-offset-4"
            cta="service_hero_secondary"
            href={secondary.href}
            locale={locale}
            prefetch={false}
          >
            {secondary.label}
          </TrackedLink>
        </div>
        {starter && priceBlock}
        {config.offer && facts.estimate && (
          <p className="mt-2 text-sm leading-5 text-muted-foreground">{facts.estimate}</p>
        )}
      </div>
      <div className="min-w-0 lg:self-start">
        {hasFacts ? (
          <div data-decision-facts className="max-w-[58ch] space-y-2">
            {config.id !== "outsourcing" && facts.audience ? (
              <p className="text-sm leading-6 text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {facts.audience.label}
                  {locale === "fr" ? " : " : ": "}
                </span>
                {facts.audience.text}
              </p>
            ) : null}
            {config.id === "accounting" && (
              <p className="text-sm leading-6 text-muted-foreground">{text(t, "Hero.Location")}</p>
            )}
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
      {!split && (
        <div className="relative h-44 w-full overflow-hidden rounded-2xl bg-muted/30 sm:h-80 lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:h-[420px]">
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
      )}
    </section>
  );
}
