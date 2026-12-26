// Barometer of Geneva and Vaud companies: figures shown on the page, all
// derived from public/assets/data/barometre/barometre-ge-vd.json (written by
// scripts/barometre/build.mjs from the SOGC API). Nothing here is typed by hand.
import raw from "@/public/assets/data/barometre/barometre-ge-vd.json";

export type LegalFormKey = "sa" | "sarl" | "ei" | "snc" | "assoc" | "branch" | "other";
export type CantonRow = {
  creations: number;
  deletions: number;
  bankruptcies: number | null;
  legalForms: Record<LegalFormKey, number>;
  aiNames: number;
  techNames: number;
  namedEntities: number;
  seatTransferMentions: number;
};
export type MonthRow = { month: string; GE: CantonRow; VD: CantonRow };
export type BarometreData = {
  firstMonth: string;
  lastMonth: string;
  updated: string;
  legalFormKeys: LegalFormKey[];
  source: { bankruptciesFrom: string };
  nameTokens: { ai: string[]; tech: string[] };
  months: MonthRow[];
};

export const data = raw as unknown as BarometreData;
export const CANTONS = ["GE", "VD"] as const;
export type Scope = "GE" | "VD" | "ALL";

export type Totals = {
  creations: number;
  deletions: number;
  bankruptcies: number | null;
  legalForms: Record<LegalFormKey, number>;
  aiNames: number;
  techNames: number;
  namedEntities: number;
};

function emptyTotals(): Totals {
  return {
    creations: 0,
    deletions: 0,
    bankruptcies: 0,
    legalForms: { sa: 0, sarl: 0, ei: 0, snc: 0, assoc: 0, branch: 0, other: 0 },
    aiNames: 0,
    techNames: 0,
    namedEntities: 0,
  };
}

/** Sum of the given months for one canton or both. Bankruptcies are null if any month lacks them. */
export function sum(rows: MonthRow[], scope: Scope): Totals {
  const t = emptyTotals();
  for (const m of rows) {
    for (const c of scope === "ALL" ? CANTONS : [scope]) {
      const r = m[c];
      t.creations += r.creations;
      t.deletions += r.deletions;
      t.bankruptcies = t.bankruptcies === null || r.bankruptcies === null ? null : t.bankruptcies + r.bankruptcies;
      for (const k of data.legalFormKeys) t.legalForms[k] += r.legalForms[k];
      t.aiNames += r.aiNames;
      t.techNames += r.techNames;
      t.namedEntities += r.namedEntities;
    }
  }
  return t;
}

export function monthsOf(year: number, upToMonth = 12): MonthRow[] {
  return data.months.filter((m) => {
    const y = Number(m.month.slice(0, 4));
    const mo = Number(m.month.slice(5, 7));
    return y === year && mo <= upToMonth;
  });
}

export const lastYear = Number(data.lastMonth.slice(0, 4));
export const lastMonthNum = Number(data.lastMonth.slice(5, 7));
export const isFullYear = lastMonthNum === 12;

/** Latest month and the same month one year earlier. */
export function latestMonth() {
  const cur = data.months.find((m) => m.month === data.lastMonth)!;
  const prevKey = `${lastYear - 1}-${data.lastMonth.slice(5, 7)}`;
  const prev = data.months.find((m) => m.month === prevKey) ?? null;
  return { cur, prev };
}

/** Year to date (January to the latest month) and the same period one year earlier. */
export function yearToDate() {
  return {
    cur: (scope: Scope) => sum(monthsOf(lastYear, lastMonthNum), scope),
    prev: (scope: Scope) => sum(monthsOf(lastYear - 1, lastMonthNum), scope),
  };
}

export function years(): number[] {
  const first = Number(data.firstMonth.slice(0, 4));
  return Array.from({ length: lastYear - first + 1 }, (_, i) => first + i);
}

export function pctChange(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

export function share(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

export const PAGE_PATH = "/barometre-entreprises-geneve-vaud";
export const PAGE_LOCALES = ["fr", "en", "de"] as const;
export type PageLocale = (typeof PAGE_LOCALES)[number];
export const CSV_URL = "/assets/data/barometre/barometre-ge-vd.csv";
export const JSON_URL = "/assets/data/barometre/barometre-ge-vd.json";
export const svgUrl = (l: PageLocale) => `/assets/data/barometre/barometre-ge-vd-${l}.svg`;
