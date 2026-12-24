"use client";

import { FC, useMemo } from "react";
import { cn } from "@/src/lib/utils";
import { getGaClientId, trackEvent } from "@/src/lib/analytics";
import { isCreatedContactLead } from "@/src/lib/lead-conversion";
import { newSubmissionId } from "@/src/lib/idempotency";
import { currentPageUrl, getAttributionPayload } from "@/src/lib/attribution";
import {
  FOUND_VIA_DETAIL_MAX,
  FOUND_VIA_WITH_DETAIL,
  normalizeFoundVia,
} from "@/src/lib/found-via";
import { Card, CardContent } from "@/src/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/src/components/ui/form";
import { SubmitHandler, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Input } from "@/src/components/ui/input";
import { Button } from "@/src/components/ui/button";
import { Checkbox } from "@/src/components/ui/checkbox";
import { Textarea } from "@/src/components/ui/textarea";
import { Turnstile } from "@/src/components/tax-questionnaire/Turnstile";
import { isImpossibleEmailDomain } from "@/src/lib/form-guard";
import { toast, Toaster } from "sonner";
import React from "react";
import { CaretDown as ChevronDownIcon, CircleNotch } from "@phosphor-icons/react";

// Anti-abuse check of /api/contact (src/lib/form-guard.ts). Empty in local development: no widget.
const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();
const TURNSTILE_WAIT_MS = 15_000;

// We keep the types and defaults outside the component
type FormValues = z.infer<ReturnType<typeof createFormSchema>>;

const defaultValues = {
  firstName: "",
  email: "",
  message: "",
  consent: false,
  companyName: "",
  phone: "",
  subject: "",
  foundVia: "",
  foundViaDetail: "",
};

// Build the schema from provided error messages (server-supplied)
const createFormSchema = (errors: {
  required: string;
  invalidEmail: string;
  maxLength: string;
  consent: string;
}) =>
  z.object({
    firstName: z.string().min(1, { message: errors.required }),
    email: z
      .string()
      .email({ message: errors.invalidEmail })
      // Reserved domains (example.com, .test, .invalid…): the server refuses them too.
      .refine((value) => !isImpossibleEmailDomain(value), {
        message: errors.invalidEmail,
      }),
    companyName: z.string().optional(),
    phone: z.string().optional(),
    subject: z.string().optional(),
    // Optional, never validated: it must not block a submission.
    foundVia: z.string().optional(),
    foundViaDetail: z.string().optional(),
    message: z
      .string()
      .min(1, { message: errors.required })
      .max(500, { message: errors.maxLength }),
    consent: z.boolean().refine((val) => val === true, {
      message: errors.consent,
    }),
  });

interface ContactFormProps {
  showTitle?: boolean;
  showSubtitle?: boolean;
  strings: {
    title: string;
    subtitle: string;
    labels: {
      name: string;
      companyName: string;
      phone: string;
      subject?: string;
      email: string;
      message: string;
      consent: string;
      submit: string;
      sending: string;
      /** One-line notice about the attribution sent with the message. */
      attributionNotice?: string;
    };
    placeholders: {
      name: string;
      companyName: string;
      phone: string;
      subject?: string;
      email: string;
      message: string;
    };
    errors: {
      required: string;
      invalidEmail: string;
      maxLength: string;
      consent: string;
    };
    toasts: {
      success: string;
      error: string;
      /** The anti-robot check could not be completed. */
      verification: string;
      /** Too many submissions from this address. */
      rateLimited: string;
    };
    subjects?: Array<{ label: string; value: string }>;
    /** Optional « Comment nous avez-vous trouvés ? » select (src/lib/found-via.ts). */
    foundVia?: {
      label: string;
      placeholder: string;
      options: Array<{ label: string; value: string }>;
      detailLabel: string;
      detailPlaceholderAi: string;
      detailPlaceholderOther: string;
    };
  };
  /** Additional classes merged into the inner Card element */
  cardClassName?: string;
}

