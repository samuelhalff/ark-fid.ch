import Link from "next/link";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import ServicesListServer from "@/src/components/ui/services-list-server";
import { renderInlineLinks } from "@/src/components/ui/inline-links";
import { tidyTitle } from "@/src/lib/typography";
import { buildInternalUrl, localizePath } from "@/src/lib/paths";
import type { Locale } from "@/src/lib/i18n";
import type { ServicePageConfig } from "@/src/lib/service-pages";
import { cards, strings, text, type T } from "./text";

// Token from globals.css (.heading-block): same scale as article prose h2.
export const blockTitleClass = "heading-block";

/** Strength cards: "Strengths", or "Highlights" (family office), or "CustomServicesList" (accounting). */
function strengthBlock(t: T) {
  const sources = [
    ["Presentation.StrengthsTitle", "Presentation.Strengths"],
    ["Presentation.HighlightsTitle", "Presentation.Highlights"],
    ["Presentation.Custom.Title", "Presentation.CustomServicesList"],
  ] as const;
  for (const [titleKey, listKey] of sources) {
    const items = cards(t, listKey);
    if (items.length) return { title: text(t, titleKey), items };
  }
  return null;
}

/**
 * Scope and deliverables of a service: what it is (title, intro), what we
 * deliver (services list and detail blocks), then why us (strengths).
 */
export default function ServiceScope({
  config,
  locale,
  t,
}: {
  config: ServicePageConfig;
  locale: Locale;
  t: T;
}) {
  const title = text(t, "Presentation.Title");
  const subtitle = text(t, "Presentation.Subtitle");
  const intro = strings(t, "Presentation.Intro");
  const partnerNote = text(t, "Presentation.PartnerNote");
  const servicesTitle = text(t, "Presentation.ServicesTitle");
  const steps = strings(t, "Presentation.Handover.Steps");
  const hasServices = strings(t, "Presentation.Services").length > 0;
  const details = (config.detailKeys ?? []).flatMap((key) => {
    const blockTitle = text(t, `Presentation.${key}.Title`);
    if (!blockTitle) return [];
    return [
      {
        key,
        title: blockTitle,
        desc: text(t, `Presentation.${key}.Desc`),
        items: strings(t, `Presentation.${key}.List`),
        followup: text(t, `Presentation.${key}.Followup`),
      },
    ];
  });
  const crossLink = config.crossLink
    ? { text: text(t, `${config.crossLink.key}.Text`), label: text(t, `${config.crossLink.key}.LinkLabel`) }
    : null;
  const strengths = strengthBlock(t);

  return (
    <section aria-labelledby="service-scope-title" className="space-y-16">
      <div className={subtitle || intro.length || partnerNote ? "grid gap-x-12 lg:grid-cols-[2fr_3fr]" : undefined}>
        <h2
          id="service-scope-title"
          className="mb-6 max-w-[24ch] lg:row-span-2 text-4xl font-semibold leading-[1.05] tracking-tight text-foreground sm:text-5xl"
        >
          {tidyTitle(title)}
        </h2>
        {subtitle ? (
          <p className="mb-8 text-xl font-bold tracking-tight text-foreground xs:text-2xl md:leading-[2rem]">
            {tidyTitle(subtitle)}
          </p>
        ) : null}
        <div className="max-w-3xl space-y-6 text-base leading-8 text-muted-foreground sm:text-lg">
          {intro.map((paragraph, index) => (
            <p key={index}>{renderInlineLinks(paragraph)}</p>
          ))}
          {partnerNote ? (
            <p>
              {partnerNote}{" "}
              <Link
                href={`/${locale}${localizePath("/partners", locale)}/`}
                className="text-primary hover:underline"
                prefetch={false}
              >
                {text(t, "Presentation.PartnerLinkLabel") || "Discover our partners"}
              </Link>
              .
            </p>
          ) : null}
        </div>
      </div>

      {steps.length > 0 && (
        <div>
          <h3 className={blockTitleClass}>{text(t, "Presentation.Handover.Title")}</h3>
          <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step} className="flex gap-4 border-t border-border pt-4 leading-6 lg:block">
                <span aria-hidden="true" className="block text-2xl font-semibold tabular-nums text-brand-hover lg:mb-3">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}

      {hasServices ? (
        <div>
          {servicesTitle ? <h3 className={`mb-8 ${blockTitleClass}`}>{tidyTitle(servicesTitle)}</h3> : null}
          <ServicesListServer
            ns={config.namespace}
            translationKey="Presentation.Services"
            fallbackText={[]}
            className="divide-y divide-border border-y border-border"
            locale={locale}
          />
          {crossLink?.text && crossLink.label && config.crossLink ? (
            <p className="mt-8 text-base leading-8 text-muted-foreground sm:text-lg">
              {crossLink.text}{" "}
              <Link
                href={buildInternalUrl(config.crossLink.basePath, locale)}
                className="text-primary hover:underline font-medium"
                prefetch={false}
              >
                {crossLink.label}
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {details.length ? (
        <div className="divide-y divide-border border-y border-border">
          {details.map((block) => (
            <div key={block.key} className="grid gap-4 py-7 lg:grid-cols-[2fr_3fr] lg:gap-12">
              <h3 className="text-left text-lg font-semibold">{tidyTitle(block.title)}</h3>
              <div>
                {block.desc ? <p className="mt-2 text-muted-foreground">{block.desc}</p> : null}
                {block.items.length ? (
                  <ul className="mt-4 grid gap-3">
                    {block.items.map((item, index) => (
                      <li key={index} className="flex items-start gap-3">
                        <CheckCircle className="mt-1 h-4 w-4 flex-shrink-0 text-primary" aria-hidden="true" />
                        <span className="text-muted-foreground">{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {block.followup ? <p className="mt-4 text-muted-foreground">{block.followup}</p> : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {strengths ? (
        <div>
          {strengths.title ? <h3 className={`mb-8 ${blockTitleClass}`}>{tidyTitle(strengths.title)}</h3> : null}
          <ul className="space-y-4">
            {strengths.items.map((item, index) => (
              <li key={index} className="flex items-start gap-4 rounded-lg bg-primary/5 px-6 py-4">
                <CheckCircle className="ui-icon mt-1 min-w-[20px] text-brand" size={20} aria-hidden="true" />
                <div>
                  <span className="mb-2 block text-lg font-semibold">{item.Title}</span>
                  <span className="text-base leading-relaxed">{item.Desc}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
