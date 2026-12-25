"use client";

import { lazy, Suspense, useEffect, useRef, type ComponentProps } from "react";
import type ContactFormType from "./contact-form";

// Server-render the real form. Its existing hydration guard keeps submission
// disabled while React waits for the browser to need this below-fold chunk.
let startLoading: () => void;
const nearViewport = new Promise<void>((resolve) => { startLoading = resolve; });
const ContactForm = lazy(async () => {
  if (typeof window !== "undefined") await nearViewport;
  return import("./contact-form");
});

export default function LazyContactForm(props: ComponentProps<typeof ContactFormType>) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current || !("IntersectionObserver" in window)) {
      startLoading();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        startLoading();
      }
    }, { rootMargin: "600px" });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={container} onFocusCapture={() => startLoading()}>
      <Suspense fallback={<div className="min-h-96 rounded-2xl bg-muted/30" aria-busy="true" />}>
        <ContactForm {...props} />
      </Suspense>
    </div>
  );
}
