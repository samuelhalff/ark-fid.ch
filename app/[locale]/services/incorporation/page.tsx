import ModelesLink from "@/src/components/site/modeles-link";
import ServicePageTemplate from "@/src/components/service/service-page-template";
import { SERVICE_PAGES } from "@/src/lib/service-pages";
import { Metadata } from "next";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import {
  buildHowTo,
  buildArkServicePageSchema,
} from "@/src/lib/structuredData";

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
    "/services/incorporation"
  );
}

const Incorporation = async (props: { params: Promise<{ locale: string }> }) => {
  const params = await props.params;
  const tNav = await getTranslations(params.locale as Locale, "navbar");
  const tService = await getTranslations(
    params.locale as Locale,
    "incorporation"
  );
  const howToJsonLd = buildHowTo({
    name: "Créer une société à Genève - Étapes",
    description:
      "Processus détaillé des principales étapes pour constituer une entreprise à Genève, de l'analyse initiale aux affiliations sociales.",
    totalTime: "P1M", // Durée globale indicative (1 mois)
    tools: [
      "Modèle de statuts",
      "Outil de planification financière",
      "Accès eGov / Registre du commerce",
    ],
    supplies: [
      "Capital libéré (numéraire)",
      "Pièces d'identité des fondateurs",
      "Attestation bancaire de blocage du capital",
      "Adresse de siège social",
    ],
    steps: [
      {
        name: "Analyse de la forme juridique",
        text: "Comparer SA, Sàrl ou entreprise individuelle selon responsabilité, fiscalité, capital et gouvernance.",
        estimatedTime: "PT2H",
      },
      {
        name: "Planification du capital & statuts",
        text: "Rédiger les statuts (objet, capital, actions/parts, gouvernance) et définir la répartition du capital.",
        estimatedTime: "P2D",
      },
      {
        name: "Dépôt du capital et authentification",
        text: "Déposer le capital auprès d'une banque ou notaire, obtenir l'attestation et signer l'acte constitutif.",
        estimatedTime: "P3D",
      },
      {
        name: "Dossier Registre du commerce",
        text: "Compiler statuts signés, attestations, formulaires RC et pièces d'identité puis déposer électroniquement ou physiquement.",
        estimatedTime: "P5D",
      },
      {
        name: "Affiliations TVA & assurances sociales",
        text: "Évaluer l'assujettissement TVA, s'enregistrer si seuil atteint, puis affilier employés (AVS, LPP, LAA).",
        estimatedTime: "P10D",
      },
      {
        name: "Mise en place comptable & outils",
        text: "Configurer le plan comptable, l'outil de facturation et les contrôles internes de base.",
        estimatedTime: "P7D",
      },
    ],
  });

  // Service entity (same @id as the site-wide graph) with the offers shown on this page.
  const serviceJsonLd = buildArkServicePageSchema(
    "incorporation",
    params.locale,
    (tService("Hero.Description") as string) ||
      "Company incorporation and registration assistance in Switzerland.",
  );

  return (
    <ServicePageTemplate
      related={<ModelesLink locale={params.locale as Locale} className="my-10" />}
      config={SERVICE_PAGES["incorporation"]}
      locale={params.locale as Locale}
      jsonLd={[howToJsonLd, serviceJsonLd]}
      breadcrumbLabel={((tNav("Incorporation.Title") as string) || "Incorporation") as string}
    />
  );
};

export default Incorporation;
