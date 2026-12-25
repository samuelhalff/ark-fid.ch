import { tidyTitle } from "@/src/lib/typography";
import type { LongFormSection } from "@/src/lib/service-pages";
import { blockTitleClass } from "./service-scope";

/**
 * Approach and process of a service (the long-form prose), already freed of
 * repeated sentences (src/lib/service-pages.ts dedupeLongForm).
 */
export default function ServiceLongForm({ title, sections }: { title: string; sections: LongFormSection[] }) {
  if (!sections.length) return null;
  return (
    <section aria-labelledby="service-approach-title" className="space-y-6">
      <h2 id="service-approach-title" className={`mb-6 ${blockTitleClass}`}>
        {tidyTitle(title)}
      </h2>
      <div className="grid gap-8 text-base leading-7 text-muted-foreground lg:grid-cols-2 lg:gap-x-12">
        {sections.map((section, index) => (
          <div key={index} className="space-y-3 border-t border-border pt-5">
            {section.title ? (
              <h3 className="text-lg font-semibold tracking-tight text-foreground">{tidyTitle(section.title)}</h3>
            ) : null}
            {section.paragraphs.map((paragraph, pIndex) => (
              <p key={pIndex}>{paragraph}</p>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
