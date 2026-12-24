/** Translation reader of a namespace (src/lib/i18n.ts getTranslations): returns the key when missing. */
export type T = (key: string) => unknown;

/** Translated string, or "" when the key is missing or empty. */
export function text(t: T, key: string): string {
  const value = t(key);
  return typeof value === "string" && value.trim() !== "" && value !== key ? value : "";
}

/** Translated array, or [] when the key is missing. */
export function list<V = unknown>(t: T, key: string): V[] {
  const value = t(key);
  return Array.isArray(value) ? (value as V[]) : [];
}

/** Translated array of non-empty strings. */
export function strings(t: T, key: string): string[] {
  return list(t, key).filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

/** Translated array of { Title, Desc } cards. */
export function cards(t: T, key: string): { Title: string; Desc: string }[] {
  return list<{ Title?: unknown; Desc?: unknown }>(t, key).flatMap((c) =>
    c && typeof c.Title === "string" && typeof c.Desc === "string" ? [{ Title: c.Title, Desc: c.Desc }] : [],
  );
}
