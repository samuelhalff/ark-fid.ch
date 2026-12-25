"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NavData } from "@/src/components/navigation/types";
import { cn } from "@/src/lib/utils";
import { List, X } from "@/src/components/icons/lite-icons";

// The menu panel (Radix dialog, service icons, theme and language switches,
// about 30 KB) is fetched on intent only: when the visitor points at, touches
// or focuses the menu button, or at the latest when they press it. The button
// itself is rendered here, so it is the same element before and after the
// panel's code arrives (focus stays on it and returns to it on close).
type MobileMenuModule = typeof import("@/src/components/navigation/MobileMenu");
type MobileMenuPanel = MobileMenuModule["default"];
let menuPromise: Promise<MobileMenuModule> | null = null;
const loadMenu = () => {
  menuPromise ??= import("@/src/components/navigation/MobileMenu").catch((error) => {
    menuPromise = null; // the next intent retries
    throw error;
  });
  return menuPromise;
};

// The classes of buttonVariants({ variant: "ghost" }) (src/components/ui/button.tsx),
// written out so the header does not ship cva and the Radix Slot on every page.
const GHOST_BUTTON_CLASSES =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 h-9 px-4 py-2 has-[>svg]:px-3";

export default function MobileMenuIsland({
  locale,
  navData,
}: {
  locale?: string;
  navData: NavData;
}) {
  const [shouldRender, setShouldRender] = useState(false);
  const [Panel, setPanel] = useState<MobileMenuPanel | null>(null);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const warm = useCallback(() => {
    loadMenu().then(
      (mod) => setPanel(() => mod.default),
      () => setOpen(false), // no panel to show: do not stay "opening"
    );
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => {
      setShouldRender(mq.matches);
      if (!mq.matches) setOpen(false);
    };
    update();
    try {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    } catch {
      mq.addListener(update);
      return () => mq.removeListener(update);
    }
  }, []);

  if (!shouldRender) return null;

  // Pressed before the panel's code arrived: opening, not open yet.
  const pending = open && !Panel;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-slot="button"
        className={cn(
          GHOST_BUTTON_CLASSES,
          "w-full p-2 text-foreground transition-colors",
          open ? "text-primary" : "hover:text-primary",
        )}
        aria-haspopup="dialog"
        aria-expanded={open && !!Panel}
        aria-busy={pending || undefined}
        aria-controls="mobile-menu-panel"
        aria-label={open ? navData.labels.closeMenu : navData.labels.openMenu}
        onPointerEnter={warm}
        onPointerDown={warm}
        onTouchStart={warm}
        onFocus={warm}
        onKeyDown={(event) => {
          if (event.key === "Escape" && pending) setOpen(false);
        }}
        onClick={() => {
          warm();
          setOpen((current) => !current);
        }}
      >
        {open ? (
          <X aria-hidden className="h-6 w-6" />
        ) : (
          <List aria-hidden className="h-6 w-6" />
        )}
      </button>
      {Panel ? (
        <Panel
          locale={locale}
          navData={navData}
          open={open}
          onOpenChange={setOpen}
          returnFocusRef={buttonRef}
        />
      ) : null}
    </>
  );
}