const ContactForm: FC<ContactFormProps> = ({
  showTitle = true,
  showSubtitle = true,
  strings,
  cardClassName,
}) => {
  const [sending, setSending] = React.useState(false);
  // Confirmation that stays on the page after a successful send (no automatic return to home).
  const [sent, setSent] = React.useState(false);
  const sentRef = React.useRef<HTMLParagraphElement>(null);
  // Blocks a second submission while one is in flight (double click, Enter pressed twice).
  const submittingRef = React.useRef(false);
  // Same id for every retry of one submission (the server then never creates a second lead);
  // a new one after a success or as soon as the visitor changes what they send.
  const submissionRef = React.useRef({ id: "", content: "" });
  const [subjectOpen, setSubjectOpen] = React.useState(false);

  // Memoize schema based on provided error strings
  const formSchema = useMemo(
    () => createFormSchema(strings.errors),
    [strings.errors]
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues,
    mode: "onTouched",
  });

  const foundViaValue = form.watch("foundVia");

  // Turnstile loads on the first interaction with the form (not with the page), and its token is
  // single-use: the widget is rendered again after every request that carried one.
  const [checkStarted, setCheckStarted] = React.useState(false);
  const [checkKey, setCheckKey] = React.useState(0);
  const tokenRef = React.useRef("");
  const honeypotRef = React.useRef<HTMLInputElement>(null);
  const handleToken = React.useCallback((token: string) => {
    tokenRef.current = token;
  }, []);
  const waitForToken = async () => {
    const deadline = Date.now() + TURNSTILE_WAIT_MS;
    while (!tokenRef.current && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return tokenRef.current;
  };

  React.useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  const formStartTracked = React.useRef(false);
  const handleFormFocus = () => {
    if (formStartTracked.current) return;
    formStartTracked.current = true;
    setCheckStarted(true);
    trackEvent("contact_form_start", { form_id: "contact" });
  };

  const onSubmit: SubmitHandler<FormValues> = async (data) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSending(true);
    setSent(false);
    let errorType = "network";
    let failure: "error" | "verification" | "rateLimited" = "error";
    let tokenSent = false;
    try {
      const attribution = getAttributionPayload();
      const { foundVia: rawFoundVia, foundViaDetail: rawDetail, ...fields } = data;
      const found = normalizeFoundVia(rawFoundVia, rawDetail);
      const content = JSON.stringify({ ...fields, ...found });
      if (!submissionRef.current.id || submissionRef.current.content !== content) {
        submissionRef.current = { id: newSubmissionId(), content };
      }
      let turnstileToken = "";
      if (TURNSTILE_SITE_KEY) {
        setCheckStarted(true);
        turnstileToken = await waitForToken();
        if (!turnstileToken) {
          errorType = "turnstile";
          failure = "verification";
          // Render the widget again, so a retry does not wait on one that never loaded.
          setCheckKey((current) => current + 1);
          throw new Error("Turnstile token missing");
        }
        tokenSent = true;
      }
      const res = await fetch("/api/contact/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          ...fields,
          ...found,
          pageUrl: currentPageUrl(),
          referrer: attribution.referrer,
          gaClientId: getGaClientId() || "",
          attribution,
          turnstileToken,
          contactRef: honeypotRef.current?.value || "",
          submissionId: submissionRef.current.id,
        }),
      });
      if (!res.ok) {
        errorType = res.status >= 500 ? "http_5xx" : "http_4xx";
        const code = await res
          .json()
          .then((body: { error?: string }) => body?.error || "")
          .catch(() => "");
        if (code === "turnstile_required" || code === "turnstile_failed") {
          errorType = "turnstile";
          failure = "verification";
        } else if (res.status === 429) {
          errorType = "rate_limited";
          failure = "rateLimited";
        }
        throw new Error("Network response was not ok");
      }
      const body = await res.json().catch(() => null);
      if (!body || (body as { ok?: unknown }).ok !== true) {
        errorType = "invalid_response";
        throw new Error("Unexpected response");
      }
      submissionRef.current = { id: "", content: "" };
      // A conversion only when Odoo created the lead: never for an internal address or a
      // submission the anti-abuse guard dropped silently (src/lib/lead-conversion.ts).
      if (isCreatedContactLead(body)) {
        // Select value only: the free-text detail never goes to analytics.
        trackEvent("generate_lead", {
          method: "contact_form",
          form_id: "contact",
          ...(found.foundVia ? { found_via: found.foundVia } : {}),
        });
      }
      form.reset(defaultValues);
      // One confirmation, on the page (announced once by role="status", focus moved to it).
      setSent(true);
    } catch (e) {
      trackEvent("form_submit_error", { form_id: "contact", error_type: errorType });
      toast.error(
        (failure === "verification"
          ? strings.toasts.verification
          : failure === "rateLimited"
            ? strings.toasts.rateLimited
            : strings.toasts.error) || "Something went wrong.",
      );
    } finally {
      if (tokenSent) {
        tokenRef.current = "";
        setCheckKey((current) => current + 1);
      }
      submittingRef.current = false;
      setSending(false);
    }
  };

  return (
    <div className="w-full max-w-[var(--breakpoint-xl)] mx-auto">
      {showTitle && (
        <h2 className="mb-6 text-left text-2xl font-semibold tracking-tight sm:text-3xl">
          {strings.title}
        </h2>
      )}
      {showSubtitle ? (
        <p className="mb-8 w-full text-left text-muted-foreground">
          {strings.subtitle}
        </p>
      ) : null}
      <div className="flex items-center justify-center">
        <Card className={cn("w-full max-w-[1200px] min-w-0 animate-in slide-in-from-bottom-7 duration-500", cardClassName)}>
          <CardContent>
            <Toaster
              position="top-center"
              toastOptions={{
                style: {
                  marginTop: '1rem',
                },
              }}
              expand={true}
              richColors
            />
            {sent ? (
              <p
                ref={sentRef}
                role="status"
                tabIndex={-1}
                className="mb-6 rounded-md border border-emerald-600/40 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 dark:bg-emerald-950/40 dark:text-emerald-100"
              >
                {strings.toasts.success}
              </p>
            ) : null}
            <Form {...form}>
              <form
                className="ph-no-capture flex flex-col gap-6"
                id="contact-form"
                onSubmit={form.handleSubmit(onSubmit)}
                onFocusCapture={handleFormFocus}
                aria-busy={sending}
              >
                {/* Honeypot: invisible to people and to screen readers; a value means a robot filled it. */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
                >
                  <input
                    ref={honeypotRef}
                    type="text"
                    name="contact_ref"
                    tabIndex={-1}
                    autoComplete="off"
                    defaultValue=""
                  />
                </div>
                <div className="flex flex-col md:flex-row justify-between gap-4">
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem className="flex-auto">
                        <FormLabel className="form-label">
                          {strings.labels.name}
                          <span className="text-green-600">*</span>
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type="text"
                            autoComplete="name"
                            placeholder={strings.placeholders.name}
                            disabled={sending}
                          />
                        </FormControl>
                        <FormMessage className="place-self-start text-primary-red m-1!" />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="companyName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="form-label">
                        {strings.labels.companyName}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="text"
                          autoComplete="organization"
                          placeholder={strings.placeholders.companyName}
                          disabled={sending}
                        />
                      </FormControl>
                      <FormMessage className="place-self-start text-primary-red m-1!" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="form-label">
                        {strings.labels.phone}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="tel"
                          autoComplete="tel"
                          placeholder={strings.placeholders.phone}
                          disabled={sending}
                        />
                      </FormControl>
                      <FormMessage className="place-self-start text-primary-red m-1!" />
                    </FormItem>
                  )}
                />
                {strings.subjects?.length ? (
                  <FormField
                    control={form.control}
                    name="subject"
                    render={({ field }) => {
                      const subjects = strings.subjects || [];
                      const selected = subjects.find(
                        (subject) => subject.value === field.value
                      );
                      return (
                        <FormItem>
                          <FormLabel className="form-label">
                            {strings.labels.subject || "Sujet"}
                          </FormLabel>
                          <FormControl>
                            <div className="relative">
                              <button
                                type="button"
                                disabled={sending}
                                aria-haspopup="listbox"
                                aria-expanded={subjectOpen}
                                className="flex h-10 w-full items-center justify-between rounded-md bg-surface-warm px-3 py-2 text-left text-sm text-foreground shadow-[inset_0_0_0_1px_rgba(20,16,14,0.06),0_1px_2px_rgba(20,16,14,0.04)] transition-[background-color,box-shadow] hover:bg-surface-warm/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 dark:bg-card dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.22)]"
                                onClick={() =>
                                  setSubjectOpen((current) => !current)
                                }
                              >
                                <span
                                  className={cn(
                                    "truncate",
                                    !selected && "text-muted-foreground"
                                  )}
                                >
                                  {selected?.label ||
                                    strings.placeholders.subject ||
                                    "Choisir un sujet"}
                                </span>
                                <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
                              </button>
                              {subjectOpen ? (
                                <div
                                  role="listbox"
                                  className="absolute z-30 mt-2 max-h-72 w-full overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-lg"
                                >
                                  {subjects.map((subject) => (
                                    <button
                                      key={subject.value}
                                      type="button"
                                      role="option"
                                      aria-selected={field.value === subject.value}
                                      className={cn(
                                        "flex w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                                        field.value === subject.value &&
                                          "bg-brand-soft text-brand-hover dark:bg-brand/15 dark:text-brand"
                                      )}
                                      onClick={() => {
                                        field.onChange(subject.value);
                                        setSubjectOpen(false);
                                      }}
                                    >
                                      {subject.label}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </FormControl>
                          <FormMessage className="place-self-start text-primary-red m-1!" />
                        </FormItem>
                      );
                    }}
                  />
                ) : null}
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="form-label">
                        {strings.labels.email}
                        <span className="text-green-600">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="email"
                          autoComplete="email"
                          placeholder={strings.placeholders.email}
                          disabled={sending}
                        />
                      </FormControl>
                      <FormMessage className="place-self-start text-primary-red m-1!" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="message"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="form-label">
                        {strings.labels.message}
                        <span className="text-green-600">*</span>
                      </FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          rows={8}
                          placeholder={strings.placeholders.message}
                          disabled={sending}
                        />
                      </FormControl>
                      <FormMessage className="place-self-start text-primary-red m-1!" />
                    </FormItem>
                  )}
                />
                {strings.foundVia ? (
                  <div className="flex flex-col gap-3">
                    <FormField
                      control={form.control}
                      name="foundVia"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="form-label">
                            {strings.foundVia!.label}
                          </FormLabel>
                          <div className="relative">
                            <FormControl>
                              <select
                                {...field}
                                disabled={sending}
                                className={cn(
                                  "flex h-10 w-full appearance-none rounded-md bg-surface-warm px-3 py-2 pr-9 text-base shadow-[inset_0_0_0_1px_rgba(20,16,14,0.06),0_1px_2px_rgba(20,16,14,0.04)] outline-none transition-[background-color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-card dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.22)]",
                                  !field.value && "text-muted-foreground"
                                )}
                              >
                                <option value="">{strings.foundVia!.placeholder}</option>
                                {strings.foundVia!.options.map((option) => (
                                  <option
                                    key={option.value}
                                    value={option.value}
                                    className="text-foreground"
                                  >
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </FormControl>
                            <ChevronDownIcon
                              aria-hidden
                              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                          </div>
                        </FormItem>
                      )}
                    />
                    {foundViaValue && FOUND_VIA_WITH_DETAIL.has(foundViaValue) ? (
                      <FormField
                        control={form.control}
                        name="foundViaDetail"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="form-label">
                              {strings.foundVia!.detailLabel}
                            </FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                type="text"
                                autoComplete="off"
                                maxLength={FOUND_VIA_DETAIL_MAX}
                                placeholder={
                                  foundViaValue === "ai_assistant"
                                    ? strings.foundVia!.detailPlaceholderAi
                                    : strings.foundVia!.detailPlaceholderOther
                                }
                                disabled={sending}
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                    ) : null}
                  </div>
                ) : null}
                <FormField
                  control={form.control}
                  name="consent"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <div className="flex flex-row content-center justify-items-start items-center gap-3">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            disabled={sending}
                            className="h-4 w-4 rounded-sm bg-background text-brand-hover focus-visible:ring-2 focus-visible:ring-brand dark:bg-muted"
                          />
                        </FormControl>
                        <FormLabel className="mt-0! hover:cursor-pointer">
                          {strings.labels.consent}
                          <span className="text-green-600">*</span>
                        </FormLabel>
                      </div>
                      <FormMessage className="text-primary-red m-1! place-self-start" />
                    </FormItem>
                  )}
                />
                {strings.labels.attributionNotice ? (
                  <p className="text-xs text-muted-foreground">
                    {strings.labels.attributionNotice}
                  </p>
                ) : null}
                {TURNSTILE_SITE_KEY && checkStarted ? (
                  <Turnstile
                    key={checkKey}
                    siteKey={TURNSTILE_SITE_KEY}
                    onToken={handleToken}
                  />
                ) : null}
                <Button
                  type="submit"
                  name="submit"
                  disabled={sending}
                  style={{ cursor: "pointer" }}
                >
                  {sending ? (
                    <span className="inline-flex items-center gap-2">
                      <CircleNotch className="size-4 animate-spin" aria-hidden />
                      {strings.labels.sending || "Sending..."}
                    </span>
                  ) : (
                    <>{strings.labels.submit}</>
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ContactForm;
