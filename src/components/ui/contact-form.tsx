"use client";

import { FC, useMemo } from "react";
import { cn } from "@/src/lib/utils";
import { trackEvent } from "@/src/lib/analytics";
import { getAttributionPayload } from "@/src/lib/attribution";
import { hasEffectiveConsent } from "@/src/lib/consent-mode";
import {
  type LeadIntent,
  clearSubmissionId,
  contactFields,
  getSubmissionId,
  leadFingerprint,
  fetchLead,
  projectLead,
  readLeadOutcome,
} from "@/src/lib/lead-contract";
import {
  FOUND_VIA_DETAIL_MAX,
  FOUND_VIA_WITH_DETAIL,
  normalizeFoundVia,
} from "@/src/lib/found-via";
import { Card, CardContent } from "@/src/components/ui/card";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/src/components/ui/form";
import {
  SubmitHandler,
  useForm,
  type FieldError,
  type FieldErrors,
  type Resolver,
} from "react-hook-form";
import type { z } from "zod";
import type { ContactServiceId } from "@/src/lib/contact-service";
import { ContactNoScript, ContactRequest, ContactSubmit } from "./contact-request";
import { Input } from "@/src/components/ui/input";
import { Textarea } from "@/src/components/ui/textarea";
import { Turnstile } from "@/src/components/tax-questionnaire/Turnstile";
import { useHydrated } from "@/src/lib/use-hydrated";
import type { createContactFormSchema } from "@/src/lib/contact-form-schema";
import { useLazyToaster } from "@/src/components/ui/lazy-toaster";
import React from "react";
import { CaretDown as ChevronDownIcon, CircleNotch } from "@/src/components/icons/lite-icons";

// Anti-abuse check of /api/contact (src/lib/form-guard.ts). Empty in local development: no widget.
const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();
const TURNSTILE_WAIT_MS = 15_000;

// We keep the types and defaults outside the component
type FormValues = z.input<ReturnType<typeof createContactFormSchema>>;

const defaultValues = {
  firstName: "",
  lastName: "",
  email: "",
  message: "",
  consent: false,
  companyName: "",
  phone: "",
  subject: "",
  foundVia: "",
  foundViaDetail: "",
};

// Same trimming and limits as the server (src/lib/contact-form-schema.ts).
// zod and the resolver (about 13 KB) are fetched when the visitor first
// focuses the form, or at the latest on the first validation: react-hook-form
// awaits an async resolver, so the checks and messages are unchanged.
const VALIDATION_UNAVAILABLE = "validationUnavailable";
let validationPromise: Promise<{
  zodResolver: typeof import("@hookform/resolvers/zod").zodResolver;
  createContactFormSchema: typeof createContactFormSchema;
}> | null = null;
const loadValidation = () => {
  validationPromise ??= Promise.all([
    import("@hookform/resolvers/zod"),
    import("@/src/lib/contact-form-schema"),
  ]).then(
    ([resolvers, schema]) => ({
      zodResolver: resolvers.zodResolver,
      createContactFormSchema: schema.createContactFormSchema,
    }),
    (error) => {
      validationPromise = null; // let the next validation retry
      throw error;
    },
  );
  return validationPromise;
};

export type PendingField =
  | { name: "submit" }
  | (Pick<HTMLInputElement, "value" | "selectionStart" | "selectionEnd" | "selectionDirection"> & {
      name: "firstName" | "lastName" | "email" | "message";
    });

