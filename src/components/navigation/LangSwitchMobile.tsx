"use client";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { withTrailingSlash } from "@/src/lib/paths";
import { useAvailableLocales } from "@/src/components/navigation/available-locales";
import { alternatePath } from "@/src/lib/alternate-href";

const LANGS = [
  { code: "en", label: "EN" },
  { code: "fr", label: "FR" },
  { code: "de", label: "DE" },
  { code: "es", label: "ES" },
  { code: "pt", label: "PT" },
];

interface LangSwitchMobileProps {
  /** Heading of the language row. */
  label: string;
  onLocaleChange?: () => void;
}

export default function LangSwitchMobile({
  label,
  onLocaleChange,
}: LangSwitchMobileProps) {
  // determine current language from URL path to avoid hydration mismatch
  const pathname = usePathname() || "/";
  const current = (
    pathname.replace(/^\/+|\/+$/g, "").split("/")[0] || "fr"
  ).slice(0, 2);
  const searchParams = useSearchParams();

  // A page that exists in fewer locales (data reports) declares them: the
  // others go to that locale's resources hub instead of a 404.
  const availableLocales = useAvailableLocales(pathname);

  function buildHref(targetLocale: string) {
    if (availableLocales && !availableLocales.includes(targetLocale)) {
      return `/${targetLocale}/ressources/`;
    }
    const qs = searchParams?.toString();
    const alternate = alternatePath(targetLocale);
    if (alternate) return `${alternate}${qs ? `?${qs}` : ""}`;
    const parts = pathname.replace(/^\/+|\/+$/g, "").split("/");
    const valid = ["en", "fr", "de", "es", "pt"];
    if (valid.includes(parts[0])) parts[0] = targetLocale;
    else parts.unshift(targetLocale);
    const path = withTrailingSlash(`/${parts.join("/")}`);
    return `${path}${qs ? `?${qs}` : ""}`;
  }

  return (
    <div className="flex items-center">
      <span className="flex items-center gap-3 p-2">{label}</span>
      <div className="flex gap-3 text-md p-1 ml-auto">
        {LANGS.filter((l) => l.code !== current).map((lang) => {
          const href = buildHref(lang.code);
          return (
            <Link
              key={lang.code}
              href={href}
              prefetch={false}
              hrefLang={lang.code}
              rel="alternate"
              aria-label={lang.label}
              onClick={() => onLocaleChange && onLocaleChange()}
              className={`p-3.5 rounded text-sm font-medium ${
                current === lang.code ? "bg-accent" : ""
              }`}
            >
              {lang.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
