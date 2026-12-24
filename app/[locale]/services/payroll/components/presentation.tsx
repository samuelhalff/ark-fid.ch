import { CheckCircle as Check } from "@phosphor-icons/react/dist/ssr";
import { getTranslations, getCurrentLocale, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import { Suspense } from "react";
import dynamic from "next/dynamic";
import ServiceLongForm from "@/src/components/ui/service-longform";
import ServiceTypicalSituations from "@/src/components/ui/service-typical-situations";
import ServiceRelatedArticles from "@/src/components/ui/service-related-articles";
import ServiceExpertBanner from "@/src/components/ui/service-expert-banner";
import GoogleReviewsBadge from "@/src/components/ui/google-reviews-badge";
import CaseStudiesSection from "@/src/components/site/case-studies-section";
import { getPayrollCaseStudies } from "../caseStudies";
const ServicesListServer = dynamic(
  () => import("@/src/components/ui/services-list-server"),
);
const PayrollPresentation = async () => {
  const locale: Locale = await getCurrentLocale();
  const t = await getTranslations(locale, "payroll");
  const title = (t("Presentation.Title") as string) || "Payroll Presentation";
  const subtitle = (t("Presentation.Subtitle") as string) || "Professional Payroll services";
  const intro = (t("Presentation.Intro") as unknown as string[]) || [
    "We provide comprehensive payroll services to ensure your employees are paid accurately and on time.",
    "Our expert team handles all aspects of payroll processing, from salary calculations to tax deductions and compliance reporting.",
  ];
  const strengths = (t("Presentation.Strengths") as unknown as Array<{ Title: string; Desc: string }>) || [
    { Title: "Accuracy and reliability", Desc: "Precise calculations and timely payroll processing." },
    { Title: "Compliance expertise", Desc: "Full adherence to Swiss employment and tax laws." },
    { Title: "Confidential handling", Desc: "Secure and confidential management of sensitive data." },
  ];
  const services = (t("Presentation.Services") as unknown as string[]) || [
    "Service 1: Description",
    "Service 2: Description",
    "Service 3: Description",
    "Service 4: Description",
  ];
  const caseStudies = getPayrollCaseStudies(locale);
  return (
    <section data-service-content className="w-full px-5 py-12 sm:px-8 lg:py-16">
      <div className="mx-auto w-full max-w-[1240px]">
        <h2 className="mb-6 max-w-[18ch] text-4xl font-semibold leading-[1.05] tracking-tight text-foreground sm:text-5xl">
          {tidyTitle(title)}
        </h2>
          <h2 className="text-xl xs:text-2xl md:text-2xl font-bold mb-8 md:leading-[2rem] tracking-tight">
          {tidyTitle(subtitle)}
          </h2>
        <div className="text-left w-full">
          <div className="mb-12 max-w-3xl space-y-6">
            {intro.map((text, idx) => (
              <p key={idx} className="mb-8 text-base leading-8 text-muted-foreground sm:text-lg">{text}</p>
            ))}
          </div>
          <div className="space-y-16">
            <section>
              <h3 className="text-xl xs:text-2xl md:text-2xl font-bold mb-8 md:leading-[2rem] tracking-tight">{tidyTitle(((t("Presentation.StrengthsTitle") as string) || "Our Strengths"))}</h3>
              <div className="space-y-4 mb-8">
                {strengths.map((item, index) => (
                  <div key={index} className="flex items-start gap-4 px-6 py-4 rounded-lg bg-primary/5 mb-4">
                    <Check className="text-brand mt-1 min-w-[20px]" />
                    <div>
                      <span className="font-semibold block text-lg mb-2">{item.Title}</span>
                      <span className="text-base leading-relaxed">{item.Desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3 className="text-xl xs:text-2xl md:text-2xl font-bold mb-8 md:leading-[2rem] tracking-tight">{tidyTitle(((t("Presentation.ServicesTitle") as string) || "Services"))}</h3>
              <Suspense
                fallback={
                  <div className="space-y-4">
                    <div className="h-24 rounded-lg bg-muted/40" />
                    <div className="h-24 rounded-lg bg-muted/40" />
                    <div className="h-24 rounded-lg bg-muted/40" />
                  </div>
                }
              >
                <ServicesListServer
                  ns="payroll"
                  translationKey="Presentation.Services"
                  fallbackText={services}
                  className="space-y-6"
                  locale={locale}
                />
              </Suspense>
            </section>
            <ServiceTypicalSituations locale={locale} ns="payroll" />
            <ServiceLongForm t={t} locale={locale} service="payroll" />
            <ServiceRelatedArticles locale={locale} servicePath="/services/payroll" />
            <CaseStudiesSection
              title={caseStudies.title}
              intro={caseStudies.intro}
              locale={locale}
              cases={caseStudies.cases}
            />
            <div className="flex justify-center">
              <GoogleReviewsBadge locale={locale} />
            </div>
            <ServiceExpertBanner locale={locale} service="payroll" />
          </div>
        </div>
      </div>
    </section>
  );
};
export default PayrollPresentation;
