"use client";

import * as React from "react";
import { CaretDown } from "@/src/components/icons/lite-icons";

import { cn } from "@/src/lib/utils";

// Small disclosure menu for the desktop header (language, theme). It replaces
// the Radix navigation menu, about 26 KB of compressed JS loaded on every page
// for two short lists: a button with aria-expanded and a list of links or
// buttons is enough here.

const triggerClasses =
  "group inline-flex h-9 w-max items-center justify-center rounded-md bg-background px-4 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent/50 data-[state=open]:text-accent-foreground data-[state=open]:hover:bg-accent focus-visible:ring-ring/50 outline-none transition-colors focus-visible:ring-[3px] focus-visible:outline-1";

export const navDisclosureItemClasses =
  "flex flex-col gap-1 rounded-sm p-2 text-sm transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-1";

type NavDisclosureProps = {
  /** Content of the trigger button (icon, current value, screen-reader text). */
  trigger: React.ReactNode;
  triggerClassName?: string;
  className?: string;
  /** Items; call close() after an action that keeps the page (focus returns to the trigger). */
  children: (close: () => void) => React.ReactNode;
};

export default function NavDisclosure({
  trigger,
  triggerClassName,
  className,
  children,
}: NavDisclosureProps) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const liRef = React.useRef<HTMLLIElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  // After an action inside the menu (theme chosen), focus goes back to the
  // trigger instead of falling to <body> when the items unmount.
  const closeAndFocus = React.useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);
  // Hover opens the menu just before the click lands: that click must not
  // close it again (same rule as the former Radix menu).
  const hoverOpenedAt = React.useRef(0);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      // Move focus only when it is in this menu (a menu opened by hovering
      // must not take focus from another control).
      if (liRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <li
      ref={liRef}
      className={cn("relative", className)}
      onMouseEnter={() => {
        hoverOpenedAt.current = Date.now();
        setOpen(true);
      }}
      onMouseLeave={() => {
        // A keyboard user on the menu's items keeps it open when the mouse
        // leaves (a focused trigger alone does not, or two menus could overlap).
        if (!panelRef.current?.contains(document.activeElement)) close();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        data-state={open ? "open" : "closed"}
        className={cn(triggerClasses, triggerClassName)}
        onClick={() => {
          if (Date.now() - hoverOpenedAt.current < 600) setOpen(true);
          else setOpen((v) => !v);
        }}
      >
        {trigger}{" "}
        <CaretDown
          className="relative top-px ml-1 size-3 transition duration-300 group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </button>
      <div
        ref={panelRef}
        id={id}
        hidden={!open}
        className="absolute left-0 top-full z-50 pt-1.5"
      >
        <ul className="w-max min-w-full overflow-hidden rounded-md bg-popover p-2 text-popover-foreground shadow">
          {/* Items exist only while open, as with the former Radix menu: the
              language links read the page's hreflang tags, known in the browser. */}
          {open ? children(closeAndFocus) : null}
        </ul>
      </div>
    </li>
  );
}
