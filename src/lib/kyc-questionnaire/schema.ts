/**
 * The KYC questionnaire: Dima's Word forms (KYC PP, KYC PM operating, KYC PM non-operating,
 * 29.10.2026) turned into screens, with the corrections of the review of 30.10.2026:
 * - the form is chosen by Ark before sending (route), never by the client;
 * - operating company: art. 2a al. 3 LBA, asked step by step (25 % alone or in concert, then
 *   control by other means, then the most senior manager);
 * - non-operating company (art. 2a al. 6 LBA): every beneficial owner of the assets, no threshold;
 * - listed company: art. 4 al. 1 LBA, Ark decides whether to waive the identification;
 * - PEP categories of art. 2a al. 1 LBA; criminal question limited to relevant offences;
 * - premises and staff asked separately (indicators only, for Ark's assessment).
 * Simplified on 2026-11-13 (Sam: « Ça me semble bien, refais une passe et go »): what Ark knows
 * arrives prefilled to check, what a document shows is not copied out, duplicates are merged
 * (directors and signatories, activity and sector, countries of activity and of payments),
 * E, F and G share one screen. Questions no longer asked stay as `retired` blocks so earlier
 * answers still show to Ark; `upgradeAnswers` (engine.ts) maps merged answers.
 * Every answer is a fact for Ark's review: the form never announces a legal qualification.
 */
import { controllers25, HOLDER_DEPTH, HOLDER_KINDS, holdersOf, idList, KIND_LABEL, NESTED, personsOf, referencedPersonIds } from "./holders";
import { t, type Answers, type FieldDef, type GroupDef, type Option, type Row, type StepDef } from "./types";

// ---- predicates ------------------------------------------------------------------------------------

export const routeOf = (a: Answers) => String(a.route || "");
export const isPP = (a: Answers) => routeOf(a) === "pp";
export const isPM = (a: Answers) => routeOf(a).startsWith("pm-");
export const isOp = (a: Answers) => routeOf(a) === "pm-op";
export const isNonOp = (a: Answers) => routeOf(a) === "pm-nonop";
const is = (id: string, value: string) => (a: Answers) => a[id] === value;
const has = (id: string, value: string) => (a: Answers) => Array.isArray(a[id]) && (a[id] as string[]).includes(value);
const rowIs = (id: string, value: string) => (_a: Answers, row?: Row) => row?.[id] === value;
export const isListed = (a: Answers) => isPM(a) && a["a.listed"] === "yes";
const cascade = (a: Answers) => isOp(a) && !isListed(a);
/** Section B asks who holds the company: an operating company not listed, or a non-operating one. */
export const holdersAsked = (a: Answers) => isNonOp(a) || cascade(a);
/**
 * Art. 2a al. 3 LBA: once the holders and other control are answered, nobody reaches 25 % or
 * controls otherwise: the most senior managers are named instead.
 */
export const needsManager = (a: Answers) =>
  cascade(a) && holdersOf(a).length > 0 && a["b.qOther"] === "no" && controllers25(a).length === 0;
/** Services that concern a company of the person: only then are its companies and licence asked. */
const PP_COMPANY_SERVICES = ["formation", "domiciliation", "directorship"];
export const ppCompanyConcerned = (a: Answers) =>
  isPP(a) && Array.isArray(a["d.servicesPp"]) && (a["d.servicesPp"] as string[]).some((v) => PP_COMPANY_SERVICES.includes(v));

/** A draft that already answered the payments under an earlier version of section G: that answer counts. */
const answeredBefore = (a: Answers) => ["g.operations", "g.paymentsPerYear", "g.paymentsTotal"].some((id) => typeof a[id] === "string" && (a[id] as string).trim() !== "");

// ---- reusable fields -------------------------------------------------------------------------------

const yesNo = (id: string, label: ReturnType<typeof t>, extra: Partial<FieldDef> = {}): FieldDef => ({ kind: "field", id, type: "yesno", label, required: true, ...extra });
const retired = (id: string, type: FieldDef["type"], label: ReturnType<typeof t>, extra: Partial<FieldDef> = {}): FieldDef => ({ kind: "field", id, type, label, retired: true, ...extra });

const personFields = (opts: { address?: boolean; birth?: boolean } = {}): FieldDef[] => [
  { kind: "field", id: "lastName", type: "text", label: t("Nom", "Last name"), required: true, width: "half" },
  { kind: "field", id: "firstName", type: "text", label: t("Prénom(s)", "First name(s)"), required: true, width: "half" },
  ...(opts.birth === false ? [] : [{ kind: "field", id: "birthDate", type: "date", label: t("Date de naissance", "Date of birth"), required: true, width: "half" } as FieldDef]),
  { kind: "field", id: "nationality", type: "text", label: t("Nationalité(s)", "Nationality(ies)"), required: true, width: "half", suggest: "countries" },
  ...(opts.address === false
    ? []
    : [
        { kind: "field", id: "address", type: "text", label: t("Adresse (rue, n°, NPA, localité)", "Address (street, no., postcode, town)"), required: true, maxLength: 300 } as FieldDef,
        { kind: "field", id: "country", type: "text", label: t("Pays", "Country"), required: true, width: "half", suggest: "country" } as FieldDef,
      ]),
];

// ---- options ---------------------------------------------------------------------------------------

// The services questions offer only the AML (LBA) services Ark actually renders: formation, domiciliation, real-estate
// advice, payments (Sam, 29.11: « On liste seulement les services LBA » ; « uniquement proposer les services dont on a déjà discuté » ;
// no directorship in principle). The others stay valid for forms that already hold them: shown only when already
// ticked, so they can be read and unticked. Legal secretariat is gone: Ark never rendered it.

const PM_SERVICES: Option[] = [
  { value: "formation", label: t("Création d’une société ou d’une filiale", "Setting up a company or a subsidiary") },
  { value: "domiciliation", label: t("Domiciliation (siège de la société chez nous)", "Domiciliation (company's registered office with us)") },
  { value: "directorship", label: t("Administrateur ou gérant fourni par nous", "A director or manager provided by us"), showIf: has("d.servicesPm", "directorship") },
  { value: "transparency", label: t("Déclaration au registre de transparence", "Filing with the transparency register"), showIf: has("d.servicesPm", "transparency") },
  { value: "accounting", label: t("Comptabilité et comptes annuels", "Accounting and annual accounts"), showIf: has("d.servicesPm", "accounting") },
  { value: "tax", label: t("Impôts et TVA", "Tax and VAT"), showIf: has("d.servicesPm", "tax") },
  { value: "payroll", label: t("Salaires (paie)", "Payroll"), showIf: has("d.servicesPm", "payroll") },
  { value: "restructuring", label: t("Restructuration, fusion ou vente de la société", "Restructuring, merger or sale of the company"), showIf: has("d.servicesPm", "restructuring") },
  { value: "realEstate", label: t("Conseil pour l’achat ou la vente d’un immeuble", "Advice on buying or selling real estate") },
  { value: "payments", label: t("Paiements faits pour vous", "Payments made for you") },
  { value: "other", label: t("Autre", "Other") },
];

const PP_SERVICES: Option[] = [
  { value: "formation", label: t("Création d’une ou plusieurs sociétés", "Setting up one or more companies") },
  { value: "domiciliation", label: t("Domiciliation (siège de la société chez nous)", "Domiciliation (company's registered office with us)") },
  { value: "directorship", label: t("Administrateur ou gérant fourni par nous", "A director or manager provided by us"), showIf: has("d.servicesPp", "directorship") },
  { value: "accounting", label: t("Comptabilité et comptes annuels", "Accounting and annual accounts"), showIf: has("d.servicesPp", "accounting") },
  { value: "tax", label: t("Impôts et TVA", "Tax and VAT"), showIf: has("d.servicesPp", "tax") },
  { value: "payroll", label: t("Salaires (paie)", "Payroll"), showIf: has("d.servicesPp", "payroll") },
  { value: "restructuring", label: t("Restructuration, fusion ou vente d’une société", "Restructuring, merger or sale of a company"), showIf: has("d.servicesPp", "restructuring") },
  { value: "realEstate", label: t("Conseil pour l’achat ou la vente d’un immeuble", "Advice on buying or selling real estate") },
  { value: "payments", label: t("Paiements faits pour vous", "Payments made for you") },
  { value: "other", label: t("Autre", "Other") },
];

