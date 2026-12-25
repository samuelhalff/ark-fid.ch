import { contactHref } from "@/src/lib/contact-service";
import React from "react";
import { Button } from "@/src/components/ui/button";
import ResponsiveImage from "@/src/components/media/ResponsiveImage";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import heroBlurData from "@/src/lib/heroBlurData.json";
import { Handshake as IconHandshake, Users as IconUsers } from "@phosphor-icons/react/dist/ssr";

interface PartnersHeroProps {
  locale?: string;
}


const PartnersHero = async ({ locale }: PartnersHeroProps) => {
  const currentLocale = (locale as Locale) || ("fr" as Locale);
  const t = await getTranslations(currentLocale, "partners");
  const agent = await getTranslations(currentLocale, "agent");
  const localePrefix = locale ? `/${locale}` : "/fr";

  const heroSrc = "/assets/hero/services/corporate-hero.optimized.avif";
  const heroMobileSrc = heroSrc; // If/when mobile variants exist, swap here
  const blur = (heroBlurData as Record<string, string>)[heroSrc];

  return (
    <section className="relative w-full bg-background px-5 py-12 sm:px-8 sm:py-16 lg:py-20">
      <div className="mx-auto grid w-full max-w-[1240px] gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.8fr)] lg:items-center">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-7 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-brand-soft px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-brand-hover shadow-sm dark:bg-brand/10 dark:text-brand">
              <IconHandshake className="w-4 h-4 mr-1" />
              {t("Hero.Badge")}
            </span>
          </div>
          <h1 className="max-w-[14ch] text-balance text-5xl font-semibold leading-[0.98] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
            {t("IntroTitle")}
          </h1>
          <p className="mt-7 max-w-[58ch] text-base leading-8 text-muted-foreground sm:text-lg">
            {t("IntroText")}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button asChild variant="brand" size="lg" className="btn-main-cta min-h-11 rounded-full">
              <a href={`${localePrefix}/team/`}>
                <IconUsers className="size-5" />
                <span>{t("Hero.SecondaryCTA")}</span>
              </a>
            </Button>
            <a className="text-sm underline underline-offset-4" href={contactHref(localePrefix, null, "offer")}>{agent("WrittenOffer")}</a>
          </div>
        </div>
        <div className="relative min-h-[320px] w-full overflow-hidden rounded-[28px] bg-muted/30 shadow-sm sm:min-h-[420px] lg:min-h-[520px]">
          <ResponsiveImage
            mobileSrc={heroMobileSrc}
            desktopSrc={heroSrc}
            alt={t("Hero.ImageAlt")}
            className="object-cover"
            sizes="(min-width:1280px) 560px, (min-width:1024px) 480px, 92vw"
            quality={60}
            priority
            fetchPriority="high"
            placeholder="blur"
            blurDataURL={
              blur ||
              "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO0dOjYfwAIGQMCq9zJ3wAAAABJRU5ErkJggg=="
            }
            fill
          />
        </div>
      </div>
    </section>
  );
};

export default PartnersHero;
