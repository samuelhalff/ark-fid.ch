export type TeamMember = {
  name: string;
  role:
    | "Partner"
    | "ManagingPartner"
    | "Tax"
    | "ProjectManager"
    | "OfficeManager"
    | "SeniorAccountant"
    | "Associate";
  profilePic: string;
  social: {
    linkedin: string;
  };
  bioShort: string;
  bioLong?: string;
  pbmUrl?: string;
  education?: string[];
  languages?: string[];
  memberships?: string[];
  credentials?: string[];
};

export const teamMembers: TeamMember[] = [
  {
    name: "Hassan Barbir",
    role: "Partner",
    profilePic: "/assets/team/hb.avif",
    social: {
      linkedin: "https://www.linkedin.com/in/hassanbarbir",
    },
    bioShort:
      "Partner at Ark Fiduciaire SA. Focus on corporate structuring, governance and cross‑border matters.",
    bioLong:
      "Hassan advises on corporate structuring, tax‑efficient reorganizations and governance for growth‑stage and international groups. Admitted to the bar in 2013 and holding an LL.M. in Tax (University of Geneva), he combines pragmatic deal execution with cross‑border coordination. He works in French, English and Italian.",
    pbmUrl: "https://pbm.law/fr/team/hassan-barbir",
    education: [
      "LL.M. Tax, University of Geneva",
      "Master in Law, University of Geneva",
      "Bachelor in Law, University of Geneva",
    ],
    languages: ["French", "English", "Italian"],
    memberships: ["ODAGE", "FSA"],
    credentials: ["Admitted to the Geneva bar (2013)"],
  },
  {
    name: "Samuel Halff",
    role: "ManagingPartner",
    profilePic: "/assets/team/sh.avif",
    social: {
      linkedin: "https://www.linkedin.com/in/samuelhalff",
    },
    bioShort:
      "Managing partner at Ark Fiduciaire SA. Finance, M&A and operations oriented.",
    bioLong:
      "Samuel focuses on finance operations, M&A readiness and leadership reporting. Admitted to the bar in 2013 and holder of an LL.M. from UCLA (2019–2020), he helps teams put in place reliable data, processes and governance that scale through transactions. He works in French, English and German.",
    pbmUrl: "https://pbm.law/fr/team/samuel-halff",
    education: [
      "LL.M., UCLA (University of California, Los Angeles)",
      "Master in Law, University of Geneva",
    ],
    languages: ["French", "English", "German"],
    credentials: ["Admitted to the Geneva bar (2013)"],
  },
  {
    name: "Rodrigue Sperisen",
    role: "Partner",
    profilePic: "/assets/team/rs.avif",
    social: {
      linkedin: "https://www.linkedin.com/in/rodrigue-sperisen-74543a185",
    },
    bioShort:
      "Partner at Ark Fiduciaire SA. Accounting and finance operations specialist.",
    bioLong:
      "Rodrigue is a TEP‑qualified lawyer (STEP Diploma, 2009; bar 2005) who designs robust ownership, governance and succession frameworks for companies and founders. He brings trust and estate structuring experience and builds clear, decision‑ready reporting with sound processes and tooling. He works in French and English.",
    pbmUrl: "https://pbm.law/fr/team/rodrigue-sperisen",
    education: ["Master in Law, University of Neuchâtel"],
    languages: ["French", "English"],
    memberships: [
      "ODAGE",
      "FSA",
      "OAR SFA-FSN",
      "STEP",
      "ASDS",
      "Fondation pour le droit de l'art",
    ],
    credentials: ["Admitted to the Geneva bar (2005)", "STEP Diploma (2009)"],
  },
  {
    name: "Lassana Dioum",
    role: "Partner",
    profilePic: "/assets/team/ld.avif",
    social: {
      linkedin: "https://www.linkedin.com/in/lassana-dioum-b429622b",
    },
    bioShort:
      "Partner at Ark Fiduciaire SA. Tax, payroll and compliance for SMEs and international teams.",
    bioLong:
      "Lassana leads tax, payroll and compliance programs for SMEs and international teams. Admitted to the bar in 2012 and graduate in economic law (University of Geneva), he coordinates filings, rulings and process implementation across jurisdictions with a focus on practical, people‑friendly execution. He works in French, English and Spanish.",
    pbmUrl: "https://pbm.law/fr/team/lassana-dioum",
    education: [
      "Master in Economic Law, University of Geneva",
      "Bachelor in Law, University of Geneva",
      "HEC, University of Geneva",
    ],
    languages: ["French", "English", "Spanish"],
    memberships: ["ODAGE", "FSA", "IBA", "IFA", "AIJA"],
    credentials: ["Admitted to the Geneva bar (2012)"],
  },
  {
    name: "Anthony Touboul",
    role: "Tax",
    profilePic: "/assets/team/at.avif",
    social: {
      linkedin: "https://ch.linkedin.com/in/touboulanthony",
    },
    bioShort:
      "Tax specialist supporting individuals and companies with Swiss and international tax compliance.",
    pbmUrl: "https://pbm.law/fr/team/anthony-touboul",
  },
  {
    name: "Celeste Leal",
    role: "ProjectManager",
    profilePic: "/assets/team/cl.avif",
    social: {
      linkedin: "https://www.linkedin.com/in/c%C3%A9lesteleal",
    },
    bioShort:
      "Project manager driving client and internal projects, ensuring smooth onboarding and efficient processes.",
    pbmUrl: "https://pbm.law/fr/team/celeste-leal",
  },
  {
    name: "Sébastien Gallié",
    role: "SeniorAccountant",
    profilePic: "/assets/team/sg.avif",
    social: {
      linkedin: "https://ch.linkedin.com/in/s%C3%A9bastien-galli%C3%A9",
    },
    bioShort:
      "Senior accountant managing bookkeeping, reporting and monthly closes for clients; focused on reliable numbers and clear deliverables.",
  },
  {
    name: "Catia Cardoso",
    role: "Associate",
    profilePic: "",
    social: {
      linkedin: "",
    },
    bioShort:
      "Supports administrative and accounting operations for day-to-day client needs.",
  },
  {
    name: "Dima Ukbabe",
    role: "OfficeManager",
    profilePic: "",
    social: {
      linkedin: "",
    },
    bioShort:
      "Office manager in charge of admin and accounting; supports day‑to‑day client operations.",
  },
];

