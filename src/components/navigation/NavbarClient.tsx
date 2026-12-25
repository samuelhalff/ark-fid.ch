"use client";

import { WhatsAppIcon } from "@/src/components/icons/WhatsAppIcon";
import { WHATSAPP_URL } from "@/src/lib/whatsapp";
import { trackEvent } from "@/src/lib/analytics";
import Link from "next/link";
import TrackedLink from "@/src/components/ui/tracked-link";
import Defer from "@/src/components/Defer";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import ServicesDropdown from "@/src/components/navigation/ServicesDropdown";
import type { NavData } from "@/src/components/navigation/types";
import HeaderControls from "@/src/components/navigation/HeaderControls";
import MobileMenuIsland from "@/src/components/navigation/MobileMenuIsland";

export default function NavbarClient({
  locale,
  navData,
}: {
  locale?: string;
  navData: NavData;
}) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const localePrefix = locale ? `/${locale}` : "/fr";

  useEffect(() => {
    const updateScrolled = () => setScrolled(window.scrollY > 4);
    updateScrolled();
    window.addEventListener("scroll", updateScrolled, { passive: true });
    return () => window.removeEventListener("scroll", updateScrolled);
  }, []);

  const normalize = (p: string) => {
    if (!p) return "/";
    return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
  };
  const isActive = (href: string) => normalize(pathname) === normalize(href);
  const isSection = (href: string) => {
    const cur = normalize(pathname);
    const base = normalize(href);
    return cur === base || cur.startsWith(base + "/");
  };
  const linkBase =
    "relative inline-flex items-center justify-center whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium text-center transition-colors duration-160 ease-in-out hover:bg-surface-warm hover:text-foreground cursor-pointer after:absolute after:inset-x-3 after:-bottom-1 after:h-[2px] after:origin-center after:scale-x-0 after:rounded-full after:bg-brand after:transition-transform after:duration-200";
  const activeClasses =
    "text-brand-hover hover:text-brand-hover after:scale-x-100 dark:text-brand dark:hover:text-brand";

  return (
    <div className="fixed top-0 left-0 right-0 z-50 w-full">
      <nav
        className={`site-header flex h-16 items-center bg-background transition-[box-shadow] duration-200 ${
          scrolled
            ? "shadow-[0_16px_38px_rgba(20,16,14,0.16),0_1px_0_rgba(20,16,14,0.06)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.72),0_1px_0_rgba(255,255,255,0.10)]"
            : "shadow-none"
        }`}
      >
        <div className="site-header-inner mx-auto flex h-full w-full max-w-[1240px] items-center justify-between gap-6 px-5 sm:px-8 xl:px-0">
          <Link
            href={`/${locale || 'fr'}/`}
            prefetch={false}
            locale={locale}
            aria-label={navData.labels.home}
          >
            <span className="site-logo flex items-center w-[100px] h-[32px]">
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG logo: next/image serves it unchanged, without its client code */}
              <img
                className="hidden dark:block"
                src="/assets/arkfid--light.svg"
                width={100}
                height={32}
                alt="Ark Fiduciaire"
                decoding="async"
                loading="lazy"
                data-nimg="1"
                style={{ color: "transparent" }}
              />
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG logo: next/image serves it unchanged, without its client code */}
              <img
                className="dark:hidden"
                src="/assets/arkfid--color.svg"
                width={100}
                height={32}
                alt="Ark Fiduciaire"
                decoding="async"
                loading="lazy"
                data-nimg="1"
                style={{ color: "transparent" }}
              />
            </span>
          </Link>

          {/* Desktop primary navigation (server-rendered) */}
          <div className="hidden min-w-0 flex-1 md:block">
            <nav aria-label={navData.labels.primaryNavigation}>
              <ul className="flex min-w-0 items-center justify-end gap-1">
                <li>
                  <Link
                    href={`${localePrefix}/`}
                    prefetch={false}
                    locale={locale}
                    aria-current={
                      isActive(`${localePrefix}`) ? "page" : undefined
                    }
                    className={`${linkBase} ${
                      isActive(`${localePrefix}`) ? activeClasses : ""
                    }`}
                  >
                    {navData.labels.home}
                  </Link>
                </li>
                <li>
                  <TrackedLink
                    cta="nav_agent"
                    href={`${localePrefix}/agent/`}
                    prefetch={false}
                    locale={locale}
                    aria-current={
                      isSection(`${localePrefix}/agent`) ? "page" : undefined
                    }
                    className={`${linkBase} ${
                      isSection(`${localePrefix}/agent`) ? activeClasses : ""
                    }`}
                  >
                    <span aria-hidden="true" className="mr-1">{"\u26A1"}</span>
                    {navData.labels.agent}
                  </TrackedLink>
                </li>
                <li>
                  <Link
                    href={`${localePrefix}/team/`}
                    prefetch={false}
                    locale={locale}
                    aria-current={
                      isSection(`${localePrefix}/team`) ? "page" : undefined
                    }
                    className={`${linkBase} ${
                      isSection(`${localePrefix}/team`) ? activeClasses : ""
                    }`}
                  >
                    {navData.labels.team}
                  </Link>
                </li>
                <ServicesDropdown
                  locale={locale}
                  localePrefix={localePrefix}
                  navData={navData}
                  isActive={isSection(`${localePrefix}/services`)}
                />
                <li>
                  <Link
                    href={`${localePrefix}/ressources/`}
                    prefetch={false}
                    locale={locale}
                    aria-current={
                      isSection(`${localePrefix}/ressources`)
                        ? "page"
                        : undefined
                    }
                    className={`${linkBase} ${
                      isSection(`${localePrefix}/ressources`)
                        ? activeClasses
                        : ""
                    }`}
                  >
                    {navData.labels.ressources}
                  </Link>
                </li>
                <li>
                  <Link
                    href={`${localePrefix}/contact/`}
                    prefetch={false}
                    locale={locale}
                    aria-current={
                      isSection(`${localePrefix}/contact`) ? "page" : undefined
                    }
                    className={`${linkBase} ${
                      isSection(`${localePrefix}/contact`) ? activeClasses : ""
                    }`}
                  >
                    {navData.labels.contact}
                  </Link>
                </li>
                <li className="site-header-controls ml-1">
              <HeaderControls labels={navData.labels} />
                </li>
              </ul>
            </nav>
          </div>

          {/* Mobile menu (client-only, deferred with safety maxDelay) */}
          <div className="flex items-center gap-1 md:hidden">
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={navData.labels.whatsapp}
              onClick={() => trackEvent("contact_channel_click", { channel: "whatsapp", placement: "header" })}
              className="inline-flex size-11 items-center justify-center rounded-full text-[#1f9d55] focus-visible:ring-2 focus-visible:ring-ring"
            >
              <WhatsAppIcon className="size-6" />
            </a>
            {/* Reserve the trigger through both deferral and the media-query effect. */}
            <div className="w-11 shrink-0">
              <Defer rootMargin="100px" idle={150} maxDelay={1800}>
                <MobileMenuIsland locale={locale} navData={navData} />
              </Defer>
            </div>
          </div>
        </div>
      </nav>
    </div>
  );
}
