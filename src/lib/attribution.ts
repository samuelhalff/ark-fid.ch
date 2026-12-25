/**
 * First-party lead attribution (first touch of the current visit).
 *
 * What is kept (Sam, 23.11.2026, frozen rule): the first-touch channel, the
 * referrer origin (external sites only; sent as its domain), the allowlisted
 * utm_* values, the landing pathname and the AI assistant label. Never the
 * list of visited pages, the gclid, full URLs, query strings or typed values.
 *
 * Where it lives: in memory (survives client-side navigation, lost on
 * reload), mirrored to sessionStorage, only while the visitor has not refused
 * cookies. « Refuser » wipes both, and after a refusal nothing is recorded nor
 * attached to a lead (leadAttributionPayload). It leaves the browser only
 * when the visitor submits the contact form or asks the assistant for an
 * offer or a callback, with a notice next to the button.
 *
 * Analytics (Sam, 23.11.2026, same rule as guide-assurance.ch): unless the
 * visitor refused, lead and conversion events (CONVERSION_EVENTS) carry the
 * first-touch channel, referring domain, landing pathname, utm_* and AI
 * label (analyticsAttribution) to GA4 and PostHog; canal and ai_source are
 * also PostHog session properties. sessionStorage only, never a cookie,
 * wiped by "Refuser". Never the page trail, the gclid or a typed value.
 *
 * Dependency-free so it can be unit tested with `node --test`.
 */

export type AttributionUtm = {
  source: string;
  medium: string;
  campaign: string;
  term: string;
  content: string;
};

export type Attribution = {
  landingPage: string;
  /** Origin of the external referrer (https://host), or "". */
  referrer: string;
  utm: AttributionUtm;
  /** Acquisition channel of the first page (canalAcquisition). */
  canal?: Canal;
  /** AI assistant label (detectAiSource in consent-mode). */
  aiSource?: string;
};

/**
 * What a lead carries (contact form and assistant), only when the visitor has
 * not refused: the first-touch channel, the referring domain (host only), the
 * utm_* values, the landing pathname and the AI label. Empty values left out.
 */
export type LeadAttribution = {
  canal?: Canal;
  referrerDomain?: string;
  utm?: Partial<AttributionUtm>;
  landingPage?: string;
  aiSource?: string;
};

/**
 * Acquisition channel of the first page of the visit (same classifier as
 * guide-assurance.ch, Sam 23.11.2026): paid click ids or a paid utm_medium
 * first, then AI assistants, then search engines, social networks, other
 * referring sites, direct.
 */
export type Canal = "google" | "bing" | "autre_recherche" | "ia" | "reseau_social" | "referent" | "direct" | "payant";
export const CANAUX: readonly Canal[] = ["google", "bing", "autre_recherche", "ia", "reseau_social", "referent", "direct", "payant"];

const PAID_CLICK_IDS = ["gclid", "gbraid", "wbraid", "dclid", "msclkid", "li_fat_id", "ttclid"];
const PAID_MEDIUM = /^(cpc|ppc|cpm|cpv|paid|paid[_-]?(search|social|media)|display|banner|sem|ads?)$/;
const SEARCH: [RegExp, Canal][] = [
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)(duckduckgo\.com|ecosia\.org|qwant\.com|yahoo\.com|search\.yahoo\.[a-z.]+|yandex\.[a-z.]+|baidu\.com|startpage\.com|search\.brave\.com|search\.ch|swisscows\.com|lilo\.org|kagi\.com|ask\.com|aol\.com|seznam\.cz)$/, "autre_recherche"],
];
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|linkedin\.com|lnkd\.in|t\.co|twitter\.com|x\.com|reddit\.com|youtube\.com|youtu\.be|tiktok\.com|pinterest\.[a-z.]+|whatsapp\.com|wa\.me|telegram\.org|t\.me|threads\.net|threads\.com|snapchat\.com|bsky\.app|mastodon\.social|xing\.com)$/;
const SOCIAL_SOURCE = /^(facebook|fb|instagram|ig|linkedin|twitter|x|reddit|youtube|tiktok|pinterest|whatsapp|telegram|threads|snapchat|bluesky|xing)$/;

/** Referrer host without www., or "" (invalid, empty or this site). */
export function referrerDomain(referrer: unknown, currentHost: string): string {
  if (typeof referrer !== "string" || !referrer) return "";
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === currentHost.toLowerCase().replace(/^www\./, "")) return "";
    return host.slice(0, 100);
  } catch {
    return "";
  }
}

