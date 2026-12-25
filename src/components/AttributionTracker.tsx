"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  recordAttributionPage,
  syncAttributionStorage,
} from "@/src/lib/attribution";
import { clearAiSource, detectAiSource, hasEffectiveConsent } from "@/src/lib/consent-mode";

function currentAiSource(): string {
  try {
    return detectAiSource(document.referrer, new URLSearchParams(window.location.search).get("utm_source")) || "";
  } catch {
    return "";
  }
}

/**
 * Keeps the first-party lead attribution (src/lib/attribution.ts) up to date
 * across client-side navigation, only under effective consent (granted unless
 * the visitor refused; src/lib/consent-mode.ts).
 */
export default function AttributionTracker() {
  const pathname = usePathname();

  useEffect(() => {
    recordAttributionPage(pathname || "/", hasEffectiveConsent(), currentAiSource());
  }, [pathname]);

  useEffect(() => {
    // « Refuser » wipes the memory and session copies; nothing more is recorded until
    // the visitor accepts again, from the page where they do.
    const onChange = () => {
      const consented = hasEffectiveConsent();
      syncAttributionStorage(consented);
      if (!consented) clearAiSource();
      else recordAttributionPage(window.location.pathname, true, currentAiSource());
    };
    window.addEventListener("cookie-consent-changed", onChange);
    return () => window.removeEventListener("cookie-consent-changed", onChange);
  }, []);

  return null;
}
