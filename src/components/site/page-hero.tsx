import * as React from "react";

import SectionHeading from "@/src/components/site/section-heading";
import { cn } from "@/src/lib/utils";

type PageHeroProps = {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
  eyebrowClassName?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  children?: React.ReactNode;
};

export default function PageHero({
  eyebrow,
  title,
  description,
  className,
  eyebrowClassName,
  titleClassName,
  descriptionClassName,
  children,
}: PageHeroProps) {
  return (
    <section
      className={cn(
        "relative py-4 sm:py-6",
        className,
      )}
    >
      <div className="relative">
        <SectionHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
          titleAs="h1"
          align="left"
          className="max-w-5xl"
          eyebrowClassName={eyebrowClassName}
          titleClassName={cn(
            "text-[clamp(2rem,9vw,3rem)] hyphens-manual [overflow-wrap:break-word] sm:max-w-[32ch] leading-[1.04] sm:text-6xl",
            titleClassName,
          )}
          descriptionClassName={cn(
            "max-w-[58ch] text-base leading-8 sm:text-lg",
            descriptionClassName,
          )}
        />
        {children ? <div className="relative mt-8">{children}</div> : null}
      </div>
    </section>
  );
}
