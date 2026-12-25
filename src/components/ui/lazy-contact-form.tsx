"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type ContactFormType from "@/src/components/ui/contact-form";

// The form sits behind <Defer> (not part of the first server HTML), so its
// code (react-hook-form, radix, …) is fetched only when it mounts.
const ContactForm = dynamic(() => import("@/src/components/ui/contact-form"), {
  ssr: false,
});

function ContactFormSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="animate-pulse rounded-2xl bg-muted/30 p-6 shadow-sm sm:p-8">
        <div className="h-6 w-40 rounded bg-foreground/10" />
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="h-11 rounded bg-foreground/5" />
          <div className="h-11 rounded bg-foreground/5" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="h-11 rounded bg-foreground/5" />
          <div className="h-11 rounded bg-foreground/5" />
        </div>
        <div className="mt-4 h-24 rounded bg-foreground/5" />
        <div className="mt-5 h-10 w-36 rounded-full bg-foreground/10" />
      </div>
    </div>
  );
}

// Same form with a placeholder while its code loads (services overview).
// A server page that imported the form directly would list its chunks
// (react-hook-form, radix) among the page's own, and Next would then load
// them on every child route too (client reference manifests are merged
// from parent segments): keep the import here, behind ssr: false.
const ContactFormWithSkeleton = dynamic(
  () => import("@/src/components/ui/contact-form"),
  { ssr: false, loading: () => <ContactFormSkeleton /> },
);

export default function LazyContactForm(props: ComponentProps<typeof ContactFormType>) {
  return <ContactForm {...props} />;
}

export function LazyContactFormWithSkeleton(
  props: ComponentProps<typeof ContactFormType>,
) {
  return <ContactFormWithSkeleton {...props} />;
}
