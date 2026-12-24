import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { getImmigrationCaseStudies } from "./caseStudies";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { buildServiceSchema } from "@/src/lib/structuredData";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { localizePath } from "@/src/lib/paths";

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
    "/services/immigration"
  );
}

const ImmigrationPage = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const baseUrl = "https://ark-fid.ch";
  const localePrefix = params.locale ? `/${params.locale}` : "";
  const locale = params.locale as Locale;
  const tNav = await getTranslations(locale, "navbar");
  const tService = await getTranslations(locale, "immigration");

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: (tNav("Services") as string) || "Services",
        item: `${baseUrl}${localePrefix}/services/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name:
          (tService("Hero.Title") as string) ||
          "Immigration & work permits",
        item: `${baseUrl}/${params.locale}${localizePath(
          "/services/immigration",
          locale
        )}/`,
      },
    ],
  } as const;

  const serviceJsonLd = buildServiceSchema({
    name:
      (tService("Hero.Title") as string) || "Immigration & work permits",
    description:
      (tService("Hero.Description") as string) ||
      "Immigration support for Swiss residence and work permits, including ANobAG cases.",
    serviceType: "Immigration services",
    url: `${baseUrl}/${params.locale}${localizePath(
      "/services/immigration",
      locale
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
      config={SERVICE_PAGES["immigration"]}
      locale={params.locale as Locale}
      jsonLd={[breadcrumbJsonLd, serviceJsonLd]}
      breadcrumbLabel={((tService("Hero.Title") as string) || "Immigration & work permits") as string}
      caseStudies={getImmigrationCaseStudies(params.locale as Locale)}
    />
  );
};

export default ImmigrationPage;
