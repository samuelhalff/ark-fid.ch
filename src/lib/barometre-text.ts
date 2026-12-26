// Page copy of the barometer in fr/en/de. Figures are passed in, never typed here.
import type { LegalFormKey, PageLocale } from "./barometre";

type Text = {
  numberLocale: string;
  metaTitle: string;
  metaDescription: string;
  breadcrumb: string;
  eyebrow: string;
  title: string;
  intro: string;
  updated: (date: string, month: string) => string;
  latestTitle: (month: string) => string;
  ytdTitle: (period: string) => string;
  bilanTitle: (year: number) => string;
  period: (fromMonth: string, toMonth: string, year: number, full: boolean) => string;
  vs: (label: string) => string;
  canton: { GE: string; VD: string; ALL: string };
  creations: string;
  deletions: string;
  bankruptcies: string;
  noBankruptcyData: string;
  colScope: string;
  colPrev: string;
  colChange: string;
  legalTitle: string;
  legalIntro: string;
  legalTableCaption: string;
  partialYear: (months: string) => string;
  colYear: string;
  colTotal: string;
  legalKeys: Record<LegalFormKey, string>;
  chartAlt: string;
  aiTitle: string;
  aiIntro: (ai: string, tech: string) => string;
  colAi: string;
  colTech: string;
  colBase: string;
  aiNote: string;
  quoteTitle: string;
  quote: (p: { period: string; creations: string; change: string | null; prevYear: number; bankruptcies: string | null }) => string;
  citeAs: string;
  downloadsTitle: string;
  downloads: { csv: string; json: string; svg: string };
  licence: string;
  embedTitle: string;
  embedIntro: string;
  embedAlt: string;
  embedCredit: string;
  methodTitle: string;
  method: string[];
  limitsTitle: string;
  limits: string[];
  relatedTitle: string;
  related: { creations: string; faillites: string };
};