const PM_OPERATIONS: Option[] = [
  { value: "domestic", label: t("Virements en Suisse", "Transfers within Switzerland") },
  { value: "international", label: t("Virements à l’étranger ou depuis l’étranger", "Transfers to or from abroad") },
  { value: "trade", label: t("Paiements de clients et à des fournisseurs", "Payments from customers and to suppliers") },
  { value: "salaries", label: t("Salaires et charges sociales", "Salaries and social charges") },
  { value: "intragroup", label: t("Paiements entre sociétés du même groupe", "Payments between group companies") },
  { value: "shareholder", label: t("Prêts d’actionnaires, argent apporté au capital, dividendes", "Shareholder loans, money paid into the capital, dividends") },
  { value: "realEstate", label: t("Achats ou ventes d’immeubles", "Real estate purchases or sales") },
  { value: "cash", label: t("Dépôts ou retraits en espèces", "Cash deposits or withdrawals") },
  { value: "crypto", label: t("Cryptomonnaies", "Cryptocurrencies") },
  { value: "other", label: t("Autre", "Other") },
];

const PP_OPERATIONS: Option[] = [
  { value: "domestic", label: t("Virements en Suisse", "Transfers within Switzerland") },
  { value: "international", label: t("Virements à l’étranger ou depuis l’étranger", "Transfers to or from abroad") },
  { value: "cash", label: t("Dépôts ou retraits en espèces", "Cash deposits or withdrawals") },
  { value: "regular", label: t("Paiements réguliers (salaires, loyers, factures, honoraires)", "Regular payments (salaries, rent, invoices, fees)") },
  { value: "securities", label: t("Placements (actions, obligations, fonds)", "Investments (shares, bonds, funds)") },
  { value: "realEstate", label: t("Achats ou ventes d’immeubles", "Real estate purchases or sales") },
  { value: "loans", label: t("Prêts accordés ou reçus", "Loans granted or received") },
  { value: "crypto", label: t("Cryptomonnaies", "Cryptocurrencies") },
  { value: "valuables", label: t("Métaux précieux, œuvres d’art ou autres objets de valeur", "Precious metals, art or other valuables") },
  { value: "other", label: t("Autre", "Other") },
];

const CURRENCIES: Option[] = ["CHF", "EUR", "USD", "GBP"].map((c) => ({ value: c, label: t(c, c) })).concat({ value: "other", label: t("Autre", "Other") });

// ---- screens ---------------------------------------------------------------------------------------

// Retired 2026-11-15 (holders tree): the old step-by-step questions of section B, kept so earlier
// answers still show to Ark. `upgradeAnswers` turns a draft's old persons into holders.
const SAME_UNIDENTIFIED = t("Oui, mais on ne sait pas qui est la personne au bout de la chaîne", "Yes, but nobody knows who the person at the end of the chain is");

const B_OP_GROUP_25: GroupDef = {
  kind: "group",
  id: "b.controllers25",
  label: t("Qui ?", "Who?"),
  help: t("Une ligne par personne. Si la part passe par une société, indiquez la personne derrière.", "One line per person. If the share is held through a company, give the person behind it."),
  itemLabel: t("Personne", "Person"),
  titleFields: ["lastName", "firstName"],
  maxRows: 10,
  retired: true,
  showIf: isPM,
  fields: [
    ...personFields(),
    { kind: "field", id: "percent", type: "percent", label: t("Part (%)", "Share (%)"), required: true, width: "half" },
    {
      kind: "field",
      id: "holding",
      type: "checkboxes",
      label: t("Comment ?", "How?"),
      required: true,
      options: [
        { value: "direct", label: t("Directement", "Directly") },
        { value: "indirect", label: t("Via une société", "Through a company") },
        { value: "concert", label: t("Avec d’autres, par accord", "With others, by agreement") },
      ],
    },
    {
      kind: "field",
      id: "via",
      type: "text",
      label: t("Par quelle société passe la part, ou avec qui est l’accord ?", "Which company is the share held through, or who is the agreement with?"),
      required: true,
      maxLength: 300,
      showIf: (_a, row) => Array.isArray(row?.holding) && ((row.holding as string[]).includes("indirect") || (row.holding as string[]).includes("concert")),
    },
  ],
};

const B_OP_GROUP_OTHER: GroupDef = {
  kind: "group",
  id: "b.controllersOther",
  label: t("Qui, et comment ?", "Who, and how?"),
  help: t("Une ligne par personne.", "One line per person."),
  itemLabel: t("Personne", "Person"),
  titleFields: ["lastName", "firstName"],
  maxRows: 10,
  retired: true,
  showIf: isPM,
  fields: [...personFields(), { kind: "field", id: "controlType", type: "text", label: t("Comment ? (accord, veto, nomination du conseil…)", "How? (agreement, veto, appointing the board…)"), required: true, maxLength: 300 }],
};

const B_OP_GROUP_MANAGER: GroupDef = {
  kind: "group",
  id: "b.manager",
  label: t("Qui dirige la société au plus haut niveau ?", "Who runs the company at the highest level?"),
  help: t(
    "Directeur général, CEO ou gérant. La loi demande cette personne quand personne ne détient 25 % ni ne contrôle autrement.",
    "Managing director, CEO or manager. The law asks for this person when nobody holds 25% or controls the company otherwise.",
  ),
  itemLabel: t("Dirigeant", "Senior manager"),
  titleFields: ["lastName", "firstName"],
  maxRows: 1,
  retired: true,
  showIf: isPM,
  fields: [...personFields(), { kind: "field", id: "function", type: "text", label: t("Fonction", "Position"), required: true, width: "half" }],
};

const B_NONOP_GROUP: GroupDef = {
  kind: "group",
  id: "b.ubos",
  label: t("À qui appartient ce que détient la société ?", "Who owns what the company holds?"),
  help: t(
    "Toutes les personnes, même avec une petite part ou via une autre société. La loi les appelle ayants droit économiques.",
    "Every person, even with a small share or through another company. The law calls them beneficial owners.",
  ),
  itemLabel: t("Personne", "Person"),
  titleFields: ["lastName", "firstName"],
  maxRows: 10,
  retired: true,
  showIf: isPM,
  fields: [
    ...personFields(),
    { kind: "field", id: "share", type: "text", label: t("Part ou rôle", "Share or role"), width: "half" },
    { kind: "field", id: "wealth", type: "textarea", label: t("D’où vient sa fortune ?", "Where does their wealth come from?"), help: t("Salaire, entreprise, héritage, placements…", "Salary, business, inheritance, investments…"), required: true, maxLength: 1500 },
  ],
};

/** Retired 2026-11-13: the share register (document) is still asked; persons that count follow (25 %, control). */
const B_SHAREHOLDERS_RETIRED: GroupDef = {
  kind: "group",
  id: "b.shareholders",
  retired: true,
  label: t("Actionnaires et associés de la société", "Shareholders and partners of the company"),
  itemLabel: t("Actionnaire", "Shareholder"),
  titleFields: ["name"],
  maxRows: 20,
  showIf: isPM,
  fields: [
    { kind: "field", id: "name", type: "text", label: t("Nom ou raison sociale", "Name or company name") },
    {
      kind: "field",
      id: "kind",
      type: "radio",
      label: t("Type", "Type"),
      options: [
        { value: "person", label: t("Une personne", "A person") },
        { value: "company", label: t("Une société", "A company") },
        { value: "trust", label: t("Un trust ou une fondation", "A trust or foundation") },
        { value: "nominee", label: t("Un prête-nom : il détient pour le compte d’une autre personne", "A nominee: holds the shares for someone else") },
      ],
    },
    { kind: "field", id: "percent", type: "percent", label: t("Part du capital et des voix (%)", "Share of capital and votes (%)"), width: "half" },
    { kind: "field", id: "behalf", type: "text", label: t("Pour le compte de qui ?", "On whose behalf?"), showIf: rowIs("kind", "nominee") },
  ],
};

