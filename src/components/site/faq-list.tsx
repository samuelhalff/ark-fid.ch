import type { FAQEntry } from "@/src/lib/structuredData";

/**
 * Plain editorial accordion shared by every FAQ (page, service, home,
 * resources): full-width rows on a fine divider, the question in the body
 * face at medium weight, a chevron that turns on open. Native
 * <details>/<summary>, so it works without JavaScript and keeps keyboard and
 * screen-reader semantics. Styles: app/globals.css (.faq-*).
 */
export default function FaqList({ entries, className = "" }: { entries: FAQEntry[]; className?: string }) {
  if (!entries.length) return null;
  return (
    <div className={`faq-list border-t border-border ${className}`}>
      {entries.map(({ question, answer }) => (
        <details data-faq key={question} className="faq-item group border-b border-border">
          <summary className="faq-summary flex min-h-12 cursor-pointer items-center justify-between gap-6 py-4 text-left">
            <h3 className="text-base font-medium leading-snug text-foreground sm:text-[17px]">{question}</h3>
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="faq-chevron size-4 flex-none text-muted-foreground transition-transform duration-200 group-open:rotate-180 group-hover:text-foreground"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3.5 6 8 10.5 12.5 6" />
            </svg>
          </summary>
          <div className="faq-answer max-w-[68ch] pb-5 text-[15px] sm:pr-10 leading-relaxed text-muted-foreground">{answer}</div>
        </details>
      ))}
    </div>
  );
}