export const TEXT: Record<PageLocale, Text> = {
  fr: {
    numberLocale: "fr-CH",
    metaTitle: "Baromètre des entreprises Genève et Vaud | Ark Fiduciaire",
    metaDescription:
      "Inscriptions, radiations et faillites de sociétés à Genève et dans le canton de Vaud, mois par mois depuis 2019, d'après la FOSC. Données CSV libres.",
    breadcrumb: "Baromètre des entreprises",
    eyebrow: "Données FOSC, mises à jour chaque mois",
    title: "Baromètre des entreprises Genève et Vaud",
    intro:
      "Combien d'entreprises sont inscrites et radiées au registre du commerce à Genève et dans le canton de Vaud, sous quelle forme juridique, et combien de sociétés font faillite. Chiffres tirés des publications de la Feuille officielle suisse du commerce (FOSC), sans estimation.",
    updated: (date, month) => `Données jusqu'à ${month}, mises à jour le ${date}.`,
    latestTitle: (month) => `Le mois de ${month}`,
    ytdTitle: (period) => `Depuis le début de l'année : ${period}`,
    bilanTitle: (year) => `Bilan ${year}`,
    period: (from, to, year, full) => (full ? `${year}` : `${from} à ${to} ${year}`),
    vs: (label) => `Comparaison avec ${label}`,
    canton: { GE: "Genève", VD: "Vaud", ALL: "Genève et Vaud" },
    creations: "Inscriptions",
    deletions: "Radiations",
    bankruptcies: "Faillites de sociétés",
    noBankruptcyData: "n. d.",
    colScope: "Canton",
    colPrev: "Année précédente",
    colChange: "Variation",
    legalTitle: "Nouvelles inscriptions par forme juridique",
    legalIntro: "Inscriptions publiées chaque année à Genève et dans le canton de Vaud, selon la forme juridique indiquée dans la publication.",
    legalTableCaption: "Nouvelles inscriptions par forme juridique et par année, Genève et Vaud",
    partialYear: (months) => `année en cours : ${months}`,
    colYear: "Année",
    colTotal: "Total",
    legalKeys: { sa: "SA", sarl: "Sàrl", ei: "Entreprise individuelle", snc: "SNC", assoc: "Association, fondation", branch: "Succursale", other: "Autre" },
    chartAlt: "Graphique : nouvelles inscriptions au registre du commerce à Genève et dans le canton de Vaud, par année et par forme juridique",
    aiTitle: "« IA » et « Tech » dans le nom des nouvelles entreprises",
    aiIntro: (ai, tech) =>
      `Part des nouvelles entités dont le nom contient le mot ${ai} ou le mot ${tech}, comme mot entier. Les entreprises individuelles, dont le nom est celui d'une personne, sont exclues.`,
    colAi: "Nom avec IA ou AI",
    colTech: "Nom avec Tech",
    colBase: "Nouvelles entités (hors entreprises individuelles)",
    aiNote: "Un nom comme « FinTech » ou « Aitken » ne compte pas : seul le mot isolé est retenu. Le nom ne dit rien de l'activité réelle.",
    quoteTitle: "Chiffre à citer",
    quote: ({ period, creations, change, prevYear, bankruptcies }) =>
      `${period[0].toUpperCase()}${period.slice(1)}, ${creations} entreprises ont été inscrites au registre du commerce à Genève et dans le canton de Vaud${change ? ` (${change} par rapport à la même période de ${prevYear})` : ""}${bankruptcies ? `, et ${bankruptcies} sociétés ont fait l'objet d'une première publication de faillite` : ""}, selon le baromètre d'Ark Fiduciaire fondé sur la FOSC.`,
    citeAs: "Source : Ark Fiduciaire, Baromètre des entreprises Genève et Vaud, d'après la FOSC (amtsblattportal.ch).",
    downloadsTitle: "Télécharger les données",
    downloads: { csv: "Série mensuelle (CSV)", json: "Série mensuelle (JSON)", svg: "Graphique (SVG)" },
    licence: "Réutilisation libre, y compris commerciale, avec un lien vers cette page.",
    embedTitle: "Intégrer le graphique",
    embedIntro: "Copiez ce code dans votre page. L'image se met à jour chaque mois et renvoie à la source.",
    embedAlt: "Nouvelles inscriptions au registre du commerce à Genève et Vaud par forme juridique",
    embedCredit: "Source : Baromètre des entreprises Genève et Vaud, Ark Fiduciaire, d'après la FOSC",
    methodTitle: "Méthode",
    method: [
      "Source : publications de la Feuille officielle suisse du commerce (FOSC/SHAB), lues par l'API publique d'amtsblattportal.ch. Date retenue : date de publication, pas date d'inscription au registre.",
      "Inscriptions : rubrique HR01 (nouvelles inscriptions), succursales comprises. Radiations : rubrique HR03. Chaque publication est comptée une fois ; une publication qui concerne les deux cantons est comptée à Genève.",
      "Forme juridique : code officiel de chaque publication (par exemple 0106 pour la SA, 0107 pour la Sàrl), lu une publication après l'autre.",
      "Faillites de sociétés : rubriques KK01 (avis préalable), KK02 (ouverture et appel aux créanciers) et KK03 (suspension faute d'actif). Seuls les débiteurs qui sont des sociétés sont retenus, et chaque société n'est comptée qu'une fois, au mois de sa première publication, grâce à son numéro IDE (à défaut, son nom).",
      "Les totaux mensuels sont contrôlés contre le total annoncé par l'API ; le calcul s'arrête en cas d'écart. Aucun nom de personne ou de société n'est publié.",
    ],
    limitsTitle: "Limites",
    limits: [
      "Les publications FOSC de faillite ne sont disponibles dans l'archive de l'API qu'à partir de janvier 2022 : pas de chiffre de faillites avant. En 2022, une société dont la procédure avait commencé avant peut être comptée.",
      "Une radiation n'est pas un échec : fusion, liquidation volontaire, radiation d'office ou fin d'une faillite. Les transferts de siège d'un canton à l'autre ne sont pas isolés : selon la publication, ils peuvent figurer parmi les inscriptions ou les radiations.",
      "Les offices publient par vagues : un mois isolé peut varier fortement. Les cumuls annuels sont plus fiables.",
      "Le solde inscriptions moins radiations est un flux de publications, pas l'évolution du nombre d'entreprises actives.",
    ],
    relatedTitle: "Pour aller plus loin",
    related: {
      creations: "Créations d'entreprises à Genève et en Suisse romande, statistiques mensuelles",
      faillites: "Faillites à Genève et en Suisse romande, statistiques mensuelles",
    },
  },
  en: {
    numberLocale: "en-GB",
    metaTitle: "Company barometer Geneva and Vaud | Ark Fiduciaire",
    metaDescription:
      "New entries, deletions and company bankruptcies in Geneva and Vaud, month by month since 2019, from the Swiss Official Gazette of Commerce. Free CSV data.",
    breadcrumb: "Company barometer",
    eyebrow: "SOGC data, updated every month",
    title: "Company barometer Geneva and Vaud",
    intro:
      "How many businesses are entered in and deleted from the commercial register in Geneva and Vaud, under which legal form, and how many companies go bankrupt. Figures taken from the publications of the Swiss Official Gazette of Commerce (SOGC), with no estimates.",
    updated: (date, month) => `Data up to ${month}, updated on ${date}.`,
    latestTitle: (month) => `The month of ${month}`,
    ytdTitle: (period) => `Year to date: ${period}`,
    bilanTitle: (year) => `${year} in review`,
    period: (from, to, year, full) => (full ? `${year}` : `${from} to ${to} ${year}`),
    vs: (label) => `Compared with ${label}`,
    canton: { GE: "Geneva", VD: "Vaud", ALL: "Geneva and Vaud" },
    creations: "New entries",
    deletions: "Deletions",
    bankruptcies: "Company bankruptcies",
    noBankruptcyData: "n/a",
    colScope: "Canton",
    colPrev: "Previous year",
    colChange: "Change",
    legalTitle: "New entries by legal form",
    legalIntro: "Entries published each year in Geneva and Vaud, by the legal form stated in the publication.",
    legalTableCaption: "New entries by legal form and year, Geneva and Vaud",
    partialYear: (months) => `current year: ${months}`,
    colYear: "Year",
    colTotal: "Total",
    legalKeys: { sa: "Company limited by shares (SA)", sarl: "Limited liability company (Sàrl)", ei: "Sole proprietorship", snc: "General partnership", assoc: "Association, foundation", branch: "Branch", other: "Other" },
    chartAlt: "Chart: new entries in the commercial register in Geneva and Vaud, by year and legal form",
    aiTitle: "\"AI\" and \"Tech\" in new company names",
    aiIntro: (ai, tech) =>
      `Share of new entities whose name contains the word ${ai} or the word ${tech}, as a whole word. Sole proprietorships, whose name is a person's name, are excluded.`,
    colAi: "Name with AI or IA",
    colTech: "Name with Tech",
    colBase: "New entities (excluding sole proprietorships)",
    aiNote: "A name such as \"FinTech\" or \"Aitken\" does not count: only the separate word does. The name says nothing about the actual business.",
    quoteTitle: "Figure to quote",
    quote: ({ period, creations, change, prevYear, bankruptcies }) =>
      `${period[0].toUpperCase()}${period.slice(1)}, ${creations} businesses were entered in the commercial register in Geneva and Vaud${change ? ` (${change} on the same period of ${prevYear})` : ""}${bankruptcies ? `, and ${bankruptcies} companies had a first bankruptcy notice` : ""}, according to Ark Fiduciaire's barometer based on the SOGC.`,
    citeAs: "Source: Ark Fiduciaire, Company barometer Geneva and Vaud, based on the SOGC (amtsblattportal.ch).",
    downloadsTitle: "Download the data",
    downloads: { csv: "Monthly series (CSV)", json: "Monthly series (JSON)", svg: "Chart (SVG)" },
    licence: "Free reuse, commercial included, with a link to this page.",
    embedTitle: "Embed the chart",
    embedIntro: "Paste this code into your page. The image updates every month and links back to the source.",
    embedAlt: "New entries in the commercial register in Geneva and Vaud by legal form",
    embedCredit: "Source: Company barometer Geneva and Vaud, Ark Fiduciaire, based on the SOGC",
    methodTitle: "Method",
    method: [
      "Source: publications of the Swiss Official Gazette of Commerce (SOGC/FOSC/SHAB), read through the public amtsblattportal.ch API. Date used: publication date, not the register entry date.",
      "New entries: rubric HR01, branches included. Deletions: rubric HR03. Each publication is counted once; a publication concerning both cantons is counted in Geneva.",
      "Legal form: the official code of each publication (for example 0106 for an SA, 0107 for a Sàrl), read one publication at a time.",
      "Company bankruptcies: rubrics KK01 (advance notice), KK02 (opening and call to creditors) and KK03 (suspension for lack of assets). Only debtors that are companies are kept, and each company is counted once, in the month of its first notice, using its UID number (or its name when there is none).",
      "Monthly totals are checked against the total reported by the API; the run stops on any difference. No names of people or companies are published.",
    ],
    limitsTitle: "Limits",
    limits: [
      "Bankruptcy notices are in the API archive only from January 2022: no bankruptcy figure before. In 2022, a company whose proceedings started earlier may be counted.",
      "A deletion is not a failure: merger, voluntary liquidation, deletion ex officio or the end of a bankruptcy. Seat transfers between cantons are not separated out: depending on the publication, they may appear among entries or deletions.",
      "Offices publish in batches, so a single month can swing widely. Yearly totals are more reliable.",
      "Entries minus deletions is a flow of publications, not the change in the number of active businesses.",
    ],
    relatedTitle: "Further reading",
    related: {
      creations: "New companies in Geneva and French-speaking Switzerland, monthly statistics",
      faillites: "Bankruptcies in Geneva and French-speaking Switzerland, monthly statistics",
    },
  },
  de: {
    numberLocale: "de-CH",
    metaTitle: "Unternehmensbarometer Genf und Waadt | Ark Fiduciaire",
    metaDescription:
      "Neueintragungen, Löschungen und Firmenkonkurse in Genf und Waadt, Monat für Monat seit 2019, nach dem Handelsamtsblatt SHAB. Frei nutzbare CSV-Daten.",
    breadcrumb: "Unternehmensbarometer",
    eyebrow: "SHAB-Daten, jeden Monat aktualisiert",
    title: "Unternehmensbarometer Genf und Waadt",
    intro:
      "Wie viele Unternehmen in Genf und in der Waadt ins Handelsregister eingetragen und gelöscht werden, in welcher Rechtsform, und wie viele Gesellschaften in Konkurs gehen. Zahlen aus den Publikationen des Schweizerischen Handelsamtsblatts (SHAB), ohne Schätzungen.",
    updated: (date, month) => `Daten bis ${month}, aktualisiert am ${date}.`,
    latestTitle: (month) => `Der Monat ${month}`,
    ytdTitle: (period) => `Seit Jahresbeginn: ${period}`,
    bilanTitle: (year) => `Bilanz ${year}`,
    period: (from, to, year, full) => (full ? `${year}` : `${from} bis ${to} ${year}`),
    vs: (label) => `Vergleich mit ${label}`,
    canton: { GE: "Genf", VD: "Waadt", ALL: "Genf und Waadt" },
    creations: "Neueintragungen",
    deletions: "Löschungen",
    bankruptcies: "Firmenkonkurse",
    noBankruptcyData: "k. A.",
    colScope: "Kanton",
    colPrev: "Vorjahr",
    colChange: "Veränderung",
    legalTitle: "Neueintragungen nach Rechtsform",
    legalIntro: "Pro Jahr publizierte Neueintragungen in Genf und in der Waadt, nach der in der Publikation angegebenen Rechtsform.",
    legalTableCaption: "Neueintragungen nach Rechtsform und Jahr, Genf und Waadt",
    partialYear: (months) => `laufendes Jahr: ${months}`,
    colYear: "Jahr",
    colTotal: "Total",
    legalKeys: { sa: "AG", sarl: "GmbH", ei: "Einzelunternehmen", snc: "Kollektivgesellschaft", assoc: "Verein, Stiftung", branch: "Zweigniederlassung", other: "Andere" },
    chartAlt: "Grafik: Neueintragungen im Handelsregister in Genf und in der Waadt, nach Jahr und Rechtsform",
    aiTitle: "«AI» und «Tech» im Namen neuer Firmen",
    aiIntro: (ai, tech) =>
      `Anteil neuer Einheiten, deren Name das Wort ${ai} oder das Wort ${tech} als ganzes Wort enthält. Einzelunternehmen, deren Name ein Personenname ist, sind ausgeschlossen.`,
    colAi: "Name mit AI oder IA",
    colTech: "Name mit Tech",
    colBase: "Neue Einheiten (ohne Einzelunternehmen)",
    aiNote: "Ein Name wie «FinTech» oder «Aitken» zählt nicht: nur das einzelne Wort. Der Name sagt nichts über die tatsächliche Tätigkeit.",
    quoteTitle: "Zahl zum Zitieren",
    quote: ({ period, creations, change, prevYear, bankruptcies }) =>
      `${period[0].toUpperCase()}${period.slice(1)} wurden in Genf und in der Waadt ${creations} Unternehmen ins Handelsregister eingetragen${change ? ` (${change} gegenüber demselben Zeitraum ${prevYear})` : ""}${bankruptcies ? `, und zu ${bankruptcies} Gesellschaften erschien eine erste Konkurspublikation` : ""}, laut dem Unternehmensbarometer von Ark Fiduciaire auf Basis des SHAB.`,
    citeAs: "Quelle: Ark Fiduciaire, Unternehmensbarometer Genf und Waadt, gestützt auf das SHAB (amtsblattportal.ch).",
    downloadsTitle: "Daten herunterladen",
    downloads: { csv: "Monatsreihe (CSV)", json: "Monatsreihe (JSON)", svg: "Grafik (SVG)" },
    licence: "Freie Weiterverwendung, auch kommerziell, mit einem Link auf diese Seite.",
    embedTitle: "Grafik einbinden",
    embedIntro: "Fügen Sie diesen Code in Ihre Seite ein. Das Bild wird jeden Monat aktualisiert und verweist auf die Quelle.",
    embedAlt: "Neueintragungen im Handelsregister in Genf und Waadt nach Rechtsform",
    embedCredit: "Quelle: Unternehmensbarometer Genf und Waadt, Ark Fiduciaire, gestützt auf das SHAB",
    methodTitle: "Methode",
    method: [
      "Quelle: Publikationen des Schweizerischen Handelsamtsblatts (SHAB/FOSC), gelesen über die öffentliche API von amtsblattportal.ch. Massgebend ist das Publikationsdatum, nicht das Datum des Registereintrags.",
      "Neueintragungen: Rubrik HR01, Zweigniederlassungen inbegriffen. Löschungen: Rubrik HR03. Jede Publikation zählt einmal; eine Publikation, die beide Kantone betrifft, zählt für Genf.",
      "Rechtsform: der amtliche Code jeder Publikation (zum Beispiel 0106 für die AG, 0107 für die GmbH), Publikation für Publikation gelesen.",
      "Firmenkonkurse: Rubriken KK01 (Vorankündigung), KK02 (Konkurseröffnung und Schuldenruf) und KK03 (Einstellung mangels Aktiven). Nur Schuldner, die Gesellschaften sind, und jede Gesellschaft nur einmal, im Monat ihrer ersten Publikation, anhand ihrer UID (sonst ihres Namens).",
      "Die Monatssummen werden mit dem von der API gemeldeten Total abgeglichen; bei einer Abweichung bricht die Berechnung ab. Es werden keine Namen von Personen oder Firmen veröffentlicht.",
    ],
    limitsTitle: "Grenzen",
    limits: [
      "Konkurspublikationen sind im API-Archiv erst ab Januar 2022 verfügbar: davor keine Konkurszahl. 2022 kann eine Gesellschaft gezählt werden, deren Verfahren früher begann.",
      "Eine Löschung ist kein Scheitern: Fusion, freiwillige Liquidation, Löschung von Amtes wegen oder Abschluss eines Konkurses. Sitzverlegungen zwischen Kantonen werden nicht ausgesondert: je nach Publikation können sie unter den Eintragungen oder den Löschungen erscheinen.",
      "Die Ämter publizieren schubweise: ein einzelner Monat kann stark schwanken. Jahressummen sind verlässlicher.",
      "Eintragungen minus Löschungen ist ein Fluss von Publikationen, nicht die Veränderung der Zahl aktiver Unternehmen.",
    ],
    relatedTitle: "Weiterführend",
    related: {
      creations: "Firmengründungen in Genf und der Westschweiz, monatliche Statistik",
      faillites: "Konkurse in Genf und der Westschweiz, monatliche Statistik",
    },
  },
};
