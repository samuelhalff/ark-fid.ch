import type { Locale } from "@/src/lib/i18n-locales";
import { getOfferScope, offerConditions, offerSummary, starterFirstYear, starterHeadline } from "@/src/lib/offers";
/** Complete, linked by the enclosing accounting directory entry. */
export function StarterPreview({ locale }: { locale: Locale }) {
  const [extras, adjustment] = offerConditions("accountingStarter", locale);
  return (
    <span className="grid gap-2 text-sm leading-5">
      <strong className="text-base leading-6">{offerSummary("accountingStarter", locale)}</strong>
      <span>{extras}</span>
      <span>{adjustment}</span>
    </span>
  );
}

export function StarterPrice({ locale }: { locale: Locale }) {
  const scope = getOfferScope("accounting", locale)!;
  const conditions = { fr: "Conditions", en: "Terms", de: "Bedingungen", es: "Condiciones", pt: "Condições" };
  return (
    <>
      <p className="text-xl font-semibold leading-7 tracking-tight">{starterHeadline(locale)}</p>
      <p className="mt-1 text-base font-medium leading-6">{starterFirstYear(locale)}</p>
      <dl className="mt-2 divide-y divide-border text-sm leading-5">
        {[
          { title: scope.includedTitle, lines: scope.included },
          { title: scope.excludedTitle, lines: scope.excluded },
          { title: conditions[locale], lines: [scope.note] },
        ].map(({ title, lines }) => (
          <div key={title} className="grid gap-1 py-1.5 sm:grid-cols-[7rem_1fr]">
            <dt className="font-semibold">{title}</dt>
            <dd><ul className="list-disc pl-4">
              {lines.map((line) => <li key={line}>{line}</li>)}
            </ul></dd>
          </div>
        ))}
      </dl>
    </>
  );
}
