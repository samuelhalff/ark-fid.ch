"use client";

import { startTransition, useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { default as ContactForm, PendingField } from "./contact-form";

// The observer controls the download only. Keep the server fields in place
// through hydration, including if a slow connection delays or fails the import.
export default function ContactFormLoader({
  children,
  strings,
}: ComponentProps<typeof ContactForm> & { children: ReactNode }) {
  const container = useRef<HTMLDivElement | null>(null);
  const [Form, setForm] = useState<typeof ContactForm | null>(null);

  // The keyed wrapper's ref detaches just before removal, even when the
  // transition suspends and focus changes while the import is pending.
  const pending = useRef<PendingField | null>(null);
  const attach = useCallback((node: HTMLDivElement | null) => {
    const previous = container.current;
    container.current = node;
    if (node) return;
    pending.current = null;
    const active = document.activeElement;
    if (!previous?.contains(active)) return;
    if (active instanceof HTMLButtonElement && active.name === "submit") {
      pending.current = { name: "submit" };
      return;
    }
    if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return;
    const { name, value, selectionStart, selectionEnd, selectionDirection } = active;
    if (name === "firstName" || name === "email" || name === "message") {
      pending.current = { name, value, selectionStart, selectionEnd, selectionDirection };
    }
  }, []);

  useEffect(() => {
    const node = container.current;
    let disposed = false;
    const load = () => {
      observer?.disconnect();
      void import("./contact-form").then(
        (module) => {
          // Keep the current fields visible even if the first interactive render suspends.
          if (!disposed) startTransition(() => setForm(() => module.default));
        },
        () => {
          if (!disposed) {
            node?.addEventListener("pointerdown", load, { once: true });
            node?.addEventListener("focusin", load, { once: true });
          }
        },
      );
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              if (entries.some((entry) => entry.isIntersecting)) load();
            },
            { rootMargin: "600px" },
          );
    if (node && observer) observer.observe(node);
    else load();
    return () => {
      disposed = true;
      observer?.disconnect();
      node?.removeEventListener("focusin", load);
      node?.removeEventListener("pointerdown", load);
    };
  }, []);

  return (
    <div key={Form ? "ready" : "pending"} ref={attach}>
      {Form ? <Form strings={strings} pendingField={pending} /> : children}
    </div>
  );
}
