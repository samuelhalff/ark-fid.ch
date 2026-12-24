import { Button } from "@/src/components/ui/button";
import TrackedLink from "@/src/components/ui/tracked-link";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { agentHref, contactHref } from "@/src/lib/contact-service";
import type { ContactServiceId } from "@/src/lib/contact-service";
import { text } from "./text";

/**
 * Compact mid-page prompt of a service page: one row with the closing block's
 * wording and the same two actions (contact with the service preselected,
 * instant quote). No copy of its own.
 */
export default async function ServiceMidCta({ locale, service }: { locale: Locale; service: ContactServiceId }) {
  const t = await getTranslations(locale, "services");
  const localePrefix = `/${locale}`;
  const title = text(t, "ExpertBanner.Title") || "Speak to one of our experts";
  const primary = text(t, "ExpertBanner.PrimaryCTA") || "Speak to an expert";
  const secondary = text(t, "ExpertBanner.SecondaryCTA") || "Get an instant quote";
  // Existing wording of the former inline contact block (what happens next).
  const description = text(t, "InlineContact.Description");
  return (
    <aside
      aria-label={title}
      className="flex flex-col gap-4 rounded-[22px] bg-surface-warm px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="text-lg font-semibold tracking-tight text-foreground">{title}</p>
        {description ? <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p> : null}
      </div>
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
