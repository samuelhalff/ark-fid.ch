import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { getTaxCaseStudies } from "./caseStudies";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { buildServiceSchema } from "@/src/lib/structuredData";
import { localizePath } from "@/src/lib/paths";
import { getInternationalTaxFaq } from "./internationalTaxFaq";

export const runtime = "nodejs";
export const revalidate = false;

export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;

  const {
    locale
  } = params;

  return await generateMetadataForPage(locale as Locale, "/services/taxes");
}

const Taxes = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const baseUrl = "https://ark-fid.ch";
  const localePrefix = params.locale ? `/${params.locale}` : "";
  const tNav = await getTranslations(params.locale as Locale, "navbar");
  const tService = await getTranslations(params.locale as Locale, "taxes");
  const internationalTaxFaq = getInternationalTaxFaq(params.locale as Locale);
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: tNav("Services") as string,
        item: `${baseUrl}${localePrefix}/services/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: (tNav("TaxesCompanyPersonal.Title") as string) || "Taxes",
        item: `${baseUrl}/${params.locale}${localizePath(
          "/services/taxes",
          params.locale as Locale
        )}/`,
      },
    ],
  } as const;
  const serviceJsonLd = buildServiceSchema({
    name:
      (tService("Hero.Title") as string) ||
      (tNav("TaxesCompanyPersonal.Title") as string) ||
      "Taxes",
    description:
      (tService("Hero.Description") as string) ||
      "Tax advisory and VAT compliance for companies and individuals.",
    serviceType: "Tax",
    url: `${baseUrl}/${params.locale}${localizePath(
      "/services/taxes",
      params.locale as Locale
    )}/`,
    areaServed: ["Geneva", "Lausanne", "Romandy", "Switzerland"],
    provider: {
      name: "Ark Fiduciaire",
      url: baseUrl,
      logo: `${baseUrl}/assets/arkfid--color.svg`,
    },
  });

  return (
    <ServicePageTemplate
      config={SERVICE_PAGES["taxes"]}
      locale={params.locale as Locale}
      jsonLd={[breadcrumbJsonLd, serviceJsonLd]}
      breadcrumbLabel={((tNav("TaxesCompanyPersonal.Title") as string) || "Taxes") as string}
      caseStudies={getTaxCaseStudies(params.locale as Locale)}
      faq={internationalTaxFaq}
    />
  );
};

export default Taxes;
