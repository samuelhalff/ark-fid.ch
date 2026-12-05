/**
 * Optional « Comment nous avez-vous trouvés ? » field of the contact form.
 *
 * The select value goes to the lead (Odoo description, Formspark email) and,
 * alone, to the generate_lead analytics event as `found_via`. The free-text
 * detail may hold personal data: it goes to the lead only, never to analytics.
 *
 * No imports: used by the client form, the API route and node tests.
 */
export const FOUND_VIA_VALUES = [
  "google",
  "ai_assistant",
  "linkedin",
  "recommendation",
  "other",
] as const;

export type FoundVia = (typeof FOUND_VIA_VALUES)[number];

/** Values that show the « Précisez (facultatif) » input. */
export const FOUND_VIA_WITH_DETAIL: ReadonlySet<string> = new Set([
  "ai_assistant",
  "other",
]);

export const FOUND_VIA_DETAIL_MAX = 200;

/** French labels for the notification email (read by the team). */
export const FOUND_VIA_LABELS_FR: Record<FoundVia, string> = {
  google: "Google",
  ai_assistant: "ChatGPT / autre assistant IA",
  linkedin: "LinkedIn",
  recommendation: "Recommandation",
  other: "Autre",
};

export function isFoundVia(value: unknown): value is FoundVia {
  return (
    typeof value === "string" &&
    (FOUND_VIA_VALUES as readonly string[]).includes(value)
  );
}

/**
 * Lenient normalisation: an unknown value or a stray detail is dropped, never
 * rejected, so this optional field can never block a submission.
 */
export function normalizeFoundVia(
  value: unknown,
  detail: unknown,
): { foundVia?: FoundVia; foundViaDetail?: string } {
  if (!isFoundVia(value)) return {};
  if (!FOUND_VIA_WITH_DETAIL.has(value) || typeof detail !== "string") {
    return { foundVia: value };
  }
  const clean = detail
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, FOUND_VIA_DETAIL_MAX)
    .trim();
  return clean ? { foundVia: value, foundViaDetail: clean } : { foundVia: value };
}

/**
 * Form strings from the `contact` namespace (`Form.FoundVia.*`), for the
 * pages that render the contact form. Every key exists in all locales.
 */
export function buildFoundViaStrings(t: (key: string) => unknown) {
  const s = (key: string) => {
    const value = t(key);
    return typeof value === "string" ? value : "";
  };
  return {
    label: s("Form.FoundVia.Label"),
    placeholder: s("Form.FoundVia.Placeholder"),
    options: [
      { value: "google", label: s("Form.FoundVia.Options.Google") },
      { value: "ai_assistant", label: s("Form.FoundVia.Options.AiAssistant") },
      { value: "linkedin", label: s("Form.FoundVia.Options.LinkedIn") },
      { value: "recommendation", label: s("Form.FoundVia.Options.Recommendation") },
      { value: "other", label: s("Form.FoundVia.Options.Other") },
    ] satisfies Array<{ value: FoundVia; label: string }>,
    detailLabel: s("Form.FoundVia.DetailLabel"),
    detailPlaceholderAi: s("Form.FoundVia.DetailPlaceholderAi"),
    detailPlaceholderOther: s("Form.FoundVia.DetailPlaceholderOther"),
  };
}
