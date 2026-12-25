import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import {
  buildArkServicePageSchema,
} from "@/src/lib/structuredData";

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
  const tNav = await getTranslations(params.locale as Locale, "navbar");
  const tService = await getTranslations(params.locale as Locale, "accounting");
  // Service entity (same @id as the site-wide graph) with the offers shown on this page.
  const serviceJsonLd = buildArkServicePageSchema(
    "accounting",
    params.locale,
    (tService("Hero.Description") as string) ||
      "Accounting and reporting services for SMEs in Geneva and French-speaking Switzerland.",
  );

  return (
    <ServicePageTemplate
      config={SERVICE_PAGES["accounting"]}
      locale={params.locale as Locale}
      jsonLd={[serviceJsonLd]}
      breadcrumbLabel={((tNav("Accounting.Title") as string) || "Accounting") as string}
    />
  );
};

export default Accounting;