const rowKind = (...kinds: string[]) => (_a: Answers, row?: Row) => kinds.includes(String(row?.kind || ""));

/** What is asked of one holder; a company at the last level gets a free text for its own holders. */
const holderFields = (depth: number): FieldDef[] => [
  { kind: "field", id: "kind", type: "radio", label: t("Type", "Type"), required: true, options: HOLDER_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] })) },
  { kind: "field", id: "person", type: "person", label: t("Personne", "Person"), required: true, showIf: rowKind("person") },
  { kind: "field", id: "name", type: "text", label: t("Nom", "Name"), required: true, maxLength: 200, showIf: rowKind("company", "trust", "foundation", "nominee") },
  { kind: "field", id: "country", type: "text", suggest: "country", label: t("Pays", "Country"), required: true, width: "half", showIf: rowKind("company") },
  { kind: "field", id: "percent", type: "percent", label: t("Part détenue", "Share held"), help: t("En parts ou en droits de vote, en %.", "In shares or voting rights, in %."), required: true, width: "half" },
  { kind: "field", id: "uid", type: "text", label: t("IDE", "UID"), help: t("Société étrangère : le numéro de son registre, si vous l’avez.", "Foreign company: its register number, if you have it."), maxLength: 60, showIf: rowKind("company") },
  {
    kind: "field",
    id: "behind",
    type: "textarea",
    label: t("Pour qui, ou qui est derrière ?", "On whose behalf, or who is behind it?"),
    help: t("Trust ou fondation : fondateur, bénéficiaires. Prête-nom : la personne pour qui il détient les parts.", "Trust or foundation: settlor or founder, beneficiaries. Nominee: the person the shares are held for."),
    required: true,
    maxLength: 1500,
    showIf: rowKind("trust", "foundation", "nominee"),
  },
  // « Je ne sais pas qui est derrière » removed (Sam, 08.12.2026: LBA needs the people identified):
  // the client says what they know of who is behind a holding company, Ark follows up.
  ...(depth < HOLDER_DEPTH
    ? [
        {
          kind: "field",
          id: "behindNote",
          type: "textarea",
          label: t("Ce que vous savez de qui est derrière", "What you know about who is behind it"),
          help: t("Si vous ne connaissez pas tous les détenteurs, dites ce que vous savez : nous ferons le suivi avec vous.", "If you don't know all the holders, say what you know: we will follow up with you."),
          maxLength: 1500,
          showIf: rowKind("company"),
        } as FieldDef,
      ]
    : [
        {
          kind: "field",
          id: "owners",
          type: "textarea",
          label: t("Qui détient cette société ?", "Who holds this company?"),
          help: t("Noms, pays et parts, étape par étape jusqu’aux personnes.", "Names, countries and shares, step by step down to the people."),
          required: true,
          maxLength: 2000,
          showIf: rowKind("company"),
        } as FieldDef,
      ]),
];

/** The holders of the client (level 1) or of a company holder (levels 2 and 3), each level the same questions. */
function holderGroup(depth: number): GroupDef {
  return {
    kind: "group",
    id: depth === 1 ? "b.holders" : NESTED,
    label: depth === 1 ? t("Qui détient la société ?", "Who holds the company?") : t("Qui détient cette société ?", "Who holds this company?"),
    itemLabel: t("Détenteur", "Holder"),
    titleFields: ["name"],
    minRows: 1,
    maxRows: 20,
    fields: holderFields(depth),
    ...(depth === 1
      ? { showIf: holdersAsked, ui: "holders" as const }
      : { showIf: rowKind("company") }),
    ...(depth < HOLDER_DEPTH ? { nested: holderGroup(depth + 1) } : {}),
  };
}

/** People of section B, each entered once; holders, other control and managers point to them. */
const B_PERSONS: GroupDef = {
  kind: "group",
  id: "b.persons",
  label: t("Personnes citées", "People named"),
  itemLabel: t("Personne", "Person"),
  titleFields: ["lastName", "firstName"],
  maxRows: 40,
  showIf: holdersAsked,
  ui: "hidden",
  fields: [
    ...personFields(),
    { kind: "field", id: "wealth", type: "textarea", label: t("D’où vient sa fortune ?", "Where does their wealth come from?"), help: t("Salaire, entreprise, héritage, placements…", "Salary, business, inheritance, investments…"), required: true, maxLength: 1500, showIf: (a) => isNonOp(a) },
  ],
};