/** aiSource: label from detectAiSource (consent-mode), computed by the caller. */
export function canalAcquisition(referrer: string, search: string, currentHost: string, aiSource = ""): Canal {
  const q = new URLSearchParams(search);
  const medium = (q.get("utm_medium") || "").toLowerCase().trim();
  const source = (q.get("utm_source") || "").toLowerCase().trim();
  if (PAID_CLICK_IDS.some((k) => q.get(k)) || PAID_MEDIUM.test(medium)) return "payant";
  if (aiSource) return "ia";
  const dom = referrerDomain(referrer, currentHost);
  if (source) {
    for (const [re, c] of SEARCH) if (re.test(source) || source === c) return c;
    if (SOCIAL_SOURCE.test(source) || SOCIAL.test(source) || medium === "social") return "reseau_social";
  }
  if (dom) {
    for (const [re, c] of SEARCH) if (re.test(dom)) return c;
    if (SOCIAL.test(dom)) return "reseau_social";
    return "referent";
  }
  return source ? "referent" : "direct";
}

export const ATTRIBUTION_STORAGE_KEY = "leadAttribution";
export const ATTRIBUTION_MAX_PATH = 200;
export const ATTRIBUTION_MAX_PARAM = 150;

const UTM_KEYS = ["source", "medium", "campaign", "term", "content"] as const;

/** Strips markup/control characters and bounds the length. */
export function sanitizeAttributionParam(
  value: unknown,
  max = ATTRIBUTION_MAX_PARAM,
): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f<>"'`]/g, "")
    .trim()
    .slice(0, max);
}

