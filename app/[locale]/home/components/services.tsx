import { DirectoryPrice } from "@/src/components/service/starter-price";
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
  const directory = flush ? await getTranslations(currentLocale, "services") : null;
  // Card titles sit under the section heading (h2), or directly under the page h1 when the
  // section heading is hidden (/services/).
  const CardHeading = showHeading ? "h3" : "h2";
  return (
    <section
      id="services"
      // On desktop leave 3rem outside the 2rem padding for the floating shortcut.
      className={flush ? "w-full pt-8 lg:pt-12" : "mx-auto w-full max-w-[1240px] px-5 pb-10 pt-3 sm:px-8 sm:pt-10 md:w-[calc(100%-6rem)] lg:py-14"}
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
        <div className={`grid grid-cols-1 gap-x-12 lg:grid-cols-2 ${showHeading ? "mt-5 sm:mt-8" : "auto-rows-fr"}`}>
          {services.map((service) => {
            const headingId = `service-card-${service.titleKey.replace(/\./g, "-")}`;
            return (
              <Reveal key={service.titleKey} className="h-full border-b border-border">
                <Link
                  href={buildInternalUrl(service.href, currentLocale)}
                  prefetch={false}
                  data-service-card
                  className="group grid h-full grid-cols-[auto_minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-1 py-4 text-foreground focus-visible:ring-2 focus-visible:ring-brand sm:gap-x-4 sm:py-5"
                >
                  <span aria-hidden="true">{service.icon}</span>
                  <CardHeading
                    id={headingId}
                    className="break-words text-xl font-semibold leading-tight tracking-tight underline-offset-4 group-hover:underline sm:text-2xl"
                  >
                    {tItems(service.titleKey)}
                  </CardHeading>
                  <ArrowUpRightIcon aria-hidden="true" className="size-5" />
                  <p className="col-span-full text-sm leading-5 text-muted-foreground sm:col-start-2">
                    {directory ? directory(`Directory.${service.href.split("/").pop()}`) : tItems(service.descriptionKey)}
                  </p>
                  {directory && (
                    <p className="col-span-full text-sm font-medium leading-5 sm:col-start-2">
                      <DirectoryPrice href={service.href} locale={currentLocale} quote={directory("Directory.quote")} />
                    </p>
                  )}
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