interface ContactFormProps {
  sourceService?: ContactServiceId;
  initialIntent?: LeadIntent;
  pendingField?: React.MutableRefObject<PendingField | null>;
  showTitle?: boolean;
  showSubtitle?: boolean;
  strings: {
    title: string;
    subtitle: string;
    fallback: React.ComponentProps<typeof ContactNoScript>;
    labels: {
      name: string;
      lastName: string;
      companyName: string;
      requestType: string;
      general: string;
      offer: string;
      callback: string;
      callbackPhone: string;
      phone: string;
      subject?: string;
      email: string;
      message: string;
      consent: string;
      submit: string;
      sending: string;
      /** One-line notice about the attribution sent with the message. */
      attributionNotice?: string;
      loading: string;
      messageHelp: string;
      accountingHelp: string;
      payrollHelp: string;
      outsourcingHelp: string;
      callbackHelp: string;
      requiredFields: string;
      extraDetails: string;
      dataUse: string;
      privacy: string;
      privacyHref: string;
      /** Summary of the disclosure holding the optional fields; without it they show directly. */
      moreDetails?: string;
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
      /** Accessible name of the notification region (sonner). */
      notifications?: string;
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
  sourceService,
  initialIntent,
  pendingField,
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

  // Resolver built from the provided error strings once zod is loaded.
  const resolver = useMemo<Resolver<FormValues>>(() => {
    let inner: Resolver<FormValues> | null = null;
    return async (values, context, options) => {
      if (!inner) {
        try {
          const { zodResolver, createContactFormSchema } = await loadValidation();
          inner = zodResolver(createContactFormSchema(strings.errors));
        } catch {
          // The checks could not be fetched (network): refuse this attempt
          // with a visible message; the next one retries the download. Not
          // under "root": handleSubmit drops root errors and would send.
          return {
            values: {},
            errors: {
              [VALIDATION_UNAVAILABLE]: { type: "network", message: strings.toasts.error },
            } as unknown as FieldErrors<FormValues>,
          };
        }
      }
      return inner(values, context, options);
    };
  }, [strings.errors, strings.toasts.error]);
  const toaster = useLazyToaster({
    position: "top-center",
    containerAriaLabel: strings.toasts.notifications,
    toastOptions: {
      style: {
        marginTop: "1rem",
      },
    },
    expand: true,
    richColors: true,
  });

  const hydrated = useHydrated();
  const form = useForm<FormValues>({
    resolver,
    defaultValues: { ...defaultValues, subject: sourceService ?? "", leadIntent: initialIntent },
    mode: "onTouched",
  });

  const formRef = React.useRef<HTMLFormElement>(null);
  React.useLayoutEffect(() => {
    if (!pendingField?.current) return;
    const previous = pendingField.current;
    pendingField.current = null;
    if (previous.name === "submit") {
      formRef.current?.querySelector<HTMLButtonElement>('button[name="submit"]')?.focus({ preventScroll: true });
      return;
    }
    const { name, value, selectionStart, selectionEnd, selectionDirection } = previous;
    const field = formRef.current?.elements.namedItem(name);
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    // Keep a browser-prefilled value in sync with the controlled input.
    if (value) {
      form.setValue(name, value);
      field.value = value;
    }
    field.focus({ preventScroll: true });
    // Email inputs do not support the selection API.
    if (selectionStart !== null && selectionEnd !== null && field.selectionStart !== null) {
      field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? "none");
    }
  }, [form, pendingField]);

  const intent = form.watch("leadIntent");
  const callback = intent === "callback";
  const subject = form.watch("subject");
  const { labels } = strings;
  const messageHelp = callback ? labels.callbackHelp
    : subject === "accounting" ? labels.accountingHelp
    : subject === "payroll" ? labels.payrollHelp
    : subject === "outsourcing" ? labels.outsourcingHelp
    : labels.messageHelp;
  const foundViaValue = form.watch("foundVia");

  // The optional fields start folded; an error on one of them unfolds them.
  const [detailsOpen, setDetailsOpen] = React.useState(false);
  const fieldErrors = form.formState.errors;
  // Shown only when the lazily loaded checks or toasts could not be fetched.
  const formLevelError =
    fieldErrors.root?.message ||
    (fieldErrors as Record<string, FieldError | undefined>)[VALIDATION_UNAVAILABLE]?.message;
  const optionalHasError = Boolean(
    fieldErrors.companyName || (!callback && fieldErrors.phone) || fieldErrors.foundViaDetail
  );
  React.useEffect(() => {
    if (optionalHasError) setDetailsOpen(true);
  }, [optionalHasError]);
  // Also on every refused submit, in case the visitor folded them again.
  const openDetailsOnOptionalError = (errors: typeof fieldErrors) => {
    if (errors.companyName || (!callback && errors.phone) || errors.foundViaDetail) {
      setDetailsOpen(true);
    }
  };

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
    void loadValidation().catch(() => {});
    toaster.preload();
    formStartTracked.current = true;
    setCheckStarted(true);
    trackEvent("contact_form_start", { form_id: "contact" });
  };