export const STEPS: StepDef[] = [
  {
    id: "start",
    title: t("Avant de commencer", "Before you start"),
    intro: t(
      "La loi sur le blanchiment d’argent nous oblige à savoir qui sont nos clients, à qui appartient l’argent et à quoi sert notre mandat. Vos réponses restent confidentielles, sauf si la loi nous oblige à les transmettre. Nous sommes affiliés à l’organisme d’autorégulation SO-FIT.",
      "The Anti-Money Laundering Act requires us to know who our clients are, who the money belongs to and what our mandate is for. Your answers stay confidential, unless the law requires us to pass them on. We are a member of the self-regulatory organisation SO-FIT.",
    ),
    blocks: [
      // Set by the server from the case (Ark's choice), never by the client.
      { kind: "field", id: "route", type: "select", label: t("Formulaire", "Form"), options: [{ value: "pp", label: t("Personne physique", "Natural person") }, { value: "pm-op", label: t("Personne morale – société opérationnelle", "Legal entity – operating company") }, { value: "pm-nonop", label: t("Personne morale – société non opérationnelle", "Legal entity – non-operating company") }], showIf: () => false },
      {
        kind: "note",
        id: "start.how",
        text: t(
          "Nous avons déjà rempli ce que nous savons. Vérifiez, corrigez si besoin, complétez le reste et joignez les documents. Vous signerez ensuite le PDF de vos réponses, en ligne ou sur papier.",
          "We have already filled in what we know. Check it, correct it if needed, complete the rest and attach the documents. You will then sign the PDF of your answers, online or on paper.",
        ),
      },
      {
        kind: "note",
        id: "start.save",
        text: t(
          "Tout est enregistré au fur et à mesure. Vous pouvez reprendre plus tard avec le même lien, ou sur kyc.ark-fid.ch avec un code reçu par e-mail.",
          "Everything is saved as you go. You can come back later with the same link, or on kyc.ark-fid.ch with a code sent by e-mail.",
        ),
      },
      {
        kind: "field",
        id: "start.privacy",
        type: "boolean",
        required: true,
        label: t("J’ai lu la politique de confidentialité.", "I have read the privacy policy."),
        link: { href: t("https://ark-fid.ch/fr/legal/privacy/", "https://ark-fid.ch/en/legal/privacy/"), label: t("politique de confidentialité", "privacy policy") },
        help: t("Nous gardons ces informations dix ans après la fin du mandat, comme la loi l’exige.", "We keep this information for ten years after the mandate ends, as the law requires."),
      },
    ],
  },

  // ---- A: identification ---------------------------------------------------------------------------
  {
    id: "a.pp",
    section: "A",
    title: t("Vos informations", "Your details"),
    showIf: isPP,
    blocks: [
      { kind: "heading", id: "a.ppHeading", label: t("Vous", "You"), prefill: { onlyWhenPrefilled: true } },
      { kind: "field", id: "a.lastName", type: "text", label: t("Nom", "Last name"), required: true, width: "half" },
      { kind: "field", id: "a.firstName", type: "text", label: t("Prénom(s)", "First name(s)"), required: true, width: "half" },
      { kind: "field", id: "a.email", type: "email", label: t("E-mail", "Email"), required: true, width: "half" },
      { kind: "field", id: "a.phone", type: "tel", label: t("Téléphone", "Phone"), help: t("Avec l’indicatif si le numéro n’est pas suisse (+33…).", "With the country code if the number is not Swiss (+33…)."), required: true, width: "half" },
      { kind: "field", id: "a.birthDate", type: "date", label: t("Date de naissance", "Date of birth"), required: true, width: "half" },
      { kind: "field", id: "a.nationality", type: "text", label: t("Nationalité(s)", "Nationality(ies)"), required: true, width: "half", suggest: "countries", help: t("Toutes, si vous en avez plusieurs.", "All of them, if you have more than one.") },
      { kind: "field", id: "a.address", type: "text", label: t("Adresse où vous habitez (rue, n°, NPA, localité)", "Address where you live (street, no., postcode, town)"), help: t("Pas de case postale.", "Not a P.O. box."), required: true, maxLength: 300 },
      { kind: "field", id: "a.country", type: "text", label: t("Pays", "Country"), required: true, width: "half", suggest: "country" },
      { kind: "field", id: "a.taxCountry", type: "text", suggest: "countries", label: t("Pays où vous payez vos impôts", "Country where you pay tax"), help: t("Plusieurs pays : indiquez-les tous.", "Several countries: list them all."), required: true, width: "half" },
      { kind: "field", id: "a.tin", type: "text", label: t("Numéro fiscal", "Tax number"), help: t("En Suisse, votre numéro AVS (756…).", "In Switzerland, your AHV/AVS number (756…)."), width: "half" },
      { kind: "field", id: "a.corrAddress", type: "text", label: t("Adresse postale, si elle est différente", "Mailing address, if different"), maxLength: 300 },
      { kind: "field", id: "a.profession", type: "text", label: t("Votre métier, et votre employeur ou votre entreprise", "Your occupation, and your employer or business"), help: t("Retraité ou sans emploi : écrivez-le.", "Retired or not working: write that."), required: true, maxLength: 450 },
      // Retired 2026-11-13: read on the certified copy of the ID (Dima's note records "identity verified on original or certified copy").
      retired("a.birthPlace", "text", t("Lieu de naissance", "Place of birth")),
      retired("a.idType", "radio", t("Quel type de pièce d’identité présentez-vous ?", "Which type of ID document are you providing?"), { options: [{ value: "passport", label: t("Passeport", "Passport") }, { value: "idcard", label: t("Carte d’identité", "Identity card") }] }),
      retired("a.idNumber", "text", t("Numéro du document d’identité", "Identity document number")),
      retired("a.idExpiry", "date", t("Date de fin de validité", "Expiry date")),
    ],
  },
  {
    id: "a.pm",
    section: "A",
    title: t("La société", "The company"),
    showIf: isPM,
    blocks: [
      { kind: "heading", id: "a.registerHeading", label: t("Registre du commerce", "Commercial register"), prefill: { note: t("Repris du registre. Corrigez ce qui a changé.", "Taken from the register. Correct anything that has changed."), ids: ["a.name", "a.legalForm", "a.uid", "a.incorporationDate", "a.incorporationCountry", "a.seat"] } },
      { kind: "field", id: "a.name", type: "text", label: t("Nom de la société", "Company name"), help: t("Comme au registre.", "As in the register."), required: true },
      { kind: "field", id: "a.legalForm", type: "text", label: t("Forme juridique (SA, Sàrl…)", "Legal form (SA, Sàrl, Ltd…)"), required: true, width: "half" },
      { kind: "field", id: "a.uid", type: "text", label: t("Numéro IDE (CHE-…)", "UID number (CHE-…)"), help: t("Société étrangère : le numéro de son registre.", "Foreign company: the number in its own register."), required: true, width: "half" },
      { kind: "field", id: "a.incorporationDate", type: "date", label: t("Date de création", "Date of incorporation"), required: true, width: "half" },
      { kind: "field", id: "a.incorporationCountry", type: "text", suggest: "country", label: t("Pays d’enregistrement", "Country of registration"), required: true, width: "half" },
      { kind: "field", id: "a.seat", type: "text", label: t("Adresse du siège", "Registered address"), required: true, maxLength: 300 },
      { kind: "field", id: "a.companyTaxCountry", type: "text", suggest: "country", label: t("Pays où la société paie ses impôts", "Country where the company pays tax"), required: true, width: "half" },
      {
        kind: "field",
        id: "a.activityKind",
        type: "radio",
        required: true,
        label: t("Que fait la société aujourd’hui ?", "What does the company do today?"),
        options: [
          { value: "operates", label: t("Elle vend des produits ou des services", "It sells products or services") },
          { value: "supports", label: t("Elle travaille pour les autres sociétés de son groupe (direction, financement, services)", "It works for the other companies of its group (management, financing, services)") },
          { value: "assets", label: t("Elle détient seulement des biens (participations, immeubles, titres, comptes)", "It only holds assets (shareholdings, real estate, securities, accounts)") },
          { value: "notStarted", label: t("Elle n’a pas encore commencé", "It has not started yet") },
        ],
      },
      yesNo("a.listed", t("La société est-elle cotée en bourse ?", "Is the company listed on a stock exchange?"), { help: t("Répondez aussi oui si une société cotée en détient plus de la moitié.", "Also answer yes if a listed company owns more than half of it.") }),
      { kind: "field", id: "a.listedWhere", type: "text", label: t("Quelle société, quelle bourse ?", "Which company, which exchange?"), required: true, showIf: is("a.listed", "yes") },
      {
        kind: "group",
        id: "a.directors",
        label: t("Administrateurs, gérants et signataires", "Directors, managers and signatories"),
        help: t("Tous ceux inscrits au registre du commerce, chacun avec son droit de signature.", "Everyone recorded in the commercial register, each with their signing right."),
        itemLabel: t("Personne", "Person"),
        titleFields: ["lastName", "firstName"],
        minRows: 1,
        maxRows: 30,
        fields: [
          { kind: "field", id: "lastName", type: "text", label: t("Nom", "Last name"), required: true, width: "half" },
          { kind: "field", id: "firstName", type: "text", label: t("Prénom(s)", "First name(s)"), required: true, width: "half" },
          { kind: "field", id: "function", type: "text", label: t("Fonction", "Position"), required: true, width: "half" },
          {
            kind: "field",
            id: "signing",
            type: "radio",
            label: t("Signature", "Signature"),
            required: true,
            options: [
              { value: "individual", label: t("Seule", "Alone") },
              { value: "joint", label: t("À deux", "Jointly with another") },
              { value: "none", label: t("Aucune", "None") },
            ],
          },
          { kind: "field", id: "nationality", type: "text", label: t("Nationalité(s)", "Nationality(ies)"), required: true, width: "half", suggest: "countries" },
          { kind: "field", id: "country", type: "text", label: t("Pays où elle habite", "Country of residence"), required: true, width: "half", suggest: "country" },
        ],
      },
      { kind: "heading", id: "a.contactHeading", label: t("Personne de contact de la société", "The company's contact person"), help: t("La personne qu'Ark contacte pour ce dossier — en principe vous.", "The person Ark contacts about this file — usually you.") },
      { kind: "field", id: "a.contactName", type: "text", label: t("Nom", "Name"), required: true, width: "half" },
      { kind: "field", id: "a.contactEmail", type: "email", label: t("E-mail", "Email"), required: true, width: "half" },
      { kind: "field", id: "a.contactPhone", type: "tel", label: t("Téléphone", "Phone"), required: true, width: "half" },
      { kind: "field", id: "a.website", type: "text", label: t("Site internet", "Website"), width: "half" },
      yesNo("a.ownPremises", t("A-t-elle ses propres locaux ?", "Does it have its own premises?"), { help: t("Bureau, atelier, magasin. Une adresse de domiciliation ne compte pas.", "Office, workshop, shop. A domiciliation address does not count."), width: "half", showIf: isOp }),
      { kind: "field", id: "a.activityAddress", type: "text", label: t("Adresse des locaux, si ce n’est pas le siège", "Address of the premises, if not the registered office"), maxLength: 300, showIf: (a) => isOp(a) && a["a.ownPremises"] === "yes" },
      yesNo("a.ownStaff", t("A-t-elle ses propres employés ?", "Does it have its own employees?"), { help: t("Des personnes sous contrat de travail avec la société.", "People under an employment contract with the company."), width: "half", showIf: isOp }),
      // Retired 2026-11-13: yes/no is enough for the indicator.
      retired("a.staffCount", "integer", t("Combien d’employés ?", "How many employees?")),
    ],
  },

  // ---- B: beneficial owners ------------------------------------------------------------------------
  {
    id: "b.pp",
    section: "B",
    title: t("À qui appartient l’argent ?", "Who does the money belong to?"),
    intro: t("La loi appelle cette personne « l’ayant droit économique ».", "The law calls this person the “beneficial owner”."),
    showIf: isPP,
    blocks: [
      {
        kind: "field",
        id: "b.ppOwner",
        type: "radio",
        required: true,
        label: t("L’argent et les biens dont nous nous occupons sont-ils à vous ?", "Do the money and assets we deal with belong to you?"),
        help: t("Même si un compte ou un contrat est au nom d’un autre.", "Even if an account or a contract is in someone else's name."),
        options: [
          { value: "self", label: t("Oui, seulement à moi", "Yes, to me alone") },
          { value: "others", label: t("Non, ou pas seulement à moi", "No, or not to me alone") },
        ],
      },
      {
        kind: "group",
        id: "b.ppOthers",
        label: t("À qui d’autre ?", "Who else?"),
        itemLabel: t("Personne", "Person"),
        titleFields: ["lastName", "firstName"],
        minRows: 1,
        maxRows: 10,
        showIf: is("b.ppOwner", "others"),
        fields: [...personFields(), { kind: "field", id: "relation", type: "text", label: t("Lien avec vous", "Relationship to you"), width: "half" }],
      },
      yesNo("b.ppStructure", t("Ces biens sont-ils détenus par une société, un trust ou une fondation ?", "Are these assets held by a company, a trust or a foundation?"), { help: t("Exemple : un immeuble détenu par votre SA. Trust : structure où quelqu’un gère des biens pour d’autres.", "Example: a building held by your company. Trust: a structure in which someone manages assets for others.") }),
      { kind: "field", id: "b.ppStructureDetails", type: "textarea", label: t("Laquelle ? Nom, pays, et qui détient quoi", "Which one? Name, country, and who holds what"), help: t("Jusqu’à vous, étape par étape, avec la part de chacun.", "Down to you, step by step, with each one's share."), required: true, showIf: is("b.ppStructure", "yes") },
    ],
  },
  {
    id: "b.pm",
    section: "B",
    title: t("Qui détient la société ?", "Who holds the company?"),
    variants: [
      {
        when: isNonOp,
        intro: t(
          "Jusqu’aux personnes au bout de la chaîne, même avec une petite part. La loi les appelle ayants droit économiques.",
          "Down to the people at the end of the chain, even with a small share. The law calls them beneficial owners.",
        ),
      },
    ],
    showIf: isPM,
    blocks: [
      { kind: "note", id: "b.listedNote", showIf: isListed, text: t("Société cotée : nous verrons si cette page est nécessaire.", "Listed company: we will check whether this page is needed.") },
      holderGroup(1),
      // Operating company: control by other means (art. 2a al. 3 LBA), asked once.
      yesNo("b.qOther", t("Quelqu’un contrôle-t-il la société autrement ?", "Does anyone control the company in another way?"), {
        help: t("Ce qui compte : un accord entre actionnaires, un droit de veto, le pouvoir de nommer le conseil.", "What counts: a shareholders' agreement, a veto right, the power to appoint the board."),
        showIf: cascade,
        // A draft that answered « 25 % ou plus : oui » before 2026-11-15 was not asked this then (while someone still reaches 25 %).
        optionalIf: (a) => a["b.q25"] === "yes" && controllers25(a).length > 0,
        ui: "hidden",
      }),
      { kind: "field", id: "b.controlPersons", type: "persons", label: t("Qui ?", "Who?"), required: true, showIf: (a) => cascade(a) && a["b.qOther"] === "yes", ui: "hidden" },
      { kind: "field", id: "b.controlHow", type: "textarea", label: t("Comment ?", "How?"), maxLength: 1000, showIf: (a) => cascade(a) && a["b.qOther"] === "yes", ui: "hidden" },
      {
        kind: "field",
        id: "b.managers",
        type: "persons",
        label: t("Qui dirige la société au plus haut niveau ?", "Who runs the company at the highest level?"),
        help: t("Personne n’atteint 25 % ni ne contrôle autrement : la loi demande alors le ou les dirigeants.", "Nobody reaches 25% or controls otherwise: the law then asks for the senior manager(s)."),
        required: true,
        showIf: needsManager,
        ui: "hidden",
      },
      B_PERSONS,
      yesNo("b.forThird", t("La société détient-elle de l’argent ou des biens qui appartiennent à quelqu’un d’autre ?", "Does the company hold money or assets that belong to someone else?"), { help: t("Ce qui compte : l’argent ou les biens de clients ou d’autres personnes que la société garde ou gère pour eux.", "What counts: money or assets of clients or other people that the company keeps or manages for them."), showIf: isOp }),
      { kind: "field", id: "b.forThirdDetails", type: "textarea", label: t("À qui, et quoi ?", "Whose, and what?"), required: true, showIf: (a) => isOp(a) && a["b.forThird"] === "yes" },
      {
        kind: "field",
        id: "b.transparency",
        type: "radio",
        required: true,
        label: t("Les propriétaires de la société sont-ils inscrits au registre de transparence ?", "Are the company's owners recorded in the transparency register?"),
        help: t("Registre fédéral des propriétaires de sociétés, obligatoire depuis octobre 2026.", "The federal register of company owners, compulsory since October 2026."),
        options: [
          { value: "done", label: t("Oui", "Yes") },
          { value: "notYet", label: t("Pas encore", "Not yet") },
          { value: "unknown", label: t("Je ne sais pas", "I don't know") },
          { value: "notConcerned", label: t("Pas concernée (société étrangère)", "Not concerned (foreign company)") },
        ],
      },
      { kind: "note", id: "b.transparencyNote", showIf: (a) => a["b.transparency"] === "notYet" || a["b.transparency"] === "unknown", text: t("Nous pouvons faire l’inscription pour vous.", "We can make the filing for you.") },
      // Retired 2026-11-13.
      B_SHAREHOLDERS_RETIRED,
      // Retired 2026-11-15: replaced by the holders tree above.
      retired("b.q25", "radio", t("Une personne détient-elle 25 % ou plus de la société ?", "Does anyone own 25% or more of the company?"), {
        options: [
          { value: "yes", label: t("Oui", "Yes") },
          { value: "no", label: t("Non", "No") },
          { value: "unidentified", label: SAME_UNIDENTIFIED },
        ],
      }),
      B_OP_GROUP_25,
      B_OP_GROUP_OTHER,
      B_OP_GROUP_MANAGER,
      B_NONOP_GROUP,
      // Retired 2026-12-08 (Sam): « Je ne sais pas qui est derrière » — LBA needs the beneficial owner
      // identified. An earlier « yes » reads « Qui est derrière : à identifier » for Ark.
      retired("b.holdersUnknown", "radio", t("Qui est derrière", "Who is behind"), { options: [{ value: "yes", label: t("À identifier", "To identify") }] }),
      retired("b.unidentifiedReason", "textarea", t("Pourquoi ne sait-on pas qui c’est ?", "Why does nobody know who it is?")),
      retired("b.structure", "yesno", t("La société est-elle détenue à travers une autre société, un trust, une fondation ou un prête-nom ?", "Is the company owned through another company, a trust, a foundation or a nominee?")),
      retired("b.structureKinds", "checkboxes", t("Lesquels ?", "Which?"), {
        options: [
          { value: "company", label: t("Une autre société", "Another company") },
          { value: "trust", label: t("Un trust", "A trust") },
          { value: "foundation", label: t("Une fondation", "A foundation") },
          { value: "nominee", label: t("Un prête-nom", "A nominee") },
        ],
      }),
      retired("b.structureDetails", "textarea", t("Qui détient quoi, étape par étape jusqu’aux personnes ?", "Who holds what, step by step down to the people?")),
      retired("b.transparencyDate", "date", t("Date de la déclaration", "Date of the declaration")),
    ],
  },

  // ---- C: PEP, sanctions, criminal proceedings ------------------------------------------------------
  {
    id: "c",
    section: "C",
    title: t("Fonctions publiques, sanctions, procédures", "Public office, sanctions, proceedings"),
    intro: t("Ces trois questions vous concernent, ainsi que les personnes citées plus haut.", "These three questions cover you and the people named earlier."),
    variants: [{ when: isPM, intro: t("Ces trois questions concernent la société et les personnes qui la possèdent, la dirigent ou signent pour elle.", "These three questions cover the company and the people who own it, run it or sign for it.") }],
    blocks: [
      {
        kind: "field",
        id: "c.pep",
        type: "radio",
        required: true,
        label: t("Quelqu’un exerce-t-il, ou a-t-il exercé, une haute fonction publique, ou est-il proche d’une telle personne ?", "Does anyone hold, or has anyone held, a senior public office, or is anyone close to such a person?"),
        help: t(
          "Par exemple chef d’État, ministre, parlementaire national, juge suprême, officier général, dirigeant d’une entreprise publique ou d’un parti, en Suisse, à l’étranger ou dans une organisation internationale (fédérations sportives comprises). Proche : famille, ami ou associé. Une fonction suisse quittée il y a plus de 18 mois ne compte plus. La loi parle de « personne politiquement exposée » (PPE).",
          "For example a head of state, minister, member of a national parliament, supreme court judge, general, head of a state-owned company or of a party, in Switzerland, abroad or in an international organisation (sports federations included). Close: family, friend or business partner. A Swiss office left more than 18 months ago no longer counts. The law calls this a “politically exposed person” (PEP).",
        ),
        options: [
          { value: "none", label: t("Non", "No") },
          { value: "pep", label: t("Oui", "Yes") },
          { value: "close", label: t("Oui, un proche", "Yes, someone close") },
        ],
      },
      {
        kind: "field",
        id: "c.pepKinds",
        type: "checkboxes",
        required: true,
        label: t("Où ?", "Where?"),
        showIf: (a) => a["c.pep"] === "pep" || a["c.pep"] === "close",
        options: [
          { value: "foreign", label: t("À l’étranger", "Abroad") },
          { value: "swiss", label: t("En Suisse", "In Switzerland") },
          { value: "intl", label: t("Organisation internationale ou fédération sportive", "International organisation or sports federation") },
        ],
      },
      { kind: "field", id: "c.pepDetails", type: "textarea", label: t("Qui, quelle fonction, où, quand ? Pour un proche : quel lien ?", "Who, which office, where, when? For someone close: what link?"), required: true, showIf: (a) => a["c.pep"] === "pep" || a["c.pep"] === "close" },
      yesNo("c.sanctions", t("Quelqu’un figure-t-il sur une liste de sanctions, ou fait-il des affaires avec des personnes ou des pays sous sanctions ?", "Is anyone on a sanctions list, or doing business with sanctioned people or countries?"), { help: t("Listes de la Suisse, de l’UE, de l’ONU ou des États-Unis.", "Lists of Switzerland, the EU, the UN or the United States.") }),
      { kind: "field", id: "c.sanctionsDetails", type: "textarea", label: t("Qui, et quel lien avec les sanctions ?", "Who, and what link with the sanctions?"), required: true, showIf: is("c.sanctions", "yes") },
      yesNo(
        "c.criminal",
        t("Quelqu’un fait-il l’objet d’une enquête pénale, ou d’une condamnation encore inscrite, pour blanchiment ou une infraction proche ?", "Is anyone under criminal investigation, or subject to a conviction still on record, for money laundering or a related offence?"),
        { help: t("Ce qui compte : corruption, escroquerie, abus de confiance, fraude fiscale grave, financement du terrorisme, en Suisse ou à l’étranger.", "What counts: bribery, fraud, breach of trust, serious tax fraud, terrorist financing, in Switzerland or abroad.") },
      ),
      { kind: "field", id: "c.criminalDetails", type: "textarea", label: t("Qui, quoi, quelle autorité, où en est-on ?", "Who, what, which authority, what stage?"), required: true, showIf: is("c.criminal", "yes") },
    ],
  },

  // ---- D: services and activity ----------------------------------------------------------------------
  {
    id: "d",
    section: "D",
    title: t("Votre mandat", "Your mandate"),
    blocks: [
      { kind: "field", id: "d.servicesPm", type: "checkboxes", required: true, label: t("Que nous demandez-vous ?", "What are you asking us for?"), options: PM_SERVICES, showIf: isPM },
      { kind: "field", id: "d.servicesPp", type: "checkboxes", required: true, label: t("Que nous demandez-vous ?", "What are you asking us for?"), options: PP_SERVICES, showIf: isPP },
      { kind: "field", id: "d.servicesOther", type: "text", label: t("Laquelle ?", "Which one?"), required: true, showIf: (a) => has("d.servicesPm", "other")(a) || has("d.servicesPp", "other")(a) },
      { kind: "field", id: "d.purpose", type: "textarea", label: t("But de la société (statuts)", "Company purpose (articles)"), required: true, maxLength: 2000, showIf: isPM },
      {
        kind: "field",
        id: "d.activity",
        type: "textarea",
        label: t("Décrivez l’activité de la société et son secteur", "Describe the company's business and its sector"),
        help: t("Ce qu’elle vend ou fait, pour qui et où.", "What it sells or does, for whom and where."),
        variants: [{ when: isNonOp, label: t("Que détient la société ?", "What does the company hold?"), help: t("Ses biens et participations, et où ils se trouvent.", "Its assets and holdings, and where they are.") }],
        required: true,
        maxLength: 2500,
        showIf: isPM,
      },
      { kind: "field", id: "d.companies", type: "textarea", label: t("Quelles sociétés (existantes ou à créer), et que font-elles ?", "Which companies (existing or to be created), and what do they do?"), maxLength: 2000, showIf: ppCompanyConcerned },
      {
        kind: "field",
        id: "d.countries",
        type: "text",
        // The shared country picker taking several; the answer stays the comma-separated names
        // (any text typed by hand stays, so older answers with currencies still read).
        suggest: "countries",
        label: t("Dans quels pays la société travaille-t-elle et fait-elle des paiements ?", "In which countries does the company work and make payments?"),
        variants: [{ when: isPP, label: t("Dans quels pays travaillez-vous, avez-vous des biens ou faites-vous des paiements ?", "In which countries do you work, hold assets or make payments?") }],
        required: true,
        maxLength: 700,
      },
      {
        kind: "field",
        id: "d.counterparties",
        type: "textarea",
        label: t("Qui sont ses principaux clients et fournisseurs ?", "Who are its main customers and suppliers?"),
        help: t("Le genre suffit, par exemple : PME genevoises de l'immobilier, fournisseurs informatiques en Suisse.", "The kind is enough, for example: Geneva real-estate SMEs, IT suppliers in Switzerland."),
        variants: [{ when: isPP, label: t("Qui sont vos principaux clients et fournisseurs ?", "Who are your main customers and suppliers?") }],
        required: true,
        maxLength: 2000,
      },
      { kind: "field", id: "d.group", type: "text", label: t("Autres sociétés du même groupe", "Other companies of the same group"), help: t("Même société mère ou mêmes propriétaires.", "Same parent company or same owners."), maxLength: 400, showIf: isPM },
      yesNo("d.licence", t("L’activité demande-t-elle une autorisation officielle en Suisse ?", "Does the business need an official licence in Switzerland?"), { help: t("Ce qui compte : une activité qui demande l’accord de la FINMA, du canton ou d’une autre autorité (banque, assurance, gestion de fortune, restaurant, santé…).", "What counts: a business that needs approval from FINMA, the canton or another authority (banking, insurance, asset management, restaurant, healthcare…)."), showIf: (a) => isPM(a) || ppCompanyConcerned(a) }),
      { kind: "field", id: "d.licenceDetails", type: "textarea", label: t("Laquelle, quelle autorité, où en est la demande ?", "Which one, which authority, where does the application stand?"), required: true, maxLength: 1000, showIf: (a) => a["d.licence"] === "yes" && (isPM(a) || ppCompanyConcerned(a)) },
      // Retired 2026-11-13: both are in the financial statements asked in H.
      retired("d.turnover", "money", t("Chiffre d’affaires du dernier exercice (CHF)", "Turnover of the last financial year (CHF)")),
      retired("d.balance", "money", t("Total du bilan (CHF)", "Balance sheet total (CHF)")),
    ],
  },

  // ---- E, F, G: money (one screen) ------------------------------------------------------------------
  {
    id: "e",
    section: "E",
    title: t("L’argent", "Money"),
    blocks: [
      {
        kind: "field",
        id: "e.companyAssetSources",
        type: "checkboxes",
        required: true,
        label: t("D’où vient l’argent de la société ?", "Where does the company's money come from?"),
        showIf: isPM,
        options: [
          { value: "activity", label: t("Son activité", "Its business"), showIf: isOp },
          { value: "capital", label: t("Capital apporté", "Capital paid in") },
          { value: "shareholderLoans", label: t("Prêts d’actionnaires", "Shareholder loans") },
          { value: "loans", label: t("Prêts de banques ou d’autres", "Loans from banks or others") },
          { value: "other", label: t("Autre", "Other") },
        ],
      },
      { kind: "field", id: "e.companyAssets", type: "textarea", label: t("Précisez", "Please specify"), required: true, maxLength: 2000, showIf: (a) => isNonOp(a) || (isPM(a) && has("e.companyAssetSources", "other")(a)) },
      { kind: "field", id: "e.ownersWealth", type: "textarea", label: t("D’où vient la fortune des propriétaires ?", "Where does the owners' wealth come from?"), help: t("Une phrase par personne : salaire, entreprise, héritage…", "One sentence per person: salary, business, inheritance…"), required: true, maxLength: 2000, showIf: (a) => isOp(a) && !isListed(a) },
      {
        kind: "field",
        id: "e.wealthSources",
        type: "checkboxes",
        required: true,
        label: t("D’où vient votre fortune ?", "Where does your wealth come from?"),
        showIf: isPP,
        options: [
          { value: "salary", label: t("Salaire", "Salary") },
          { value: "selfEmployed", label: t("Activité indépendante ou entreprise", "Self-employment or business") },
          { value: "companySale", label: t("Vente d’une société", "Sale of a company") },
          { value: "inheritance", label: t("Héritage ou donation", "Inheritance or gift") },
          { value: "investments", label: t("Placements", "Investments") },
          { value: "realEstate", label: t("Immobilier", "Real estate") },
          { value: "other", label: t("Autre", "Other") },
        ],
      },
      { kind: "field", id: "e.wealthDetails", type: "textarea", label: t("Précisez en une phrase", "Say more in one sentence"), help: t("Ce qui a créé la fortune, et quand.", "What created the wealth, and when."), required: true, maxLength: 2000, showIf: isPP },
      { kind: "field", id: "e.otherWealth", type: "textarea", label: t("D’où vient la fortune des autres personnes ?", "Where does the other people's wealth come from?"), help: t("Pour chacune : salaire, entreprise, héritage…", "For each one: salary, business, inheritance…"), required: true, maxLength: 2000, showIf: (a) => isPP(a) && a["b.ppOwner"] === "others" },

      { kind: "heading", id: "f.heading", section: "F", label: t("Argent confié à Ark", "Money entrusted to Ark") },
      yesNo("f.funds", t("Allez-vous confier de l'argent à Ark, par exemple le capital d'une société à créer ?", "Will you entrust money to Ark, for example the capital of a company to be set up?"), { help: t("Nos honoraires ne comptent pas.", "Our fees do not count.") }),
      { kind: "field", id: "f.origin", type: "textarea", label: t("D’où vient cet argent, et à qui est-il ?", "Where does this money come from, and whose is it?"), help: t("Ce qui l’a produit (une vente, un héritage…), quand, et qui en est le propriétaire.", "What produced it (a sale, an inheritance…), when, and who owns it."), required: true, maxLength: 4100, showIf: is("f.funds", "yes") },
      { kind: "field", id: "f.amount", type: "money", label: t("Montant", "Amount"), required: true, width: "half", showIf: is("f.funds", "yes") },
      { kind: "field", id: "f.currency", type: "select", label: t("Devise", "Currency"), required: true, width: "half", options: CURRENCIES, showIf: is("f.funds", "yes") },
      { kind: "field", id: "f.currencyOther", type: "text", label: t("Quelle devise ?", "Which currency?"), required: true, width: "half", maxLength: 40, showIf: (a) => a["f.funds"] === "yes" && a["f.currency"] === "other" },
      // A client's own account Ark can reach (power of attorney, signature, e-banking) counts for the
      // LBA even when no money is entrusted (Ricci, 2026-11-17; Sam « Ok mieux », 2026-11-17). A fact only.
      yesNo("f.bankAccess", t("Aurons-nous accès à l'un de vos comptes bancaires (procuration, signature ou e-banking) ?", "Will we have access to one of your bank accounts (power of attorney, signature or e-banking)?")),
      {
        kind: "group",
        id: "f.accounts",
        label: t("Quels comptes ?", "Which accounts?"),
        itemLabel: t("Compte", "Account"),
        addLabel: t("Ajouter un compte", "Add an account"),
        titleFields: ["bank"],
        minRows: 1,
        maxRows: 10,
        showIf: is("f.bankAccess", "yes"),
        fields: [
          { kind: "field", id: "bank", type: "text", label: t("Banque", "Bank"), required: true, width: "half", maxLength: 200 },
          { kind: "field", id: "country", type: "text", label: t("Pays", "Country"), required: true, width: "half", suggest: "country" },
          { kind: "field", id: "holder", type: "text", label: t("Titulaire du compte", "Account holder"), required: true, maxLength: 300 },
          {
            kind: "field",
            id: "access",
            type: "checkboxes",
            label: t("Type d’accès", "Type of access"),
            required: true,
            options: [
              { value: "view", label: t("Consultation uniquement", "View only") },
              { value: "prepare", label: t("Préparation de paiements", "Preparing payments") },
              { value: "execute", label: t("Autorisation ou exécution de paiements", "Authorising or executing payments") },
            ],
          },
        ],
      },
      // Asked only when no account was listed just above: the bank, country and holder are never asked twice.
      { kind: "field", id: "f.bank", type: "text", label: t("Depuis quel compte ?", "From which account?"), help: t("Banque, pays et titulaire.", "Bank, country and account holder."), required: true, maxLength: 450, showIf: (a) => a["f.funds"] === "yes" && a["f.bankAccess"] !== "yes" },

      { kind: "heading", id: "g.heading", section: "G", label: t("Activité prévue", "Expected activity") },
      { kind: "field", id: "g.turnover", type: "money", label: t("Chiffre d’affaires annuel (CHF)", "Annual turnover (CHF)"), help: t("Celui du dernier exercice. Pour une société nouvelle, une estimation suffit.", "The last financial year's. For a new company, an estimate is enough."), width: "half", required: true, showIf: isOp },
      // No turnover to give (a person, a non-operating company): what goes through the client's bank accounts, all of them.
      { kind: "field", id: "g.amount", type: "money", label: t("Montant qui passera en un an sur vos comptes bancaires (CHF)", "Amount that will go through your bank accounts in a year (CHF)"), help: t("Sur tous vos comptes bancaires : entrées et sorties d'une année ordinaire, une estimation suffit.", "Across all your bank accounts: what comes in and goes out in an ordinary year; an estimate is enough."), width: "half", required: true, optionalIf: answeredBefore, showIf: (a) => !isOp(a) },
      { kind: "field", id: "g.typesPm", type: "checkboxes", required: true, label: t("Quels genres de paiements prévoyez-vous ?", "What kinds of payments do you expect?"), options: PM_OPERATIONS, showIf: isPM },
      { kind: "field", id: "g.typesPp", type: "checkboxes", required: true, label: t("Quels genres de paiements prévoyez-vous ?", "What kinds of payments do you expect?"), options: PP_OPERATIONS, showIf: isPP },
      { kind: "field", id: "g.typesOther", type: "text", label: t("Lequel ?", "Which one?"), required: true, showIf: (a) => has("g.typesPm", "other")(a) || has("g.typesPp", "other")(a) },
      // Retired 2026-11-15: payments counted and totalled (first one text field, then two numbers);
      // a turnover or the amount through the accounts says enough (Sam, 2026-11-15).
      retired("g.operations", "text", t("Combien de paiements par an, pour quel total ?", "How many payments a year, for what total?")),
      retired("g.paymentsPerYear", "integer", t("Paiements par an", "Payments per year")),
      retired("g.paymentsTotal", "money", t("Total par an (CHF)", "Total per year (CHF)")),
      // Retired 2026-11-13.
      retired("f.more", "text", t("Autres versements prévus ?", "Other payments planned?")),
      retired("g.turnoverPp", "money", t("Chiffre d'affaires annuel prévu (CHF, seulement si une société est concernée)", "Expected annual turnover (CHF, only if a company is concerned)")),
    ],
  },

  // ---- H: documents ----------------------------------------------------------------------------------
  {
    id: "h",
    section: "H",
    title: t("Documents", "Documents"),
    intro: t("Joignez chaque document, ou dites-nous que vous l’envoyez autrement. PDF ou photo (JPG, PNG, HEIC).", "Attach each document, or tell us you are sending it another way. PDF or photo (JPG, PNG, HEIC)."),
    special: "documents",
    blocks: [],
  },

  // ---- I: declarations -------------------------------------------------------------------------------
  {
    id: "i",
    section: "I",
    title: t("Signature", "Signature"),
    blocks: [
      { kind: "note", id: "i.declarations", text: t("{declarations}", "{declarations}") },
      {
        kind: "group",
        id: "i.signers",
        label: t("Qui signe pour la société ?", "Who signs for the company?"),
        help: t("Une ou deux personnes qui peuvent l’engager.", "One or two people who can bind it."),
        itemLabel: t("Signataire", "Signatory"),
        titleFields: ["lastName", "firstName"],
        minRows: 1,
        maxRows: 2,
        showIf: isPM,
        fields: [
          { kind: "field", id: "lastName", type: "text", label: t("Nom", "Last name"), required: true, width: "half" },
          { kind: "field", id: "firstName", type: "text", label: t("Prénom(s)", "First name(s)"), required: true, width: "half" },
          { kind: "field", id: "function", type: "text", label: t("Fonction", "Position"), required: true, width: "half" },
          { kind: "field", id: "email", type: "email", label: t("E-mail pour signer en ligne", "Email to sign online"), help: t("Chacun reçoit un lien et un code. Sans e-mail, on signe sur papier.", "Each person receives a link and a code. Without an email, the form is signed on paper."), width: "half" },
        ],
      },
      { kind: "field", id: "i.place", type: "text", label: t("Lieu", "Place"), required: true, width: "half" },
      { kind: "field", id: "i.accept", type: "boolean", required: true, label: t("J’ai lu ces déclarations. Je les confirmerai en signant.", "I have read these declarations. I will confirm them by signing.") },
    ],
  },

  {
    id: "review",
    title: t("Relire et envoyer", "Review and send"),
    special: "review",
    blocks: [],
  },
];

