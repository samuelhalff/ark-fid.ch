import type { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import { hydrationPendingLabel } from "@/src/lib/hydration-label";
import type { Locale } from "@/src/lib/i18n-locales";
import { ContactNoScript, ContactRequest, ContactSubmit } from "./contact-request";
import ContactFormLoader from "./contact-form-loader";
import { Card, CardContent } from "./card";
import { Input } from "./input";
import { Textarea } from "./textarea";

// Home and Services have no subject selector. This server-only initial view
// uses the same strings and controls as ContactForm. It has no editable data
// or submission path. The client replaces it only once the form is ready.
export default function LazyContactForm({
  locale,
  strings,
}: {
  locale: Locale;
  strings: ReturnType<typeof buildContactFormStrings>;
}) {
  const { labels, placeholders } = strings;
  const loading = hydrationPendingLabel(locale);
  return (
    <ContactFormLoader
      strings={strings}
      loadError={
        <p role="alert" className="mt-3 text-sm">
          {strings.fallback.loadError}{" "}
          <a href="tel:+41225125050" className="underline">{strings.fallback.telephone}</a>
        </p>
      }
    >
      <h2 className="mb-6 text-2xl font-semibold tracking-tight sm:text-3xl">{strings.title}</h2>
      <p className="mb-8 text-muted-foreground">{strings.subtitle}</p>
      <Card>
        <CardContent>
          <ContactNoScript {...strings.fallback} />
          <form method="dialog" id="contact-form" aria-busy="true" className="ph-no-capture flex flex-col gap-5 text-sm">
            <div className="flex flex-wrap justify-between gap-1 text-muted-foreground">
              <p>{labels.requiredFields}</p>
              <p role="status">
                {loading}{" "}
                <a href="tel:+41225125050" className="underline">
                  {strings.fallback.telephone}
                </a>
              </p>
            </div>
            <ContactRequest labels={labels} disabled />
            <div className="grid gap-4 sm:grid-cols-2">
              {(["name", "lastName"] as const).map((key) => (
                <label key={key} className="grid gap-2 font-medium">
                  {labels[key]}{key === "name" && " *"}
                  <Input
                    className="border border-border"
                    name={key === "name" ? "firstName" : key}
                    placeholder={key === "name" ? placeholders.name : undefined}
                    autoComplete={key === "name" ? "given-name" : "family-name"}
                    inputMode="text"
                    required={key === "name"}
                    readOnly
                    aria-busy="true"
                  />
                </label>
              ))}
            </div>
            <label className="grid gap-2 font-medium">
              {labels.email} *
              <Input
                className="border border-border"
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                placeholder={placeholders.email}
                required
                readOnly
                aria-busy="true"
              />
            </label>
            <label className="grid gap-2 font-medium">
              {labels.message} *
              <span className="font-normal leading-5 text-muted-foreground">{labels.messageHelp}</span>
              <Textarea
                name="message"
                required
                rows={5}
                className="border border-border"
                placeholder={placeholders.message}
                readOnly
                aria-busy="true"
              />
            </label>
            <details inert>
              <summary className="font-medium">{labels.moreDetails}</summary>
              <label>
                {labels.companyName}
                <Input name="companyName" autoComplete="organization" inputMode="text" readOnly />
              </label>
              <label>
                {labels.phone}
                <Input type="tel" name="phone" autoComplete="tel" inputMode="tel" readOnly />
              </label>
              <label>
                {strings.foundVia.label}
                <select name="foundVia" disabled>
                  <option value="">{strings.foundVia.placeholder}</option>
                </select>
              </label>
            </details>
            <label className="flex items-start gap-3 leading-6">
              <input name="consent" type="checkbox" required disabled className="mt-0.5 size-4 shrink-0" />
              {labels.consent} *
            </label>
            <details inert>
              <summary>{labels.dataUse}</summary>
              <p>{labels.attributionNotice}</p>
            </details>
            <ContactSubmit labels={labels} />
          </form>
        </CardContent>
      </Card>
    </ContactFormLoader>
  );
}
