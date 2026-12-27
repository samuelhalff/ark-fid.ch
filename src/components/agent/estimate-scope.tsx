import { buildInternalUrl } from "@/src/lib/paths";
import { cardKeys } from "@/src/lib/agent/fees";
import type { Locale } from "@/src/lib/i18n-locales";
import { FEES, formatChf, offerName, offerPrice, VAT_EXCLUDED } from "@/src/lib/offers";
import { DOMICILE_UNIT, FORMATION_TERMS, formationPrices, PAYROLL_UNIT, starterTerms } from "@/src/components/service/starter-price";

const labels = {
  fr: ["Tarifs indicatifs", "Paie", "Offre écrite", "Fiscalité, externalisation, conseil RH et autres mandats."],
  en: ["Indicative prices", "Payroll processing", "Written offer", "Tax, outsourcing, HR advice and other services."],
  de: ["Richtpreise", "Lohnbuchhaltung", "Schriftliche Offerte", "Steuern, Outsourcing, Personalberatung und weitere Mandate."],
  es: ["Precios orientativos", "Nóminas", "Oferta por escrito", "Fiscalidad, externalización, asesoría de personal y otros servicios."],
  pt: ["Preços indicativos", "Folha de salários", "Proposta por escrito", "Fiscalidade, externalização, consultoria de RH e outros serviços."],
};

function priceLabels(locale: Locale) {
  const payroll = labels[locale][1];
  return cardKeys.map(card =>
    card === "payroll" ? payroll : offerName(card === "starter" ? "accountingStarter" : card, locale)
  );
}

export function PriceQualification({ locale }: { locale: Locale }) {
  return (
    <p className="mt-2 max-w-[60ch] text-sm leading-5 text-muted-foreground">
      <strong>{labels[locale][0]}</strong> · {priceLabels(locale).join(" · ")}
    </p>
  );
}

const FORMATION: Record<Locale, string> = {
  fr: "Création de société",
  en: "Company formation",
  de: "Firmengründung",
  es: "Constitución de sociedad",
  pt: "Constituição de sociedade",
};

/** Home hero: the published prices as a plain list, one link per service. */
export function EstimateScope({ locale }: { locale: Locale }) {
  const [prices, , written, other] = labels[locale];
  const [payroll, starter, domicile] = priceLabels(locale);
  const [month, year, starterConditions] = starterTerms(locale);
  const rows = [
    { service: "accounting", label: starter, price: month, terms: `${year}, ${starterConditions}` },
    { service: "payroll", label: payroll, price: `${formatChf(FEES.payrollPerEmployeeMonth, locale)} ${PAYROLL_UNIT[locale]}` },
    { service: "domiciliation", label: domicile, price: `${offerPrice("domiciliation", locale)} ${DOMICILE_UNIT[locale]}` },
    { service: "incorporation", label: FORMATION[locale], price: formationPrices(locale), terms: FORMATION_TERMS[locale] },
  ];
  return (
    <div id="instant-quote" className="grid scroll-mt-28 gap-5 text-sm leading-5 lg:gap-3">
      <div>
        <p className="font-semibold">{prices}, {VAT_EXCLUDED[locale]}</p>
        <ul className="mt-1 divide-y divide-border">
          {rows.map(({ service, label, price, terms }) => (
            <li key={service} className="flex flex-col items-start py-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-6">
              <a
                className="inline-flex min-h-10 items-center sm:shrink-0 underline decoration-brand underline-offset-4 hover:text-brand-hover focus-visible:outline-offset-2"
                href={buildInternalUrl(`/services/${service}`, locale)}
              >
                {label}
              </a>
              <span className="pb-1 tabular-nums sm:text-right">
                {price}
                {terms ? <span className="block text-xs text-muted-foreground">{terms}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="lg:border-t lg:border-border lg:pt-3">
        <p className="font-semibold">{written}</p>
        <p className="mt-1 text-muted-foreground">{other}</p>
      </div>
    </div>
  );
}
