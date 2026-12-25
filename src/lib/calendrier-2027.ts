// Fiscal and social calendar 2027 (Geneva, Vaud): data and page copy.
// Deadlines come only from data/echeances-2027.json, each with its official
// source; scripts/calendrier/build.mjs validates them and writes the ICS files.
import raw from "@/data/echeances-2027.json";

export type CalLocale = "fr" | "en" | "de";
export const CAL_LOCALES: CalLocale[] = ["fr", "en", "de"];
export const CAL_PATH = "/calendrier-fiscal-social-2027-geneve-vaud";
type L10n = Record<CalLocale, string>;
export type Deadline = {
  id: string;
  date: string;
  recurrence?: { freq: "monthly" | "quarterly"; dates: string[] };
  cantons: ("GE" | "VD")[];
  audience: "employers" | "companies" | "individuals";
  title: L10n;
  rule: L10n;
  sources: { label: string; url: string }[];
};
export const calendar = raw as unknown as { year: number; checked: string; events: Deadline[] };

export const icsPath = (canton: "GE" | "VD", l: CalLocale) => `/assets/calendrier/calendrier-2027-${canton.toLowerCase()}${l === "fr" ? "" : `-${l}`}.ics`;

export const CAL_TEXT = {
  fr: {
    numberLocale: "fr-CH",
    metaTitle: "Calendrier fiscal 2027 Genève et Vaud | Ark Fiduciaire",
    metaDescription:
      "Échéances fiscales et sociales 2027 à Genève et Vaud : impôts, TVA, AVS et impôt à la source, chaque date avec sa source officielle, en ICS et à imprimer.",
    breadcrumb: "Calendrier fiscal et social 2027",
    eyebrow: "Genève et Vaud, entreprises, employeurs et indépendants",
    title: "Calendrier fiscal et social 2027 : Genève et Vaud",
    intro:
      "Les dates limites de 2027 pour les déclarations d'impôt, la TVA et les cotisations AVS, avec pour chacune le texte officiel dont elle est tirée. À importer dans votre agenda ou à imprimer.",
    checked: (d: string) => `Sources vérifiées le ${d}.`,
    caveat:
      "Délais indiqués tels que les fixent les autorités ; ils peuvent être prolongés sur demande. Quand une date tombe un samedi, un dimanche ou un jour férié, vérifiez le report auprès de l'autorité concernée. Ce calendrier ne remplace pas les courriers reçus de votre administration ou de votre caisse.",
    colDate: "Date",
    colWhat: "Échéance",
    colWho: "Concerne",
    colWhere: "Canton",
    colSource: "Source officielle",
    every: { monthly: "Chaque mois, le 10", quarterly: "Chaque trimestre, le 10" },
    audience: { employers: "Employeurs", companies: "Entreprises", individuals: "Particuliers et indépendants" },
    cantons: { GE: "Genève", VD: "Vaud" },
    addTitle: "Ajouter à votre agenda",
    addIntro: "Fichiers ICS (Google Agenda, Outlook, Apple Calendrier). L'abonnement se met à jour si une date est corrigée.",
    subscribe: "S'abonner",
    download: "Télécharger",
    print: "Imprimer le calendrier",
    embedTitle: "Partager ce calendrier",
    embedIntro: "Pour votre site, votre lettre d'information ou l'intranet de votre association :",
    embedText: "Calendrier fiscal et social 2027 Genève et Vaud (Ark Fiduciaire)",
    month: (d: string) => new Intl.DateTimeFormat("fr-CH", { month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)),
  },
  en: {
    numberLocale: "en-GB",
    metaTitle: "Tax and social calendar 2027 Geneva Vaud | Ark Fiduciaire",
    metaDescription:
      "Tax and social security deadlines for 2027 in Geneva and Vaud: tax returns, VAT, AHV and withholding tax, each with its official source, as ICS file.",
    breadcrumb: "Tax and social calendar 2027",
    eyebrow: "Geneva and Vaud, companies, employers and the self-employed",
    title: "Tax and social calendar 2027: Geneva and Vaud",
    intro:
      "The 2027 deadlines for tax returns, VAT and AHV contributions, each with the official text it comes from. Import them into your calendar or print them.",
    checked: (d: string) => `Sources checked on ${d}.`,
    caveat:
      "Deadlines as set by the authorities; they can be extended on request. When a date falls on a Saturday, Sunday or public holiday, check any postponement with the authority. This calendar does not replace the letters you receive from your tax office or compensation office.",
    colDate: "Date",
    colWhat: "Deadline",
    colWho: "For",
    colWhere: "Canton",
    colSource: "Official source",
    every: { monthly: "Every month, on the 10th", quarterly: "Every quarter, on the 10th" },
    audience: { employers: "Employers", companies: "Companies", individuals: "Individuals and self-employed" },
    cantons: { GE: "Geneva", VD: "Vaud" },
    addTitle: "Add to your calendar",
    addIntro: "ICS files (Google Calendar, Outlook, Apple Calendar). A subscription updates if a date is corrected.",
    subscribe: "Subscribe",
    download: "Download",
    print: "Print the calendar",
    embedTitle: "Share this calendar",
    embedIntro: "For your website, newsletter or association intranet:",
    embedText: "Tax and social calendar 2027 Geneva and Vaud (Ark Fiduciaire)",
    month: (d: string) => new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)),
  },
  de: {
    numberLocale: "de-CH",
    metaTitle: "Steuer- und Sozialkalender 2027 Genf Waadt | Ark Fiduciaire",
    metaDescription:
      "Steuer- und Sozialversicherungsfristen 2027 in Genf und Waadt: Steuererklärungen, MWST, AHV und Quellensteuer, jede Frist mit amtlicher Quelle und als ICS.",
    breadcrumb: "Steuer- und Sozialkalender 2027",
    eyebrow: "Genf und Waadt, Unternehmen, Arbeitgeber und Selbständige",
    title: "Steuer- und Sozialkalender 2027: Genf und Waadt",
    intro:
      "Die Fristen 2027 für Steuererklärungen, MWST und AHV-Beiträge, jede mit dem amtlichen Text, aus dem sie stammt. Zum Import in Ihren Kalender oder zum Ausdrucken.",
    checked: (d: string) => `Quellen geprüft am ${d}.`,
    caveat:
      "Fristen wie von den Behörden festgelegt; sie können auf Antrag verlängert werden. Fällt ein Datum auf einen Samstag, Sonntag oder Feiertag, klären Sie eine Verschiebung mit der Behörde. Dieser Kalender ersetzt nicht die Schreiben Ihrer Steuerverwaltung oder Ausgleichskasse.",
    colDate: "Datum",
    colWhat: "Frist",
    colWho: "Für",
    colWhere: "Kanton",
    colSource: "Amtliche Quelle",
    every: { monthly: "Jeden Monat, am 10.", quarterly: "Jedes Quartal, am 10." },
    audience: { employers: "Arbeitgeber", companies: "Unternehmen", individuals: "Privatpersonen und Selbständige" },
    cantons: { GE: "Genf", VD: "Waadt" },
    addTitle: "Zum Kalender hinzufügen",
    addIntro: "ICS-Dateien (Google Kalender, Outlook, Apple Kalender). Ein Abonnement wird aktualisiert, wenn ein Datum korrigiert wird.",
    subscribe: "Abonnieren",
    download: "Herunterladen",
    print: "Kalender drucken",
    embedTitle: "Diesen Kalender teilen",
    embedIntro: "Für Ihre Website, Ihren Newsletter oder das Intranet Ihres Verbands:",
    embedText: "Steuer- und Sozialkalender 2027 Genf und Waadt (Ark Fiduciaire)",
    month: (d: string) => new Intl.DateTimeFormat("de-CH", { month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)),
  },
} as const;