/**
 * Answers a new case starts with, before Ark's prefill: an operating company's money comes from
 * its business unless the client says otherwise. Not marked as Ark's prefill.
 */
export function routeDefaults(route: string): Answers {
  return route === "pm-op" ? { "e.companyAssetSources": ["activity"] } : {};
}

// ---- declarations (section I), shown in the form and printed in the PDF ----------------------------

export function declarations(a: Answers): { intro: ReturnType<typeof t>; items: ReturnType<typeof t>[]; closing: ReturnType<typeof t> } {
  const closing = t(
    "Une fausse déclaration intentionnelle sur l'ayant droit économique est punissable (art. 251 CP, faux dans les titres).",
    "An intentionally false statement about the beneficial owner is a criminal offence (art. 251 of the Swiss Criminal Code, forgery of documents).",
  );
  if (isPP(a)) {
    return {
      intro: t("En signant, je confirme :", "By signing, I confirm:"),
      items: [
        t("que les informations de ce formulaire sont exactes et complètes ;", "that the information in this form is accurate and complete;"),
        t("que l'ayant droit économique des avoirs est la personne indiquée au point B ;", "that the beneficial owner of the assets is the person stated in section B;"),
        t("que mes avoirs proviennent d'activités légales ;", "that my assets come from lawful activities;"),
        t("que je ne suis ni une PPE, ni proche d'une PPE, ni sous sanctions, sauf indication contraire au point C ;", "that I am not a PEP, close to a PEP or subject to sanctions, unless stated otherwise in section C;"),
        t("que j'informerai Ark Fiduciaire SA sans délai de tout changement de ces informations pendant notre relation ;", "that I will inform Ark Fiduciaire SA without delay of any change to this information during our relationship;"),
        t("que je prends note qu'Ark Fiduciaire SA conserve et traite ces données pour remplir ses obligations légales.", "that I note that Ark Fiduciaire SA keeps and processes this data to meet its legal duties."),
      ],
      closing,
    };
  }
  return {
    intro: t("En signant pour la société, nous confirmons :", "By signing for the company, we confirm:"),
    items: [
      t("être autorisés à représenter la société ;", "that we are authorised to represent the company;"),
      t("que les informations de ce formulaire sont exactes et complètes ;", "that the information in this form is accurate and complete;"),
      isNonOp(a)
        ? t("que les ayants droit économiques des avoirs de la société sont les personnes indiquées au point B ;", "that the beneficial owners of the company's assets are the persons stated in section B;")
        : t(
            "que le point B désigne les ayants droit économiques de la société ou, à défaut, son dirigeant le plus haut placé ;",
            "that section B names the company's beneficial owners or, failing that, its most senior manager;",
          ),
      t("que les avoirs de la société proviennent d'activités légales ;", "that the company's assets come from lawful activities;"),
      t("que ni la société ni aucune personne mentionnée n'est une PPE, proche d'une PPE ou sous sanctions, sauf indication contraire au point C ;", "that neither the company nor any person mentioned is a PEP, close to a PEP or subject to sanctions, unless stated otherwise in section C;"),
      t("que nous informerons Ark Fiduciaire SA sans délai de tout changement pendant notre relation (actionnaires, contrôle, ayants droit économiques, administrateurs, signataires, activité) ;", "that we will inform Ark Fiduciaire SA without delay of any change during our relationship (shareholders, control, beneficial owners, directors, signatories, activity);"),
      t("que nous prenons note qu'Ark Fiduciaire SA conserve et traite ces données pour remplir ses obligations légales.", "that we note that Ark Fiduciaire SA keeps and processes this data to meet its legal duties."),
    ],
    closing,
  };
}

