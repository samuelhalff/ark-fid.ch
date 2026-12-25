import type { Locale } from "@/src/lib/i18n-locales";
import {
  FEES, formatChf, getOfferScope, offerPrice, starterFirstYear, starterFirstYearTotal,
  starterHeadline, STARTER_ENTRIES_PER_YEAR, VAT_EXCLUDED,
} from "@/src/lib/offers";

/** Both figures exclude VAT. The first year includes the one-off opening fee. */
export function StarterPreview({ locale }: { locale: Locale }) {
  const price = offerPrice("accountingStarter", locale);
  const total = starterFirstYearTotal(locale);
  const opening = formatChf(FEES.fileOpening, locale);
  const limit = STARTER_ENTRIES_PER_YEAR;
  const [month, year, terms] = {
    fr: [`Dès ${price}/mois`, `1re année dès ${total}`, `dont ${opening} d’ouverture · jusqu’à ${limit} écritures/an`],
    en: [`From ${price}/month`, `First year from ${total}`, `including the ${opening} opening fee · up to ${limit} entries/year`],
    de: [`Ab ${price}/Monat`, `Erstes Jahr ab ${total}`, `inkl. ${opening} Dossiereröffnung · bis zu ${limit} Buchungen/Jahr`],
    es: [`Desde ${price}/mes`, `Primer año desde ${total}`, `incluye ${opening} de apertura · hasta ${limit} asientos/año`],
    pt: [`Desde ${price}/mês`, `Primeiro ano desde ${total}`, `inclui ${opening} de abertura · até ${limit} lançamentos/ano`],
  }[locale];
  return (
    <span className="grid">
      <strong>{month} · {VAT_EXCLUDED[locale]}</strong>
      <span>{year}</span>
      <span className="text-xs font-normal">{terms}</span>
    </span>
  );
}

export function DirectoryPrice({ href, locale, quote }: { href: string; locale: Locale; quote: string }) {
  const vat = VAT_EXCLUDED[locale];
  switch (href) {
    case "/services/accounting":
      return <StarterPreview locale={locale} />;
    case "/services/payroll": {
      const unit = {
        fr: "par employé et par mois", en: "per employee per month", de: "pro Person und Monat",
        es: "por empleado y mes", pt: "por pessoa e por mês",
      }[locale];
      return <>{formatChf(FEES.payrollPerEmployeeMonth, locale)} {unit} · {vat}</>;
    }
    case "/services/incorporation": {
      const terms = {
        fr: "Notaire inclus, registre en sus", en: "Notary included, registry fees extra",
        de: "Inkl. Notar, zzgl. Registergebühren", es: "Notario incluido, registro aparte",
        pt: "Notário incluído, registo à parte",
      }[locale];
      return (
        <>
          {locale === "de" ? "GmbH" : "Sàrl"} {offerPrice("sarlFormation", locale)} · {locale === "de" ? "AG" : "SA"} {offerPrice("saFormation", locale)}
          <span className="block text-xs font-normal">{terms} · {vat}</span>
        </>
      );
    }
    case "/services/domiciliation": {
      const unit = {
        fr: "par année civile", en: "per calendar year", de: "pro Kalenderjahr",
        es: "por año natural", pt: "por ano civil",
      }[locale];
      return <>{offerPrice("domiciliation", locale)} {unit} · {vat}</>;
    }
    default:
      return <>{quote}</>;
  }
}

export function StarterPrice({ locale }: { locale: Locale }) {
  const scope = getOfferScope("accounting", locale)!;
  const conditions = { fr: "Conditions", en: "Terms", de: "Bedingungen", es: "Condiciones", pt: "Condições" };
  return (
    <>
      <div className="hidden sm:block">
        <p className="text-xl font-semibold leading-7 tracking-tight">{starterHeadline(locale)}</p>
        <p className="mt-1 text-base font-medium leading-6">{starterFirstYear(locale)}</p>
      </div>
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
