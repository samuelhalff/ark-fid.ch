import React from "react";
import Reveal from "@/src/components/motion/reveal";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";

interface Labels {
  ReadArticle?: string;
  By?: string;
  Published?: string;
}

// Category label: one neutral style for every category (two-colour palette:
// neutrals + the brand accent, no per-category hues).
const categoryLabelClass =
  "w-fit text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-foreground";

interface ResourceCardProps {
  title: string;
  description: string;
  href: string;
  date?: string;
  category?: string;
  categoryId?: string;
  locale?: string;
  labels?: Labels;
  /** Position in the grid, used only to stagger the reveal animation. */
  colorIndex?: number;
}

const ResourceCard: React.FC<ResourceCardProps> = ({
  title,
  description,
  href,
  date,
  category,
  locale,
  labels,
  colorIndex = 0,
}) => {
  const formattedDate = formatResourceDate(date, locale);

  return (
    <Reveal delay={Math.min(colorIndex * 0.04, 0.24)} className="h-full">
    <a
      href={href}
      className="group flex h-full flex-col border-t border-border py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {category ? (
          <span className={categoryLabelClass}>
            {category}
          </span>
        ) : (
          <span />
        )}
        {formattedDate ? (
          <span className="text-[0.68rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {formattedDate}
          </span>
        ) : null}
      </div>

      <h3 className="mb-3 text-lg font-semibold leading-snug tracking-tight text-foreground underline-offset-4 group-hover:underline">
        {title}
      </h3>

      <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>

      <div className="mt-auto flex items-center justify-start">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary transition-colors duration-200 group-hover:text-brand-hover">
          {(labels && labels.ReadArticle) || "Read"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </a>
    </Reveal>
  );
};

function formatResourceDate(date?: string, locale = "fr") {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export default ResourceCard;
