/**
 * Google Consent Mode v2 helpers shared by the root layout bootstrap, the
 * cookie banner and the analytics helpers. Dependency-free so it can be unit
 * tested with `node --test`.
 *
 * Legal line (Sam, 23.11.2026, decided knowing the GDPR/Planet49 risk for
 * EU/EEA/UK visitors, see docs/DECISIONS.md and the privacy/cookie policy):
 * everywhere, a visitor who ignores the banner is treated like one who
 * clicked "Accepter": all four Consent Mode signals granted by default,
 * PostHog persistent with replay, OpenAI pixel loaded. Only "Refuser" stops
 * it. A stored choice always overrides the default.
 *
 * The defaults are a list of rules (CONSENT_DEFAULT_RULES, most specific
 * region first, last rule without region = rest of world) so a regional
 * split can be restored by adding a rule, e.g.
 * { region: EEA_UK_REGIONS, granted: false, waitForUpdate: 500 }. Client-side
 * tools follow defaultGrantedClientSide(), which must then be revisited too
 * (the browser does not know Google's IP region).
 */

export const CONSENT_KEY = "cookieConsent";

/** Values written by current and older banner versions. */
export type StoredConsent = "accepted" | "minimal" | "declined";

declare global {
  interface Window {
    __applyConsent?: (value: StoredConsent) => void;
    __stopEarlyConsent?: () => void;
    __consentFallback?: StoredConsent;
  }
}

/** Normalised choice: accepted = all granted, refused = all denied. */
export type ConsentChoice = "accepted" | "refused";

export type ConsentModeState = {
  ad_storage: "granted" | "denied";
  analytics_storage: "granted" | "denied";
  ad_user_data: "granted" | "denied";
  ad_personalization: "granted" | "denied";
};

/** EEA member states (EU 27 + IS, LI, NO) and the United Kingdom. */
export const EEA_UK_REGIONS = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
  "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL",
  "PT", "RO", "SK", "SI", "ES", "SE", "GB",
] as const;

export type ConsentDefaultRule = {
  /** ISO 3166 codes; omitted = every other region. */
  region?: readonly string[];
  granted: boolean;
  /** ms the tags wait for the banner's update (opt-in regions). */
  waitForUpdate?: number;
};

/** Single rule since 23.11.2026: granted everywhere until "Refuser". */
export const CONSENT_DEFAULT_RULES: readonly ConsentDefaultRule[] = [{ granted: true }];

/** Default for our own client-side tools (PostHog, OpenAI pixel, attribution session copy). */
export function defaultGrantedClientSide(): boolean {
  return CONSENT_DEFAULT_RULES.every((rule) => rule.granted);
}

/** Stored choice wins; otherwise the default (granted). */
export function effectiveConsent(choice: ConsentChoice | null, defaultGranted = defaultGrantedClientSide()): boolean {
  if (choice === "accepted") return true;
  if (choice === "refused") return false;
  return defaultGranted;
}

/** Browser: may our own tools store identifiers and measure fully right now? */
export function hasEffectiveConsent(): boolean {
  if (typeof window === "undefined") return false;
  return effectiveConsent(readConsentChoice());
}

/** Known AI assistants (referrer host or utm_source value) → ai_source label. */
export const AI_SOURCES: ReadonlyArray<[string, string]> = [
  ["chatgpt.com", "chatgpt"],
  ["chat.openai.com", "chatgpt"],
  ["perplexity.ai", "perplexity"],
  ["claude.ai", "claude"],
  ["copilot.microsoft.com", "copilot"],
  ["copilot.cloud.microsoft", "copilot"],
  ["gemini.google.com", "gemini"],
  ["bard.google.com", "gemini"],
  ["chat.deepseek.com", "deepseek"],
  ["chat.mistral.ai", "mistral"],
  ["meta.ai", "meta_ai"],
  ["grok.com", "grok"],
  ["you.com", "you"],
  ["phind.com", "phind"],
  ["kagi.com", "kagi"],
];

function matchAiHost(host: string): string | null {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (!h) return null;
  for (const [domain, label] of AI_SOURCES) {
    if (h === domain || h.endsWith(`.${domain}`)) return label;
  }
  return null;
}

