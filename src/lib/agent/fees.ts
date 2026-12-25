import type { ServicePageConfig } from "../service-pages";
import type { Locale } from "../i18n-locales";
import { FEES, OFFERS, VAT_EXCLUDED, formatChf, offerStatement } from "../offers";

export const cardKeys = ["payroll", "starter", "domiciliation", "sarlFormation", "saFormation"] as const;
export type PriceCard = typeof cardKeys[number];

export function isPriceCard(key: string): key is PriceCard {
  return cardKeys.some(id => id === key);
}

/** Service ids and registry offers do not always have the card's name. */
export function servicePriceCard({ id, offer }: Pick<ServicePageConfig, "id" | "offer">): PriceCard | undefined {
  const key = offer === "accountingStarter" ? "starter" : offer ?? id;
  return isPriceCard(key) ? key : undefined;
}

/** A self-contained Markdown block. Only monthly rates have a 12-month equivalent. */
export function renderCard(key: PriceCard, locale: Locale): string {
  const vat = VAT_EXCLUDED[locale];
  if (key === "payroll") {
    const month = formatChf(FEES.payrollPerEmployeeMonth, locale);
    const year = formatChf(FEES.payrollPerEmployeeMonth * 12, locale);
    const terms = {
      en: `Payroll (billed separately from Pack Compta Starter): ${month} per employee per month, ${year} per employee per year`,
      fr: `Paie (facturée à part du Pack Compta Starter) : ${month} par employé et par mois, ${year} par employé et par an`,
      de: `Lohnbuchhaltung (separat vom Pack Compta Starter verrechnet): ${month} pro Mitarbeitende und Monat, ${year} pro Mitarbeitende und Jahr`,
      es: `Nóminas (facturadas aparte del Pack Compta Starter): ${month} por empleado y mes, ${year} por empleado y año`,
      pt: `Folha de salários (faturada à parte do Pack Compta Starter): ${month} por colaborador e por mês, ${year} por colaborador e por ano`,
    };
    return `> ${terms[locale]} (${vat}).`;
  }
  if (key === "starter") {
    const year = formatChf(OFFERS.accountingStarter.amount * 12, locale);
    const annual = {
      en: `Recurring fees from ${year} per year`, fr: `Honoraires récurrents dès ${year} par an`, de: `Laufende Kosten ab ${year} pro Jahr`,
      es: `Honorarios recurrentes desde ${year} al año`, pt: `Honorários recorrentes a partir de ${year} por ano`,
    };
    return `> ${offerStatement("accountingStarter", locale)} ${annual[locale]} (${vat}).`;
  }
  return `> ${offerStatement(key, locale)}`;
}
