import { getTranslations, type Locale } from "@/src/lib/i18n";
import { getOfferScope } from "@/src/lib/offers";
import { localizePath } from "@/src/lib/paths";
import { offerScopeId } from "../service/offer-scope";
import { StarterPrice } from "../service/starter-price";

// A server-rendered illustration, separate from the editable draft and chat log.
export default async function EstimateExample({ locale }: { locale: Locale }) {
  const t = await getTranslations(locale, "agent");
  const scope = getOfferScope("accounting", locale)!;
  return (
    <aside data-estimate-example className="min-w-0 rounded-2xl bg-surface-warm p-5 sm:p-7 dark:bg-card">
      <h2 className="text-sm font-semibold text-brand-hover dark:text-brand">{t("Example")}</h2>
      <p className="mb-5 mt-2 border-b border-border pb-5 text-base leading-6">{t("ExampleQuestion")}</p>
      <StarterPrice locale={locale} />
      <a
        className="mt-3 inline-block text-sm underline underline-offset-4"
        href={`/${locale}${localizePath("/services/accounting", locale)}/#${offerScopeId("accounting")}`}
      >
        {scope.title}
      </a>
    </aside>
  );
}
