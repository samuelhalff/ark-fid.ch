import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations, isValidLocale, type Locale } from "@/src/lib/i18n";
import { entitySummary } from "@/src/lib/entity-summary";
import { cn } from "@/src/lib/utils";

/**
 * Direct answer placed right under the H1 of the key pages, before the first
 * H2: what Ark Fiduciaire does, for whom and where (approved identity
 * sentence), optionally followed by how to start (instant quote or contact).
 * Server-rendered text only, no new claim.
 */
export default async function DirectAnswer({
  locale,
  withStart = false,
  className,
}: {
  locale: string;
  withStart?: boolean;
  className?: string;
}) {
  const activeLocale: Locale = isValidLocale(locale) ? locale : "fr";
  const summary = entitySummary(activeLocale);
  let start: ReactNode = null;
  if (withStart) {
    const t = await getTranslations(activeLocale, "home");
    const template = t("DirectAnswer.Start") as string;
    const quote = t("DirectAnswer.Quote") as string;
    const contact = t("DirectAnswer.Contact") as string;
    const linkClass =
      "font-medium text-foreground underline underline-offset-4 hover:no-underline";
    // "{quote}" and "{contact}" become links; the rest of the template stays text.
    start = template.split(/(\{quote\}|\{contact\})/).map((part, index) => {
      if (part === "{quote}") {
        return (
          <Link key={index} href={`/${activeLocale}/agent/`} prefetch={false} className={linkClass}>
            {quote}
          </Link>
        );
      }
      if (part === "{contact}") {
        return (
          <Link key={index} href={`/${activeLocale}/contact/`} prefetch={false} className={linkClass}>
            {contact}
          </Link>
        );
      }
      return part;
    });
  }
  return (
    <p
      data-direct-answer
      className={cn(
        "max-w-[62ch] text-base leading-7 text-muted-foreground",
        className,
      )}
    >
      {summary}
      {start ? <> {start}</> : null}
    </p>
  );
}
