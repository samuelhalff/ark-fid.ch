import type { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import { Button } from "./button";
import type { LeadIntent } from "@/src/lib/lead-contract";

type ContactFallback = ReturnType<typeof buildContactFormStrings>["fallback"];

export function ContactNoScript({ noScript, telephone, email }: ContactFallback) {
  return (
    <noscript>
      <style>{`#contact-form[method="dialog"] { display: none; }`}</style>
      <p className="text-sm">{noScript}</p>
      <div className="mt-2 flex flex-wrap gap-4">
        <a className="underline" href="tel:+41225125050">{telephone}</a>
        <a className="underline" href={`mailto:${email}`}>{email}</a>
      </div>
    </noscript>
  );
}

export function ContactRequest({
  labels, value, disabled, onChange, error,
}: {
  labels: Record<LeadIntent | "general" | "requestType", string>;
  value?: LeadIntent | "general";
  disabled: boolean;
  onChange?: (intent: LeadIntent | "general") => void;
  error?: string;
}) {
  // No preselection unless the arrival page set one: the visitor must choose.
  // "general" becomes the existing no-intent path in the form schema.
  return (
    <fieldset
      disabled={disabled}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? "leadIntent-error" : undefined}
      className="grid min-w-0 gap-2 text-sm sm:grid-cols-3"
    >
      <legend className="mb-2 font-medium">{labels.requestType}</legend>
      {(["general", "offer", "callback"] as const).map((intent) => (
        <label key={intent} className="contact-intent">
          <input
            type="radio"
            className="size-4 shrink-0 accent-primary"
            name="leadIntent"
            value={intent}
            checked={value === intent}
            disabled={disabled}
            required
            onChange={onChange && (() => onChange(intent))}
          />
          {labels[intent]}
        </label>
      ))}
      {error && <p id="leadIntent-error" role="alert" className="text-sm text-destructive sm:col-span-3">{error}</p>}
    </fieldset>
  );
}

export function ContactSubmit({
  labels, hydrated = false, busy = false, children,
}: {
  labels: { submit: string; loading: string };
  hydrated?: boolean;
  busy?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <>
      <Button
        variant="brand"
        className="btn-main-cta min-h-11 cursor-pointer rounded-full"
        type={hydrated ? "submit" : "button"}
        name="submit"
        data-contact-pending={!hydrated || undefined}
        aria-disabled={!hydrated || undefined}
        aria-busy={!hydrated || busy || undefined}
        aria-describedby={hydrated ? undefined : "contact-loading"}
        disabled={busy}
      >
        {children ?? <span>{labels.submit}</span>}
      </Button>
      {!hydrated && (
        <p id="contact-loading" role="status" hidden suppressHydrationWarning className="text-center text-sm">
          {labels.loading}
        </p>
      )}
    </>
  );
}
