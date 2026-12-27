import { contactHref } from "@/src/lib/contact-service";
// Server component: no client hooks, translations provided by server
import { Button } from "@/src/components/ui/button";
import TrackedLink from "@/src/components/ui/tracked-link";
import { splitTitle } from "@/src/lib/typography";
import GoogleRating from "@/src/components/ui/google-rating";

interface HeroProps {
  locale?: string;
  translations?: Record<string, string>; // server-provided translations to avoid hydration mismatch
  /** Approved identity sentence shown under the H1 (direct answer). */
  directAnswer?: string;
  /** Line above the title, part of the h1; empty where the title already names the city. */
  eyebrow?: string;
  estimate: React.ReactNode;
}

const Hero = ({ locale, translations, directAnswer, eyebrow, estimate }: HeroProps) => {
  const currentLocale = (locale || "fr") as string;
  const t = (key: string) => translations?.[key] || key; // fallback to key if translation missing
  const localePrefix = currentLocale ? `/${currentLocale}` : "/fr";

  const rawTitle = t("Hero.Title") as string;
  const { title, subtitle } = splitTitle(rawTitle);

  return (
    <section className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8 lg:py-14">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="min-w-0">
          <h1 className="max-w-[20ch] text-balance text-4xl font-semibold leading-[1.04] tracking-tight text-foreground sm:text-6xl lg:text-5xl xl:text-6xl">
            {eyebrow ? (
              <>
                <span className="eyebrow mb-3 block leading-5 tracking-normal">{eyebrow}</span>{" "}
              </>
            ) : null}
            {title}
            {subtitle ? (
              <>
                <br />
                <span className="text-brand-hover dark:text-brand">{subtitle}</span>
              </>
            ) : null}
          </h1>

          {/* Direct answer (what, for whom, where); the CTAs below say how to start. */}
          {directAnswer ? (
            <p
              data-direct-answer
              className="mt-3 max-w-[56ch] text-sm leading-6 text-muted-foreground sm:mt-5 sm:text-lg sm:leading-7"
            >
              {directAnswer}
            </p>
          ) : null}

          <div className="mt-4 flex w-full flex-col sm:mt-6 items-stretch gap-2 sm:gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              asChild
              size="lg"
              variant="brand"
              className="btn-main-cta w-full min-h-11 h-auto py-2 whitespace-normal text-center rounded-full px-6 text-base transition-colors sm:w-auto"
            >
              <TrackedLink
                cta="home_hero_offer"
                href={contactHref(localePrefix, null, "offer")}
                locale={locale}
                prefetch={false}
              >
                <span>{t("Hero.CTA")}</span>
              </TrackedLink>
            </Button>
            <Button
              asChild
              size="lg"
              variant="link"
              className="underline underline-offset-4 w-full min-h-11 h-auto py-2 whitespace-normal text-center rounded-full px-2 text-sm sm:w-auto"
            >
              <TrackedLink
                cta="home_hero_agent"
                href={`${localePrefix}/agent/`}
                locale={locale}
                prefetch={false}
              >
                <span>{t("Hero.SecondaryCTA")}</span>
              </TrackedLink>
            </Button>
          </div>
          <GoogleRating locale={currentLocale} className="mt-3 min-h-8 sm:mt-4" />
        </div>
        <div className="min-w-0 border-t border-border pt-5 lg:border-t-0 lg:pt-2">
          {estimate}
        </div>
      </div>
    </section>
  );
};
export default Hero;
