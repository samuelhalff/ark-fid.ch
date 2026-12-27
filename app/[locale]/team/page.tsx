import { contactHref } from "@/src/lib/contact-service";
import PageFaq from "@/src/components/site/page-faq";
import { Metadata } from "next";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/src/components/ui/card";
import Link from "next/link";
import ImageWithFallback from "@/src/components/ui/image-with-fallback";
import ContactSection from "../ressources/articles/components/ContactSection";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { headers } from "next/headers";
import {
  teamMembers,
  getMemberSlug,
  getTeamMembersSortedByLastName,
  isPartnerRole,
  localizeLanguageName,
} from "@/src/lib/team";
import { teamImageMap } from "@/src/lib/teamImages";
import {
  arkOrganization,
  zefixEntry,
  buildTeamListPerson,
  buildTeamPersonId,
} from "@/src/lib/structuredData";
import PageHero from "@/src/components/site/page-hero";
import Reveal from "@/src/components/motion/reveal";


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

  return await generateMetadataForPage(locale as Locale, "/team");
}
// teamMembers now imported from shared module

export default async function TeamPage(
  props: {
    params: Promise<{ locale: string }>;
  }
) {
  const params = await props.params;
  const locale = (params?.locale as Locale) || ("fr" as Locale);
  const t = await getTranslations(locale, "team");
  const tNav = await getTranslations(locale, "navbar");
  const agent = await getTranslations(locale, "agent");
  // Localized short bio (team-bios.json), as on the member pages; the English
  // text in src/lib/team.ts is only the fallback.
  const tBios = await getTranslations(locale, "team-bios");
  const localBio = (slug: string, fallback?: string) => {
    const key = `Bios.${slug}.short`;
    const value = tBios(key) as string;
    return value && value !== key ? value : fallback;
  };
  // Bar admission and diplomas (team-details.json), as on the member pages.
  const tDetails = await getTranslations(locale, "team-details");
  const qualifications = (slug: string, member: (typeof teamMembers)[number]) =>
    (["credentials", "education"] as const).flatMap((field) => {
      const value = tDetails(`Details.${slug}.${field}`) as unknown;
      return Array.isArray(value) ? (value as string[]) : member[field] ?? [];
    }).slice(0, 2);
  const nonce = (await headers()).get("x-nonce") || undefined;
  const baseUrl = "https://ark-fid.ch";
  const localePrefix = params?.locale ? `/${params.locale}` : "/fr";

  const title = t("Title") as string;
  // Partners first, then the others, each group by last name.
  const orderedTeamMembers = getTeamMembersSortedByLastName(teamMembers).sort(
    (a, b) => Number(isPartnerRole(b.role)) - Number(isPartnerRole(a.role)),
  );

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
        name: title,
        item: `${baseUrl}${localePrefix}/team/`,
      },
    ],
  } as const;
  const teamItemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${baseUrl}${localePrefix}/team/#team`,
    name: title,
    itemListElement: orderedTeamMembers.map((member, index) => {
      const slug = getMemberSlug(member);
      const roleKey = `Role.${member.role}`;
      const roleValue = t(roleKey) as string;
      const jobTitle = roleValue && roleValue !== roleKey ? roleValue : undefined;
      const mappedImage = (teamImageMap as Record<string, unknown>)[
        member.profilePic
      ] as string | { src?: string } | undefined;
      const imageSrc = member.profilePic
        ? typeof mappedImage === "string"
          ? mappedImage
          : mappedImage?.src || member.profilePic
        : "";
      const image = imageSrc
        ? imageSrc.startsWith("http")
          ? imageSrc
          : `${baseUrl}${imageSrc}`
        : undefined;
      const personUrl = `${baseUrl}${localePrefix}/team/${slug}/`;
      return {
        "@type": "ListItem",
        position: index + 1,
        url: personUrl,
        name: member.name,
        item: buildTeamListPerson({
          id: buildTeamPersonId(locale, slug),
          name: member.name,
          url: personUrl,
          jobTitle,
          image,
        }),
      };
    }),
  } as const;

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8 lg:py-10">
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(teamItemListJsonLd),
        }}
      />
      <nav aria-label={tNav("Breadcrumb") as string} className="mb-4">
        <ol className="flex items-center gap-1 text-sm text-muted-foreground">
          <li>
            <a href={`${localePrefix}/`} className="hover:underline">
              {(tNav("Home") as string) || "Home"}
            </a>
          </li>
          <li className="flex items-center gap-1">
            <span className="text-muted-foreground">/</span>
            <span aria-current="page" className="font-medium text-foreground">
              {title}
            </span>
          </li>
        </ol>
      </nav>
      <header className="mb-8 grid items-center gap-3 lg:grid-cols-[2fr_1fr] lg:gap-10">
        <PageHero title={title} description={t("Subtitle")} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
          <a className="w-full font-semibold underline underline-offset-4" href={contactHref(localePrefix, null, "offer")}>{agent("WrittenOffer")}</a>
          <a className="underline underline-offset-4" href={zefixEntry}>{arkOrganization.legalName} · Zefix</a>
          <a className="underline underline-offset-4" href={arkOrganization.uidUrl}>{arkOrganization.taxID}</a>
        </div>
      </header>

      <div className="mb-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {orderedTeamMembers.map((member, index) => {
          const slug = getMemberSlug(member);
          const bioShort = localBio(slug, member.bioShort);
          const titles = qualifications(slug, member);
          return (
            <Reveal key={member.name} delay={Math.min(index * 0.05, 0.25)}>
              <Link
                href={`${localePrefix}/team/${slug}/`}
                className="block h-full"
              >
                <Card
                  className={
                    "group h-full gap-4 rounded-2xl border border-border bg-background py-5 text-left transition-colors hover:bg-surface-warm"
                  }
                >
                  <CardHeader className="px-5">
                    <div
                      className="relative size-32 shrink-0 overflow-hidden rounded-full bg-muted/45 sm:size-40"
                    >
                      <ImageWithFallback
                        src={
                          (teamImageMap as Record<string, any>)[
                            member.profilePic
                          ] || member.profilePic
                        }
                        alt={(tNav("PortraitOf") as string).replace("{name}", member.name)}
                        className="h-full w-full object-cover object-top"
                        fill
                        sizes="(max-width: 640px) 128px, 160px"
                        {...(index === 0 ? { priority: true } : { loading: "eager" as const, fetchPriority: "low" as const })}
                        fallbackVariant="initials"
                        fallbackInitialsName={member.name}
                        fallbackInitialsLabel={(tNav("AvatarPlaceholder") as string).replace("{name}", member.name)}
                        fallbackClassName="absolute inset-0"
                      />
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3 px-5">
                    <div>
                      {/* h2: the cards sit directly under the page h1. */}
                      <h2 className="scroll-m-20 text-2xl font-semibold tracking-tight">
                        {member.name}
                      </h2>
                      <p className="eyebrow mt-1">
                        {(t(`Role.${member.role}`) as string) || member.role}
                      </p>
                    </div>
                    {titles.length ? (
                      <ul className="text-sm font-medium leading-6 text-foreground">
                        {titles.map((title) => <li key={title}>{title}</li>)}
                      </ul>
                    ) : null}
                    {bioShort ? (
                      <p className="text-sm leading-6 text-muted-foreground">
                        {bioShort}
                      </p>
                    ) : null}
                    {member.languages?.length ? (
                      <div className="mt-auto flex flex-wrap gap-2">
                        {member.languages.slice(0, 3).map((language) => (
                          <span
                            key={language}
                            className="rounded-full bg-surface-warm px-2.5 py-1 text-[0.7rem] font-medium uppercase tracking-[0.16em] text-muted-foreground"
                          >
                            {localizeLanguageName(language, locale)}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </Link>
            </Reveal>
          );
        })}
      </div>

      <ContactSection
        locale={locale}
        title={agent("Title")}
        description={agent("Scope")}
        buttonText={agent("Action")}
        primaryHref={`${localePrefix}/agent/`}
        secondaryButtonText={agent("WrittenOffer")}
        secondaryHref={contactHref(localePrefix, null, "offer")}
      />
      <PageFaq locale={params.locale as Locale} ns="team" />
    </div>
  );
}
