import Link from "next/link";
import type { Locale } from "@/src/lib/i18n";
import { getModeles } from "@/src/lib/modeles";

/** Pointer to the free templates (/<locale>/modeles/), used on the corporate pages and the resources hub. */
export default function ModelesLink({ locale, className = "" }: { locale: Locale; className?: string }) {
  const d = getModeles(locale);
  return (
    <p className={`rounded-2xl border border-border bg-card p-5 text-sm ${className}`}>
      <Link href={`/${locale}/modeles/`} className="font-semibold underline underline-offset-4">{d.hub.h1}</Link>
      {" · "}
      {d.hub.description}
    </p>
  );
}
