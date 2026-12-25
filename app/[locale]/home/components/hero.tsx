// Server component: no client hooks, translations provided by server
import { Button } from "@/src/components/ui/button";
import Link from "next/link";
import TrackedLink from "@/src/components/ui/tracked-link";
import { splitTitle } from "@/src/lib/typography";
import GoogleRating from "@/src/components/ui/google-rating";

interface HeroFact {
  label: string;
  value: string;
  sub: string;
}

interface HeroProps {
  locale?: string;
  translations?: Record<string, string>; // server-provided translations to avoid hydration mismatch
  facts?: HeroFact[];
  /** Approved identity sentence shown under the H1 (direct answer). */
  directAnswer?: string;
  offer: React.ReactNode;
  estimate: string;
}

const Hero = ({ locale, translations, facts, directAnswer, offer, estimate }: HeroProps) => {
  const currentLocale = (locale || "fr") as string;
  const t = (key: string) => translations?.[key] || key; // fallback to key if translation missing
  const localePrefix = currentLocale ? `/${currentLocale}` : "/fr";

  const rawTitle = t("Hero.Title") as string;
  const { title, subtitle } = splitTitle(rawTitle);

  return (
    <section className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8 lg:py-14">
      <div className="grid items-center gap-5 lg:grid-cols-2 lg:gap-x-12">
        <div className="min-w-0 lg:self-end">
          <h1 className="text-balance text-4xl font-semibold leading-[1.04] tracking-tight text-foreground sm:text-6xl xl:text-[4.25rem]">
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
                cta="home_hero_agent"
                href={`${localePrefix}/agent/`}
                locale={locale}
                prefetch={false}
              >
                <span>{t("Hero.SecondaryCTA")}</span>
              </TrackedLink>
            </Button>
            <Button
              asChild
              size="lg"
              variant="link"
              className="underline underline-offset-4 w-full min-h-11 h-auto py-2 whitespace-normal text-center rounded-full px-2 text-sm sm:w-auto"
            >
              <Link prefetch={false} href={`${localePrefix}/contact/`} locale={locale}>
                <span>{t("Hero.CTA")}</span>
              </Link>
            </Button>
          </div>
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">{offer}</div>
        <div className="lg:self-start">
          <p id="instant-quote" className="max-w-[60ch] scroll-mt-28 text-sm leading-6 text-muted-foreground">
            {estimate}
          </p>
          <GoogleRating locale={currentLocale} className="mt-6" />
        </div>
      </div>
      {facts && facts.length > 0 && (
        <div className="mt-10 hidden border-t border-border/50 pt-6 sm:grid gap-8 sm:pt-7 sm:grid-cols-3 sm:gap-10">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {fact.label}
              </p>
              <p className="text-[28px] font-semibold leading-none tracking-[-0.025em] text-foreground sm:text-[32px]">
                {fact.value}
              </p>
              <p className="text-[13.5px] leading-[1.55] text-muted-foreground">{fact.sub}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
export default Hero;
