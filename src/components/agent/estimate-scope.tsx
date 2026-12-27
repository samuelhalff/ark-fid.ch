import { buildInternalUrl } from "@/src/lib/paths";
import { cardKeys } from "@/src/lib/agent/fees";
import type { Locale } from "@/src/lib/i18n-locales";
import { offerName } from "@/src/lib/offers";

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

export function EstimateScope({ locale }: { locale: Locale }) {
  const [prices, , written, other] = labels[locale];
  const [payroll, starter, domicile, sarl, sa] = priceLabels(locale);
  const links = [
    ["payroll", payroll],
    ["accounting", starter],
    ["domiciliation", domicile],
    ["incorporation", [sarl, sa].join(" · ")],
  ];
  return (
    <dl id="instant-quote" className="grid scroll-mt-28 gap-4 text-sm leading-5 lg:grid-cols-[2fr_1fr] lg:gap-10">
      <div>
        <dt className="font-semibold">{prices}</dt>
        <dd className="mt-1 flex flex-wrap gap-x-5">
          {links.map(([service, label]) => (
            <a
              key={service}
              className="inline-flex min-h-10 items-center py-1 underline decoration-brand underline-offset-4 hover:text-brand-hover focus-visible:outline-offset-2"
              href={buildInternalUrl(`/services/${service}`, locale)}
            >
              {label}
            </a>
          ))}
        </dd>
      </div>
      <div>
        <dt className="font-semibold">{written}</dt>
        <dd className="mt-1 text-muted-foreground lg:mt-3">{other}</dd>
      </div>
    </dl>
  );
}
