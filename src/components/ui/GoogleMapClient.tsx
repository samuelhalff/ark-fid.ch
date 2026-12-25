"use client";
import React, { useEffect, useState } from "react";
// Type-only import: the server wrapper (and the registry data it reads) stays out of the client bundle.
import type { GoogleMapProps } from "./GoogleMap";
import { readConsentChoice } from "@/src/lib/consent-mode";

type ClientProps = GoogleMapProps & { cid: string };

/**
 * Map of the office. The panel is never empty: the address (server-rendered)
 * fills it until the Google Maps iframe has loaded, and stays there if the
 * iframe is blocked, fails or is not loaded (privacy mode). The iframe is
 * created after hydration, laid over the address in the same box (no layout
 * shift) and shown only once its load event fired. The caption always carries
 * the address and the link to the Google Maps listing.
 */
const GoogleMapClient: React.FC<ClientProps> = ({
  title = "Ark Fiduciaire SA",
  latitude = 46.2021556,
  longitude = 6.1399595,
  cid,
  address,
  className = "",
  height = 280,
  privacyMode = true,
  labels = {},
}) => {
  // No Google request before a choice or after a refusal: the map loads by
  // itself only once cookies are accepted (and privacyMode is off); otherwise
  // it waits for the visitor's click.
  const [consented, setConsented] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setMounted(true);
    if (privacyMode) return;
    if (readConsentChoice() === "accepted") setConsented(true);
    const onChange = (e: Event) => {
      if ((e as CustomEvent<string>).detail === "accepted") setConsented(true);
    };
    window.addEventListener("cookie-consent-changed", onChange);
    return () => window.removeEventListener("cookie-consent-changed", onChange);
  }, [privacyMode]);
  const cidHex = BigInt(cid).toString(16);
  const mapSrc = `https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d2760.410640687776!2d${longitude}!3d${latitude}!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x478c65f758b086cb%3A0x${cidHex}!2sArk%20Fiduciaire%20SA!5e0!3m2!1sfr!2sch`;
  const listingUrl = `https://maps.google.com/?cid=${cid}`;
  const {
    loadMap = "Afficher la carte interactive",
    openInGoogle = "Ouvrir dans Google Maps",
    placeholderNotice = "Pour des raisons de confidentialité, la carte n'est pas chargée automatiquement.",
  } = labels;
  const showFrame = consented && mounted;
  return (
    <figure className={`group overflow-hidden rounded-xl bg-card shadow-sm ${className}`}>
      <div className="relative w-full bg-surface-warm dark:bg-card" style={{ height }}>
        <div
          data-map-placeholder
          aria-hidden={consented ? true : undefined}
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-8 text-brand-hover dark:text-brand"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
          >
            <path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21Z" />
            <circle cx="12" cy="9.5" r="2.5" />
          </svg>
          <p className="text-base font-medium text-foreground">{title}</p>
          {address ? <p className="text-sm text-muted-foreground">{address}</p> : null}
          {!consented ? (
            <>
              <p className="max-w-md text-sm text-muted-foreground">{placeholderNotice}</p>
              <button
                type="button"
                onClick={() => setConsented(true)}
                className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background shadow hover:bg-brand-hover focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-1 dark:bg-brand dark:text-foreground"
              >
                {loadMap}
              </button>
            </>
          ) : null}
        </div>
        {showFrame ? (
          <iframe
            title={title}
            allowFullScreen
            loading="lazy"
            referrerPolicy="origin"
            onLoad={() => setLoaded(true)}
            tabIndex={loaded ? undefined : -1}
            className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-300 ${
              loaded ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
            src={mapSrc}
          />
        ) : null}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-muted/40 px-4 py-3 text-sm">
        <span className="text-foreground">
          <span className="font-medium">{title}</span>
          {address ? <span className="text-muted-foreground">{` · ${address}`}</span> : null}
        </span>
        <a
          href={listingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand-hover hover:underline dark:text-brand"
        >
          {openInGoogle}
        </a>
      </figcaption>
    </figure>
  );
};

export default GoogleMapClient;
