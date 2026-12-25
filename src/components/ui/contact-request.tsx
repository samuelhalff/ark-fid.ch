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
    <fieldset disabled={disabled} className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      <legend className="mb-2 font-medium">{labels.requestType}</legend>
      {LEAD_INTENTS.map((intent) => (
        <label key={intent} className="flex min-h-11 items-center gap-2">
          <input
            type="radio"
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
