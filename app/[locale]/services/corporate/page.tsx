import ModelesLink from "@/src/components/site/modeles-link";
import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { buildServiceSchema } from "@/src/lib/structuredData";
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

  return await generateMetadataForPage(locale as Locale, "/services/corporate");
}

const Corporate = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const baseUrl = "https://ark-fid.ch";
  const tNav = await getTranslations(params.locale as Locale, "navbar");
  const tService = await getTranslations(params.locale as Locale, "corporate");
  const serviceJsonLd = buildServiceSchema({
    name:
      (tService("Hero.Title") as string) ||
      (tNav("CorporateServices.Title") as string) ||
      "Corporate",
    description:
      (tService("Hero.Description") as string) ||
      "Corporate administration and governance services in Switzerland.",
    serviceType: "Corporate",
    url: `${baseUrl}/${params.locale}${localizePath(
      "/services/corporate",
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
      related={<ModelesLink locale={params.locale as Locale} className="my-10" />}
      config={SERVICE_PAGES["corporate"]}
      locale={params.locale as Locale}
      jsonLd={[serviceJsonLd]}
      breadcrumbLabel={((tNav("CorporateServices.Title") as string) || "Corporate") as string}
    />
  );
};

export default Corporate;
