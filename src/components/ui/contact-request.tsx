import { cn } from "@/src/lib/utils";
import { Button } from "./button";
import { LEAD_INTENTS, type LeadIntent } from "@/src/lib/lead-contract";

export function ContactRequest({
  labels, value = "offer", disabled, onChange,
}: {
  labels: Record<LeadIntent | "requestType", string>;
  value?: LeadIntent;
  disabled: boolean;
  onChange?: (intent: LeadIntent) => void;
}) {
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-2 text-sm sm:grid-cols-2">
      <legend className="mb-2 font-medium">{labels.requestType}</legend>
      {LEAD_INTENTS.map((intent) => (
        <label
          key={intent}
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-lg border px-3",
            value === intent ? "border-brand bg-brand-soft font-semibold dark:bg-brand/15" : "border-border",
            !disabled && "cursor-pointer",
          )}
        >
          <input
            type="radio"
            className="size-4 shrink-0 accent-primary"
            name="leadIntent"
            value={intent}
            checked={value === intent}
            disabled={disabled}
            onChange={onChange && (() => onChange(intent))}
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
