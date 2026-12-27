import { getCurrentLocale, getTranslations, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import { homeAboutParagraphs } from "@/src/lib/home-content";
import ContextualLinksServer from "@/src/components/ui/contextual-links-server";
import SectionHeading from "@/src/components/site/section-heading";
import StructuredCopy from "@/src/components/site/structured-copy";
import PartnerStrip from "@/src/components/site/partner-strip";

export default async function About() {
  const locale: Locale = await getCurrentLocale();
  const t = await getTranslations(locale, "home");

  // Paragraphs kept on the home page (shared with /llms-full.txt): see
  // HOME_ABOUT_PARAGRAPHS; the two cards below carry the section.
  const content = homeAboutParagraphs(t("About.Content"));
  const reasons = (t("About.Reasons") as unknown) as string[];

  return (
    <section className="mx-auto flex w-full flex-col items-center max-w-[1240px] border-b border-border bg-background px-5 py-10 sm:px-8 lg:py-14">
      <div className="w-full max-w-[1240px]">
        <div className="mb-8 max-w-3xl">
          <SectionHeading
            eyebrow={(t("About.Eyebrow") as string) || (t("About.Title") as string)}
            title={tidyTitle(t("About.Title") as string)}
            align="left"
          />
        </div>

        <div className="w-full space-y-10 text-left">
          {content.length ? (
            <div>
              <StructuredCopy paragraphs={content} locale={locale} />
            </div>
          ) : null}

          <ul className="grid gap-4 md:grid-cols-3 md:gap-8">
            {reasons.map((reason) => (
              <li key={reason} className="border-l-2 border-brand pl-3 text-base leading-7 text-foreground">
                {reason}
              </li>
            ))}
          </ul>

          <PartnerStrip locale={locale} />

          <div className="grid gap-8 md:grid-cols-2 lg:gap-12">
            <div className="space-y-4 border-t border-border pt-5 text-left">
              <h3 className="text-2xl font-semibold leading-tight tracking-tight">
                {tidyTitle(t("About.Quality.Title") as string)}
              </h3>
              <div className="mx-auto max-w-[38rem] text-sm leading-7 text-muted-foreground sm:text-base">
                <ContextualLinksServer locale={locale}>
                  {(t("About.Quality.Content") as unknown) as string}
                </ContextualLinksServer>
              </div>
            </div>

            <div
              className="space-y-4 border-t border-border pt-5 text-left"
            >
              <h3 className="text-2xl font-semibold leading-tight tracking-tight">
                {tidyTitle(t("About.Innovation.Title") as string)}
              </h3>
              <div className="mx-auto max-w-[38rem] text-sm leading-7 text-muted-foreground sm:text-base">
                <ContextualLinksServer locale={locale}>
                  {(t("About.Innovation.Content") as unknown) as string}
                </ContextualLinksServer>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
