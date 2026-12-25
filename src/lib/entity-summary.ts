// Approved identity sentence (docs/principes-seo-geo.md), same wording as
// the JSON-LD, llms.txt and the about page. Reused word for word as the
// direct answer under the H1 of the key pages (src/components/site/direct-answer.tsx).
export const ENTITY_SUMMARY: Record<string, string> = {
  fr: "Ark Fiduciaire est une fiduciaire genevoise qui tient la comptabilité, la fiscalité, les salaires et l'administration des PME, des fondateurs et des particuliers en Suisse.",
  en: "Ark Fiduciaire is a Geneva fiduciary firm that handles accounting, tax, payroll and administration for SMEs, founders and private individuals in Switzerland.",
  de: "Ark Fiduciaire ist ein Genfer Treuhandunternehmen, das die Buchhaltung, die Steuern, die Löhne und die Administration von KMU, Gründern und Privatpersonen in der Schweiz übernimmt.",
  es: "Ark Fiduciaire es una fiduciaria ginebrina que lleva la contabilidad, la fiscalidad, las nóminas y la administración de pymes, fundadores y particulares en Suiza.",
  pt: "A Ark Fiduciaire é uma fiduciária de Genebra que cuida da contabilidade, da fiscalidade, dos salários e da administração de PMEs, fundadores e particulares na Suíça.",
};

export function entitySummary(locale: string): string {
  return ENTITY_SUMMARY[locale] ?? ENTITY_SUMMARY.en;
}
