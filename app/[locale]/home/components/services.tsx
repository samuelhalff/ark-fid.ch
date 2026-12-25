import { StarterPreview } from "@/src/components/service/starter-price";
import services from "@/app/[locale]/home/components/services-items";
import Link from "next/link";
import { buildInternalUrl } from "@/src/lib/paths";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import SectionHeading from "@/src/components/site/section-heading";
import Reveal from "@/src/components/motion/reveal";
import { ArrowUpRight as ArrowUpRightIcon } from "@phosphor-icons/react/dist/ssr";

interface ServicesProps {
  showSubtitle?: boolean;
  showHeading?: boolean; // controls rendering of the internal heading block
  locale?: string;
  /** Inside a page that already pads its content (/services/): no extra side padding. */
  flush?: boolean;
}

const Services = async ({
  showSubtitle = false,
  showHeading = true,
  locale,
  flush = false,
}: ServicesProps) => {
  const currentLocale = (locale || "fr") as Locale;
  const tHome = await getTranslations(currentLocale, "home");
  const tItems = await getTranslations(currentLocale, "servicesItems");
  // Card titles sit under the section heading (h2), or directly under the page h1 when the
  // section heading is hidden (/services/).
  const CardHeading = showHeading ? "h3" : "h2";
  return (
    <section
      id="services"
      // On desktop leave 3rem outside the 2rem padding for the floating shortcut.
      className={flush ? "w-full pt-8 lg:pt-12" : "mx-auto w-full max-w-[1240px] px-5 py-10 sm:px-8 md:w-[calc(100%-6rem)] lg:py-14"}
    >
      <div className="mx-auto w-full max-w-[1240px]">
        {showHeading && (
          <Reveal className="grid gap-6 md:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.7fr)] md:items-end">
            <SectionHeading
              eyebrow={tHome("Services.Eyebrow") !== tHome("Services.Title") ? tHome("Services.Eyebrow") as string : undefined}
              title={tidyTitle(tHome("Services.Title") as string)}
              align="left"
              titleClassName="max-w-[18ch] text-4xl sm:text-5xl lg:text-[3.25rem]"
            />
            {showSubtitle ? (
              <p className="max-w-[42ch] text-sm leading-7 text-muted-foreground sm:text-base">
                {tHome("Services.Subtitle")}
              </p>
            ) : null}
          </Reveal>
        )}
        <div className={`grid grid-cols-1 gap-x-12 lg:grid-cols-2 ${showHeading ? "mt-8" : ""}`}>
          {services.map((service, index) => {
            const headingId = `service-card-${service.titleKey.replace(/\./g, "-")}`;
            const featured = index === 0;
            return (
              <Reveal key={service.titleKey} className={featured ? "lg:col-span-2" : "border-b border-border"}>
                <Link
                  href={buildInternalUrl(service.href, currentLocale)}
                  prefetch={false}
                  data-service-card
                  className={`group grid h-full grid-cols-[auto_1fr_auto] items-start gap-4 py-6 focus-visible:ring-2 focus-visible:ring-brand sm:gap-6 ${
                    featured
                      ? "rounded-2xl bg-foreground px-5 text-background sm:p-8 lg:items-center"
                      : "text-foreground"
                  }`}
                >
                  <span className="mt-1" aria-hidden="true">{service.icon}</span>
                  <div className={featured ? "min-w-0 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10" : "min-w-0"}>
                    <CardHeading
                      id={headingId}
                      className={`break-words font-semibold leading-tight tracking-tight group-hover:underline underline-offset-4 ${featured ? "text-2xl sm:text-4xl" : "text-xl sm:text-2xl"}`}
                    >
                      {tItems(service.titleKey)}
                    </CardHeading>
                    <p className={`mt-2 text-sm leading-6 ${featured ? "lg:mt-0 sm:text-base" : "text-muted-foreground"}`}>
                      {featured && flush ? <StarterPreview locale={currentLocale} /> : tItems(service.descriptionKey)}
                    </p>
                  </div>
                  <ArrowUpRightIcon aria-hidden="true" className="mt-1 size-5" />
                </Link>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default Services;
