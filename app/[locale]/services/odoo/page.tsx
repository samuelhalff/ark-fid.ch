import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { localizePath } from "@/src/lib/paths";
import {
  arkEntityIds,
  buildServiceSchema,
  getArkServiceEntityId,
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
  const baseUrl = "https://ark-fid.ch";
  const tService = await getTranslations(params.locale as Locale, "odoo");
  const serviceJsonLd = buildServiceSchema({
    id: getArkServiceEntityId("odoo"),
    name: (tService("Hero.Title") as string) || "Odoo",
    description:
      (tService("Hero.Description") as string) ||
      "Odoo implementation aligned to Swiss standards.",
    serviceType: "Odoo",
    url: `${baseUrl}/${params.locale}${localizePath(
      "/services/odoo",
      params.locale as Locale
    )}/`,
    schemaType: "ProfessionalService",
    areaServed: [
      { "@id": arkEntityIds.areaGeneva },
      { "@type": "Country", name: "Switzerland" },
    ],
    provider: {
      "@id": arkEntityIds.organization,
    },
  });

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
