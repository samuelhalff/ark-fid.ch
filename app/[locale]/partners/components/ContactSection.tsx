import { contactHref } from "@/src/lib/contact-service";
import React from "react";
import { CtaBanner } from "@/src/components/ui/surface";
import { Medal as AwardIcon } from "@phosphor-icons/react/dist/ssr";

const ContactSection = ({
  locale,
  title,
  description,
  cta,
  secondaryCta,
}: {
  locale?: string;
  title: string;
  description: string;
  cta: string;
  /** Assistant action when supplied */
  secondaryCta?: string;
}) => {
  const localePrefix = locale ? `/${locale}` : "/fr";

  return (
    <CtaBanner
      variant="warm"
      icon={<AwardIcon className="size-12 text-brand-hover" />}
      title={title}
      description={description}
      primary={secondaryCta ? { label: secondaryCta, href: `${localePrefix}/agent/` } : undefined}
      secondary={{ label: cta, href: contactHref(localePrefix, null, "offer") }}
    />
  );
};

export default ContactSection;
