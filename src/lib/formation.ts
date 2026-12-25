import type { Locale } from "./i18n-locales";

// Sources in ressources.json: domiciliation-suisse-substance-risques-guide-2026
// (CO 718(4), 814(3)), creer-entreprise-suisse (capital and formation),
// and incorporation.Presentation.CommonQuestions (initial meeting to operation).
export const formation = {
  founders: {
    fr: "Un non-résident peut fonder une Sàrl ou une SA, mais la société doit pouvoir être représentée par une personne domiciliée en Suisse. Un administrateur ou gérant domicilié à l’étranger ne suffit donc pas à lui seul. Un permis de travail ne remplace pas cette exigence (art. 718 al. 4 et 814 al. 3 CO). Les autorisations de séjour et de travail dépendent de la nationalité et de la situation du fondateur.",
    en: "Non-residents can form a Sàrl or SA, but someone domiciled in Switzerland must have authority to represent the company. A director based abroad cannot meet this requirement alone. A work permit does not replace this requirement (Art. 718 para. 4 and 814 para. 3 CO). Residence and work permits depend on the founder’s nationality and circumstances.",
    de: "Personen mit Wohnsitz im Ausland können eine GmbH oder AG gründen, sofern eine Person mit Wohnsitz in der Schweiz die Gesellschaft vertreten kann. Ein Verwaltungsrat oder Geschäftsführer mit Wohnsitz im Ausland allein genügt nicht. Eine Arbeitsbewilligung ersetzt diese Voraussetzung nicht (Art. 718 Abs. 4 und 814 Abs. 3 OR). Aufenthalts- und Arbeitsbewilligungen hängen von der Staatsangehörigkeit und der persönlichen Situation ab.",
    es: "Una persona no residente puede constituir una Sàrl o una SA siempre que una persona domiciliada en Suiza esté facultada para representar a la sociedad. Un administrador domiciliado en el extranjero no basta por sí solo. Un permiso de trabajo no sustituye este requisito (arts. 718 apdo. 4 y 814 apdo. 3 CO). Los permisos de residencia y trabajo dependen de la nacionalidad y la situación del fundador.",
    pt: "Uma pessoa não residente pode constituir uma Sàrl ou uma SA desde que uma pessoa domiciliada na Suíça tenha poderes para representar a sociedade. Um administrador domiciliado no estrangeiro não basta por si só. Uma autorização de trabalho não substitui este requisito (arts. 718 n.º 4 e 814 n.º 3 CO). As autorizações de residência e trabalho dependem da nacionalidade e da situação do fundador.",
  },
  bank: {
    fr: "Nous vous aidons à déposer le capital sur un compte de consignation avant l’acte notarié, puis à demander un compte courant après l’inscription. La banque décide de l’ouverture après ses contrôles.",
    en: "We help you deposit capital in a blocked account before notarisation and apply for an operating account after registration. The bank decides whether to open the account after its checks.",
    de: "Wir unterstützen Sie bei der Einzahlung des Kapitals auf ein Sperrkonto vor der Beurkundung und beim Antrag auf ein Geschäftskonto nach der Eintragung. Über die Eröffnung entscheidet die Bank nach ihrer Prüfung.",
    es: "Le ayudamos a depositar el capital en una cuenta bloqueada antes de la escritura notarial y a solicitar una cuenta corriente tras la inscripción. El banco decide si abre la cuenta después de sus comprobaciones.",
    pt: "Ajudamos a depositar o capital numa conta bloqueada antes da escritura e a solicitar uma conta à ordem após o registo. O banco decide sobre a abertura após as suas verificações.",
  },
  timing: {
    fr: "Pour une Sàrl ou une SA, la constitution prend généralement 1 à 3 semaines, formalités et inscription au registre du commerce comprises. À Genève, prévoyez plutôt 3 à 6 semaines du premier entretien au démarrage de l’activité, préparation et ouverture du compte courant comprises. Ces délais indicatifs varient selon le canton, les pièces à légaliser, la banque et les disponibilités du notaire.",
    en: "For a Sàrl or SA, allow about 1 to 3 weeks for formation through commercial register entry, including administrative formalities. In Geneva, allow 3 to 6 weeks from the initial meeting to starting operations, including preparation and opening the operating account. Timing varies with the canton, document legalisation, bank checks and notary availability.",
    de: "Bei einer GmbH oder AG dauert es für die Gründung einschliesslich der Formalitäten bis zum Handelsregistereintrag meist 1 bis 3 Wochen. In Genf sind vom Erstgespräch bis zum Betriebsbeginn einschliesslich Vorbereitung und Eröffnung des Geschäftskontos etwa 3 bis 6 Wochen einzuplanen. Die Dauer hängt vom Kanton, den Beglaubigungen, der Bank und den verfügbaren Notariatsterminen ab.",
    es: "Para una Sàrl o una SA suelen transcurrir de 1 a 3 semanas para la constitución hasta la inscripción en el registro mercantil, con los trámites administrativos. En Ginebra, calcule de 3 a 6 semanas desde la primera consulta hasta el inicio de la actividad, incluida la preparación y la apertura de la cuenta corriente. Los plazos varían según el cantón, las legalizaciones, el banco y la disponibilidad del notario.",
    pt: "Para uma Sàrl ou uma SA, conte em geral com 1 a 3 semanas para a constituição até à inscrição no registo comercial, com os trâmites administrativos. Em Genebra, preveja 3 a 6 semanas entre a primeira reunião e o início da atividade, incluindo a preparação e a abertura da conta à ordem. Os prazos variam consoante o cantão, as legalizações, o banco e a disponibilidade do notário.",
  },
} satisfies Record<string, Record<Locale, string>>;

export function formationSummary(locale: Locale) {
  return Object.values(formation).map((fact) => fact[locale]).join(" ");
}
