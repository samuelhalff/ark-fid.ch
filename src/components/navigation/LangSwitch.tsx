"use client";
import NavDisclosure, {
  navDisclosureItemClasses,
} from "@/src/components/navigation/NavDisclosure";
import React, { useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { withTrailingSlash } from "@/src/lib/paths";
import { useAvailableLocales } from "@/src/components/navigation/available-locales";
import { alternatePath } from "@/src/lib/alternate-href";
// Use plain <a> for full document reload on language change
import type { Locale } from "@/src/lib/i18n";
import { Globe as GlobeIcon } from "@/src/components/icons/lite-icons";

const VALID_LOCALES = ["en", "fr", "de", "es", "pt"] as const;

const isValidLocale = (value: string): value is Locale =>
  VALID_LOCALES.includes(value as Locale);

export default function LangSwitch({
  switchLanguage,
}: {
  /** Accessible name template, with a {language} placeholder. */
  switchLanguage: string;
}): React.ReactElement {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();

  // Determine active locale from the URL to avoid hydration flashes
  const activeLang = useMemo<Locale>(() => {
    const seg0 = pathname.replace(/^\/+|\/+$/g, "").split("/")[0];
    return seg0 && isValidLocale(seg0) ? seg0 : "fr";
  }, [pathname]);
  const options = useMemo(
    () =>
      [
        { code: "en", label: "English" },
        { code: "fr", label: "Français" },
        { code: "de", label: "Deutsch" },
        { code: "es", label: "Español" },
        { code: "pt", label: "Português" },
      ].filter((opt) => opt.code !== activeLang),
    [activeLang]
  );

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
    const segments = pathname.replace(/^\/+|\/+$/g, "").split("/");
    let newSegments: string[];
    const firstSegment = segments[0];
    if (firstSegment && isValidLocale(firstSegment)) {
      segments[0] = targetLocale;
      newSegments = segments;
    } else {
      newSegments = [targetLocale, ...segments.filter(Boolean)];
    }
    const path = withTrailingSlash(`/${newSegments.join("/")}`);
    return `${path}${qs ? `?${qs}` : ""}`;
  }

  return (
    <NavDisclosure
      className="lang-switcher md:ml-30"
      triggerClassName="lang-switcher-trigger flex items-center gap-1 px-2 min-w-[56px] justify-center"
      trigger={
        <>
          <GlobeIcon className="h-4 w-4 mx-1" aria-hidden="true" />
          <span className="inline-block w-8 text-center">
            {activeLang.toUpperCase()}
          </span>
        </>
      }
    >
      {() =>
        options.map((opt) => {
          const href = buildHref(opt.code);
          return (
            <li key={opt.code}>
              <a
                href={href}
                hrefLang={opt.code}
                rel="alternate"
                aria-label={switchLanguage.replace("{language}", opt.label)}
                className={`${navDisclosureItemClasses} text-md block w-full cursor-pointer px-4 py-3 text-left`}
              >
                {opt.label}
              </a>
            </li>
          );
        })
      }
    </NavDisclosure>
  );
}
