"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { WhatsAppIcon } from "@/src/components/icons/WhatsAppIcon";
import { cn } from "@/src/lib/utils";
import { trackEvent } from "@/src/lib/analytics";
import {
  WHATSAPP_NUMBER,
  WHATSAPP_URL,
} from "@/src/lib/whatsapp";

// Observe the space occupied by the shortcut, with clearance on every side.
// The browser handles scrolling and layout shifts without per-scroll layout reads.
function watchClearance(link: HTMLAnchorElement) {
  const { top, right, bottom, left } = link.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const gap = 12;
  const occupied = new Set<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) occupied.add(target);
      else occupied.delete(target);
    }
    link.toggleAttribute("data-clear", occupied.size === 0);
  }, {
    rootMargin: [gap - top, right + gap - clientWidth,
      bottom + gap - clientHeight, gap - left].map(n => `${n}px`).join(" "),
  });

  // Include text containers as well as controls, even in streamed page sections.
  const obstacles = "a,button,input,select,textarea,form,footer,[role=button],.fixed,.sticky";
  const watchTree = (root: Element) => {
    if (root.matches(obstacles)) observer.observe(root);
    root.querySelectorAll(obstacles).forEach(el => observer.observe(el));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent && !parent.matches("script,style") && node.textContent?.trim()) {
        observer.observe(parent);
      }
    }
  };
  const main = document.querySelector("main");
  if (main) watchTree(main);
  document.querySelectorAll("footer,[role=contentinfo]").forEach(el => observer.observe(el));
  const additions = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof Element) watchTree(node);
        else if (node.parentElement) observer.observe(node.parentElement);
      }
    }
  });
  if (main) additions.observe(main, { childList: true, subtree: true });
  return () => {
    additions.disconnect();
    observer.disconnect();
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
  const isAgent = /(^|\/)agent(\/|$)/.test(pathname);

  useEffect(() => {
    const link = floatingRef.current;
    if (!link || !window.IntersectionObserver) return;
    // Keep the first screen clear and defer observation until needed.
    let stop: (() => void) | undefined;
    const sync = () => {
      if (window.scrollY > window.innerHeight * 0.9) {
        stop ??= watchClearance(link);
      } else if (stop) {
        stop();
        stop = undefined;
      }
    };
    const resize = () => {
      stop?.();
      stop = undefined;
      sync();
    };
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", resize);
      stop?.();
    };
  }, [pathname, variant]);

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

  if (isAgent) return null;

  return (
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
  );
}
