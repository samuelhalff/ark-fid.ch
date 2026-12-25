"use client";

import { startTransition, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type ContactForm from "./contact-form";

// The observer controls the download only. Keep the server fields in place
// through hydration, including if a slow connection delays or fails the import.
export default function ContactFormLoader({
  children,
  strings,
  secondary,
}: ComponentProps<typeof ContactForm> & { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  const [Form, setForm] = useState<typeof ContactForm | null>(null);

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

  return <div ref={container}>{Form ? <Form strings={strings} secondary={secondary} /> : children}</div>;
}
