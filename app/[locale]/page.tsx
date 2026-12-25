import { type Metadata } from "next";
import { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import Hero from "@/app/[locale]/home/components/hero";
import Services from "@/app/[locale]/home/components/services";
import About from "@/app/[locale]/home/components/about";
import FAQ from "@/app/[locale]/home/components/faq";
import Testimonials from "@/app/[locale]/home/components/testimonials";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, isValidLocale } from "@/src/lib/i18n";
import ContactForm from "@/src/components/ui/lazy-contact-form";
import { EstimateScope } from "@/src/components/agent/estimate-scope";
import EstimateExample from "@/src/components/agent/estimate-example";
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
  const requestedLocale = params.locale;
  const activeLocale = isValidLocale(requestedLocale) ? requestedLocale : "fr";
  const t = await getTranslations(activeLocale, "contact");
  const homeT = await getTranslations(activeLocale, "home");
  const agentT = await getTranslations(activeLocale, "agent");
  const heroTranslations = {
    "Hero.Title": homeT("Hero.Title"),
    "Hero.CTA": agentT("Request"),
    "Hero.SecondaryCTA": agentT("Action"),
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
  const tFooter = await getTranslations(activeLocale, "footer");
  const strings = buildContactFormStrings(activeLocale, t, tFooter);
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
          translations={heroTranslations}
          facts={heroFacts}
          directAnswer={directAnswer}
          offer={<EstimateExample locale={activeLocale} />}
          estimate={<EstimateScope locale={activeLocale} />}
        />
      </section>
      <Services locale={activeLocale} />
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
      {/* Rendered on the server (#14): the text, the FAQ answers matching the
          FAQPage JSON-LD and the reviews are in the HTML, without JavaScript. */}
      <section id="about">
        <About />
      </section>
      <FAQ />
      <Testimonials />
      <section id="contact" className="mx-auto w-full max-w-3xl scroll-mt-24 px-5 pb-12 sm:px-8">
        <ContactForm locale={activeLocale} strings={{ ...strings, title: agentT("Request") }} />
      </section>
    </div>
  );
}
