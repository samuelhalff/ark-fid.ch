"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { WhatsAppIcon } from "@/src/components/icons/WhatsAppIcon";
import { cn } from "@/src/lib/utils";
import { trackEvent } from "@/src/lib/analytics";
import {
  WHATSAPP_NUMBER,
  WHATSAPP_URL,
} from "@/src/lib/whatsapp";

// Track viewport candidates once, including streamed footer links and portals.
// Only test actual control boxes near the shortcut, never entire forms or footers.
const panels = '[aria-labelledby="cookie-consent-title"],[data-agent-composer]';
const prose = "footer > :last-child > span, :is(p,li,h1,h2,h3,h4,h5,h6,dt,dd,blockquote,figcaption,td,th,pre,address)";
const targets = `a[href],button,input,select,textarea,summary,[role=button],.fixed,.sticky,[style*="position: fixed"],[style*="position:fixed"],${panels},${prose}`;

function watchClearance(link: HTMLAnchorElement) {
  const visible = new Set<Element>();
  const lines = document.createRange();
  const fixed = new Set<Element>();
  let frame = 0;
  const check = () => {
    frame = 0;
    let bottom = 0;
    for (const panel of fixed) {
      if (panel.classList.contains("fixed") && panel.getClientRects().length) {
        bottom = Math.max(bottom, innerHeight - panel.getBoundingClientRect().top + 12);
      }
    }
    const offset = `max(var(--floating-secondary-bottom), ${bottom}px)`;
    if (link.style.bottom !== offset) link.style.bottom = offset;
    const box = link.getBoundingClientRect();
    const overlaps = (rect: DOMRect) => rect.width > 0 && rect.height > 0 &&
      rect.left < box.right + 4 && rect.right > box.left - 4 &&
      rect.top < box.bottom + 4 && rect.bottom > box.top - 4;
    for (const el of visible) {
      if (![...el.getClientRects()].some(overlaps)) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== "visible" || style.opacity === "0") continue;
      // Only measure text ranges for blocks intersecting the shortcut.
      if (el.matches(prose)) {
        lines.selectNodeContents(el);
        if (![...lines.getClientRects()].some(overlaps)) continue;
      }
      link.removeAttribute("data-clear");
      return;
    }
    link.toggleAttribute("data-clear", box.top > 64);
  };
  const schedule = () => { frame ||= requestAnimationFrame(check); };
  const resize = new ResizeObserver(schedule);
  const viewport = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.target.isConnected) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    schedule();
  }, { rootMargin: "0px 0px 0px -80%" });
  const register = (el: Element) => {
    if (el === link) return;
    viewport.observe(el);
    if (el.matches(panels)) {
      fixed.add(el);
      resize.observe(el);
    }
  };
  const scan = (root: Element, visit: (el: Element) => void) => {
    if (root.matches(targets)) visit(root);
    root.querySelectorAll(targets).forEach(visit);
  };
  const additions = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (!(node instanceof Element)) continue;
        for (const el of visible) if (node.contains(el)) visible.delete(el);
        for (const el of fixed) if (node.contains(el)) fixed.delete(el);
        scan(node, el => {
          viewport.unobserve(el);
          resize.unobserve(el);
        });
      }
      for (const node of record.addedNodes) {
        if (node instanceof Element) scan(node, register);
      }
    }
    schedule();
  });
  scan(document.body, register);
  additions.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    additions.disconnect();
    resize.disconnect();
    viewport.disconnect();
    link.removeAttribute("data-clear");
  };
}

type WhatsAppLinkProps = {
  badgeText: string;
  ctaLabel: string;
  variant?: "floating" | "badge";
  className?: string;
};

export default function WhatsAppLink({
  badgeText,
  ctaLabel,
  variant = "floating",
  className,
}: WhatsAppLinkProps) {
  const pathname = usePathname();
  const floatingRef = useRef<HTMLAnchorElement>(null);
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    if (variant !== "floating") return;
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [variant]);

  useEffect(() => {
    const link = floatingRef.current;
    if (link && window.IntersectionObserver && window.ResizeObserver) return watchClearance(link);
  }, [desktop, pathname, variant]);

  if (variant === "badge") {
    return (
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${ctaLabel} ${WHATSAPP_NUMBER}`}
        onClick={() =>
          trackEvent("contact_channel_click", {
            channel: "whatsapp",
            placement: "badge",
          })
        }
        className={cn(
          "group inline-flex max-w-full items-center gap-2.5 text-left text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-md",
          className
        )}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#25D366]/8 text-[#1f9d55] shadow-sm transition-colors duration-200 group-hover:bg-[#25D366]/12">
          <WhatsAppIcon className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium text-foreground">
            {badgeText}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {WHATSAPP_NUMBER}
          </span>
        </span>
      </a>
    );
  }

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
        className={cn(
          "whatsapp-float-entry group fixed right-4 z-40 bottom-[var(--floating-secondary-bottom)] flex size-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-md transition-colors duration-200 hover:bg-[#1da851] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:right-6",
          className
        )}
      >
        <WhatsAppIcon className="relative size-5" />
        <span className="sr-only">
          {badgeText} - {ctaLabel}
        </span>
      </a>
    </aside>
  );
}
