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
      <div className="max-w-3xl space-y-10 text-base leading-8 text-muted-foreground">
        {sections.map((section, index) => (
          <div key={index} className="space-y-4">
            {section.title ? (
              <h3 className="text-lg font-bold text-foreground">{tidyTitle(section.title)}</h3>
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
