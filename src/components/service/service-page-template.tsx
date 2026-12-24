import { headers } from "next/headers";
import StructuredData from "@/src/components/seo/StructuredData";
import { FaqSection } from "@/src/components/site/page-faq";
import CaseStudiesSection, { type CaseStudyCard } from "@/src/components/site/case-studies-section";
import ServiceTypicalSituations from "@/src/components/ui/service-typical-situations";
import ServiceRelatedArticles from "@/src/components/ui/service-related-articles";
import ServiceExpertBanner from "@/src/components/ui/service-expert-banner";
import GoogleReviewsBadge from "@/src/components/ui/google-reviews-badge";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { getPageFaq, type PageFaq } from "@/src/lib/page-faq";
import { offerSummary } from "@/src/lib/offers";
import {
  AUDIENCE_TITLE,
  dedupeLongForm,
  readLongFormSections,
  type ServicePageConfig,
} from "@/src/lib/service-pages";
import ServiceHero, { type HeroFacts } from "./service-hero";
import ServiceScope from "./service-scope";
import OfferScope from "./offer-scope";
import ServiceLongForm from "./service-longform";
import ServiceMidCta from "./service-mid-cta";
import { text } from "./text";

type Props = {
  config: ServicePageConfig;
  locale: Locale;
  /** JSON-LD nodes of the page (breadcrumbs, Service, HowTo…), built by the route. */
  jsonLd: Record<string, unknown>[];
  /** Current page label of the visible breadcrumb. */
  breadcrumbLabel: string;
  caseStudies?: { title: string; intro: string; cases: CaseStudyCard[] };
  /** FAQ entries when they do not come from the namespace "Faq" key. */
  faq?: PageFaq & { intro?: string };
};

/**
 * One template for the 11 service pages, blocks in a fixed order:
 * hero (direct answer, actions, decision facts) → scope and deliverables →
 * published price and what it includes (offer pages) →
 * typical situations (and anonymised cases) → compact mid-page prompt
 * (same wording and actions as the closing block) → approach and process → proof
 * (Google rating) → FAQ (visible and FAQPage from the same entries) → one
 * closing call to action → related reading. Everything is server-rendered.
 */
export default async function ServicePageTemplate({
  config,
  locale,
  jsonLd,
  breadcrumbLabel,
  caseStudies,
  faq: faqOverride,
}: Props) {
  const nonce = (await headers()).get("x-nonce") || undefined;
  const t = await getTranslations(locale, config.namespace);
  const tNav = await getTranslations(locale, "navbar");
  const tServices = await getTranslations(locale, "services");
  const tContact = await getTranslations(locale, "contact");
  const localePrefix = `/${locale}`;

  const longForm = readLongFormSections(t("Presentation.LongFormSections"));
  const audienceSection = longForm.find((s) => AUDIENCE_TITLE.test(s.title));
  const audience = audienceSection
    ? { label: audienceSection.title, text: audienceSection.paragraphs[0] }
    : undefined;
  const facts: HeroFacts = {
    audience,
    price: config.offer
      ? text(t, "TypicalSituations.PriceNote") || offerSummary(config.offer, locale)
      : undefined,
    nextStep: text(tContact, "Subtitle") || undefined,
  };
  const approach = dedupeLongForm(longForm, audience ? [audience.text] : []);
  const faq = faqOverride ?? getPageFaq(locale, config.namespace);

  return (
    <div>
      <StructuredData nonce={nonce} data={jsonLd} />
      <ServiceHero
        config={config}
        locale={locale}
        t={t}
        instantQuote={text(tServices, "ExpertBanner.SecondaryCTA") || "Get an instant quote"}
        facts={facts}
      />
      <nav aria-label="Breadcrumb" className="mx-auto mb-6 mt-4 w-full max-w-[1240px] px-5 sm:px-8">
        <ol className="flex items-center gap-1 text-sm text-muted-foreground">
          <li>
            <a href={`${localePrefix}/`} className="hover:underline">
              {text(tNav, "Home") || "Home"}
            </a>
          </li>
          <li className="flex items-center gap-1">
            <span className="text-muted-foreground" aria-hidden="true">/</span>
            <a href={`${localePrefix}/services/`} className="hover:underline">
              {text(tNav, "Services") || "Services"}
            </a>
          </li>
          <li className="flex items-center gap-1">
            <span className="text-muted-foreground" aria-hidden="true">/</span>
            <span aria-current="page" className="font-medium text-foreground">
              {breadcrumbLabel}
            </span>
          </li>
        </ol>
      </nav>
      <div data-service-content className="w-full px-5 py-12 sm:px-8 lg:py-16">
        <div className="mx-auto w-full max-w-[1240px] space-y-16">
          <ServiceScope config={config} locale={locale} t={t} />
          {config.offer ? <OfferScope ns={config.namespace} locale={locale} /> : null}
          <ServiceTypicalSituations locale={locale} ns={config.namespace} />
          {caseStudies ? (
            <CaseStudiesSection
              title={caseStudies.title}
              intro={caseStudies.intro}
              locale={locale}
              cases={caseStudies.cases}
            />
          ) : null}
          <ServiceMidCta locale={locale} service={config.id} />
          <ServiceLongForm title={text(t, "Presentation.LongFormTitle")} sections={approach} />
          <div className="flex justify-center">
            <GoogleReviewsBadge locale={locale} />
          </div>
        </div>
      </div>
      {faq ? <FaqSection faq={faq} intro={faqOverride?.intro} /> : null}
      <div className="w-full px-5 pb-12 sm:px-8 lg:pb-16">
        <div className="mx-auto w-full max-w-[1240px] space-y-16">
          <ServiceExpertBanner
            locale={locale}
            service={config.id}
            className=""
            title={text(t, "Presentation.CalloutTitle") || undefined}
            description={text(t, "Presentation.CalloutText") || undefined}
            primaryLabel={text(t, "Presentation.CalloutCTA") || undefined}
          />
          <ServiceRelatedArticles locale={locale} servicePath={config.basePath} />
        </div>
      </div>
    </div>
  );
}
