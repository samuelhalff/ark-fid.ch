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
  labels, value = "general", disabled, onChange,
}: {
  labels: Record<LeadIntent | "general" | "requestType", string>;
  value?: LeadIntent | "general";
  disabled: boolean;
  onChange?: (intent?: LeadIntent) => void;
}) {
  // A general enquiry uses the existing no-intent path in both contact schemas.
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-2 text-sm sm:grid-cols-3">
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
            onChange={onChange && (() => onChange(intent === "general" ? undefined : intent))}
          />
          {labels[intent]}
        </label>
      ))}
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
