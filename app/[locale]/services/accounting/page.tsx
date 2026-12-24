import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { getAccountingCaseStudies } from "./caseStudies";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import {
  arkEntityIds,
  buildOfferNode,
  buildServiceSchema,
  getArkServiceEntityId,
} from "@/src/lib/structuredData";
import { localizePath } from "@/src/lib/paths";

export const runtime = "nodejs";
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

  return await generateMetadataForPage(
    locale as Locale,
    "/services/accounting"
  );
}

const Accounting = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const baseUrl = "https://ark-fid.ch";
  const localePrefix = params.locale ? `/${params.locale}` : "";
  const tNav = await getTranslations(params.locale as Locale, "navbar");
  const tService = await getTranslations(params.locale as Locale, "accounting");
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
        name: (tNav("Accounting.Title") as string) || "Accounting",
        item: `${baseUrl}/${params.locale}${localizePath(
          "/services/accounting",
          params.locale as Locale
        )}/`,
      },
    ],
  } as const;
  const serviceJsonLd = buildServiceSchema({
    id: getArkServiceEntityId("accounting"),
    name:
      (tService("Hero.Title") as string) ||
      (tNav("Accounting.Title") as string) ||
      "Accounting",
    description:
      (tService("Hero.Description") as string) ||
      "Accounting and reporting services for SMEs in Geneva and French-speaking Switzerland.",
    serviceType: "Accounting",
    url: `${baseUrl}/${params.locale}${localizePath(
      "/services/accounting",
      params.locale as Locale
    )}/`,
    schemaType: "AccountingService",
    areaServed: [
      { "@id": arkEntityIds.areaGeneva },
      { "@type": "Country", name: "Switzerland" },
    ],
    provider: {
      "@id": arkEntityIds.organization,
    },
    // Price shown on this page (hero and typical situations): src/lib/offers.ts.
    offers: buildOfferNode("accountingStarter", params.locale as Locale),
  });

  return (
    <ServicePageTemplate
      config={SERVICE_PAGES["accounting"]}
      locale={params.locale as Locale}
      jsonLd={[breadcrumbJsonLd, serviceJsonLd]}
      breadcrumbLabel={((tNav("Accounting.Title") as string) || "Accounting") as string}
      caseStudies={getAccountingCaseStudies(params.locale as Locale)}
    />
  );
};

export default Accounting;