/** Pathname only: no query, no hash, bounded. */
export function cleanPathname(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  let path = value.split(/[?#]/)[0] || "";
  if (!path.startsWith("/")) return "";
  path = path.replace(/[\u0000-\u001f\u007f<>"'`\s]/g, "");
  return path.slice(0, ATTRIBUTION_MAX_PATH);
}

/** Origin of an external referrer; empty for same-site or invalid values. */
export function referrerOrigin(referrer: unknown, currentHost: string): string {
  if (typeof referrer !== "string" || !referrer) return "";
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    const host = url.hostname.replace(/^www\./, "");
    const own = currentHost.replace(/^www\./, "");
    if (host === own) return "";
    return url.origin.slice(0, ATTRIBUTION_MAX_PARAM);
  } catch {
    return "";
  }
}

export function emptyUtm(): AttributionUtm {
  return { source: "", medium: "", campaign: "", term: "", content: "" };
}

export function createAttribution(href: string, referrer: string, aiSource = ""): Attribution {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { landingPage: "", referrer: "", utm: emptyUtm() };
  }
  const ai = sanitizeAttributionParam(aiSource, 40);
  const utm = emptyUtm();
  for (const key of UTM_KEYS) {
    utm[key] = sanitizeAttributionParam(url.searchParams.get(`utm_${key}`));
  }
  return {
    landingPage: cleanPathname(url.pathname),
    referrer: referrerOrigin(referrer, url.hostname),
    utm,
    // A paid click id only classifies the channel ("payant"); it is never kept.
    canal: canalAcquisition(referrer, url.search, url.hostname, ai),
    ...(ai ? { aiSource: ai } : {}),
  };
}

/** Validates a value read back from storage; returns null if unusable. */
export function parseStoredAttribution(raw: unknown): Attribution | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<Attribution> | null;
    if (!data || typeof data !== "object") return null;
    const utm = emptyUtm();
    for (const key of UTM_KEYS) {
      utm[key] = sanitizeAttributionParam(data.utm?.[key]);
    }
    const referrer = sanitizeAttributionParam(data.referrer);
    const aiSource = sanitizeAttributionParam(data.aiSource, 40);
    // Copies stored before the channel existed (they may hold a gclid and a
    // page trail): the channel is derived, the gclid and the trail dropped.
    const legacy = data as { gclid?: unknown };
    const search = new URLSearchParams();
    for (const key of UTM_KEYS) if (utm[key]) search.set(`utm_${key}`, utm[key]);
    if (sanitizeAttributionParam(legacy.gclid, 200)) search.set("gclid", "1");
    const canal = CANAUX.includes(data.canal as Canal)
      ? (data.canal as Canal)
      : canalAcquisition(referrer, search.toString(), "", aiSource);
    return {
      landingPage: cleanPathname(data.landingPage),
      referrer,
      utm,
      canal,
      ...(aiSource ? { aiSource } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * First-touch properties for analytics conversion events (GA4 and PostHog):
 * canal, referent_domaine (host only), page_arrivee (pathname only), utm_*
 * and ai_source. Never a page list, a gclid or anything typed.
 */
export function analyticsAttribution(a: Attribution | null | undefined): Record<string, string> {
  if (!a || !a.canal) return {};
  const out: Record<string, string> = { canal: a.canal };
  const dom = referrerDomain(a.referrer, "");
  if (dom) out.referent_domaine = dom;
  if (a.landingPage) out.page_arrivee = a.landingPage.slice(0, 100);
  for (const key of UTM_KEYS) if (a.utm[key]) out[`utm_${key}`] = a.utm[key].slice(0, 100);
  if (a.aiSource) out.ai_source = a.aiSource;
  return out;
}

/** Lead and conversion events that carry the first-touch attribution. */
export const CONVERSION_EVENTS = [
  "generate_lead",
  "contact_form_start",
  "agent_open",
  "agent_first_message",
  "agent_first_response",
  "agent_lead_confirmed",
  "contact_channel_click",
] as const;
/** select_content items that are contact channels (tel:, mailto:, WhatsApp links). */
const CONTACT_ITEMS = new Set(["tel", "mailto", "whatsapp"]);

export function isConversionEvent(name: string, props?: Record<string, unknown>): boolean {
  if ((CONVERSION_EVENTS as readonly string[]).includes(name)) return true;
  return name === "select_content" && props?.content_type === "cta" && CONTACT_ITEMS.has(String(props?.item_id));
}

/** Attribution first, then the event's own properties (they win). Non-conversion events unchanged. */
export function withConversionAttribution<P extends Record<string, unknown>>(
  name: string,
  props: P | undefined,
  attribution: Record<string, string>,
): P | Record<string, unknown> | undefined {
  if (!attribution.canal || !isConversionEvent(name, props)) return props;
  return { ...attribution, ...(props ?? {}) };
}

// ---------------------------------------------------------------------------
// Browser runtime (module state survives Next.js client-side navigation).
// ---------------------------------------------------------------------------

let current: Attribution | null = null;

function persist(consented: boolean) {
  try {
    if (consented && current) {
      window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(current));
    } else {
      window.sessionStorage.removeItem(ATTRIBUTION_STORAGE_KEY);
    }
  } catch {
    // Storage blocked: in-memory only.
  }
}

/**
 * Records a page view; initialises first touch on the first call. Nothing is
 * recorded while the visitor has refused (consented = hasEffectiveConsent()).
 * aiSource: detectAiSource(document.referrer, utm_source), from the caller.
 */
export function recordAttributionPage(_pathname: string, consented: boolean, aiSource = "") {
  if (typeof window === "undefined") return;
  if (!consented) {
    current = null;
    persist(false);
    return;
  }
  try {
    if (!current) {
      let stored: Attribution | null = null;
      if (consented) {
        try {
          stored = parseStoredAttribution(
            window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY),
          );
        } catch {
          stored = null;
        }
      }
      current = stored || createAttribution(window.location.href, document.referrer, aiSource);
    }
    persist(consented);
  } catch {
    // Attribution must never break navigation.
  }
}

/** Called when the cookie choice changes: write the session copy, or wipe it and the memory copy. */
export function syncAttributionStorage(consented: boolean) {
  if (typeof window === "undefined") return;
  if (!consented) current = null;
  persist(consented);
}

export function getAttribution(): Attribution | null {
  return current;
}

/**
 * First-touch properties for analytics conversion events, or {} when the
 * visitor refused (consented = hasEffectiveConsent(), from the caller).
 */
export function getAnalyticsAttribution(consented: boolean): Record<string, string> {
  if (!consented) return {};
  return analyticsAttribution(current);
}

/**
 * What a lead carries (LeadAttribution). After « Refuser » (consented =
 * false): nothing at all, undefined. Otherwise the first-touch channel, the
 * referring domain, the utm_* values, the landing pathname and the AI label,
 * empty values left out; never a page list, a gclid or a full URL.
 */
export function leadAttributionPayload(
  a: Attribution | null | undefined,
  consented: boolean,
): LeadAttribution | undefined {
  if (!consented || !a) return undefined;
  const out: LeadAttribution = {};
  if (a.canal && CANAUX.includes(a.canal)) out.canal = a.canal;
  const domain = referrerDomain(a.referrer, "");
  if (domain) out.referrerDomain = domain;
  const utm: Partial<AttributionUtm> = {};
  for (const key of UTM_KEYS) {
    const value = sanitizeAttributionParam(a.utm?.[key]);
    if (value) utm[key] = value;
  }
  if (Object.keys(utm).length) out.utm = utm;
  const landingPage = cleanPathname(a.landingPage);
  if (landingPage) out.landingPage = landingPage;
  const ai = sanitizeAttributionParam(a.aiSource, 40);
  if (ai) out.aiSource = ai;
  return Object.keys(out).length ? out : undefined;
}

/** consented = hasEffectiveConsent(), read by the caller at submit time. */
export function getAttributionPayload(consented: boolean): LeadAttribution | undefined {
  if (!consented) return undefined;
  const a =
    current ||
    (typeof window === "undefined" ? null : createAttribution(window.location.href, document.referrer));
  return leadAttributionPayload(a, consented);
}

/** Test hook. */
export function resetAttributionForTests() {
  current = null;
}
