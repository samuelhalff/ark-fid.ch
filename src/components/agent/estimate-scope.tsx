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

function priceNames(locale: Locale) {
  const payroll = labels[locale][1];
  return cardKeys.map(card =>
    card === "payroll" ? payroll : offerName(card === "starter" ? "accountingStarter" : card, locale)
  ).join(" · ");
}

export function PriceQualification({ locale }: { locale: Locale }) {
  return (
    <p className="mt-2 max-w-[60ch] text-sm leading-5 text-muted-foreground">
      <strong>{labels[locale][0]}</strong> · {priceNames(locale)}
    </p>
  );
}

export function EstimateScope({ locale }: { locale: Locale }) {
  const [prices, , written, other] = labels[locale];
  return (
    <dl id="instant-quote" className="grid max-w-[60ch] scroll-mt-28 gap-2 text-sm leading-5">
      <div>
        <dt className="font-semibold">{prices}</dt>
        <dd className="text-muted-foreground">{priceNames(locale)}</dd>
      </div>
      <div>
        <dt className="font-semibold">{written}</dt>
        <dd className="text-muted-foreground">{other}</dd>
      </div>
    </dl>
  );
}
