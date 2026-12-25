import { Fragment, type ReactNode } from "react";

/**
 * Renders `[label](https://…)` links inside a translation string as real,
 * visibly styled links (dofollow: no rel=nofollow). Text without that pattern
 * is returned unchanged, so it is safe on any plain paragraph.
 */
const LINK_RE = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;

export const inlineLinkClass =
  "font-medium text-brand-hover underline decoration-brand-hover/50 underline-offset-4 transition-colors hover:decoration-2 hover:decoration-brand-hover dark:decoration-brand-hover/60";

export function renderInlineLinks(text: string): ReactNode {
  if (typeof text !== "string" || !text.includes("](")) return text;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK_RE)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    parts.push(
      <a key={index} href={match[2]} className={inlineLinkClass}>
        {match[1]}
      </a>,
    );
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <Fragment>{parts}</Fragment>;
}
