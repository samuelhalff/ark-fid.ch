import type { ReactNode } from "react";
import { servicePriceCard } from "@/src/lib/agent/fees";
import { headers } from "next/headers";
import StructuredData from "@/src/components/seo/StructuredData";
import { FaqSection } from "@/src/components/site/page-faq";
import CaseStudiesSection, { type CaseStudyCard } from "@/src/components/site/case-studies-section";
import Breadcrumbs, { serviceCrumbs } from "@/src/components/site/breadcrumbs";
import ServiceTypicalSituations from "@/src/components/ui/service-typical-situations";
import ServiceRelatedArticles from "@/src/components/ui/service-related-articles";
import ServiceExpertBanner from "@/src/components/ui/service-expert-banner";
import GoogleReviewsBadge from "@/src/components/ui/google-reviews-badge";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { getPageFaq, type PageFaq } from "@/src/lib/page-faq";
import { getOfferScope, offerStatement, scopeSentence } from "@/src/lib/offers";
import { localizePath } from "@/src/lib/paths";
import {
  AUDIENCE_TITLE,
  dedupeLongForm,
  readLongFormSections,
  type ServicePageConfig,
} from "@/src/lib/service-pages";
import ServiceHero, { type HeroFacts } from "./service-hero";
import ServiceScope from "./service-scope";
import OfferScope, { offerScopeId } from "./offer-scope";
import ServiceLongForm from "./service-longform";
import ServiceReferences from "./service-references";
import { text } from "./text";

type Props = {
  config: ServicePageConfig;
  locale: Locale;
  /** JSON-LD nodes of the page (Service, HowTo…), built by the route; the BreadcrumbList comes with the visible breadcrumb. */
  jsonLd: Record<string, unknown>[];
  /** Current page label of the visible breadcrumb. */
  breadcrumbLabel: string;
  caseStudies?: { title: string; intro: string; cases: CaseStudyCard[] };
  /** FAQ entries when they do not come from the namespace "Faq" key. */
  faq?: PageFaq & { intro?: string };
  /** Short related block shown before the FAQ (e.g. the free templates). */
  related?: ReactNode;
};

/**
 * One template for the 11 service pages, each fact said once, blocks in a
 * fixed order: hero (actions, price and scope on offer
 * pages, then audience and next step) → breadcrumb (visible and JSON-LD from
 * one array) → what the price includes (offer pages) → scope and deliverables →
 * typical situations (illustrative) → onboarding,
 * process and costs → evidence (Google rating) → FAQ (visible and FAQPage from
 * the same entries) → related reading → one closing call to action.
 * Everything is server-rendered.
 */
export default async function ServicePageTemplate({
  config,
  locale,
  jsonLd,
  breadcrumbLabel,
  caseStudies,
  faq: faqOverride,
  related,
}: Props) {
  const nonce = (await headers()).get("x-nonce") || undefined;
  const t = await getTranslations(locale, config.namespace);
  const tNav = await getTranslations(locale, "navbar");
  const agent = await getTranslations(locale, "agent");
  const tContact = await getTranslations(locale, "contact");
  const localePrefix = `/${locale}`;

  const longForm = readLongFormSections(t("Presentation.LongFormSections"));
  const audienceSection = longForm.find((s) => AUDIENCE_TITLE.test(s.title));
  const audience = audienceSection
    ? { label: audienceSection.title, text: audienceSection.paragraphs[0] }
    : undefined;
  // The Starter statement already lists every inclusion, exclusion and fee.
  const fullScopeInHero = config.offer === "accountingStarter";
  const offerScope = config.offer && !fullScopeInHero ? getOfferScope(config.namespace, locale) : null;
  const card = servicePriceCard(config);
  const facts: HeroFacts = {
    audience,
    estimate: agent(
      card === "payroll"
        ? "PayrollGuidance"
        : card
          ? "Guidance"
          : config.namespace === "outsourcing"
            ? "OutsourcingGuidance" // payroll has a published price (r12)
            : "Tailored",
    ),
    price: config.offer
      ? text(t, "TypicalSituations.PriceNote") || offerStatement(config.offer, locale)
      : undefined,
    priceId: fullScopeInHero ? offerScopeId(config.namespace) : undefined,
    priceScope: offerScope
      ? {
          text: scopeSentence(config.namespace, "excluded", locale),
          linkLabel: offerScope.title,
          href: `#${offerScopeId(config.namespace)}`,
        }
      : undefined,
    nextStep: text(tContact, "Subtitle") || undefined,
  };
  const crumbs = serviceCrumbs(
    locale,
    { home: text(tNav, "Home") || "Home", services: text(tNav, "Services") || "Services" },
    { name: breadcrumbLabel, path: `${localePrefix}${localizePath(config.basePath, locale)}/` },
  );
  const approach = dedupeLongForm(longForm, audience ? [audience.text] : []);
  const faq = faqOverride ?? getPageFaq(locale, config.namespace);

  return (
    <div>
      <StructuredData nonce={nonce} data={jsonLd} />
      <ServiceHero
        config={config}
        locale={locale}
        t={t}
        agent={agent}
        facts={facts}
      />
      <Breadcrumbs
        items={crumbs}
        nonce={nonce}
        className="mx-auto mb-6 mt-4 w-full max-w-[1240px] px-5 sm:px-8"
      />
      <div data-service-content className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8 lg:py-12">
        <div className="space-y-10 lg:space-y-14">
          {!fullScopeInHero && config.offer ? <OfferScope ns={config.namespace} locale={locale} /> : null}
          <ServiceScope config={config} locale={locale} t={t} />
          <ServiceTypicalSituations locale={locale} ns={config.namespace} />
          {caseStudies ? (
            <CaseStudiesSection
              title={caseStudies.title}
              intro={caseStudies.intro}
              locale={locale}
              cases={caseStudies.cases}
            />
          ) : null}
          <ServiceLongForm title={text(t, "Presentation.LongFormTitle")} sections={approach} />
          <div className="flex justify-center">
            <GoogleReviewsBadge locale={locale} />
          </div>
        </div>
      </div>
      {related ? <div className="mx-auto max-w-[1200px] px-6">{related}</div> : null}
      {faq ? <FaqSection faq={faq} intro={faqOverride?.intro} /> : null}
      <div className="mx-auto w-full max-w-[1240px] px-5 pb-12 sm:px-8 lg:pb-16">
        <div className="space-y-10 lg:space-y-14">
          <ServiceRelatedArticles locale={locale} servicePath={config.basePath} />
          <ServiceReferences service={config.id} locale={locale} />
          <ServiceExpertBanner
            locale={locale}
            service={config.id}
            className=""
            title={text(t, "Presentation.CalloutTitle") || undefined}
            description={text(t, "Presentation.CalloutText") || text(tContact, "Form.MessageHelp")}
            primaryLabel={agent("WrittenOffer")}
          />
        </div>
      </div>
    </div>
  );
}
