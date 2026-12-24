import { headers } from "next/headers";
import { getCurrentLocale, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import { getHomeFaq } from "@/src/lib/page-faq";
import { buildFAQPage } from "@/src/lib/structuredData";
import StructuredData from "@/src/components/seo/StructuredData";
import SectionHeading from "@/src/components/site/section-heading";
import Reveal from "@/src/components/motion/reveal";
import { Plus as PlusIcon } from "@phosphor-icons/react/dist/ssr";

/**
 * Home FAQ: the visible questions and the FAQPage JSON-LD come from the same
 * entries (src/lib/page-faq.ts getHomeFaq), so the markup equals the text.
 */
export default async function FAQ() {
  const locale: Locale = await getCurrentLocale();
  const faq = getHomeFaq(locale);
  if (!faq) return null;
  const nonce = (await headers()).get("x-nonce") || undefined;

  return (
    <div
      id="faq"
      className="mx-auto mb-10 w-full max-w-[1240px] px-5 py-8 sm:px-8 xs:py-16"
    >
      <StructuredData nonce={nonce} data={buildFAQPage(faq.entries)} />
      <Reveal className="max-w-4xl mx-auto">
        <SectionHeading
          eyebrow="FAQ"
          title={tidyTitle(faq.title)}
          description={faq.subtitle}
        />
      </Reveal>
      {/* No "last updated" date: none is recorded for these answers, and the
          render date would claim a revision that did not happen. */}

      {/* Use CSS columns; add explicit columnGap to ensure spacing even if async CSS is delayed */}
      <div
        className="mt-8 columns-1 md:columns-2"
        style={{ columnGap: "1rem" }}
      >
        {faq.entries.map(({ question, answer }, index) => (
          <Reveal
            key={question}
            className="mb-4 break-inside-avoid"
            delay={Math.min((index % 6) * 0.03, 0.15)}
          >
            <details data-faq
              className="group rounded-[22px] bg-surface-warm px-5 py-4 shadow-sm transition-shadow open:shadow-md dark:bg-card"
            >
              <summary className="faq-summary flex items-center justify-between gap-4 cursor-pointer select-none py-1 pr-2">
                <h3 className="font-semibold tracking-tight text-lg leading-snug">
                  {question}
                </h3>
                <span className="faq-icon inline-flex h-7 w-7 items-center justify-center rounded-full bg-foreground/10 text-muted-foreground group-open:text-foreground/90 group-open:bg-foreground/15 transition-colors flex-none shrink-0">
                  <PlusIcon className="transition-transform group-open:rotate-45" />
                </span>
              </summary>
              <div className="mt-2 pb-2 text-[15px] text-left text-muted-foreground">
                {answer}
              </div>
            </details>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