/** Name of the client as shown in titles: company name, or "NOM Prénom". */
export function clientName(a: Answers): string {
  if (isPM(a)) return String(a["a.name"] || "").trim();
  const last = String(a["a.lastName"] || "").trim();
  return [last ? last.toLocaleUpperCase("fr-CH") : "", String(a["a.firstName"] || "").trim()].filter(Boolean).join(" ");
}

/**
 * Persons of section B whose identity Ark needs, for documents: a person's other owners (PP); on a
 * non-operating company every person behind it; on an operating one the persons at 25 % or more,
 * those who control it otherwise and, failing them, the senior managers.
 */
export function sectionBPersons(a: Answers): { group: string; row: Row }[] {
  if (isPP(a)) return a["b.ppOwner"] === "others" ? (Array.isArray(a["b.ppOthers"]) ? (a["b.ppOthers"] as Row[]) : []).map((row) => ({ group: "b.ppOthers", row })) : [];
  if (!holdersAsked(a)) return [];
  const wanted = isNonOp(a)
    ? referencedPersonIds(a)
    : new Set([
        ...controllers25(a).map((s) => s.personId),
        ...(a["b.qOther"] === "yes" ? idList(a["b.controlPersons"]) : []),
        ...(needsManager(a) ? idList(a["b.managers"]) : []),
      ]);
  return personsOf(a)
    .filter((row) => wanted.has(row._id))
    .map((row) => ({ group: "b.persons", row }));
}
