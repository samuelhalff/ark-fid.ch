import { cardKeys, type PriceCard } from "@/src/lib/agent/fees";
import type { Locale } from "@/src/lib/i18n-locales";
import { offerName } from "@/src/lib/offers";

const labels = {
  fr: ["Tarifs indicatifs", "Paie", "Offre écrite", "Fiscalité, externalisation, conseil RH et autres mandats."],
  en: ["Indicative prices", "Payroll processing", "Written offer", "Tax, outsourcing, HR advice and other services."],
  de: ["Richtpreise", "Lohnbuchhaltung", "Schriftliche Offerte", "Steuern, Outsourcing, Personalberatung und weitere Mandate."],
  es: ["Precios orientativos", "Nóminas", "Oferta por escrito", "Fiscalidad, externalización, asesoría de personal y otros servicios."],
  pt: ["Preços indicativos", "Folha de salários", "Proposta por escrito", "Fiscalidade, externalização, consultoria de RH e outros serviços."],
};

export function EstimateScope({ locale }: { locale: Locale }) {
  const [prices, payroll, written, other] = labels[locale];
  const name = (card: PriceCard) =>
    card === "payroll" ? payroll : offerName(card === "starter" ? "accountingStarter" : card, locale);

  return (
    <dl id="instant-quote" className="grid max-w-[60ch] scroll-mt-28 gap-2 text-sm leading-5">
      <div>
        <dt className="font-semibold">{prices}</dt>
        <dd className="text-muted-foreground">{cardKeys.map(name).join(" · ")}</dd>
      </div>
      <div>
        <dt className="font-semibold">{written}</dt>
        <dd className="text-muted-foreground">{other}</dd>
      </div>
    </dl>
  );
}
