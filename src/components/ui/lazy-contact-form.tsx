import type { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import { arkOrganization } from "@/src/lib/structuredData";
import { hydrationPendingLabel } from "@/src/lib/hydration-label";
import type { Locale } from "@/src/lib/i18n-locales";
import { ContactRequest } from "./contact-request";
import ContactFormLoader from "./contact-form-loader";
import { Card, CardContent } from "./card";
import { Input } from "./input";
import { Textarea } from "./textarea";
import { Button } from "./button";

// Home and Services have no subject selector. This server-only initial view
// uses the same strings and controls as ContactForm. It has no editable data
// or submission path. The client replaces it only once the form is ready.
export default function LazyContactForm({
  locale,
  strings,
  secondary = false,
}: {
  locale: Locale;
  strings: ReturnType<typeof buildContactFormStrings>;
  secondary?: boolean;
}) {
  const { labels, placeholders } = strings;
  const loading = hydrationPendingLabel(locale);
  return (
    <ContactFormLoader strings={strings} secondary={secondary}>
      <h2 className="mb-6 text-2xl font-semibold tracking-tight sm:text-3xl">{strings.title}</h2>
      <p className="mb-8 text-muted-foreground">{strings.subtitle}</p>
      <Card>
        <CardContent>
          <form id="contact-form" aria-busy="true" className="ph-no-capture flex flex-col gap-5 text-sm">
            <div className="flex flex-wrap justify-between gap-1 text-muted-foreground">
              <p>{labels.requiredFields}</p>
              <p role="status">
                {loading}{" "}
                <a href="tel:+41225125050" className="underline">
                  {arkOrganization.telephone}
                </a>
              </p>
            </div>
            {(["name", "email"] as const).map((key) => (
              <label key={key} className="grid gap-2 font-medium">
                {labels[key]} *
                <Input
                  className="border border-border"
                  type={key === "email" ? "email" : "text"}
                  name={key === "name" ? "firstName" : key}
                  placeholder={placeholders[key]}
                  readOnly
                  aria-busy="true"
                  autoComplete="off"
                />
              </label>
            ))}
            <label className="grid gap-2 font-medium">
              {labels.message} *
              <span className="font-normal leading-5 text-muted-foreground">{labels.messageHelp}</span>
              <Textarea
                name="message"
                rows={5}
                className="border border-border"
                placeholder={placeholders.message}
                readOnly
                aria-busy="true"
              />
            </label>
            <ContactRequest labels={labels} disabled />
            <details inert>
              <summary className="font-medium">{labels.moreDetails}</summary>
              <label>
                {labels.companyName}
                <Input name="companyName" readOnly />
              </label>
              <label>
                {labels.phone}
                <Input type="tel" name="phone" readOnly />
              </label>
              <label>
                {strings.foundVia.label}
                <select name="foundVia" disabled>
                  <option value="">{strings.foundVia.placeholder}</option>
                </select>
              </label>
            </details>
            <label className="flex items-start gap-3">
              <input name="consent" type="checkbox" disabled className="mt-0.5 size-4 shrink-0" />
              {labels.consent} *
            </label>
            <details inert>
              <summary>{labels.dataUse}</summary>
              <p>{labels.attributionNotice}</p>
            </details>
            <Button
              type="submit"
              name="submit"
              disabled
              aria-busy="true"
              variant={secondary ? "secondary" : "brand"}
              className="min-h-11 rounded-full"
            >
              <span className="sr-only">{loading}</span>
              {labels.submit}
            </Button>
          </form>
        </CardContent>
      </Card>
    </ContactFormLoader>
  );
}
