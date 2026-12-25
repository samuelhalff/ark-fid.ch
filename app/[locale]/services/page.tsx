import React from "react";
import { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import { headers } from "next/headers";
import { Metadata } from "next";
import { contactHref } from "@/src/lib/contact-service";
import ContactChannels from "@/src/components/ui/contact-channels";
import ContactForm from "@/src/components/ui/lazy-contact-form";
import Service from "@/app/[locale]/home/components/services";
import Breadcrumbs, { serviceCrumbs } from "@/src/components/site/breadcrumbs";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { Button } from "@/src/components/ui/button";
import DirectAnswer from "@/src/components/site/direct-answer";

export const revalidate = false; // fully static; updates on redeploy


export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;

  const {
    locale
  } = params;

  return await generateMetadataForPage(locale as Locale, "/services");
}

export default async function ServicesPage(
  props: {
    params: Promise<{ locale: string }>;
  }
) {
  const params = await props.params;
  const nonce = (await headers()).get("x-nonce") || undefined;
  const locale = params.locale as Locale;
  const tHome = await getTranslations(locale, "home");
  const tNav = await getTranslations(locale, "navbar");

  // No FAQ structured data here: this page shows no FAQ, and FAQ markup must match visible
  // questions (the home FAQ carries faq.json with its own JSON-LD).

  // Visible breadcrumb and BreadcrumbList from the same array (Home > Services).
  const localePrefix = locale ? `/${locale}` : "/fr";
  const crumbs = serviceCrumbs(locale || "fr", {
    home: (tNav("Home") as string) || "Home",
    services: (tHome("Services.Title") as string) || "Services",
  });

  const t = await getTranslations(locale, "contact");
  const agent = await getTranslations(locale, "agent");
  const tFooter = await getTranslations(locale, "footer");
  const contactStrings = buildContactFormStrings(locale, t, tFooter);

  return (
    <div
      className="mx-auto w-full max-w-[1240px] px-5 pb-12 pt-8 sm:px-8 lg:pt-10 relative z-0"
    >
      <Breadcrumbs items={crumbs} nonce={nonce} className="mb-6" />
      <header className="grid items-center gap-5 lg:grid-cols-2 lg:gap-12">
        <div>
          <h1 className="mb-4 text-balance text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
            {tHome("Services.Title")}
          </h1>
          <DirectAnswer locale={locale} />
        </div>
        <div className="lg:border-l lg:border-border lg:pl-10">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Button asChild variant="brand" className="btn-main-cta min-h-11 rounded-full px-6 text-base">
              <a href={`${localePrefix}/agent/`}><span>{agent("Action")}</span></a>
            </Button>
            <a className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4" href={contactHref(localePrefix, null, "offer")}>
              {agent("WrittenOffer")}
            </a>
          </div>
          <p className="mt-3 max-w-[58ch] text-sm leading-6 text-muted-foreground">{agent("Scope")}</p>
        </div>
      </header>
      <Service showSubtitle={true} showHeading={false} locale={locale} flush />
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 rounded-2xl bg-surface-warm p-4 dark:bg-card">
        <Button asChild variant="brand" className="btn-main-cta h-auto min-h-11 whitespace-normal rounded-full px-5 py-2 text-center">
          <a href={contactHref(localePrefix, null, "offer")}><span>{agent("WrittenOffer")}</span></a>
        </Button>
        <ContactChannels whatsapp={t("WhatsApp.Badge")} />
      </div>
      <div className="mt-8 max-w-3xl text-sm leading-6 text-muted-foreground">
        <p>
          {locale === "fr"
            ? "Ressources utiles : "
            : locale === "de"
              ? "Nützliche Ressourcen: "
              : locale === "es"
                ? "Recursos útiles: "
                : locale === "pt"
                  ? "Recursos úteis: "
                  : "Useful resources: "}
          <a
            className="underline hover:no-underline"
            href={`${localePrefix}/ressources/`}
          >
            {locale === "fr"
              ? "articles et guides"
              : locale === "de"
                ? "Artikel & Leitfäden"
                : locale === "es"
                  ? "artículos y guías"
                  : locale === "pt"
                    ? "artigos e guias"
                    : "articles & guides"}
          </a>
          {" · "}
          <a
            className="underline hover:no-underline"
            href={`${localePrefix}/contact/`}
          >
            {locale === "fr"
              ? "nous contacter"
              : locale === "de"
                ? "Kontakt"
                : locale === "es"
                  ? "contacto"
                  : locale === "pt"
                    ? "contacto"
                    : "contact"}
          </a>
        </p>
      </div>
      <section className="mx-auto mt-10 max-w-3xl">
        <ContactForm
          locale={locale}
          strings={contactStrings}
        />
      </section>
    </div>
  );
}
