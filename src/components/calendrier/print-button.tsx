"use client";

/** Opens the browser's print dialog (the page has a print stylesheet). */
export default function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium hover:border-brand hover:text-brand print:hidden"
    >
      {label}
    </button>
  );
}
