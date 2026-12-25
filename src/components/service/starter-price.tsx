import type { Locale } from "@/src/lib/i18n-locales";
import { getOfferScope, offerConditions, offerSummary, starterHeadline } from "@/src/lib/offers";
import { localizePath } from "@/src/lib/paths";
import { offerScopeId } from "./offer-scope";

export function StarterPreview({ locale }: { locale: Locale }) {
  const scope = getOfferScope("accounting", locale)!;
  return (
    <details className="mt-4 max-w-[58ch] border-l-2 border-primary pl-4 text-sm leading-6">
      <summary className="cursor-pointer font-semibold">{offerSummary("accountingStarter", locale)}</summary>
      {offerConditions("accountingStarter", locale).map((line) => <p key={line}>{line}</p>)}
      <a className="underline underline-offset-4" href={`/${locale}${localizePath("/services/accounting", locale)}/#${offerScopeId("accounting")}`}>
        {scope.title}
      </a>
    </details>
  );
}

export function StarterPrice({ locale }: { locale: Locale }) {
  const scope = getOfferScope("accounting", locale)!;
  const conditions = { fr: "Conditions", en: "Terms", de: "Bedingungen", es: "Condiciones", pt: "Condições" };
  return (
    <>
      <p className="text-xl font-semibold leading-7 tracking-tight">{starterHeadline(locale)}</p>
      <dl className="mt-3 divide-y divide-border text-sm leading-5">
        {[
          { title: scope.includedTitle, lines: scope.included },
          { title: scope.excludedTitle, lines: scope.excluded },
          { title: conditions[locale], lines: [scope.note] },
        ].map(({ title, lines }) => (
          <div key={title} className="grid gap-1 py-2 sm:grid-cols-[8rem_1fr]">
            <dt className="font-semibold">{title}</dt>
            <dd><ul className="list-disc space-y-1 pl-4">
              {lines.map((line) => <li key={line}>{line}</li>)}
            </ul></dd>
          </div>
        ))}
      </dl>
    </>
  );
}
