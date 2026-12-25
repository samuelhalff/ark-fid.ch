"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { WhatsAppIcon } from "@/src/components/icons/WhatsAppIcon";
import { trackEvent } from "@/src/lib/analytics";
import {
  WHATSAPP_NUMBER,
  WHATSAPP_URL,
} from "@/src/lib/whatsapp";

type WhatsAppLinkProps = {
  badgeText: string;
  ctaLabel: string;
};

export default function WhatsAppLink({
  badgeText,
  ctaLabel,
}: WhatsAppLinkProps) {
  const pathname = usePathname();
  const floatingRef = useRef<HTMLAnchorElement>(null);
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const link = floatingRef.current;
    if (!link || !window.IntersectionObserver || !window.ResizeObserver) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    // Mobile already has the header shortcut. Only desktops need collision checks.
    void import("./whatsapp-clearance").then(({ watchClearance }) => {
      if (!cancelled) stop = watchClearance(link);
    }).catch(() => link.removeAttribute("data-clear"));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [desktop, pathname]);

  if (!desktop) return null;

  return (
    <aside aria-label={ctaLabel}>
      <a
        ref={floatingRef}
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${ctaLabel} ${WHATSAPP_NUMBER}`}
        onClick={() =>
          trackEvent("contact_channel_click", {
            channel: "whatsapp",
            placement: "floating",
          })
        }
        className="whatsapp-float-entry group fixed right-4 z-40 bottom-[var(--floating-secondary-bottom)] flex size-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-md transition-colors duration-200 hover:bg-[#1da851] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:right-6"
      >
        <WhatsAppIcon className="relative size-5" />
        <span className="sr-only">
          {badgeText} - {ctaLabel}
        </span>
      </a>
    </aside>
  );
}
