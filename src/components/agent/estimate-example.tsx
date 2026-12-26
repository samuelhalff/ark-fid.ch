import { getTranslations, type Locale } from "@/src/lib/i18n";
import { localizePath } from "@/src/lib/paths";
import { offerScopeId } from "../service/offer-scope";
import { StarterPreview } from "../service/starter-price";

// A server-rendered illustration, separate from the editable draft and chat log.
export default async function EstimateExample({ locale }: { locale: Locale }) {
  const t = await getTranslations(locale, "agent");
  const conditions = {
    fr: "Conditions du Pack Compta Starter", en: "Pack Compta Starter terms",
    de: "Bedingungen für das Pack Compta Starter", es: "Condiciones del Pack Compta Starter",
    pt: "Condições do Pack Compta Starter",
  };
  return (
    <aside data-estimate-example className="min-w-0 border-t-2 border-brand bg-surface-warm px-5 py-5 sm:px-8 sm:py-8 lg:px-9 lg:py-10">
      <h2 className="text-sm font-semibold leading-5 text-brand-hover dark:text-brand">{t("Example")}</h2>
      <p className="mb-4 mt-2 border-b border-foreground/20 pb-4 text-pretty text-base leading-6 sm:mb-6 sm:pb-6 sm:text-xl sm:leading-7">{t("ExampleQuestion")}</p>
      <div className="tabular-nums [&>span]:gap-1 [&_strong]:text-xl [&_strong]:font-semibold [&_strong]:tracking-tight sm:[&_strong]:text-2xl [&_span.text-xs]:text-sm [&_span.text-xs]:leading-5 [&_span.text-xs]:text-muted-foreground">
        <StarterPreview locale={locale} />
      </div>
      <a
        className="mt-3 inline-flex min-h-11 items-center text-sm font-medium underline decoration-brand underline-offset-4 hover:text-brand-hover focus-visible:outline-offset-4 sm:mt-4"
        href={`/${locale}${localizePath("/services/accounting", locale)}/#${offerScopeId("accounting")}`}
      >
        {conditions[locale]}
      </a>
    </aside>
  );
}
