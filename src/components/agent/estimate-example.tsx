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
    <aside data-estimate-example className="min-w-0 rounded-2xl bg-surface-warm p-4 sm:p-7 dark:bg-card">
      <h2 className="text-sm font-semibold text-brand-hover dark:text-brand">{t("Example")}</h2>
      <p className="mb-2 mt-1 text-sm leading-5 sm:mb-5 sm:mt-2 sm:border-b sm:border-border sm:pb-5 sm:text-base sm:leading-6">{t("ExampleQuestion")}</p>
      <StarterPreview locale={locale} />
      <a
        className="mt-2 inline-block text-sm underline underline-offset-4"
        href={`/${locale}${localizePath("/services/accounting", locale)}/#${offerScopeId("accounting")}`}
      >
        {conditions[locale]}
      </a>
    </aside>
  );
}
