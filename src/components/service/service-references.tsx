import type { Locale } from "@/src/lib/i18n";
import type { ServicePageConfig } from "@/src/lib/service-pages";

type Localized = Record<Locale, string>;
type Reference = { href: string; label: Localized };

const vat: Reference = {
  href: "https://www.estv.admin.ch/fr/assujettissement-a-la-tva",
  label: { fr: "AFC — Assujettissement à la TVA", en: "FTA — VAT liability", de: "ESTV — Mehrwertsteuerpflicht", es: "AFC — Sujeción al IVA", pt: "AFC — Sujeição ao IVA" },
};
const corporateTax: Reference = {
  href: "https://www.ge.ch/impot-societes",
  label: { fr: "Canton de Genève — Impôt sur les sociétés", en: "Canton of Geneva — Corporate tax", de: "Kanton Genf — Unternehmenssteuer", es: "Cantón de Ginebra — Impuesto sobre sociedades", pt: "Cantão de Genebra — Imposto sobre sociedades" },
};
const social: Reference = {
  href: "https://www.ahv-iv.ch/fr/M%C3%A9mentos/Cotisations-AVS-AI-APG-AC",
  label: { fr: "Centre d’information AVS/AI — Mémentos sur les cotisations", en: "AHV/IV information centre — Contribution guidance", de: "AHV/IV-Informationsstelle — Merkblätter zu Beiträgen", es: "Centro de información AVS/AI — Guías de cotizaciones", pt: "Centro de informação AVS/AI — Guias de contribuições" },
};
const withholding: Reference = {
  href: "https://www.ge.ch/impot-source-employeurs-assureurs-dpis",
  label: { fr: "Canton de Genève — Impôt à la source pour les employeurs", en: "Canton of Geneva — Withholding tax for employers", de: "Kanton Genf — Quellensteuer für Arbeitgeber", es: "Cantón de Ginebra — Retención fiscal para empleadores", pt: "Cantão de Genebra — Imposto na fonte para empregadores" },
};
const register: Reference = {
  href: "https://www.ge.ch/recherche-entreprises-dans-registre-du-commerce-geneve",
  label: { fr: "Canton de Genève — Recherche au registre du commerce", en: "Canton of Geneva — Commercial register search", de: "Kanton Genf — Handelsregistersuche", es: "Cantón de Ginebra — Búsqueda en el registro mercantil", pt: "Cantão de Genebra — Pesquisa no registo comercial" },
};
const registration: Reference = {
  href: "https://www.ge.ch/inscrire-au-registre-du-commerce-actualiser-ses-donnees/obligation-inscrire",
  label: { fr: "Canton de Genève — Obligation d’inscription au registre du commerce", en: "Canton of Geneva — Commercial register registration", de: "Kanton Genf — Pflicht zur Handelsregistereintragung", es: "Cantón de Ginebra — Inscripción en el registro mercantil", pt: "Cantão de Genebra — Inscrição no registo comercial" },
};
const permits: Reference = {
  href: "https://www.ge.ch/demander-permis-resider-travailler-geneve",
  label: { fr: "Canton de Genève — Permis de séjour et de travail", en: "Canton of Geneva — Residence and work permits", de: "Kanton Genf — Aufenthalts- und Arbeitsbewilligungen", es: "Cantón de Ginebra — Permisos de residencia y trabajo", pt: "Cantão de Genebra — Autorizações de residência e trabalho" },
};

const references: Partial<Record<ServicePageConfig["id"], Reference[]>> = {
  accounting: [vat, corporateTax],
  taxes: [corporateTax, vat, withholding],
  payroll: [social, withholding],
  outsourcing: [social, withholding],
  incorporation: [registration, register, vat],
  corporate: [registration, register],
  domiciliation: [registration, register],
  immigration: [permits, social],
};

const titles: Localized = {
  fr: "Sources officielles utiles",
  en: "Useful official sources",
  de: "Nützliche offizielle Quellen",
  es: "Fuentes oficiales útiles",
  pt: "Fontes oficiais úteis",
};

export default function ServiceReferences({ service, locale }: { service: ServicePageConfig["id"]; locale: Locale }) {
  const sources = references[service];
  if (!sources?.length) return null;
  return (
    <section aria-labelledby="service-official-sources" className="border-t border-current/15 pt-6">
      <h2 id="service-official-sources" className="mb-3 text-xl font-semibold">{titles[locale]}</h2>
      <ul className="space-y-2 text-sm sm:text-base">
        {sources.map((source) => (
          <li key={source.href}>
            <a href={source.href} className="inline-block py-1 underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
              {source.label[locale]}{locale !== "fr" ? " (FR)" : ""}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
