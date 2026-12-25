import { NextRequest, NextResponse } from "next/server";
import { locales } from "./src/lib/i18n-locales";
import { ANALYTICS_FREE_HEADER, analyticsFreeCsp, isAnalyticsFree } from "./src/lib/analytics-free";

type SecurityHeaderOptions = {
  nonce: string;
  csp: string;
  isProd: boolean;
  noIndex: boolean;
};

function applySecurityHeaders(
  response: NextResponse,
  { nonce, csp, isProd, noIndex }: SecurityHeaderOptions,
) {
  response.headers.set("x-nonce", nonce);
  response.headers.set("Content-Security-Policy", csp);
  // Also covers the standalone LBA chat and analytics beacons without fetch options.
  response.headers.set("Referrer-Policy", "origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("X-DNS-Prefetch-Control", "on");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=()",
  );
  if (isProd) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=63072000; includeSubDomains; preload",
    );
  }
  if (noIndex) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

// Languages built for lba.ark-fid.ch (src/lba/content/<locale>.html); checked by the indexability test.
const LBA_LOCALES = ["fr", "en", "de", "es", "pt"] as const;
const LBA_DEFAULT_LOCALE = "fr";
// The LBA pages are static: no inline scripts, self-hosted fonts.
// Third parties: Turnstile (anti-bot check of the assistant) and Google Analytics
// (gtag.js loaded by the hashed consent bootstrap; same property as ark-fid.ch).
const LBA_GA_HOSTS =
  "https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://*.g.doubleclick.net";
