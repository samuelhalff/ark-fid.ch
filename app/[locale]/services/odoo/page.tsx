import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import {
  buildArkServicePageSchema,
} from "@/src/lib/structuredData";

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

  return await generateMetadataForPage(locale as Locale, "/services/odoo");
}

const Odoo = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const tService = await getTranslations(params.locale as Locale, "odoo");
  // Service entity (same @id as the site-wide graph) with the offers shown on this page.
  const serviceJsonLd = buildArkServicePageSchema(
    "odoo",
    params.locale,
    (tService("Hero.Description") as string) ||
      "Odoo implementation aligned to Swiss standards.",
  );

  return (
    <ServicePageTemplate
      config={SERVICE_PAGES["odoo"]}
      locale={params.locale as Locale}
      jsonLd={[serviceJsonLd]}
      breadcrumbLabel={("Odoo") as string}
    />
  );
};

export default Odoo;
