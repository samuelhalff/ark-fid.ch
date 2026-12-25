import { headers } from "next/headers";
import { Metadata } from "next";
import StructuredData from "@/src/components/seo/StructuredData";
import { buildBreadcrumbList, buildSoftwareApplication, buildServiceSchema } from "@/src/lib/structuredData";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { generateMetadataForPage } from "@/src/lib/metadata";
import AgentChat from "@/src/components/agent/AgentChat";
import PageHero from "@/src/components/site/page-hero";
import DirectAnswer from "@/src/components/site/direct-answer";
import services from "@/app/[locale]/home/components/services-items";

export const revalidate = false;

export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;

  const {
    locale
  } = params;

  return await generateMetadataForPage(locale as Locale, "/agent");
}

export default async function AgentPage(
  props: {
    params: Promise<{ locale: string }>;
  }
) {
  const params = await props.params;
  const nonce = (await headers()).get("x-nonce") || undefined;
  const locale = params.locale as Locale;
  const localePrefix = locale ? `/${locale}` : "/fr";
  const t = await getTranslations(locale, "agent");
  const tNav = await getTranslations(locale, "navbar");
  // Existing wording reused: the contact form's field errors and its confirmation,
  // the service names of the contact form's subject list.
  const tContact = await getTranslations(locale, "contact");
  const tServices = await getTranslations(locale, "servicesItems");

  const text = (key: string, fallback: string) => {
    const value = t(key);
    return typeof value === "string" && value !== key ? value : fallback;
  };

  const defaultSuggestions = [
    "Estimate the cost for domiciliation in Geneva",
    "What documents are needed to incorporate a company in Switzerland?",
    "We need payroll for 12 employees—what's the next step?",
  ];
  const suggestionsRaw = t("Suggestions.Items");
  const suggestions = Array.isArray(suggestionsRaw)
    ? suggestionsRaw.filter((item) => typeof item === "string")
    : defaultSuggestions;

  const serviceSuggestionsRaw = t("Suggestions.ServiceItems");
  const serviceSuggestions = Array.isArray(serviceSuggestionsRaw)
    ? serviceSuggestionsRaw.filter((item) => typeof item === "string")
    : [];
  // Service ids of ?service=<id> (allowlisted in AgentChat with src/lib/contact-service.ts) → names.
  const serviceNames = Object.fromEntries(
    services.map((service) => [
      service.href.replace("/services/", ""),
      tServices(service.titleKey) as string,
    ]),
  );
  const contactText = (key: string, fallback: string) => {
    const value = tContact(key);
    return typeof value === "string" && value !== key ? value : fallback;
  };

  const breadcrumbJsonLd = buildBreadcrumbList([
    {
      name: (tNav("Home") as string) || "Home",
      item: `https://ark-fid.ch${localePrefix}/`,
    },
    {
      name: text("Title", "Instant quote"),
      item: `https://ark-fid.ch${localePrefix}/agent/`,
    },
  ]);

  const softwareAppJsonLd = buildSoftwareApplication({
    name: text("Title", "Instant Quote Assistant"),
    description: text(
      "Subtitle",
      "AI-powered quote assistant for fiduciary services in Geneva and French-speaking Switzerland"
    ),
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web Browser",
    offers: {
      price: "0",
      priceCurrency: "CHF",
    },
    author: {
      name: "Ark Fiduciaire",
      url: "https://ark-fid.ch",
    },
  });

  const serviceJsonLd = buildServiceSchema({
    name: text("Title", "Instant Quote Service"),
    description: text(
      "Intro",
      "Get instant estimates for accounting, tax, payroll and fiduciary services"
    ),
    serviceType: "Financial Service",
    url: `https://ark-fid.ch${localePrefix}/agent/`,
    areaServed: ["Geneva", "Romandy", "Switzerland"],
    provider: {
      name: "Ark Fiduciaire",
      url: "https://ark-fid.ch",
      logo: "https://ark-fid.ch/assets/arkfid--color.svg",
    },
  });

  const chatStrings = {
    lead: {
      title: text("Lead.Title", "Unlock chat"),
      description: text(
        "Lead.Description",
        "Add your email to access the chat.",
      ),
      helper: text(
        "Lead.Helper",
        "We use it to send your estimate and follow up if needed.",
      ),
      verificationLabel: text("Lead.VerificationLabel", "Verification"),
      verificationRequired: text(
        "Lead.VerificationRequired",
        "Please complete the verification.",
      ),
      fields: {
        name: text("Lead.Fields.Name", "Name"),
        email: text("Lead.Fields.Email", "Email"),
        phone: text("Lead.Fields.Phone", "Phone"),
      },
      placeholders: {
        name: text("Lead.Placeholders.Name", "Your name"),
        email: text("Lead.Placeholders.Email", "email@example.com"),
        phone: text("Lead.Placeholders.Phone", "+41..."),
      },
      button: text("Lead.Button", "Send my request"),
      offerButton: text("Lead.OfferButton", "Get a written offer"),
      callbackButton: text("Lead.CallbackButton", "Request a callback"),
      actionsLabel: text("Lead.ActionsLabel", "Follow up on this conversation"),
      offerTitle: text("Lead.OfferTitle", "Get a written offer"),
      offerDescription: text(
        "Lead.OfferDescription",
        "Enter your name and e-mail. We will send you a written offer based on this conversation, which is attached to your request.",
      ),
      callbackTitle: text("Lead.CallbackTitle", "Request a callback"),
      callbackDescription: text(
        "Lead.CallbackDescription",
        "Enter your name, e-mail and phone number. We will call you back about this conversation, which is attached to your request.",
      ),
      cancel: text("Lead.Cancel", "Cancel"),
      notice: text(
        "Lead.Notice",
        "Ask your question without identifying yourself. We only ask for your details if you want a written offer or a callback.",
      ),
      confirmed: text(
        "Lead.Confirmed",
        "Thank you, Ark Fiduciaire has received your request. We usually reply within 24 hours. You can continue the conversation here.",
      ),
      errors: {
        required: contactText("Errors.Required", "This field is required"),
        invalidEmail: contactText("Errors.InvalidEmail", "Please enter a valid email address"),
      },
      received: contactText(
        "Form.Success",
        "Thank you, Ark Fiduciaire has received your message. We usually reply within 24 hours.",
      ),
    },
    chat: {
      placeholder: text("Chat.Placeholder", "Describe your request..."),
      inputLabel: text("Chat.InputLabel", "Your message to the assistant"),
      send: text("Chat.Send", "Send"),
      thinking: text("Chat.Thinking", "Thinking..."),
      error: text(
        "Chat.Error",
        "We couldn't reach the assistant. Please try again.",
      ),
      rateLimit: text(
        "Chat.RateLimit",
        "Too many requests. Please wait a moment.",
      ),
      startHint: text("Chat.StartHint", "Enter your email to start."),
      invalidEmailDomain: text(
        "Chat.InvalidEmailDomain",
        "Please use a valid business email domain.",
      ),
      payloadTooLarge: text(
        "Chat.PayloadTooLarge",
        "Please shorten your message before sending.",
      ),
      readyHint: text(
        "Chat.ReadyHint",
        "Chat ready. You can start typing below.",
      ),
      reconnect: text("Chat.Reconnect", "Reconnect"),
      newConversation: text("Chat.NewConversation", "New conversation"),
      newConversationConfirm: text(
        "Chat.NewConversationConfirm",
        "Clear this conversation and your details on this device to start a new request?",
      ),
      newConversationConfirmButton: text("Chat.NewConversationConfirmButton", "Clear and start again"),
      newConversationCancel: text("Chat.NewConversationCancel", "Keep the conversation"),
      clearHistory: text(
        "Chat.ClearHistory",
        "An error occurred. Clear history.",
      ),
    },
    suggestions: {
      title: text("Suggestions.Title", "Examples to adapt before sending"),
      serviceContext: text("Suggestions.ServiceContext", "Your request concerns: {service}"),
    },
    disclaimer: text(
      "Disclaimer",
      "Responses are indicative and will be confirmed by a specialist.",
    ),
    attributionNotice: text(
      "AttributionNotice",
      "With your request we also send how you found our site (arrival channel, referring site, campaign, first page visited), unless you have refused cookies: never the list of pages viewed. Details in our privacy policy.",
    ),
  } as const;

  return (
    <div className="agent-page">
      <div className="agent-page-dim" aria-hidden="true" />
      <div className="agent-page-content">
        <StructuredData nonce={nonce} data={[breadcrumbJsonLd, softwareAppJsonLd, serviceJsonLd]} />
        <div className="mx-auto w-full max-w-4xl px-5 sm:px-8">
          <div className="pb-6 pt-8 sm:pt-10">
            <PageHero
              eyebrow={text("Lead.Title", "Parler à notre agent")}
              title={text("Title", "Instant quote")}
              description={text("Subtitle", "Get a quick estimate for your request.")}
              eyebrowClassName="text-brand-hover dark:text-brand"
              titleClassName="text-foreground"
              descriptionClassName="text-muted-foreground"
            >
              <DirectAnswer locale={locale} className="mb-4 max-w-2xl text-sm" />
              <p className="max-w-2xl text-sm leading-7 text-muted-foreground">
                {text(
                  "Intro",
                  "Describe what you need and receive the next steps.",
                )}
              </p>
              <p
                data-agent-estimate-tips
                className="max-w-2xl text-sm leading-7 text-muted-foreground"
              >
                {text(
                  "EstimateTips",
                  "For a useful estimate, mention the service, your legal form and the size of your business (transactions or invoices per month, number of employees). The answer stays indicative.",
                )}
              </p>
            </PageHero>
          </div>
        </div>
        <AgentChat
          strings={chatStrings}
          suggestions={suggestions}
          serviceSuggestions={serviceSuggestions}
          serviceNames={serviceNames}
        />
      </div>
    </div>
  );
}
