import { getTranslations, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import { CtaBanner } from "@/src/components/ui/surface";
import { agentHref, contactHref } from "@/src/lib/contact-service";

/**
 * The one closing call to action of a service page: contact (service
 * preselected) and immediate guidance. A service may word it in its own terms
 * (title, description, contact label) without changing the two actions.
 */
const ServiceExpertBanner = async ({
  locale,
  service,
  title: titleOverride,
  description: descriptionOverride,
  primaryLabel,
  className = "mt-16",
}: {
  locale: string;
  /** Service id carried to the contact form subject (src/lib/contact-service.ts). */
  service?: string;
  title?: string;
  description?: string;
  primaryLabel?: string;
  className?: string;
}) => {
  const activeLocale = (locale as Locale) || ("fr" as Locale);
  const t = await getTranslations(activeLocale, "services");
  const localePrefix = locale ? `/${locale}` : "/fr";

  const title =
    titleOverride || (t("ExpertBanner.Title") as string) || "Speak to one of our experts";
  const description =
    descriptionOverride ||
    (t("ExpertBanner.Description") as string) ||
    "Need a quick opinion or a clear quote? Our team replies fast and keeps it simple.";
  const primary =
    primaryLabel || (t("ExpertBanner.PrimaryCTA") as string) || "Speak to an expert";
  const secondary =
    (t("ExpertBanner.SecondaryCTA") as string) || "Get immediate guidance";

  return (
    <CtaBanner
      className={className}
      variant="warm"
      title={tidyTitle(title)}
      description={description}
      primary={{
        href: contactHref(localePrefix, service),
        label: primary,
        locale: activeLocale,
        cta: "service_expert_primary",
      }}
      secondary={{
        href: agentHref(localePrefix, service),
        label: secondary,
        locale: activeLocale,
        cta: "service_expert_secondary",
      }}
    />
  );
};

export default ServiceExpertBanner;
