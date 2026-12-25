import type { Locale } from "../i18n-locales";
import { FEES, OFFERS, formatChf, offerFactsForAssistant } from "../offers";

const amounts = {
  "payroll.perEmployeeMonthly": FEES.payrollPerEmployeeMonth,
  "payroll.perEmployeeYearly": FEES.payrollPerEmployeeMonth * 12,
  "starter.monthly": OFFERS.accountingStarter.amount,
  opening: FEES.fileOpening,
  "domiciliation.yearly": OFFERS.domiciliation.amount,
  sarlFormation: OFFERS.sarlFormation.amount,
  saFormation: OFFERS.saFormation.amount,
};

export type Fee = keyof typeof amounts;
export const feeKeys = Object.keys(amounts) as Fee[];
export function isFee(key: string): key is Fee {
  return Object.hasOwn(amounts, key);
}

export function renderFee(key: Fee, locale: Locale): string {
  const price = formatChf(amounts[key], locale);
  switch (key) {
    case "payroll.perEmployeeMonthly":
      return price + " " + { fr: "par employé et par mois", en: "per employee per month", de: "pro Mitarbeitende und Monat", es: "por empleado y mes", pt: "por colaborador e por mês" }[locale];
    case "payroll.perEmployeeYearly":
      return price + " " + { fr: "par employé et par an", en: "per employee per year", de: "pro Mitarbeitende und Jahr", es: "por empleado y año", pt: "por colaborador e por ano" }[locale];
    case "starter.monthly":
      return { fr: `dès ${price} par mois`, en: `from ${price} per month`, de: `ab ${price} pro Monat`, es: `desde ${price} al mes`, pt: `a partir de ${price} por mês` }[locale];
    case "domiciliation.yearly":
      return price + " " + { fr: "par année civile", en: "per calendar year", de: "pro Kalenderjahr", es: "por año natural", pt: "por ano civil" }[locale];
    case "opening":
      return price + ", " + { fr: "une fois", en: "once", de: "einmalig", es: "una sola vez", pt: "uma única vez" }[locale];
    default:
      return price;
  }
}

// Keep the published conditions, replacing complete English fee phrases
// (including units) so the model never needs to copy a number or add a unit.
export function tokenizedFacts() {
  let facts = offerFactsForAssistant();
  for (const key of feeKeys) {
    facts = facts.replaceAll(renderFee(key, "en"), `[[fee:${key}]]`);
  }
  return facts;
}