  const onSubmit: SubmitHandler<FormValues> = async (data) => {
    setSending(true);
    setSent(false);
    let errorType = "network";
    let failure: "error" | "verification" | "rateLimited" = "error";
    let tokenSent = false;
    try {
      const { foundVia: rawFoundVia, foundViaDetail: rawDetail, ...values } = data;
      const fields = contactFields(values, sourceService);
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
      // Read consent only now: a visitor may click Refuser while Turnstile runs.
      const consented = hasEffectiveConsent();
      const found = consented ? normalizeFoundVia(rawFoundVia, rawDetail) : {};
      // Same id for every retry of this submission (src/lib/lead-contract.ts): the server
      // replays its first result instead of creating a second lead.
      const submissionId = getSubmissionId("contact", leadFingerprint({ ...fields, ...found }));
      const { crm, analytics } = projectLead({
        consented,
        // After « Refuser »: undefined, the request carries no attribution at all.
        attribution: getAttributionPayload(consented),
        form: "contact",
        foundVia: found.foundVia,
      });
      const res = await fetchLead("/api/contact/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          ...fields,
          ...found,
          ...crm,
          submissionId,
          turnstileToken,
          contactRef: honeypotRef.current?.value || "",
        }),
      });
      // Success only once Odoo confirmed the lead (src/lib/lead-contract.ts);
      // anything else is shown as an error, never as "message sent".
      const outcome = readLeadOutcome(res.status, await res.json().catch(() => null));
      if (outcome.status !== "confirmed") {
        errorType = res.ok ? "lead_not_created" : res.status >= 500 ? "http_5xx" : "http_4xx";
        if (outcome.status === "failed" && outcome.reason === "verification") {
          errorType = "turnstile";
          failure = "verification";
        } else if (outcome.status === "failed" && outcome.reason === "rateLimited") {
          errorType = "rate_limited";
          failure = "rateLimited";
        }
        throw new Error("Lead not confirmed");
      }
      clearSubmissionId("contact");
      // Select value only: the free-text detail never goes to analytics.
      if (!hasEffectiveConsent()) delete analytics.found_via;
      trackEvent("generate_lead", analytics);
      form.reset();
      // One confirmation, on the page (announced once by role="status", focus moved to it).
      setSent(true);
    } catch (e) {
      trackEvent("form_submit_error", { form_id: "contact", error_type: errorType });
      const message =
        (failure === "verification"
          ? strings.toasts.verification
          : failure === "rateLimited"
            ? strings.toasts.rateLimited
            : strings.toasts.error) || "Something went wrong.";
      toaster.ready().then(
        ({ toast }) => toast.error(message),
        () => form.setError("root", { type: "send", message }),
      );
    } finally {
      if (tokenSent) {
        tokenRef.current = "";
        setCheckKey((current) => current + 1);
      }
      setSending(false);
    }
  };

  // Lock before the lazy resolver runs, including simultaneous Enter and click.
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hydrated || submittingRef.current) return;
    submittingRef.current = true;
    try {
      await form.handleSubmit(onSubmit, openDetailsOnOptionalError)(event);
    } finally {
      submittingRef.current = false;
    }
  };

  const phoneField = (
    <FormField
      control={form.control}
      name="phone"
      render={({ field }) => (
        <FormItem>
          <FormLabel className="form-label">
            {callback ? `${strings.labels.callbackPhone} *` : strings.labels.phone}
          </FormLabel>
          <FormControl described={false}>
            <Input
              {...field}
              type="tel"
              required={callback}
              inputMode="tel"
              autoComplete="tel"
              placeholder={strings.placeholders.phone}
              disabled={sending}
              readOnly={!hydrated}
              aria-busy={!hydrated || undefined}
            />
          </FormControl>
          <FormMessage className="place-self-start text-primary-red m-1!" />
        </FormItem>
      )}
    />
  );

  const optionalFields = (
    <>
      <FormField
        control={form.control}
        name="companyName"
        render={({ field }) => (
          <FormItem>
            <FormLabel className="form-label">
              {strings.labels.companyName}
            </FormLabel>
            <FormControl described={false}>
              <Input
                {...field}
                type="text"
                inputMode="text"
                autoComplete="organization"
                placeholder={strings.placeholders.companyName}
                disabled={sending}
                readOnly={!hydrated}
                aria-busy={!hydrated || undefined}
              />
            </FormControl>
            <FormMessage className="place-self-start text-primary-red m-1!" />
          </FormItem>
        )}
      />
      {!callback && phoneField}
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
                  <FormControl described={false}>
                    <select
                      {...field}
                      autoComplete="off"
                      disabled={sending || !hydrated}
                      aria-busy={!hydrated || undefined}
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
                  <FormControl described={false}>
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
                      readOnly={!hydrated}
                      aria-busy={!hydrated || undefined}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );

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
        <Card className={cn("w-full max-w-[1200px] min-w-0", cardClassName)}>
          <CardContent>
            {toaster.element}
            {sent ? (
              <p
                ref={sentRef}
                role="status"
                tabIndex={-1}
                className="mb-6 rounded-md border border-brand/40 bg-brand-soft px-4 py-3 text-sm font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
              >
                {strings.toasts.success}
              </p>
            ) : null}
            {!hydrated && <ContactNoScript {...strings.fallback} />}
            <Form {...form}>
              <form
                ref={formRef}
                className="ph-no-capture flex flex-col gap-5 [&_input]:border [&_input]:border-border [&_select]:border [&_select]:border-border [&_textarea]:border [&_textarea]:border-border"
                noValidate
                id="contact-form"
                method={hydrated ? "post" : "dialog"}
                onSubmit={submit}
                onFocusCapture={handleFormFocus}
                aria-busy={sending || !hydrated || undefined}
              >
                <p className="text-sm text-muted-foreground">{strings.labels.requiredFields}</p>
                {sourceService && <input type="hidden" name="sourceService" value={sourceService} />}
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
                <ContactRequest
                  labels={strings.labels}
                  value={intent}
                  disabled={sending || !hydrated}
                  error={fieldErrors.leadIntent?.message}
                  onChange={(value) => {
                    form.setValue("leadIntent", value, { shouldDirty: true, shouldValidate: Boolean(fieldErrors.leadIntent) });
                    if (fieldErrors.phone) void form.trigger("phone");
                  }}
                />
                {callback && phoneField}
                <div className="grid gap-4 sm:grid-cols-2">
                  {(["firstName", "lastName"] as const).map((name) => (
                    <FormField
                      key={name}
                      control={form.control}
                      name={name}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="form-label">
                            {name === "firstName" ? <>{labels.name} <span className="text-brand-hover dark:text-brand">*</span></> : labels.lastName}
                          </FormLabel>
                          <FormControl described={false}>
                            <Input
                              {...field}
                              type="text"
                              inputMode="text"
                              required={name === "firstName"}
                              autoComplete={name === "firstName" ? "given-name" : "family-name"}
                              placeholder={name === "firstName" ? strings.placeholders.name : undefined}
                              disabled={sending}
                              readOnly={!hydrated}
                              aria-busy={!hydrated || undefined}
                            />
                          </FormControl>
                          <FormMessage className="place-self-start text-primary-red m-1!" />
                        </FormItem>
                      )}
                    />
                  ))}
                </div>
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="form-label">
                        {strings.labels.email}
                        <span className="text-brand-hover dark:text-brand">*</span>
                      </FormLabel>
                      <FormControl described={false}>
                        <Input
                          {...field}
                          type="email"
                          required
                          inputMode="email"
                          autoComplete="email"
                          placeholder={strings.placeholders.email}
                          disabled={sending}
                          readOnly={!hydrated}
                          aria-busy={!hydrated || undefined}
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
                      return (
                        <FormItem>
                          <FormLabel className="form-label">
                            {strings.labels.subject || "Sujet"}
                          </FormLabel>
                          <div className="relative">
                            <FormControl described={false}>
                              <select
                                {...field}
                                autoComplete="off"
                                disabled={sending || !hydrated}
                                aria-busy={!hydrated || undefined}
                                className={cn(
                                  "flex h-10 w-full appearance-none rounded-md bg-surface-warm px-3 py-2 pr-9 text-base shadow-[inset_0_0_0_1px_rgba(20,16,14,0.06),0_1px_2px_rgba(20,16,14,0.04)] outline-none transition-[background-color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-card dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.22)]",
                                  !field.value && "text-muted-foreground"
                                )}
                              >
                                <option value="">
                                  {strings.placeholders.subject || "Choisir un sujet"}
                                </option>
                                {subjects.map((subject) => (
                                  <option
                                    key={subject.value}
                                    value={subject.value}
                                    className="text-foreground"
                                  >
                                    {subject.label}
                                  </option>
                                ))}
                              </select>
                            </FormControl>
                            <ChevronDownIcon
                              aria-hidden
                              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                          </div>
                          <FormMessage className="place-self-start text-primary-red m-1!" />
                        </FormItem>
                      );
                    }}
                  />
                ) : null}
                <FormField
                  control={form.control}
                  name="message"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="form-label">
                        {strings.labels.message}
                        <span className="text-brand-hover dark:text-brand">*</span>
                      </FormLabel>
                      <FormDescription className="leading-5 text-muted-foreground">{messageHelp}</FormDescription>
                      <FormControl>
                        <Textarea
                          {...field}
                          required
                          autoComplete="off"
                          rows={5}
                          placeholder={strings.placeholders.message}
                          disabled={sending}
                          readOnly={!hydrated}
                          aria-busy={!hydrated || undefined}
                        />
                      </FormControl>
                      <FormMessage className="place-self-start text-primary-red m-1!" />
                    </FormItem>
                  )}
                />
                {/* Optional fields behind a native disclosure: same fields, same
                    values submitted and same validation; it opens by itself when
                    one of them has an error. */}
                {strings.labels.moreDetails ? (
                  <details
                    data-contact-more-details
                    open={detailsOpen}
                    onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
                    className="group"
                  >
                    <summary className="flex w-fit list-none cursor-pointer select-none items-center gap-2 rounded-sm text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
                      <ChevronDownIcon
                        aria-hidden
                        className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                      />
                      {strings.labels.moreDetails}
                    </summary>
                    <fieldset className="mt-4 flex min-w-0 flex-col gap-6">
                      <legend className="sr-only">{strings.labels.extraDetails}</legend>
                      {optionalFields}
                    </fieldset>
                  </details>
                ) : (
                  optionalFields
                )}
                <FormField
                  control={form.control}
                  name="consent"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <div className="flex items-start gap-3">
                        <FormControl described={false}>
                          <input
                            type="checkbox"
                            name={field.name}
                            ref={field.ref}
                            onBlur={field.onBlur}
                            required
                            aria-required="true"
                            checked={field.value}
                            onChange={(event) => field.onChange(event.target.checked)}
                            disabled={sending || !hydrated}
                            aria-busy={!hydrated || undefined}
                            className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-brand"
                          />
                        </FormControl>
                        <FormLabel className="block leading-6 hover:cursor-pointer">
                          {strings.labels.consent}
                          <span className="text-brand-hover dark:text-brand">*</span>
                        </FormLabel>
                      </div>
                      <FormMessage className="text-primary-red m-1! place-self-start" />
                    </FormItem>
                  )}
                />
                {strings.labels.attributionNotice ? (
                  <details className="text-sm leading-6 text-muted-foreground">
                    <summary className="cursor-pointer font-medium text-foreground">{strings.labels.dataUse}</summary>
                    <p className="mt-2">{strings.labels.attributionNotice}</p>
                    <a className="underline underline-offset-4" href={strings.labels.privacyHref}>{strings.labels.privacy}</a>
                  </details>
                ) : null}
                {TURNSTILE_SITE_KEY && checkStarted ? (
                  <Turnstile
                    key={checkKey}
                    siteKey={TURNSTILE_SITE_KEY}
                    onToken={handleToken}
                  />
                ) : null}
                {formLevelError ? (
                  <p role="alert" className="text-sm text-destructive">
                    {formLevelError}
                  </p>
                ) : null}
                <ContactSubmit labels={labels} hydrated={hydrated} busy={sending || form.formState.isSubmitting}>
                  {sending ? (
                    <span className="inline-flex items-center gap-2">
                      <CircleNotch className="size-4 animate-spin" aria-hidden />
                      {labels.sending}
                    </span>
                  ) : null}
                </ContactSubmit>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ContactForm;
