import { FEES, OFFER_LIST } from "../offers";

export const payrollPerEmployeeYear = FEES.payrollPerEmployeeMonth * 12;

const publishedAmounts = new Set([
  ...OFFER_LIST.map(offer => offer.amount),
  ...Object.values(FEES),
  payrollPerEmployeeYear,
]);

// Recognise CHF 2'750 and 2 750 CHF, including the site's other locale
// separators. Capture the whole number so CHF 40.50 never passes as CHF 40.
const amount = String.raw`\d+(?:[.,'’]\d+| \d{3}\b)*`;
const quote = new RegExp(String.raw`CHF\s*(${amount})|(${amount})\s*CHF`, "gi");
// Replace checked amounts with a marker before looking for ranges. This
// distinguishes CHF ranges from unrelated numbers such as "1–3 weeks".
const range = /¤\s*(?:[-‐‑‒–—−]|to|bis|à|a)\s*[¤\d]|\d\s*(?:[-‐‑‒–—−]|to|bis|à|a)\s*¤/i;
const employeeChange = /employee (?:entry|exit)|entry\s*\/\s*exit|(?:on|off)boarding|entrée\s*\/\s*sortie|eintritt\s*\/\s*austritt|alta\s*\/\s*baja|entrada\s*\/\s*saída/i;

function parseAmount(value: string) {
  const whole = value.replace(/[.,]00$/, "");
  if (!/^\d+$|^\d{1,3}(?:[.,'’ ]\d{3})+$/.test(whole)) return NaN;
  return Number(whole.replace(/\D/g, ""));
}

/** Reject the entire quote rather than leaving a half-valid table or range. */
export function hasUnpublishedPrice(reply: string): boolean {
  const text = reply.normalize("NFKC").replace(/[*_`~\u200b]/g, "").replace(/CHF\s*:/gi, "CHF ");
  if (!/CHF/i.test(text)) return false;
  let invalid = false;
  const marked = text.replace(quote, (match, before, after, offset: number) => {
    const price = parseAmount(before ?? after);
    if (!publishedAmounts.has(price)) invalid = true;

    // Catch swapped units even when the number is published for another period.
    const billing = text.slice(offset + match.length).match(
      /^\s*(?:(?:per|par|pro|por|\/)\s*(employee|employé|mitarbeitende|empleado|colaborador)\s*)?(?:per|par|pro|por|et par|und|y|e por|\/)\s*(month|mois|monat|mes|mês|year|an|jahr|año|ano)\b/i,
    );
    if (billing && (billing[1] || price === payrollPerEmployeeYear || price === FEES.payrollPerEmployeeMonth)) {
      const expected = /^m/i.test(billing[2]) ? FEES.payrollPerEmployeeMonth : payrollPerEmployeeYear;
      if (price !== expected) invalid = true;
    }
    return "¤";
  });
  // Fail closed for unpaired currency labels (e.g. a CHF table heading
  // followed by bare numbers that cannot be verified as individual quotes).
  if (invalid || range.test(marked) || (/CHF/i.test(marked) && /\d/.test(marked))) return true;

  // An existing fee (e.g. file opening) cannot be assigned to an employee
  // change. Keep separate sentences and table rows independent.
  return marked.split(/[;.!?\n]/).some(part => part.includes("¤") && employeeChange.test(part));
}
