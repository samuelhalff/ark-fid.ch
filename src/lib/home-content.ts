/**
 * What the home page shows from home.json, shared by the rendered page
 * (app/[locale]/home/components) and its Markdown version in /llms-full.txt
 * (src/lib/public-pages.ts), so both publish the same text.
 * Dependency-free (relative imports only): also loaded by node scripts.
 */
import { entitySummary } from "./entity-summary";

/**
 * Opening paragraphs of About.Content kept on the home page: none. The first
 * one restated the identity sentence under the H1 and the Odoo/AI card; the
 * others repeated the services and /about/.
 */
export const HOME_ABOUT_PARAGRAPHS = 0;

export function homeAboutParagraphs(content: unknown): string[] {
  const list = Array.isArray(content) ? content.filter((x): x is string => typeof x === "string") : [];
  return list.slice(0, HOME_ABOUT_PARAGRAPHS);
}

/** Direct answer under the H1: the approved identity sentence replaces Hero.Description. */
export const homeDirectAnswer = (locale: string) => entitySummary(locale);

type Json = Record<string, unknown>;

/** home.json reduced to the rendered content (Hero without Description, About trimmed). */
export function homeRenderedData(home: Json | null): Json | null {
  if (!home) return home;
  const hero = { ...((home.Hero as Json) ?? {}) };
  delete hero.Description;
  const about = { ...((home.About as Json) ?? {}) };
  about.Content = homeAboutParagraphs(about.Content);
  return { ...home, Hero: hero, About: about };
}
