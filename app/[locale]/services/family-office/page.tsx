import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { localizePath } from "@/src/lib/paths";
import { buildServiceSchema } from "@/src/lib/structuredData";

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

  return await generateMetadataForPage(
    locale as Locale,
    "/services/family-office"
  );
}

const FamilyOffice = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const baseUrl = "https://ark-fid.ch";
  const locale = params.locale as Locale;
  const tFamily = await getTranslations(locale, "family-office");
  const tService = await getTranslations(locale, "family-office");
  const serviceJsonLd = buildServiceSchema({
    name:
      (tFamily("Breadcrumb.Label") as string) ||
      (tFamily("Hero.Title") as string) ||
      "Family office",
    description:
      (tService("Hero.Description") as string) ||
      "Swiss family office advisory for governance and structuring.",
    serviceType: "Family office",
    url: `${baseUrl}/${params.locale}${localizePath(
      "/services/family-office",
      params.locale as Locale
    )}/`,
    areaServed: ["Geneva", "Romandy", "Switzerland"],
    provider: {
      name: "Ark Fiduciaire",
      url: baseUrl,
      logo: `${baseUrl}/assets/arkfid--color.svg`,
    },
  });

  return (
    <ServicePageTemplate
      config={SERVICE_PAGES["family-office"]}
      locale={params.locale as Locale}
      jsonLd={[serviceJsonLd]}
      breadcrumbLabel={((tFamily("Breadcrumb.Label") as string) || (tFamily("Hero.Title") as string) || "Family office") as string}
    />
  );
};

export default FamilyOffice;
