import { headers } from "next/headers";
import { getCurrentLocale, type Locale } from "@/src/lib/i18n";
import { tidyTitle } from "@/src/lib/typography";
import { getHomeFaq } from "@/src/lib/page-faq";
import { buildFAQPage } from "@/src/lib/structuredData";
import StructuredData from "@/src/components/seo/StructuredData";
import SectionHeading from "@/src/components/site/section-heading";
import Reveal from "@/src/components/motion/reveal";
import FaqList from "@/src/components/site/faq-list";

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
      className="mx-auto w-full max-w-[1240px] px-5 py-10 sm:px-8 lg:py-14"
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

      <FaqList entries={faq.entries.slice(0, faq.firstCount)} className="mx-auto mt-8 max-w-4xl" />
      {/* Native disclosure: the folded answers stay in the HTML. */}
      <details className="mx-auto max-w-4xl">
        <summary className="inline-flex min-h-12 cursor-pointer items-center py-3 text-sm font-medium underline underline-offset-4">
          {faq.more} ({faq.entries.length - faq.firstCount})
        </summary>
        <FaqList entries={faq.entries.slice(faq.firstCount)} />
      </details>
    </div>
  );
}
