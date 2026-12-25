import { buildFoundViaStrings } from "./found-via";
import { arkOrganization } from "./structuredData";
import type { Locale } from "./i18n-locales";

type Translate = (key: string) => unknown;

/** The contact and services pages share the same disclosures and field labels. */
export function buildContactFormStrings(locale: Locale, t: Translate, tFooter: Translate) {
  return {
    title:
      typeof t("Title") === "string" ? (t("Title") as string) : "Get in Touch",
    subtitle:
      typeof t("Subtitle") === "string" ? (t("Subtitle") as string) : "",
    fallback: {
      noScript: t("Form.NoScript") as string,
      loadError: t("Form.LoadError") as string,
      telephone: arkOrganization.telephone,
      email: arkOrganization.email,
    },
    labels: {
      name: t("Form.Name") as string,
      lastName: t("Form.LastName") as string,
      companyName:
        (t("Form.CompanyName") as string) || "Company Name (Optional)",
      phone: (t("Form.Phone") as string) || "Phone Number (Optional)",
      requestType: t("Form.RequestType") as string,
      general: t("Form.General") as string,
      offer: t("Form.WrittenOffer") as string,
      callback: t("Form.Callback") as string,
      callbackPhone: t("Form.CallbackPhone") as string,
      subject: t("Form.Subject") as string,
      loading: t("Form.Loading") as string,
      messageHelp: t("Form.MessageHelp") as string,
      accountingHelp: t("Form.AccountingHelp") as string,
      payrollHelp: t("Form.PayrollHelp") as string,
      outsourcingHelp: t("Form.OutsourcingHelp") as string,
      callbackHelp: t("Form.CallbackHelp") as string,
      requiredFields: t("Form.RequiredFields") as string,
      extraDetails: t("Form.ExtraDetails") as string,
      dataUse: t("Form.DataUse") as string,
      privacy: tFooter("Legal.Privacy") as string,
      privacyHref: `/${locale}/legal/privacy/`,
      email: (t("Form.Email") as string) || "Email",
      message: (t("Form.Message") as string) || "Message",
      consent: (t("Form.Consent") as string) || "I consent to being contacted",
      submit: (t("Form.Submit") as string) || "Submit",
      sending: (t("Form.Sending") as string) || "Sending...",
      attributionNotice: t("Form.AttributionNotice") as string,
      moreDetails: t("Form.MoreDetails") as string,
    },
    placeholders: {
      name: (t("Form.Placeholders.Name") as string) || "Your name",
      companyName:
        (t("Form.Placeholders.CompanyName") as string) || "Company name",
      phone: (t("Form.Placeholders.Phone") as string) || "Phone number",
      subject: t("Form.ChooseSubject") as string,
      email: (t("Form.Placeholders.Email") as string) || "email@example.com",
      message: (t("Form.Placeholders.Message") as string) || "How can we help?",
    },
    errors: {
      required: (t("Errors.Required") as string) || "This field is required",
      invalidEmail:
        (t("Errors.InvalidEmail") as string) || "Invalid email address",
      maxLength: (t("Errors.MaxLength") as string) || "Message is too long",
      nameTooLong: (t("Errors.NameTooLong") as string) || "Name is too long",
      requestType: (t("Errors.RequestType") as string) || "Please choose what you would like",
      consent: (t("Errors.Consent") as string) || "Please provide consent",
    },
    toasts: {
      success:
        (t("Form.Success") as string) || "Thanks! We'll get back to you soon.",
      error: (t("Form.Error") as string) || "Something went wrong.",
      verification:
        (t("Form.VerificationError") as string) ||
        "We could not verify your request. Please try again.",
      rateLimited:
        (t("Form.RateLimited") as string) ||
        "Too many messages. Please try again later.",
      notifications: (t("Form.Notifications") as string) || undefined,
    },
    foundVia: buildFoundViaStrings(t),
  };
}
