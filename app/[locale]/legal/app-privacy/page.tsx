import { type Metadata } from "next";
import { Separator } from "@/src/components/ui/separator";
import { getPageMetadata } from "@/src/lib/metadata";
import { getTranslations, isValidLocale, type Locale } from "@/src/lib/i18n";

// The app privacy policy is written in French and English only (legal.json);
// the other languages show the English text, so they are not indexed nor
// listed as alternates (same rule as the sitemap and the AI profile).
const APP_PRIVACY_LOCALES = ["fr", "en"] as const satisfies readonly Locale[];

export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;

  const locale: Locale = isValidLocale(params.locale) ? params.locale : "fr";
  const metadata = await getPageMetadata(locale, "/legal/app-privacy", {
    validLocales: [...APP_PRIVACY_LOCALES],
  });
  if ((APP_PRIVACY_LOCALES as readonly string[]).includes(locale)) return metadata;
  return {
    ...metadata,
    robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
  };
}

function formatDate(date: string, locale: string) {
  try {
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(date));
  } catch {
    return date;
  }
}

const textSections = [
  "NotDone",
  "Processors",
  "Retention",
  "Rights",
  "Contact",
] as const;

export default async function AppPrivacyPage(
  props: {
    params: Promise<{ locale: string }>;
  }
) {
  const params = await props.params;
  const locale = params.locale as Locale;
  const t = await getTranslations(locale, "legal");
  const r = (key: string, fallback: string) => (t(key) as string) || fallback;

  return (
    <div className="mx-auto px-5 py-16 sm:px-8 max-w-[var(--breakpoint-xl)]">
      <div className="mb-12">
        <h1 className="text-4xl font-bold mb-4">
          {r("AppPrivacy.Title", "Cadence app: privacy policy")}
        </h1>
        <p className="text-lg dark:text-white mb-2">
          {r("AppPrivacy.Supplement.Before", "")}
          <a
            href={`/${locale}/legal/privacy/`}
            className="text-brand-hover dark:text-brand hover:underline"
          >
            {r("AppPrivacy.Supplement.Link", "")}
          </a>
          {r("AppPrivacy.Supplement.After", "")}
        </p>
        <p className="text-xs dark:text-white mb-2">
          {r("AppPrivacy.LastUpdated", "Last updated")}:{" "}
          {formatDate("2026-12-09", locale)}
        </p>
        <Separator className="mt-6" />
      </div>

      <div className="prose prose-gray dark:prose-invert max-w-none">
        {/* Controller */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4">
            {r("AppPrivacy.Controller.Title", "")}
          </h2>
          <div className="space-y-4">
            <p>{r("AppPrivacy.Controller.Content", "")}</p>
          </div>
        </section>

        {/* What the app processes */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4">
            {r("AppPrivacy.Processing.Title", "")}
          </h2>
          <ul className="list-disc pl-6 space-y-2">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <li key={i}>{r(`AppPrivacy.Processing.Items.${i}`, "")}</li>
            ))}
          </ul>
        </section>

        {textSections.map((section) => (
          <section key={section} className="mb-12">
            <h2 className="text-2xl font-semibold mb-4">
              {r(`AppPrivacy.${section}.Title`, "")}
            </h2>
            <div className="space-y-4">
              <p>{r(`AppPrivacy.${section}.Content`, "")}</p>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
