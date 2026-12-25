import { headers } from "next/headers";
import FaqList from "@/src/components/site/faq-list";
import SectionHeading from "@/src/components/site/section-heading";
import StructuredData from "@/src/components/seo/StructuredData";
import { getPageFaq, type PageFaq as PageFaqData } from "@/src/lib/page-faq";
import { buildFAQPage } from "@/src/lib/structuredData";
import type { Locale } from "@/src/lib/i18n-locales";

/**
 * Visible FAQ of a page and its FAQPage JSON-LD, built from the same
 * entries (src/lib/page-faq.ts). Renders nothing when the page has no FAQ.
 */
export default async function PageFaq({ locale, ns, memberSlug }: { locale: Locale; ns: string; memberSlug?: string }) {
  const faq = getPageFaq(locale, ns, memberSlug);
  if (!faq) return null;
  return <FaqSection faq={faq} />;
}

/** Visible FAQ and its FAQPage JSON-LD from one list of entries. */
export async function FaqSection({ faq, intro }: { faq: PageFaqData; intro?: string }) {
  if (!faq.entries.length) return null;
  const nonce = (await headers()).get("x-nonce") || undefined;
  return (
    <section id="faq" className="mx-auto w-full max-w-[1240px] px-5 py-10 sm:px-8 lg:py-14">
      <StructuredData nonce={nonce} data={buildFAQPage(faq.entries)} />
      <SectionHeading eyebrow="FAQ" title={faq.title} description={intro} align="left" className="max-w-4xl" />
      <FaqList entries={faq.entries} className="mt-8 max-w-4xl" />
    </section>
  );
}
