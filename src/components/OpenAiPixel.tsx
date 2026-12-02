"use client";

/**
 * ChatGPT Ads measurement pixel (oaiq). Marketing measurement, so it follows
 * the effective consent (hasEffectiveConsent): loaded by default for every
 * visitor (ignoring the banner = accepting, Sam 23.11.2026); after "Refuser"
 * the SDK is
 * told to stop. Rendered outside <Defer> so it exists before an early lead submit
 * (trackEvent("generate_lead") → registration_completed, see lib/analytics).
 * Never on an internal device (?interne=1, consent-mode.ts).
 * Add ?oaiq_debug=1 to any URL to see Pixel activity in the console.
 */

import { useEffect, useState } from "react";
import { hasEffectiveConsent, isInternalTraffic } from "@/src/lib/consent-mode";
import { afterFirstInteraction } from "@/src/lib/first-interaction";

const OPENAI_PIXEL_ID = "QyP6CF1DnGvrLSxLza28qc";

export default function OpenAiPixel({ nonce }: { nonce?: string }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    // Internal device (?interne=1): the pixel never loads.
    if (isInternalTraffic()) return;
    setAllowed(hasEffectiveConsent());
    const refresh = () => setAllowed(hasEffectiveConsent());
    window.addEventListener("storage", refresh);
    window.addEventListener("cookie-consent-changed", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("cookie-consent-changed", refresh);
    };
  }, []);

  useEffect(() => {
    const w = window as any;
    if (allowed === null) return;
    if (!allowed) {
      if (typeof w.oaiq === "function") w.oaiq("consent", false);
      return;
    }
    if (typeof w.oaiq === "function") {
      w.oaiq("consent", true);
      return;
    }
    const q: any = function (...args: unknown[]) {
      q.q.push(args);
    };
    q.q = [];
    w.oaiq = q;
    afterFirstInteraction(() => {
      const s = document.createElement("script");
      s.async = true;
      s.src = "https://bzrcdn.openai.com/sdk/oaiq.min.js";
      if (nonce) s.setAttribute("nonce", nonce);
      document.head.appendChild(s);
    });
    let debug = false;
    try {
      debug = new URLSearchParams(window.location.search).has("oaiq_debug");
    } catch {}
    w.oaiq("init", { pixelId: OPENAI_PIXEL_ID, debug });
  }, [allowed, nonce]);

  return null;
}
