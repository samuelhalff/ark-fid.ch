import { CheckCircle, MinusCircle } from "@phosphor-icons/react/dist/ssr";
import { tidyTitle } from "@/src/lib/typography";
import { getOfferScope, offerSummary, offersOfNamespace } from "@/src/lib/offers";
import type { Locale } from "@/src/lib/i18n";
import { blockTitleClass } from "./service-scope";

/** Anchor of the scope block, linked from the hero price line. */
export const offerScopeId = (ns: string) => `offer-scope-${ns}`;

/**
 * Published price of the page and what it includes or leaves out, from the
 * registry (src/lib/offers.ts): the price lines are the descriptions of the
 * page's JSON-LD offers. Renders nothing on pages without a published price.
 */
export default function OfferScope({ ns, locale }: { ns: string; locale: Locale }) {
  const scope = getOfferScope(ns, locale);
  const offers = offersOfNamespace(ns);
  if (!scope || !offers.length) return null;
  const id = offerScopeId(ns);
  const headingId = `${id}-title`;

  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-24 rounded-lg bg-surface-warm p-6 sm:p-8 dark:bg-card">
      <h2 id={headingId} className={`mb-6 ${blockTitleClass}`}>
        {tidyTitle(scope.title)}
      </h2>
      <ul className="mb-8 space-y-2">
        {offers.map((o) => (
          <li key={o.id} className="text-lg font-semibold leading-7 text-foreground">
            {offerSummary(o.id, locale)}
          </li>
        ))}
      </ul>
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h3 className="text-left text-lg font-semibold">{scope.includedTitle}</h3>
          <ul className="mt-4 grid gap-3">
            {scope.included.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <CheckCircle className="mt-1 h-4 w-4 flex-shrink-0 text-primary" aria-hidden="true" />
                <span className="text-muted-foreground">{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-left text-lg font-semibold">{scope.excludedTitle}</h3>
          <ul className="mt-4 grid gap-3">
            {scope.excluded.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <MinusCircle className="mt-1 h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="text-muted-foreground">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {scope.note ? <p className="mt-8 text-muted-foreground">{scope.note}</p> : null}
    </section>
  );
}
