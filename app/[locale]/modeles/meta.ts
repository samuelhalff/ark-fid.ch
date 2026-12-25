import type { Metadata } from "next";
import { getPageMetadata } from "@/src/lib/metadata";
import { isValidLocale, type Locale } from "@/src/lib/i18n";
import { MODELES_LOCALES, isModelesLocale } from "@/src/lib/modeles";

// Metadata of the template pages: title and description come from src/data/modeles/<locale>.json;
// canonical and alternates from getPageMetadata, restricted to the written languages.
export async function modelesMetadata(rawLocale: string, path: string, title: string, description: string): Promise<Metadata> {
  const locale: Locale = isValidLocale(rawLocale) ? rawLocale : "fr";
  const base = await getPageMetadata(locale, path, { validLocales: [...MODELES_LOCALES] });
  const meta: Metadata = {
    ...base,
    title,
    description,
    openGraph: { ...base.openGraph, title, description },
    twitter: { ...base.twitter, title, description },
  };
  if (isModelesLocale(locale)) return meta;
  return { ...meta, robots: { index: false, follow: true, googleBot: { index: false, follow: true } } };
}
