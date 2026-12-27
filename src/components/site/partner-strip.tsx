import Image from "next/image";
import Link from "next/link";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import { getMemberSlug, getTeamMembersSortedByLastName, teamMembers } from "@/src/lib/team";

/** The partners, with the portraits, names and roles of the team page. */
export default async function PartnerStrip({ locale }: { locale: Locale }) {
  const t = await getTranslations(locale, "team");
  const tNav = await getTranslations(locale, "navbar");
  const partners = getTeamMembersSortedByLastName(teamMembers).filter(
    (member) => member.role === "Partner" || member.role === "ManagingPartner",
  );

  return (
    <div className="border-t border-border pt-5">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
        {partners.map((member) => (
          <li key={member.name}>
            <Link
              href={`/${locale}/team/${getMemberSlug(member)}/`}
              prefetch={false}
              className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3"
            >
              {/* The name next to it labels the link: the portrait is decorative. */}
              <Image
                src={member.profilePic}
                alt=""
                width={72}
                height={72}
                className="size-[72px] shrink-0 rounded-full bg-muted/45 object-cover object-top"
              />
              <span>
                <span className="block text-sm font-semibold leading-5 text-foreground">{member.name}</span>
                <span className="block text-[13px] leading-5 text-muted-foreground">
                  {t(`Role.${member.role}`) as string}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={`/${locale}/team/`}
        prefetch={false}
        className="mt-3 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
      >
        {t("Title") as string}
      </Link>
    </div>
  );
}
