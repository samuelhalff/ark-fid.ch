import { type Metadata } from "next";
import { headers } from "next/headers";
import Hero from "@/app/[locale]/home/components/hero";
import Services from "@/app/[locale]/home/components/services";
import About from "@/app/[locale]/home/components/about";
import FAQ from "@/app/[locale]/home/components/faq";
import Testimonials from "@/app/[locale]/home/components/testimonials";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, isValidLocale, type Locale } from "@/src/lib/i18n";
import { CtaBanner } from "@/src/components/ui/surface";
import { Lightning } from "@phosphor-icons/react/dist/ssr";
import { odooListing, zefixEntry, arkOrganization } from "@/src/lib/structuredData";
import { homeDirectAnswer } from "@/src/lib/home-content";

export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;

  const {
    locale
  } = params;

  const activeLocale = isValidLocale(locale) ? locale : "fr";
  return await generateMetadataForPage(activeLocale, "/");
}

// Redeploy happens every 48h, so cache the page until next deployment window
export const revalidate = 172800; // 48 hours

export default async function Home(props: { params: Promise<{ locale: string }> }) {
  const params = await props.params;
  const nonce = (await headers()).get("x-nonce") || undefined;
  const requestedLocale = params.locale;
  const activeLocale = isValidLocale(requestedLocale) ? requestedLocale : "fr";
  const t = await getTranslations(activeLocale, "contact");
  const homeT = await getTranslations(activeLocale, "home");
  const agentT = await getTranslations(activeLocale, "agent");
  const heroTranslations = {
    "Hero.Title": homeT("Hero.Title"),
    "Hero.CTA": homeT("Hero.CTA"),
    "Hero.SecondaryCTA": homeT("Hero.SecondaryCTA"),
    "Hero.ImageAlt": homeT("Hero.ImageAlt"),
    "Hero.OdooPartnerBadge": homeT("Hero.OdooPartnerBadge"),
    "Hero.OdooBadge": homeT("Hero.OdooBadge"),
    "Hero.ScrollHint": homeT("Hero.ScrollHint"),
  };
  const heroFacts = [
    {
      label: homeT("Hero.Facts.Implantation.Label") as string,
      value: homeT("Hero.Facts.Implantation.Value") as string,
      sub: homeT("Hero.Facts.Implantation.Sub") as string,
    },
    {
      label: homeT("Hero.Facts.Expertises.Label") as string,
      value: homeT("Hero.Facts.Expertises.Value") as string,
      sub: homeT("Hero.Facts.Expertises.Sub") as string,
    },
    {
      label: homeT("Hero.Facts.Solutions.Label") as string,
      value: homeT("Hero.Facts.Solutions.Value") as string,
      sub: homeT("Hero.Facts.Solutions.Sub") as string,
    },
  ];
  const localePrefix = `/${activeLocale}`;
  // Choose a stable hero image index per request to avoid hydration mismatch
  const indexSeed = (nonce || `${Date.now()}`)
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const heroIndex = indexSeed % 9; // there are 9 service hero images

  const trustItems = [
    {
      title: homeT("Trust.Sofit.Title") as string,
      description: homeT("Trust.Sofit.Description") as string,
      featured: true,
    },
    {
      title: homeT("Trust.Odoo.Title") as string,
      description: homeT("Trust.Odoo.Description") as string,
      odoo: true,
    },
    {
      title: homeT("Trust.Gaap.Title") as string,
      description: homeT("Trust.Gaap.Description") as string,
    },
  ];
  // Direct answer under the H1: the approved identity sentence
  // (src/lib/entity-summary.ts), followed by the two hero CTAs.
  const directAnswer = homeDirectAnswer(activeLocale);

  return (
    <div className="mx-auto w-full pb-4">
      <section id="hero">
        <Hero
          locale={activeLocale}
          heroIndex={heroIndex}
          translations={heroTranslations}
          facts={heroFacts}
          directAnswer={directAnswer}
        />
      </section>
      <section
        id="affiliations"
        className="mx-auto w-full max-w-[1240px] border-y border-border/50 px-5 py-8 sm:px-8 sm:py-10"
        aria-labelledby="affiliations-title"
      >
        <div className="grid items-start gap-8 sm:grid-cols-[auto_repeat(3,1fr)] sm:items-center sm:gap-10">
          <p
            id="affiliations-title"
            className="font-mono text-[10px] uppercase leading-5 tracking-[0.14em] text-muted-foreground sm:max-w-[100px]"
          >
            {homeT("Trust.Eyebrow") as string}
          </p>
          <ul className="col-span-3 grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-8">
            {trustItems.map((item) => (
              <li key={item.title} className="flex flex-col gap-1.5">
                <p
                  className={`text-[17px] font-semibold tracking-[-0.02em] leading-tight ${
                    item.odoo
                      ? "text-odoo"
                      : item.featured
                        ? "text-brand-hover dark:text-brand"
                        : "text-foreground"
                  }`}
                >
                  {item.odoo ? (
                    <a href={odooListing} className="underline underline-offset-4">{item.title} ↗</a>
                  ) : item.title}
                </p>
                <p className="text-[13px] leading-[1.55] text-muted-foreground">
                  {item.description}
                </p>
              </li>
            ))}
          </ul>
        </div>
        <a className="mt-5 inline-block text-sm underline underline-offset-4" href={zefixEntry}>
          {arkOrganization.legalName} · {arkOrganization.taxID} · Zefix
        </a>
      </section>
      {/* Services, FAQ and Testimonials carry their own section id. */}
      <Services locale={activeLocale} />
      <section
        id="instant-quote"
        className="mx-auto w-full max-w-[900px] px-5 py-10 sm:px-8"
      >
        <CtaBanner
          variant="warm"
          className="rounded-[28px] p-6 sm:p-8"
          eyebrow={agentT("Title") as string}
          title={agentT("Lead.Title") as string}
          description={`${agentT("Subtitle") as string} ${agentT("Intro") as string}`}
          icon={
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
              <Lightning className="size-4" weight="fill" aria-hidden="true" />
            </span>
          }
          primary={{
            href: `${localePrefix}/agent/`,
            label: homeT("Hero.SecondaryCTA") as string,
            cta: "home_agent_banner",
          }}
        />
      </section>
      {/* Rendered on the server (#14): the text, the FAQ answers matching the
          FAQPage JSON-LD and the reviews are in the HTML, without JavaScript. */}
      <section id="about">
        <About />
      </section>
      <FAQ />
      <Testimonials />
      {/* Closing call to action, server-rendered: the former client-only
          form left an empty placeholder until its script ran (cookies
          refused, slow JS). The form lives on the contact page. */}
      <section id="contact" className="mx-auto w-full max-w-[900px] px-5 pb-12 sm:px-8">
        <CtaBanner
          variant="warm"
          className="rounded-[28px] p-6 sm:p-8"
          title={t("Title") as string}
          description={t("Subtitle") as string}
          primary={{
            href: `${localePrefix}/contact/`,
            label: homeT("Hero.CTA") as string,
            locale: activeLocale,
            cta: "home_contact_primary",
          }}
          secondary={{
            href: `${localePrefix}/agent/`,
            label: homeT("Hero.SecondaryCTA") as string,
            locale: activeLocale,
            cta: "home_contact_secondary",
          }}
        />
      </section>
    </div>
  );
}