const getLastName = (name: string) => name.trim().split(/\s+/).at(-1) || name;

export const getTeamMembersSortedByLastName = (members: TeamMember[]) =>
  [...members].sort((a, b) =>
    getLastName(a.name).localeCompare(getLastName(b.name), undefined, {
      sensitivity: "base",
    }),
  );

export const isPartnerRole = (role: TeamMember["role"]) =>
  role === "Partner" || role === "ManagingPartner";

// Helpers for routing/profile pages
export const slugify = (s: string) =>
  s
    .normalize("NFD")
    // strip combining diacritical marks
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

export const getMemberSlug = (m: TeamMember) => slugify(m.name);
export const findMemberBySlug = (slug: string): TeamMember | undefined =>
  teamMembers.find((m) => getMemberSlug(m) === slug);

/** Exact (case-insensitive, trimmed) name match; used to map an article author to a team member. */
export const findMemberByName = (name?: string): TeamMember | undefined => {
  const needle = (name || "").trim().toLowerCase();
  if (!needle) return undefined;
  return teamMembers.find((m) => m.name.trim().toLowerCase() === needle);
};

/**
 * A review only counts when it covers the current version of the article:
 * reviewedBy + reviewedAt must be set, reviewedAt must be a valid YYYY-MM-DD date
 * and not older than article.updated ?? article.date.
 */
export const isReviewCurrent = (article: {
  reviewedBy?: string;
  reviewedAt?: string;
  updated?: string;
  date?: string;
}): boolean => {
  const { reviewedBy, reviewedAt } = article;
  if (!reviewedBy || !reviewedAt) return false;
  const iso = /^\d{4}-\d{2}-\d{2}/;
  if (!iso.test(reviewedAt)) return false;
  const reference = article.updated ?? article.date;
  if (reference && iso.test(reference)) {
    return reviewedAt.slice(0, 10) >= reference.slice(0, 10);
  }
  return true;
};

/** ISO 639-1 codes for the language names stored on team members. */
const LANGUAGE_CODES: Record<string, string> = {
  French: "fr",
  English: "en",
  German: "de",
  Italian: "it",
  Spanish: "es",
  Portuguese: "pt",
};

/**
 * Shows a team member's language in the page language ("English" becomes
 * « anglais » on French pages). Unknown names are returned unchanged.
 */
export const localizeLanguageName = (name: string, locale: string): string => {
  const code = LANGUAGE_CODES[name];
  if (!code) return name;
  try {
    const label = new Intl.DisplayNames([locale], { type: "language" }).of(code);
    if (!label) return name;
    return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
  } catch {
    return name;
  }
};
