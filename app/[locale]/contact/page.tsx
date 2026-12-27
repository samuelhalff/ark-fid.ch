import PageFaq from "@/src/components/site/page-faq";
import { buildContactFormStrings } from "@/src/lib/contact-form-strings";
import { Metadata } from "next";
import ContactChannels from "@/src/components/ui/contact-channels";
import ContactForm from "@/src/components/ui/contact-form";
import { generateMetadataForPage } from "@/src/lib/metadata";
import GoogleMap from "@/src/components/ui/GoogleMap";
import { CalendarIcon } from "@/src/components/icons/CalendarIcon";
import { PhoneIcon } from "@/src/components/icons/PhoneIcon";
import { WhatsAppIcon } from "@/src/components/icons/WhatsAppIcon";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import {
  WHATSAPP_BADGE_FALLBACK,
  WHATSAPP_NUMBER,
  WHATSAPP_URL,
} from "@/src/lib/whatsapp";
import { headers } from "next/headers";
import PageHero from "@/src/components/site/page-hero";
import { arkOrganization } from "@/src/lib/structuredData";

import DirectAnswer from "@/src/components/site/direct-answer";
import { toContactIntent, toContactServiceId } from "@/src/lib/contact-service";
import services from "@/app/[locale]/home/components/services-items";
import { ActionCard } from "@/src/components/ui/surface";
const BOOKING_URL =
  "https://outlook.office.com/bookwithme/user/a21b46e2d9a540cca4c290a48c40119e@ark-fid.ch/meetingtype/GHNs6ESvEUWN2gUat7rePg2?anonymous&ismsaljsauthenabled&ep=mlink";

export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;

  const {
    locale
  } = params;

  return await generateMetadataForPage(locale as Locale, "/contact");
}

export default async function ContactPage(
  props: {
    searchParams?: Promise<{ service?: string | string[]; intent?: string | string[] }>;
    params: Promise<{ locale: string }>;
  }
) {
  const params = await props.params;
  const locale = (params?.locale as Locale) || ("fr" as Locale);
  const t = await getTranslations(locale, "contact");
  // Same constant as the JSON-LD openingHoursSpecification.
  const { opens, closes, dayOfWeek } = arkOrganization.openingHours;
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const dayName = (day: string) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(2024, 0, 1 + DAYS.indexOf(day))));
  const hoursLabel = { fr: "Horaires", en: "Opening hours", de: "Öffnungszeiten", es: "Horario", pt: "Horário" }[locale] ?? "Horaires";
  const hours = `${dayName(dayOfWeek[0])} – ${dayName(dayOfWeek[dayOfWeek.length - 1])}, ${opens}–${closes}`;
  const tFooter = await getTranslations(locale, "footer");
  const agent = await getTranslations(locale, "agent");
  const tNav = await getTranslations(locale, "navbar");
  const tServices = await getTranslations(locale, "servicesItems");
  const nonce = (await headers()).get("x-nonce") || undefined;
  const baseUrl = "https://ark-fid.ch";
  const localePrefix = params?.locale ? `/${params.locale}` : "/fr";
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: (tNav("Home") as string) || "Home",
        item: `${baseUrl}${localePrefix}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: t("Title"),
        item: `${baseUrl}${localePrefix}/contact/`,
      },
    ],
  } as const;

  const query = await props.searchParams;
  const service = toContactServiceId(query?.service) ?? undefined;
  const intent = toContactIntent(query?.intent);
  const formStrings = buildContactFormStrings(locale, t, tFooter);
  const strings = {
    title: formStrings.title,
    subtitle: formStrings.subtitle,
    bookingDescription:
      (t("BookingDescription") as string) ||
      "Best for a planned discussion with our team.",
    bookingButton: (t("BookingButton") as string) || "Book a call",
    callLabel: (t("CallLabel") as string) || "Call us",
    whatsappBadge: (t("WhatsApp.Badge") as string) || WHATSAPP_BADGE_FALLBACK,
  } as const;
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8 sm:py-10">
      {/* Business entity (map, WhatsApp): the site-wide graph of app/layout.tsx. */}
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <nav aria-label={tNav("Breadcrumb") as string} className="mb-3 px-0">
        <ol className="flex items-center gap-1 text-sm text-muted-foreground">
          <li>
            <a href={`${localePrefix}/`} className="hover:underline">
              {(tNav("Home") as string) || "Home"}
            </a>
          </li>
          <li className="flex items-center gap-1">
            <span className="text-muted-foreground">/</span>
            <span aria-current="page" className="font-medium text-foreground">
              {strings.title}
            </span>
          </li>
        </ol>
      </nav>
      <header className="mb-6">
        <PageHero title={strings.title} className="py-2 sm:py-2 lg:py-3" />
        <p data-contact-response-note className="mt-2 text-base text-muted-foreground">{strings.subtitle}</p>
        <p data-contact-hours className="mt-1 text-sm text-muted-foreground">{hoursLabel}{locale === "fr" ? " : " : ": "}{hours}</p>
      </header>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 lg:hidden">
        <ContactChannels email={formStrings.fallback.email} whatsapp={strings.whatsappBadge} />
      </div>
      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-start">
        <div className="min-w-0">
          <ContactForm
            key={`${service}-${intent}`}
            sourceService={service}
            initialIntent={intent}
            showTitle={true}
            showSubtitle={false}
            strings={{
              ...formStrings,
              subjects: services.flatMap((service) => {
                const value = toContactServiceId(service.href.replace("/services/", ""));
                return value ? [{ label: tServices(service.titleKey) as string, value }] : [];
              }),
              title: t("Form.Title"),
            }}
            cardClassName="rounded-[24px] bg-card shadow-sm"
          />
        </div>

        <aside className="space-y-4">
          <div className="grid gap-3" data-contact-quick-actions>
            <ActionCard
              href={BOOKING_URL}
              external
              variant="plain"
              icon={<CalendarIcon className="size-5" />}
              title={strings.bookingButton}
              description={strings.bookingDescription}
            />
            {/* Below lg, the channel row above the form already gives both. */}
            <div className="contents max-lg:hidden">
              <ActionCard
                href={WHATSAPP_URL}
                external
                variant="plain"
                icon={<WhatsAppIcon className="size-5" />}
                title={strings.whatsappBadge}
                description={WHATSAPP_NUMBER}
              />
              <ActionCard
                variant="plain"
                icon={<PhoneIcon className="size-5" />}
                title={strings.callLabel}
                description={
                  <a
                    href="tel:+41225125050"
                    className="transition-colors hover:text-foreground"
                  >
                    +41 22 512 50 50
                  </a>
                }
              />
            </div>
          </div>
          <p className="px-2 text-sm leading-6 text-muted-foreground">
            <a href={`${localePrefix}/agent/`} className="font-medium text-foreground underline underline-offset-4">{agent("Action")}</a>
            {" "}{agent("Scope")}
          </p>
          <GoogleMap
            className="w-full rounded-[22px]"
            privacyMode={false}
            labels={{
              loadMap: t("MapLoadButton") as string,
              openInGoogle: t("MapOpenExternal") as string,
              placeholderNotice: t("MapPrivacyPlaceholder") as string,
            }}
          />
        </aside>
      </section>
      <DirectAnswer locale={locale} className="mx-auto mt-10 text-center" />
      <PageFaq locale={params.locale as Locale} ns="contact" />
    </div>
  );
}