/**
 * ai_source from the referrer (host only) or utm_source (ChatGPT adds
 * utm_source=chatgpt.com). Returns a fixed label, never the raw value.
 */
export function detectAiSource(referrer: string | null | undefined, utmSource: string | null | undefined): string | null {
  if (referrer) {
    try {
      const fromRef = matchAiHost(new URL(referrer).hostname);
      if (fromRef) return fromRef;
    } catch {}
  }
  const utm = (utmSource || "").trim().toLowerCase();
  if (!utm) return null;
  const byHost = matchAiHost(utm);
  if (byHost) return byHost;
  const labels = new Set(AI_SOURCES.map(([, label]) => label));
  return labels.has(utm) ? utm : null;
}

export const AI_SOURCE_KEY = "ai_source";

export function consentStateFor(granted: boolean): ConsentModeState {
  const value = granted ? "granted" : "denied";
  return {
    ad_storage: value,
    analytics_storage: value,
    ad_user_data: value,
    ad_personalization: value,
  };
}

/**
 * Server side: true when the request's cookies hold a refusal (shared cookie first, then this
 * host's, as pickStoredConsent). Any attribution sent with such a request is dropped, even from
 * a page opened before the refusal.
 */
export function refusedInCookieHeader(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  const cookies = new Map<string, string>();
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!cookies.has(name)) cookies.set(name, part.slice(index + 1).trim());
  }
  const read = (name: string) => {
    const raw = cookies.get(name);
    if (raw === undefined) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  };
  const stored = pickStoredConsent(null, read(CONSENT_KEY), true, read(SHARED_CONSENT_COOKIE));
  return normaliseStoredConsent(stored) === "refused";
}

/** Maps any stored value (old or new) to a concrete choice, or null. */
export function normaliseStoredConsent(value: unknown): ConsentChoice | null {
  if (value === "accepted") return "accepted";
  if (value === "minimal" || value === "declined") return "refused";
  return null;
}

function isStoredConsent(value: unknown): value is StoredConsent {
  return value === "accepted" || value === "minimal" || value === "declined";
}

/**
 * Cookie shared by ark-fid.ch and its sub-domains (tax., lba.): one choice
 * covers them all. Same values and 12-month lifetime as the host cookie
 * CONSENT_KEY; host-only outside ark-fid.ch (localhost, previews).
 */
export const SHARED_CONSENT_COOKIE = "ark_consent";
export const SHARED_CONSENT_DOMAIN = ".ark-fid.ch";
const COOKIE_ATTRIBUTES = "Path=/; Max-Age=31536000; SameSite=Lax";

/** Domain attribute for the shared cookie, or null for a host-only cookie. */
export function sharedConsentDomain(hostname: string): string | null {
  const host = hostname.toLowerCase();
  return host === "ark-fid.ch" || host.endsWith(".ark-fid.ch") ? SHARED_CONSENT_DOMAIN : null;
}

