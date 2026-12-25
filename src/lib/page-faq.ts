/**
 * FAQ of a page, read from its translation file ("Faq": { Title, Questions:
 * [{ Question, Answer }] }; team members: team.json "MemberFaq.<slug>").
 * The same entries feed the visible section and the FAQPage JSON-LD
 * (src/components/site/page-faq.tsx), so both always say the same thing.
 */
import fs from "fs";
import path from "path";
import type { FAQEntry } from "./structuredData";
import type { Locale } from "./i18n-locales";
import { fillOfferTokens } from "./offers";

export type PageFaq = { title: string; entries: FAQEntry[] };

type RawFaq = { Title?: unknown; Questions?: unknown };

function readJson(locale: string, ns: string): Record<string, unknown> | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "src", "translations", locale, `${ns}.json`), "utf8"));
    return fillOfferTokens(raw, locale); // prices: src/lib/offers.ts
  } catch {
    return null;
  }
}

export function parseFaq(raw: unknown): PageFaq | null {
  if (!raw || typeof raw !== "object") return null;
  const { Title, Questions } = raw as RawFaq;
  if (!Array.isArray(Questions)) return null;
  const entries = Questions.flatMap((q) => {
    const question = typeof q?.Question === "string" ? q.Question.trim() : "";
    const answer = typeof q?.Answer === "string" ? q.Answer.trim() : "";
    return question && answer ? [{ question, answer }] : [];
  });
  if (!entries.length) return null;
  return { title: typeof Title === "string" && Title.trim() ? Title.trim() : "FAQ", entries };
}

/** FAQ of a namespace ("Faq" key), or of a team member when memberSlug is set. */
export function getPageFaq(locale: Locale, ns: string, memberSlug?: string): PageFaq | null {
  const data = readJson(locale, ns);
  if (!data) return null;
  if (memberSlug) {
    const members = data.MemberFaq as Record<string, unknown> | undefined;
    return parseFaq(members?.[memberSlug]);
  }
  return parseFaq(data.Faq);
}

/** Highest question number read from faq.json (Question1/Answer1 … Question16/Answer16). */
const HOME_FAQ_MAX = 16;

export type HomeFaq = PageFaq & { subtitle: string };

/**
 * Home page FAQ (faq.json: Title, Subtitle, QuestionN/AnswerN). The same
 * entries feed the visible section and its FAQPage JSON-LD
 * (app/[locale]/home/components/faq.tsx).
 */
export function parseHomeFaq(raw: Record<string, unknown> | null): HomeFaq | null {
  if (!raw) return null;
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const entries: FAQEntry[] = [];
  for (let i = 1; i <= HOME_FAQ_MAX; i++) {
    const question = s(raw[`Question${i}`]);
    const answer = s(raw[`Answer${i}`]);
    if (question && answer) entries.push({ question, answer });
  }
  if (!entries.length) return null;
  return { title: s(raw.Title) || "FAQ", subtitle: s(raw.Subtitle), entries };
}

export function getHomeFaq(locale: Locale): HomeFaq | null {
  return parseHomeFaq(readJson(locale, "faq") ?? readJson("en", "faq"));
}
