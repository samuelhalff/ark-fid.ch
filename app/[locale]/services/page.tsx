import React from "react";
import { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import { headers } from "next/headers";
import { Metadata } from "next";
import ContactForm from "@/src/components/ui/lazy-contact-form";
import Service from "@/app/[locale]/home/components/services";
import Breadcrumbs, { serviceCrumbs } from "@/src/components/site/breadcrumbs";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { StarterPreview } from "@/src/components/service/starter-price";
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
    <main
      className="mx-auto w-full max-w-[1240px] px-5 pb-12 pt-10 sm:px-8 md:pt-14"
      role="main"
    >
      <header>
        <h1 className="mb-4 max-w-[14ch] text-balance text-5xl font-semibold leading-[0.98] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
          {(tHome("Services.Title") as string) || "Services"}
        </h1>
        <Breadcrumbs items={crumbs} nonce={nonce} className="mb-6 mt-2" />
        <DirectAnswer locale={locale} className="mb-2" />
        <StarterPreview locale={locale} />
        <p className="mt-4 max-w-[62ch] text-sm leading-6 text-muted-foreground">
          <a href={`${localePrefix}/agent/`} className="font-medium text-foreground underline underline-offset-4">
            {agent("Subtitle")}
          </a>{" "}{agent("Intro")}
        </p>
      </header>
      <Service showSubtitle={true} showHeading={false} locale={locale} flush />
      <div className="mt-8 max-w-3xl text-sm leading-6 text-muted-foreground">
        <p>
          {locale === "fr"
            ? "Ressources utiles : "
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
      <section className="mt-10">
        <ContactForm
          strings={contactStrings}
          redirectPath={`${localePrefix}/`}
        />
      </section>
    </main>
  );
}