/** document.cookie string for the shared consent cookie. */
export function buildSharedConsentCookie(value: StoredConsent, hostname: string, secure: boolean): string {
  const domain = sharedConsentDomain(hostname);
  return [
    `${SHARED_CONSENT_COOKIE}=${value}`,
    COOKIE_ATTRIBUTES,
    ...(domain ? [`Domain=${domain}`] : []),
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/**
 * Picks the stored choice from the cookies and the localStorage mirror.
 * Cookies carry the 12-month expiry stated in the cookies policy, so they
 * win: first the cookie shared by all ark-fid.ch hosts (latest choice made on
 * any of them), then this host's cookie. The localStorage entry only counts
 * where the browser cannot store cookies at all. An expired cookie therefore
 * means "undecided" again, and an invalid value never hides a valid cookie.
 */
export function pickStoredConsent(
  localValue: string | null,
  cookieValue: string | null,
  cookiesEnabled: boolean,
  sharedCookieValue: string | null = null
): StoredConsent | null {
  if (isStoredConsent(sharedCookieValue)) return sharedCookieValue;
  if (isStoredConsent(cookieValue)) return cookieValue;
  if (!cookiesEnabled && isStoredConsent(localValue)) return localValue;
  return null;
}

/** Raw stored value (see pickStoredConsent). */
export function readStoredConsentValue(): StoredConsent | null {
  if (typeof window === "undefined") return null;
  let localValue: string | null = null;
  let cookieValue: string | null = null;
  let sharedValue: string | null = null;
  let cookiesEnabled = true;
  try {
    localValue = window.localStorage.getItem(CONSENT_KEY);
  } catch {
    localValue = null;
  }
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|; )${CONSENT_KEY}=([^;]*)`),
    );
    cookieValue = match ? match[1] : null;
    const shared = document.cookie.match(
      new RegExp(`(?:^|; )${SHARED_CONSENT_COOKIE}=([^;]*)`),
    );
    sharedValue = shared ? shared[1] : null;
  } catch {
    cookieValue = null;
  }
  try {
    cookiesEnabled = navigator.cookieEnabled !== false;
  } catch {
    cookiesEnabled = true;
  }
  const value = pickStoredConsent(localValue, cookieValue, cookiesEnabled, sharedValue);
  // A choice made before the shared cookie existed is copied into it once.
  if (value && isStoredConsent(cookieValue) && !isStoredConsent(sharedValue)) writeSharedCookie(value);
  // A tap still applies to this document when the browser rejects storage.
  return window.__consentFallback ?? value;
}

function writeSharedCookie(value: StoredConsent) {
  try {
    document.cookie = buildSharedConsentCookie(value, window.location.hostname, window.location.protocol === "https:");
  } catch {
    // Cookies blocked: the localStorage mirror is the fallback.
  }
}

/** Stores a choice: shared cookie, this host's cookie (read server-side) and the localStorage mirror. */
export function writeStoredConsent(value: StoredConsent) {
  if (typeof window === "undefined") return;
  delete window.__consentFallback;
  writeSharedCookie(value);
  try {
    document.cookie = `${CONSENT_KEY}=${value}; ${COOKIE_ATTRIBUTES}`;
  } catch {}
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // localStorage blocked (private browsing mode): the cookies are enough.
  }
  const stored = readStoredConsentValue();
  // A rejected acceptance must never override a persisted refusal.
  if (!stored || (stored !== value && value !== "accepted")) window.__consentFallback = value;
  window.__applyConsent?.(window.__consentFallback ?? stored ?? value);
}

export function readConsentChoice(): ConsentChoice | null {
  return normaliseStoredConsent(readStoredConsentValue());
}

/**
 * GA client id ("<a>.<b>") from a `document.cookie` string ("_ga=GA1.1.<a>.<b>").
 * Used to join a lead sent by the visitor back to GA acquisition data.
 *
 * Returned whenever a valid _ga cookie exists and the stored choice is not a
 * refusal (undecided visitors carry one: the default grants analytics
 * storage). A refusal always wins, even over a leftover cookie from an
 * earlier "accept".
 */
export function gaClientIdFromCookies(
  cookies: string,
  choice: ConsentChoice | null
): string | undefined {
  if (choice === "refused") return undefined;
  const raw = cookies
    .split(";")
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith("_ga="))
    ?.slice("_ga=".length);
  if (!raw) return undefined;
  const parts = raw.split(".");
  if (parts.length < 4) return undefined;
  const clientId = parts.slice(-2).join(".");
  return /^\d+\.\d+$/.test(clientId) ? clientId : undefined;
}

const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/;

export function isValidMeasurementId(id: string | undefined | null): id is string {
  return typeof id === "string" && MEASUREMENT_ID_PATTERN.test(id);
}

const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{4,12}$/;
export const GTM_DATA_LAYER = "gtmDataLayer";

/**
 * Internal traffic (Sam, tests), same rule as guide-assurance.ch: opening any
 * page with ?interne=1 marks the device (localStorage), ?interne=0 clears it.
 * A marked device loads neither gtag.js/GA4, GTM, PostHog nor the OpenAI
 * pixel, so its visits never count. PostHog is also skipped on local hosts
 * (localhost, 127.0.0.1): dev sessions never reach the project.
 * INTERNAL_FLAG_SNIPPET runs first in the inline bootstrap below, before any
 * library is injected; isInternalTraffic is the client-side check.
 */
export const INTERNAL_KEY = "mesure-interne";

export const INTERNAL_FLAG_SNIPPET =
  "try{var iq=new URLSearchParams(location.search).get('interne');if(iq==='1')window.__mesureInterne=true;var ls=window.localStorage;" +
  `if(iq==='1')ls.setItem('${INTERNAL_KEY}','1');else if(iq==='0')ls.removeItem('${INTERNAL_KEY}');` +
  `else if(ls.getItem('${INTERNAL_KEY}')==='1')window.__mesureInterne=true;}catch(e){}`;

/** ?interne=1 → on, ?interne=0 → off, otherwise the stored flag. */
export function internalFlag(param: string | null, stored: string | null): boolean {
  if (param === "1") return true;
  if (param === "0") return false;
  return stored === "1";
}

export function isLocalHost(hostname: string): boolean {
  const h = (hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "0.0.0.0" || h === "::1";
}

/** Client check, same logic as the snippet (also applies ?interne= reached by client-side navigation). */
export function isInternalTraffic(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __mesureInterne?: boolean };
  let param: string | null = null;
  try {
    param = new URLSearchParams(window.location.search).get("interne");
    if (param === "1") window.localStorage.setItem(INTERNAL_KEY, "1");
    else if (param === "0") window.localStorage.removeItem(INTERNAL_KEY);
    const on = internalFlag(param, window.localStorage.getItem(INTERNAL_KEY));
    w.__mesureInterne = on;
    return on;
  } catch {
    // Storage unavailable: the URL parameter still counts for this page.
    if (param === "1") w.__mesureInterne = true;
    return param === "1" || (param !== "0" && Boolean(w.__mesureInterne));
  }
}

/** PostHog stays off for internal devices and on local hosts. */
export function isPostHogBlocked(): boolean {
  if (typeof window === "undefined") return true;
  return isInternalTraffic() || isLocalHost(window.location.hostname);
}

/**
 * Inline script for the root layout. Runs before any gtag 'js'/'config' or
 * event: the defaults (CONSENT_DEFAULT_RULES, most specific region first),
 * then the stored choice as an update, the AI-assistant referrer as
 * ai_source, then gtag.js (GA4) and gtm.js are injected after the load event,
 * at the first gesture (or 8 s later), in idle time, unless the visitor
 * refused ('minimal' or 'declined'): then nothing loads, no Google request at
 * all. A refusal after the scripts loaded stops every further hit on the page.
 *
 * GTM runs on its own layer (GTM_DATA_LAYER); the same consent defaults and
 * the stored choice are pushed there too, before gtm.js.
 */
export function buildConsentBootstrap(measurementId: string, gtmId?: string): string {
  if (!isValidMeasurementId(measurementId)) {
    throw new Error(`Invalid GA4 measurement id: ${measurementId}`);
  }
  const gtm = gtmId && GTM_ID_PATTERN.test(gtmId) ? gtmId : null;
  const denied = consentStateFor(false);
  const granted = consentStateFor(true);
  const id = JSON.stringify(measurementId);
  const key = JSON.stringify(CONSENT_KEY);
  const layer = JSON.stringify(GTM_DATA_LAYER);
  return [
    "(function(){",
    INTERNAL_FLAG_SNIPPET,
    "window.dataLayer=window.dataLayer||[];",
    "function gtag(){window.dataLayer.push(arguments);}",
    "window.gtag=gtag;",
    `var g=window[${layer}]=window[${layer}]||[];`,
    "function gt(){g.push(arguments);}",
    "function both(){gtag.apply(null,arguments);gt.apply(null,arguments);}",
    ...CONSENT_DEFAULT_RULES.map((rule) => {
      const state: Record<string, unknown> = { ...consentStateFor(rule.granted) };
      if (rule.region) state.region = rule.region;
      if (rule.waitForUpdate) state.wait_for_update = rule.waitForUpdate;
      return `both('consent','default',${JSON.stringify(state)});`;
    }),
    "both('set','ads_data_redaction',true);",
    // Same rule as pickStoredConsent: the cookie wins, localStorage only
    // counts where cookies cannot be stored.
    "function stored(){var c=null,l=null,k=null,ce=true;",
    "function ok(v){return v==='accepted'||v==='minimal'||v==='declined';}",
    `try{l=window.localStorage.getItem(${key});}catch(e){}`,
    `try{var m=document.cookie.match(/(?:^|; )${CONSENT_KEY}=([^;]*)/);if(m)c=m[1];var n=document.cookie.match(/(?:^|; )${SHARED_CONSENT_COOKIE}=([^;]*)/);if(n)k=n[1];}catch(e){}`,
    "try{ce=navigator.cookieEnabled!==false;}catch(e){}",
    "return ok(k)?k:ok(c)?c:!ce&&ok(l)?l:null;}",
    "var c=stored();",
    // A visitor who already chose: the server-rendered cookie banner stays
    // hidden until React confirms the stored choice (no flash, and the banner
    // text is no longer the first large paint of the page).
    "if(c){try{document.documentElement.setAttribute('data-consent-stored','');}catch(e){}}",
    `var yes=${JSON.stringify(granted)},no=${JSON.stringify(denied)};`,
    "if(c)both('consent','update',c==='accepted'?yes:no);",
    // Client-side consent (same rule as hasEffectiveConsent) only decides
    // whether ai_source may be kept in sessionStorage.
    `var okc=c==='accepted'||(c===null&&${JSON.stringify(defaultGrantedClientSide())});`,
    // AI assistant referrer (fixed label only) as event param + user property.
    `var A=${JSON.stringify(AI_SOURCES)};`,
    "function mh(h){h=(h||'').toLowerCase().replace(/^www\\./,'');if(!h)return null;for(var i=0;i<A.length;i++){if(h===A[i][0]||h.slice(-A[i][0].length-1)==='.'+A[i][0])return A[i][1];}return null;}",
    `var ai=null;try{ai=window.sessionStorage.getItem(${JSON.stringify(AI_SOURCE_KEY)});}catch(e){}`,
    "if(!ai){var rh='';try{rh=new URL(document.referrer).hostname;}catch(e){}ai=mh(rh);",
    "if(!ai){var us='';try{us=(new URLSearchParams(location.search).get('utm_source')||'').toLowerCase();}catch(e){}ai=mh(us);if(!ai){for(var j=0;j<A.length;j++){if(A[j][1]===us){ai=us;break;}}}}",
    `if(ai&&okc){try{window.sessionStorage.setItem(${JSON.stringify(AI_SOURCE_KEY)},ai);}catch(e){}}}`,
    // One decision path for capture, hydrated settings and storage events.
    // Both Google queues can still hold attribution until their own script runs.
    "var gaReady=false,gtmReady=false,source={ai_source:ai};",
    "function scrub(q){for(var i=q.length-1;i>=0;i--){var x=q[i];if(!x)continue;",
    "if(x[0]==='event'||x.event||x.ai_source||(x[0]==='set'&&((x[1]&&x[1].ai_source)||(x[2]&&x[2].ai_source))))q.splice(i,1);}}",
    "function refuse(){delete window.__aiSource;source.ai_source=null;",
    `try{window.sessionStorage.removeItem('${AI_SOURCE_KEY}');}catch(e){}`,
    "try{window.sessionStorage.removeItem('leadAttribution');}catch(e){}",
    "if(!gaReady)scrub(window.dataLayer);if(!gtmReady)scrub(g);}",
    "if(!okc)refuse();",
    "if(ai&&okc){window.__aiSource=ai;gtag('set','user_properties',source);gtag('set',source);g.push(source);}",
    "function apply(v){c=v;var accepted=v==='accepted';if(!accepted)refuse();",
    "if(window.__stopEarlyConsent){stop();document.documentElement.setAttribute('data-consent-stored','');}",
    "both('consent','update',accepted?yes:no);",
    // Accepted later on the page: load the scripts then, once (after the page load).
    "if(accepted&&document.readyState==='complete')idle();",
    "if(!accepted){gtag('set','user_properties',{ai_source:null});gtag('set',{ai_source:null});g.push({ai_source:undefined});}",
    // Refused after the scripts loaded on this page: GA's opt-out flag, and
    // both queues stop forwarding anything, so no further hit leaves the page.
    `if(accepted){delete window['ga-disable-'+${id}];}else{window['ga-disable-'+${id}]=true;`,
    "if(loaded){var n=function(){return 0;};try{window.dataLayer.push=n;}catch(e){}try{g.push=n;}catch(e){}}}",
    "window.dispatchEvent(new CustomEvent('cookie-consent-changed',{detail:v}));}",
    "window.__applyConsent=apply;",
    // A refusal mirrored by another tab also wins over an unwritable acceptance cookie.
    `window.addEventListener('storage',function(e){if(e.key!==${key})return;var v=stored();`,
    "if(e.newValue==='minimal'||e.newValue==='declined'){if(v!==e.newValue)window.__consentFallback=e.newValue;else delete window.__consentFallback;v=e.newValue;}",
    "else if(window.__consentFallback&&window.__consentFallback!=='accepted')return;",
    "else delete window.__consentFallback;if(v)apply(v);});",
    // Only the two SSR buttons. Capture before React can replay the click.
    // CookieConsent removes the listener synchronously on mount.
    "function stop(){window.removeEventListener('click',choose,true);delete window.__stopEarlyConsent;}",
    "function choose(e){",
    "var b=e.target.closest&&e.target.closest('.cookie-banner-prehydration button[data-consent]'),v=b&&b.getAttribute('data-consent');",
    "if(v!=='accepted'&&v!=='minimal')return;",
    "e.stopPropagation();",
    `var cookie=v+'; ${COOKIE_ATTRIBUTES}';`,
    `try{document.cookie='${SHARED_CONSENT_COOKIE}='+cookie+(/(^|\\.)ark-fid\\.ch$/i.test(location.hostname)?'; Domain=${SHARED_CONSENT_DOMAIN}':'')+(location.protocol==='https:'?'; Secure':'');}catch(e){}`,
    `try{document.cookie='${CONSENT_KEY}='+cookie;}catch(e){}`,
    `try{window.localStorage.setItem(${key},v);}catch(e){}`,
    "var saved=stored();if(!saved||(saved!==v&&v!=='accepted'))window.__consentFallback=v;",
    "apply(window.__consentFallback||saved||v);}",
    "if(!c){window.__stopEarlyConsent=stop;window.addEventListener('click',choose,true);}",
    // Recheck at each load, even if the cookie changed without a storage event.
    // Capture the nonce now, before document.currentScript disappears.
    "var cs=document.currentScript,nn=cs&&cs.nonce;",
    "function add(src,ready){var s=document.createElement('script');s.async=true;s.src=src;if(nn)s.nonce=nn;",
    "s.onload=function(){var v=window.__consentFallback||stored();if(v&&v!==c)apply(v);ready();};",
    "(document.head||document.documentElement).appendChild(s);}",
    // After a refusal ('minimal' or 'declined') no Google script loads, so no
    // cookieless pings either. Undecided or accepted: the scripts load, once.
    "var loaded=false;",
    "function ld(){if(window.__mesureInterne||loaded||(c&&c!=='accepted'))return;loaded=true;",
    `add('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(${id}),function(){gaReady=true;gtag('js',new Date());gtag('config',${id});});`,
    ...(gtm
      ? [
          `add('https://www.googletagmanager.com/gtm.js?id='+${JSON.stringify(gtm)}+'&l='+${layer},function(){gtmReady=true;g.push({'gtm.start':new Date().getTime(),event:'gtm.js'});});`,
        ]
      : []),
    "}",
    "function idle(){if(typeof window.requestIdleCallback==='function'){window.requestIdleCallback(ld,{timeout:3000});}else{setTimeout(ld,1);}}",
    // After load: first gesture, or 8 s without one (same rule as src/lib/first-interaction.ts).
    "var E=['pointerdown','keydown','scroll','touchstart','mousemove'],gone=false;",
    "function go(){if(gone)return;gone=true;for(var i=0;i<E.length;i++){window.removeEventListener(E[i],go,true);}idle();}",
    "function arm(){for(var i=0;i<E.length;i++){window.addEventListener(E[i],go,{capture:true,passive:true});}setTimeout(go,8000);}",
    // Internal device (?interne=1): gtag.js and gtm.js never load.
    "if(!window.__mesureInterne){if(document.readyState==='complete'){arm();}else{window.addEventListener('load',arm,{once:true});}}",
    "})();",
  ].join("");
}
