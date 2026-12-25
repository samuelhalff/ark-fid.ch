import { Button } from "@/src/components/ui/button";
import TrackedLink from "@/src/components/ui/tracked-link";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { agentHref, contactHref } from "@/src/lib/contact-service";
import type { ContactServiceId } from "@/src/lib/contact-service";
import { text } from "./text";

/**
 * Compact mid-page prompt of a service page: one line saying what happens
 * next and the closing block's two actions (contact with the service
 * preselected, immediate guidance). It does not repeat the closing block's title.
 */
export default async function ServiceMidCta({ locale, service }: { locale: Locale; service: ContactServiceId }) {
  const t = await getTranslations(locale, "services");
  const localePrefix = `/${locale}`;
  const label = text(t, "InlineContact.Title") || "Contact us";
  const primary = text(t, "ExpertBanner.PrimaryCTA") || "Speak to an expert";
  const secondary = text(t, "ExpertBanner.SecondaryCTA") || "Get immediate guidance";
  // Existing wording of the former inline contact block (what happens next).
  const description = text(t, "InlineContact.Description");
  return (
    <aside
      aria-label={label}
      className="flex flex-col gap-4 rounded-[22px] bg-surface-warm px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="min-w-0 text-base font-semibold leading-6 tracking-tight text-foreground">
        {description || label}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          asChild
          className="btn-main-cta w-full rounded-full bg-foreground px-5 text-background h-auto min-h-10 whitespace-normal text-center transition-colors sm:w-auto"
        >
          <TrackedLink cta="service_mid_primary" href={contactHref(localePrefix, service)} locale={locale} prefetch={false}>
            <span>{primary}</span>
          </TrackedLink>
        </Button>
        <Button asChild variant="secondary" className="btn-secondary-cta h-auto min-h-10 w-full whitespace-normal rounded-full px-5 text-center sm:w-auto">
          <TrackedLink cta="service_mid_secondary" href={agentHref(localePrefix, service)} locale={locale} prefetch={false}>
            <span>{secondary}</span>
          </TrackedLink>
        </Button>
      </div>
    </aside>
  );
}