const LBA_PAGE_CSP = [
  `default-src 'none'`,
  `script-src 'self' https://challenges.cloudflare.com https://www.googletagmanager.com`,
  `style-src 'self' 'unsafe-inline'`,
  `font-src 'self'`,
  // Images only: Google signals pings go to the visitor's local Google domain (www.google.ch, .fr, …).
  `img-src 'self' data: https:`,
  `connect-src 'self' ${LBA_GA_HOSTS}`,
  `frame-src https://challenges.cloudflare.com`,
  `base-uri 'none'`,
  `form-action 'none'`,
  `frame-ancestors 'none'`,
].join("; ");

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isProd = process.env.NODE_ENV === "production";
  // Generate a per-request nonce for CSP
  const nonce = isProd
    ? (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`)
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 32)
    : "";
  const host = request.headers.get("host") || "";
  // Query strings (utm_*, ?articles=…) are not noindexed by header: the page
  // carries index + a clean canonical, and a header saying the opposite only
  // confuses crawlers.
  const shouldNoIndex =
    pathname.includes("/opengraph-image") ||
    pathname.includes("/twitter-image");

  if (isProd && host.startsWith("www.")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.hostname = host.replace(/^www\./, "");
    redirectUrl.protocol = "https";
    const response = NextResponse.redirect(redirectUrl, 308);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // lba.ark-fid.ch: standalone pages built by scripts/build-lba.mjs (public/lba/<locale>.html),
  // one URL per language like the main site: / → /<locale>/, anything else back to the root.
  if (host.startsWith("lba.")) {
    const lbaRedirect = (targetPath: string, status: 307 | 308) => {
      // Plain URL (not nextUrl.clone()): keeps the trailing slash of the target.
      const url = new URL(targetPath, request.url);
      url.search = request.nextUrl.search; // keep e.g. ?utm_source=…
      if (isProd) url.protocol = "https";
      const response = NextResponse.redirect(url, status);
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      return response;
    };
    const lbaLocale = pathname.match(/^\/([a-z]{2})\/?$/)?.[1];
    if (lbaLocale && (LBA_LOCALES as readonly string[]).includes(lbaLocale)) {
      if (!pathname.endsWith("/")) return lbaRedirect(`/${lbaLocale}/`, 308);
      const response = NextResponse.rewrite(new URL(`/lba/${lbaLocale}.html`, request.url));
      applySecurityHeaders(response, { nonce: "", csp: LBA_PAGE_CSP, isProd, noIndex: shouldNoIndex });
      response.headers.delete("x-nonce");
      response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      return response;
    }
    if (pathname !== "/") return lbaRedirect("/", 308);
    // Language-dependent, so not permanent.
    const preferred = getLocale(request);
    const target = (LBA_LOCALES as readonly string[]).includes(preferred) ? preferred : LBA_DEFAULT_LOCALE;
    const response = lbaRedirect(`/${target}/`, 307);
    response.headers.set("Vary", "Accept-Language");
    return response;
  }

  // Normalize locale-prefixed requests for common root assets (e.g. /en/favicon.png -> /favicon.png)
  const staticRootAsset = pathname.match(
    /^\/[a-z]{2}\/(favicon\.(?:png|ico|svg)|apple-touch-icon\.png|site\.webmanifest|manifest\.webmanifest)$/,
  );
  if (staticRootAsset) {
    const target = "/" + staticRootAsset[1];
    return NextResponse.rewrite(new URL(target, request.url));
  }

  const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  const posthogAssetsHost = posthogHost?.replace(
    ".i.posthog.com",
    "-assets.i.posthog.com",
  );
  const posthogScriptSource = posthogAssetsHost ? ` ${posthogAssetsHost}` : "";
  const posthogConnectSource = posthogHost ? ` ${posthogHost}` : "";

  // CSP: strict in production, relaxed in development for Next.js dev client
  const cspDirectives = (
    isProd
      ? [
          `default-src 'self'`,
          // Nonce-based inline scripts
          `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://maps.googleapis.com https://maps.gstatic.com https://bzrcdn.openai.com${posthogScriptSource}`,
          `script-src-attr 'none'`,
          // Allow inline styles for Tailwind and Next styles
          `style-src 'self' 'unsafe-inline'`,
          `font-src 'self' data:`,
          `connect-src 'self' https: https://vitals.vercel-analytics.com https://api.formspark.io${posthogConnectSource}`,
          // Allow embedding Google Maps iframe & required map tiles/images
          `frame-src 'self' https://www.google.com https://maps.google.com https://maps.gstatic.com https://challenges.cloudflare.com`,
          // Some map assets & JS served from these
          `img-src 'self' data: blob: https: https://maps.gstatic.com https://maps.googleapis.com`,
          `frame-ancestors 'self'`,
          `base-uri 'self'`,
          `form-action 'self' https://api.formspark.io`,
          `object-src 'none'`,
          `worker-src 'self' blob:`,
        ]
      : [
          `default-src 'self'`,
          // Relax for dev: allow eval for source maps and dev client scripts
          `script-src 'self' 'unsafe-inline' 'unsafe-eval' http: https:`,
          `style-src 'self' 'unsafe-inline'`,
          `img-src 'self' data: blob: https: https://maps.gstatic.com https://maps.googleapis.com`,
          `font-src 'self' data:`,
          // Allow HMR/WebSocket in dev
          `connect-src 'self' http: https: ws: wss: https://vitals.vercel-analytics.com`,
          `frame-src 'self' https://www.google.com https://maps.google.com https://maps.gstatic.com https://challenges.cloudflare.com`,
          `frame-ancestors 'self'`,
          `base-uri 'self'`,
          `form-action 'self' https://api.formspark.io`,
          `object-src 'none'`,
          `worker-src 'self' blob:`,
        ]
  ).join("; ");
  // Allow Google's Trusted Types policy name used by Maps/Platform scripts
  const trustedTypesDirective = `trusted-types nextjs#bundler goog#html 'allow-duplicates'`;
  const csp = `${cspDirectives}; ${trustedTypesDirective}`;

  // tax.ark-fid.ch: the tax questionnaire (app/[locale]/questionnaire-fiscal) at /<fr|en|de>/,
  // with the main-site layout; every other path goes back to the main site (navigation links).
  const hostname = host.split(":")[0].toLowerCase();
  if (hostname === "tax.ark-fid.ch" || (!isProd && hostname === "tax.localhost")) {
    const taxRedirect = (target: string, status: 307 | 308) => {
      const url = new URL(target, request.url);
      if (!target.includes("?")) url.search = request.nextUrl.search;
      if (isProd) url.protocol = "https";
      const response = NextResponse.redirect(url, status);
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      return response;
    };
    // Site languages without a questionnaire (header switch): English form with a note, same host
    // (the session cookie is host-only, so leaving tax.ark-fid.ch would lose the session).
    const otherLocale = pathname.match(/^\/(es|pt)(\/questionnaire-fiscal)?\/?$/);
    if (otherLocale) return taxRedirect(`/en/?lang=${otherLocale[1]}`, 307);
    const taxLocale = pathname.match(/^\/(fr|en|de)(\/questionnaire-fiscal)?\/?$/);
    if (taxLocale) {
      if (taxLocale[2] || !pathname.endsWith("/")) return taxRedirect(`/${taxLocale[1]}/`, 308);
      const target = `/${taxLocale[1]}/questionnaire-fiscal/`;
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-locale", taxLocale[1]);
      requestHeaders.set("x-pathname", target);
      requestHeaders.set("x-nonce", nonce);
      requestHeaders.set("x-tax-host", "1");
      // Client data: no analytics at all (src/lib/analytics-free.ts).
      requestHeaders.set(ANALYTICS_FREE_HEADER, "1");
      const response = NextResponse.rewrite(new URL(target, request.url), { request: { headers: requestHeaders } });
      applySecurityHeaders(response, { nonce, csp: analyticsFreeCsp(nonce, isProd), isProd, noIndex: true });
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    if (pathname === "/") {
      const preferred = getLocale(request);
      const response = taxRedirect(`/${["fr", "en", "de"].includes(preferred) ? preferred : "fr"}/`, 307);
      response.headers.set("Vary", "Accept-Language");
      return response;
    }
    const mainUrl = new URL(`${pathname}${request.nextUrl.search}`, isProd ? "https://ark-fid.ch" : `http://localhost:${request.nextUrl.port || "3000"}`);
    const response = NextResponse.redirect(mainUrl, 308);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // kyc.ark-fid.ch: the KYC form (app/[locale]/questionnaire-kyc) at /<fr|en>/, opened from the
  // link Ark sends (Cadence); every other path goes back to the main site.
  if (hostname === "kyc.ark-fid.ch" || (!isProd && hostname === "kyc.localhost")) {
    const kycRedirect = (target: string, status: 307 | 308) => {
      const url = new URL(target, request.url);
      if (isProd) url.protocol = "https";
      const response = NextResponse.redirect(url, status);
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      return response;
    };
    // Site languages without a KYC form: English, same host (the session cookie is host-only).
    if (/^\/(de|es|pt)(\/questionnaire-kyc)?\/?$/.test(pathname)) return kycRedirect("/en/", 307);
    const kycLocale = pathname.match(/^\/(fr|en)(\/questionnaire-kyc)?\/?$/);
    if (kycLocale) {
      if (kycLocale[2] || !pathname.endsWith("/")) return kycRedirect(`/${kycLocale[1]}/`, 308);
      const target = `/${kycLocale[1]}/questionnaire-kyc/`;
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-locale", kycLocale[1]);
      requestHeaders.set("x-pathname", target);
      requestHeaders.set("x-nonce", nonce);
      // KYC: no analytics at all (src/lib/analytics-free.ts).
      requestHeaders.set(ANALYTICS_FREE_HEADER, "1");
      const response = NextResponse.rewrite(new URL(target, request.url), { request: { headers: requestHeaders } });
      applySecurityHeaders(response, { nonce, csp: analyticsFreeCsp(nonce, isProd), isProd, noIndex: true });
      response.headers.set("Cache-Control", "no-store");
      response.headers.set("Referrer-Policy", "no-referrer");
      return response;
    }
    if (pathname === "/") {
      const response = kycRedirect(`/${getLocale(request) === "fr" ? "fr" : "en"}/`, 307);
      response.headers.set("Vary", "Accept-Language");
      return response;
    }
    const mainUrl = new URL(`${pathname}${request.nextUrl.search}`, isProd ? "https://ark-fid.ch" : `http://localhost:${request.nextUrl.port || "3000"}`);
    const response = NextResponse.redirect(mainUrl, 308);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // Guardrails for malformed URLs that have shown up in Google Search Console.
  // These mostly come from broken markdown link syntax accidentally emitted in article content.
  // Examples:
  // - /[team](/team)
  // - /services/[taxes](/services/taxes)
  // - /$/
  // - /pt/family-office/ (legacy path)
  {
    const localePrefixMatch = pathname.match(/^\/([a-z]{2})(\/.*)?$/);
    const localeFromPath =
      localePrefixMatch && locales.includes(localePrefixMatch[1] as any)
        ? localePrefixMatch[1]
        : null;

    const effectiveLocale = localeFromPath || getLocale(request);
    const localePrefix = `/${effectiveLocale}`;
    const rest = localeFromPath ? pathname.slice(3) || "/" : pathname;
    const restNoTrailingSlash =
      rest.length > 1 && rest.endsWith("/") ? rest.slice(0, -1) : rest;

    const redirectWithHeaders = (targetPath: string) => {
      const redirectUrl = new URL(targetPath, request.url);
      redirectUrl.search = request.nextUrl.search;
      const response = NextResponse.redirect(redirectUrl, 308);
      response.headers.set("x-pathname", pathname);
      applySecurityHeaders(response, { nonce, csp, isProd, noIndex: shouldNoIndex });
      // Always noindex redirects to avoid "Page with redirect" indexing noise.
      if (!response.headers.has("X-Robots-Tag")) {
        response.headers.set("X-Robots-Tag", "noindex, nofollow");
      }
      return response;
    };

    const goneWithHeaders = () => {
      const response = new NextResponse("Gone", { status: 410 });
      response.headers.set("x-pathname", pathname);
      applySecurityHeaders(response, { nonce, csp, isProd, noIndex: false });
      response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      return response;
    };

    // Normalize /$/ -> locale home
    if (restNoTrailingSlash === "/$") {
      return redirectWithHeaders(`${localePrefix}/`);
    }

    // Legacy path normalization: /<locale>/family-office/ -> /<locale>/services/family-office/
    if (restNoTrailingSlash === "/family-office") {
      return redirectWithHeaders(`${localePrefix}/services/family-office/`);
    }

    // Hard-fail markdown-style bracketed link paths.
    // These URLs are malformed crawl junk and should not remain redirectable.
    const mdPathMatch = restNoTrailingSlash.match(
      /^\/(?:services\/)?\[[^\]]+\]\((\/[^)]+)\)$/,
    );
    if (mdPathMatch) {
      return goneWithHeaders();
    }
  }

  // Check if the path already has a locale
  const pathnameHasLocale = locales.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`,
  );

  if (pathnameHasLocale) {
    // Extract locale and set it in headers for the pages to use
    const locale = pathname.split("/")[1];

    // Check if we need to add trailing slash to prevent redirect chains
    // When trailingSlash: true is set in next.config.js, URLs without trailing slash
    // would cause Next.js to redirect, creating "Page with redirect" issues in GSC
    // Skip for: file extensions, opengraph-image routes, API-like paths
    const hasFileExtension = /\.[a-zA-Z0-9]+$/.test(pathname);
    const isSpecialRoute =
      pathname.includes("/opengraph-image") ||
      pathname.includes("/twitter-image");
    const needsTrailingSlash =
      pathname !== `/${locale}` &&
      !pathname.endsWith("/") &&
      !hasFileExtension &&
      !isSpecialRoute;

    if (needsTrailingSlash) {
      // Redirect to trailing slash version to avoid double redirect
      const targetPath = `${pathname}/`;
      const redirectUrl = new URL(targetPath, request.url);
      redirectUrl.search = request.nextUrl.search;
      const response = NextResponse.redirect(redirectUrl, 308);
      applySecurityHeaders(response, { nonce, csp, isProd, noIndex: shouldNoIndex });
      if (!response.headers.has("X-Robots-Tag")) {
        response.headers.set("X-Robots-Tag", "noindex, nofollow");
      }
      return response;
    }

    // Propagate request headers so Server Components can read them via headers()
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-locale", locale);
    requestHeaders.set("x-pathname", pathname);
    requestHeaders.set("x-nonce", nonce);
    // KYC and tax questionnaires on the main host: no analytics at all. The
    // header is always overwritten, so a visitor cannot set it from outside.
    const analyticsFree = isAnalyticsFree(hostname, pathname);
    if (analyticsFree) requestHeaders.set(ANALYTICS_FREE_HEADER, "1");
    else requestHeaders.delete(ANALYTICS_FREE_HEADER);
    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });
    // Also mirror on response for observability/debugging in the browser
    response.headers.set("x-locale", locale);
    // Expose the pathname to server components for active nav styling
    response.headers.set("x-pathname", pathname);
    // Security headers
    applySecurityHeaders(response, {
      nonce,
      csp: analyticsFree ? analyticsFreeCsp(nonce, isProd) : csp,
      isProd,
      noIndex: shouldNoIndex,
    });
    return response;
  }

  // If no locale in the path, redirect to the path with detected locale
  const locale = getLocale(request);
  // Ensure we redirect directly to the trailing-slash URL to avoid redirect chains
  // when `trailingSlash: true` is enabled in next.config.js.
  let targetPath = `/${locale}${pathname}`;
  if (!targetPath.endsWith("/")) {
    targetPath += "/";
  }
  const redirectUrl = new URL(targetPath, request.url);
  // Preserve query parameters (e.g. ?utm_source=..., ?articles=43)
  redirectUrl.search = request.nextUrl.search;
  // Temporary (307): the target depends on Accept-Language, so it must not be
  // cached as a permanent redirect by crawlers or browsers.
  const response = NextResponse.redirect(redirectUrl, 307);
  response.headers.set("x-pathname", pathname);
  response.headers.set("Vary", "Accept-Language");
  applySecurityHeaders(response, { nonce, csp, isProd, noIndex: shouldNoIndex });
  // Removed report-only header
  if (!response.headers.has("X-Robots-Tag")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

function getLocale(request: NextRequest): string {
  // Check the accept-language header
  const acceptLanguage = request.headers.get("accept-language");

  if (acceptLanguage) {
    // Parse the accept-language header to find the best match
    const languages = acceptLanguage
      .split(",")
      .map((lang) => lang.split(";")[0].trim())
      .map((lang) => lang.split("-")[0]); // Get main language code

    for (const lang of languages) {
      if (locales.includes(lang as any)) {
        return lang;
      }
    }
  }

  // Default to French
  return "fr";
}

export const config = {
  // Skip only internal/static paths that should not be internationalized
  // Allow `ressources` and other content routes to be redirected to /<locale>/...
  matcher: [
    "/((?!_next|api|assets|\\.well-known|favicon.ico|favicon.png|favicon.svg|apple-touch-icon.png|site.webmanifest|manifest.webmanifest|robots.txt|sitemap|sitemap.xml|sitemap_index.xml|browserconfig.xml|BingSiteAuth.xml|.*.txt).*)",
  ],
};
