import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { ATTRIBUTION_STORAGE_KEY, getAnalyticsAttribution, getAttributionPayload } from "./attribution.ts";

import {
  CONSENT_DEFAULT_RULES,
  buildConsentBootstrap,
  consentStateFor,
  hasEffectiveConsent,
  readStoredConsentValue,
  writeStoredConsent,
  detectAiSource,
  effectiveConsent,
  pickStoredConsent,
  refusedInCookieHeader,
  buildSharedConsentCookie,
  sharedConsentDomain,
  normaliseStoredConsent,
  gaClientIdFromCookies,
  internalFlag,
  isLocalHost,
} from "./consent-mode.ts";

function runBootstrap(opts: {
  stored?: string;
  internal?: string;
  storageThrows?: boolean;
  cookie?: string;
  rejectWrites?: boolean;
  nonce?: string;
  cookiesEnabled?: boolean;
  /** Document state when the bootstrap runs; "complete" by default. */
  readyState?: string;
  /** Leaves the load listener and idle callbacks pending (see deferral test). */
  hold?: boolean;
  referrer?: string;
  search?: string;
  gtmId?: string;
  session?: Record<string, string>;
  choice?: string;
  hydrated?: boolean;
}) {
  const writes: string[] = [];
  const changes: string[] = [];
  let hidden = false;
  let storage: ((event: unknown) => void) | undefined;
  let click: ((e: unknown) => void) | undefined;
  const loadListeners: (() => void)[] = [];
  const gestureListeners: (() => void)[] = [];
  const timers: number[] = [];
  const idleQueue: (() => void)[] = [];
  const idleOptions: unknown[] = [];
  const dataLayer: unknown[] = [];
  const scripts: { src: string; nonce?: string; onload?: () => void }[] = [];
  const head = {
    setAttribute: (name: string) => { hidden = name === "data-consent-stored"; },
    appendChild: (el: { src: string; nonce?: string }) => scripts.push(el),
  };
  const sandbox = {
    window: {
      addEventListener: (type: string, fn: () => void, capture: boolean) => {
        if (type === "storage") storage = fn;
        if (type === "click" && capture) click = fn;
        if (type === "load") loadListeners.push(fn);
        else if (type === "pointerdown") gestureListeners.push(fn);
      },
      removeEventListener: (type: string, fn: () => void, capture: boolean) => {
        if (type === "click" && fn === click && capture) click = undefined;
      },
      dispatchEvent: (event: CustomEvent) => {
        if (event.type === "cookie-consent-changed") changes.push(event.detail);
      },
      requestIdleCallback: (fn: () => void, options: unknown) => {
        idleOptions.push(options);
        idleQueue.push(fn);
      },
    } as Record<string, unknown>,
    document: {
      get cookie() {
        return [opts.cookie, ...writes.map(s => s.split(";")[0])].filter(Boolean).join("; ");
      },
      set cookie(value: string) {
        if (!opts.rejectWrites && opts.cookiesEnabled !== false) writes.push(value);
      },
      head,
      documentElement: head,
      readyState: opts.readyState ?? "complete",
      currentScript: opts.nonce ? { nonce: opts.nonce } : null,
      createElement: () => ({ src: "", async: false }),
    },
    navigator: { cookieEnabled: opts.cookiesEnabled !== false },
    location: { search: opts.search || "", hostname: "www.ark-fid.ch", protocol: "https:" },
    CustomEvent,
    URL,
    URLSearchParams,
    Date,
    encodeURIComponent,
    setTimeout: (_fn: () => void, ms: number) => timers.push(ms),
  };
  (sandbox.document as Record<string, unknown>).referrer = opts.referrer || "";
  const session: Record<string, string> = { ...(opts.session || {}) };
  sandbox.window.sessionStorage = {
    getItem: (k: string) => (k in session ? session[k] : null),
    setItem: (k: string, v: string) => {
      session[k] = String(v);
    },
    removeItem: (k: string) => {
      delete session[k];
    },
  };
  sandbox.window.location = sandbox.location;
  sandbox.window.dataLayer = dataLayer;
  const local: Record<string, string> = opts.internal ? { "mesure-interne": opts.internal } : {};
  const boom = () => {
    throw new Error("storage blocked");
  };
  sandbox.window.localStorage = opts.storageThrows ? { getItem: boom, setItem: boom, removeItem: boom } : {
    getItem: (k: string) => (k in local ? local[k] : opts.stored === undefined ? null : opts.stored),
    setItem: (k: string, v: string) => {
      local[k] = String(v);
    },
    removeItem: (k: string) => {
      delete local[k];
    },
  };
  vm.runInNewContext(buildConsentBootstrap("G-TEST1234", opts.gtmId), sandbox);
  if (opts.hydrated) (sandbox.window.__stopEarlyConsent as () => void)();
  let stopped = 0;
  const tap = (value: string) => {
    const target = { closest: () => ({ getAttribute: () => value }) };
    // Two taps on the SSR node must produce a single decision.
    for (let i = 0; i < 2; i++) click?.({ target, stopPropagation: () => stopped++ });
  };
  if (opts.choice) tap(opts.choice);
  const execute = () => scripts.forEach(script => script.onload?.());
  const fireLoad = () => loadListeners.splice(0).forEach((fn) => fn());
  const fireGesture = () => gestureListeners.splice(0).forEach((fn) => fn());
  const flushIdle = () => idleQueue.splice(0).forEach((fn) => fn());
  if (!opts.hold) {
    fireLoad();
    fireGesture();
    flushIdle();
    execute();
  }
  // Normalise objects created inside the vm realm.
  return {
    tap, execute, crossTab: (newValue: string) => storage?.({ key: "cookieConsent", newValue }),
    writes, changes, hidden, stopped, document: sandbox.document,
    get calls() { return JSON.parse(
      JSON.stringify(dataLayer.map((entry) => Array.from(entry as ArrayLike<unknown>))),
    ) as unknown[][]; },
    get gtmCalls() { return JSON.parse(
      JSON.stringify(
        ((sandbox.window.gtmDataLayer as unknown[]) || []).map((entry) =>
          entry && typeof entry === "object" && "length" in (entry as object) ? Array.from(entry as ArrayLike<unknown>) : entry,
        ),
      ),
    ) as unknown[]; },
    scripts,
    session,
    local,
    win: sandbox.window,
    fireLoad,
    fireGesture,
    flushIdle,
    idleOptions,
    timers,
  };
}

function withBrowser(run: ReturnType<typeof runBootstrap>, check: () => void) {
  Object.assign(globalThis, { window: run.win, document: run.document });
  try {
    check();
  } finally {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  }
}

for (const choice of ["accepted", "minimal"] as const) {
  test(`early ${choice} tap survives hydration and updates each consent layer once`, () => {
    const run = runBootstrap({ choice, hold: true, session: { ai_source: "claude", [ATTRIBUTION_STORAGE_KEY]: "previous" } });
    assert.equal(run.hidden, true);
    assert.equal(run.stopped, 1);
    assert.deepEqual(run.changes, [choice]);
    assert.equal(run.local.cookieConsent, choice);
    assert.deepEqual(run.writes, [
      buildSharedConsentCookie(choice, "www.ark-fid.ch", true),
      `cookieConsent=${choice}; Path=/; Max-Age=31536000; SameSite=Lax`,
    ]);
    assert.equal(run.win.__consentFallback, undefined);
    const accepted = choice === "accepted";
    for (const layer of [run.calls, run.gtmCalls]) {
      const updates = layer.filter(c => Array.isArray(c) && c[0] === "consent" && c[1] === "update");
      assert.deepEqual(updates, [["consent", "update", consentStateFor(accepted)]]);
      if (!accepted) assert.doesNotMatch(JSON.stringify(layer), /claude/);
    }
    assert.ok(!run.calls.some(c => c[0] === "config"));
    assert.equal(run.win.__aiSource, accepted ? "claude" : undefined);
    if (!accepted) assert.deepEqual(run.session, {});
    assert.equal(run.scripts.length, 0);
    withBrowser(run, () => {
      assert.equal(readStoredConsentValue(), choice);
      assert.equal(hasEffectiveConsent(), accepted);
      if (!accepted) {
        assert.deepEqual(getAnalyticsAttribution(hasEffectiveConsent()), {});
        assert.equal(getAttributionPayload(hasEffectiveConsent()), undefined);
      }
    });
  });
}

test("refusal survives blocked storage for this page, including later settings changes", () => {
  const blocked = runBootstrap({ choice: "minimal", cookiesEnabled: false, storageThrows: true });
  assert.equal(blocked.hidden, true);
  withBrowser(blocked, () => {
    assert.equal(readStoredConsentValue(), "minimal");
    assert.equal(hasEffectiveConsent(), false);
    writeStoredConsent("accepted");
    assert.equal(hasEffectiveConsent(), true);
    writeStoredConsent("minimal");
    assert.equal(hasEffectiveConsent(), false);
  });
});

test("the early listener ignores invalid choices and yields to React on mount", () => {
  for (const run of [runBootstrap({ hydrated: true, choice: "accepted" }), runBootstrap({ choice: "invalid" })]) {
    assert.deepEqual(run.writes, []);
    assert.deepEqual(run.changes, []);
    assert.equal(run.stopped, 0);
  }
});

test("bootstrap grants all four signals by default, everywhere, before js/config", () => {
  const { calls, scripts: none } = runBootstrap({});
  // No Google request before a choice: nothing loads while undecided.
  assert.equal(none.length, 0);
  const commands = calls.map((c) => `${c[0]}:${c[1]}`);
  assert.equal(CONSENT_DEFAULT_RULES.length, 1);
  assert.deepEqual(commands.slice(0, 1), ["consent:default"]);
  const state = calls[0][2] as Record<string, unknown>;
  assert.equal(state.region, undefined);
  for (const key of ["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization"]) {
    assert.equal(state[key], "granted", key);
  }
  // undecided: no update (ignoring the banner = accepting)
  assert.equal(commands.includes("consent:update"), false);
  const accepted = runBootstrap({ cookie: "ark_consent=accepted" });
  const scripts = accepted.scripts;
  const jsIndex = accepted.calls.findIndex((c) => c[0] === "js");
  const configIndex = accepted.calls.map((c) => `${c[0]}:${c[1]}`).indexOf("config:G-TEST1234");
  assert.ok(jsIndex > 0 && configIndex > jsIndex);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, "https://www.googletagmanager.com/gtag/js?id=G-TEST1234");
});

test("bootstrap always loads gtm.js on its own layer with the same consent defaults", () => {
  const run = runBootstrap({ cookie: "ark_consent=accepted", gtmId: "GTM-ABCD123", readyState: "loading", hold: true });
  assert.equal(run.scripts.length, 0, "nothing before load + idle");
  const firstGtm = run.gtmCalls[0] as unknown[];
  assert.deepEqual(firstGtm.slice(0, 2), ["consent", "default"]);
  assert.equal((firstGtm[2] as Record<string, unknown>).ad_personalization, "granted");
  run.fireLoad();
  run.fireGesture();
  run.flushIdle();
  assert.deepEqual(
    run.scripts.map((s) => s.src),
    [
      "https://www.googletagmanager.com/gtag/js?id=G-TEST1234",
      "https://www.googletagmanager.com/gtm.js?id=GTM-ABCD123&l=gtmDataLayer",
    ],
  );
  run.execute();
  const layer = (run.win.gtmDataLayer as unknown[]).map((e) => JSON.parse(JSON.stringify(e)));
  assert.ok(layer.some((e) => e && e.event === "gtm.js"));
});

test("a stored refusal reaches the GTM layer too", () => {
  const run = runBootstrap({ gtmId: "GTM-ABCD123", cookie: "cookieConsent=minimal" });
  const update = (run.gtmCalls as unknown[][]).find((c) => Array.isArray(c) && c[0] === "consent" && c[1] === "update");
  assert.equal((update?.[2] as Record<string, unknown>).ad_storage, "denied");
});

test("bootstrap ignores an invalid GTM id", () => {
  const run = runBootstrap({ cookie: "ark_consent=accepted", gtmId: "GTM-1');x(//" });
  assert.equal(run.scripts.length, 1);
});

test("effective consent: granted unless refused", () => {
  assert.equal(effectiveConsent(null), true);
  assert.equal(effectiveConsent("accepted"), true);
  assert.equal(effectiveConsent("refused"), false);
  // A future regional opt-in rule only needs a different default.
  assert.equal(effectiveConsent(null, false), false);
  assert.equal(effectiveConsent("accepted", false), true);
});

test("AI assistant referrers map to fixed labels", () => {
  assert.equal(detectAiSource("https://chatgpt.com/", null), "chatgpt");
  assert.equal(detectAiSource("https://www.perplexity.ai/search?q=x", null), "perplexity");
  assert.equal(detectAiSource("https://claude.ai/chat/123", null), "claude");
  assert.equal(detectAiSource("https://copilot.microsoft.com/", null), "copilot");
  assert.equal(detectAiSource("https://gemini.google.com/app", null), "gemini");
  assert.equal(detectAiSource("https://www.google.com/", null), null);
  assert.equal(detectAiSource("https://notclaude.ai/", null), null);
  assert.equal(detectAiSource("", "chatgpt.com"), "chatgpt");
  assert.equal(detectAiSource(null, "Perplexity"), "perplexity");
  assert.equal(detectAiSource(null, "newsletter"), null);
  assert.equal(detectAiSource("not a url", null), null);
});

test("bootstrap sets ai_source as event param and user property before config", () => {
  const run = runBootstrap({ cookie: "ark_consent=accepted", referrer: "https://chatgpt.com/c/abc" });
  const setUser = run.calls.findIndex((c) => c[0] === "set" && c[1] === "user_properties");
  const configIndex = run.calls.findIndex((c) => c[0] === "config");
  assert.ok(setUser >= 0 && setUser < configIndex);
  assert.deepEqual(run.calls[setUser][2], { ai_source: "chatgpt" });
  assert.ok(run.calls.some((c) => c[0] === "set" && JSON.stringify(c[1]) === JSON.stringify({ ai_source: "chatgpt" })));
  assert.equal(run.session.ai_source, "chatgpt");
  assert.equal(run.win.__aiSource, "chatgpt");
  const utm = runBootstrap({ search: "?utm_source=perplexity.ai" });
  assert.equal(utm.win.__aiSource, "perplexity");
  const kept = runBootstrap({ session: { ai_source: "claude" } });
  assert.equal(kept.win.__aiSource, "claude");
  const refused = runBootstrap({ referrer: "https://claude.ai/", cookie: "cookieConsent=minimal" });
  assert.equal(refused.session.ai_source, undefined, "no storage after a refusal");
  assert.equal(refused.win.__aiSource, undefined, "no AI source after a refusal");
  assert.equal(refused.calls.some((c) => c[0] === "set" && JSON.stringify(c).includes("ai_source")), false);
  const refusedLater = runBootstrap({ session: { ai_source: "claude" }, cookie: "cookieConsent=minimal" });
  assert.equal(refusedLater.session.ai_source, undefined, "earlier copy wiped after a refusal");
  assert.equal(refusedLater.win.__aiSource, undefined);
  const none = runBootstrap({ referrer: "https://www.google.com/" });
  assert.equal(none.calls.some((c) => c[0] === "set" && c[1] === "user_properties"), false);
});

test("bootstrap defers config until gtag.js is ready", () => {
  const run = runBootstrap({ cookie: "ark_consent=accepted", readyState: "loading", hold: true, nonce: "abc" });
  const commands = run.calls.map((c) => `${c[0]}:${c[1]}`);
  assert.deepEqual(commands.slice(0, 1), ["consent:default"]);
  assert.ok(!commands.includes("config:G-TEST1234"));
  assert.equal(run.scripts.length, 0, "no script before the load event");
  run.fireLoad();
  assert.equal(run.scripts.length, 0, "no script before the first gesture");
  assert.deepEqual(run.timers, [8000], "fallback after 8 s without a gesture");
  run.fireGesture();
  assert.equal(run.scripts.length, 0, "no script before idle time");
  assert.deepEqual(JSON.parse(JSON.stringify(run.idleOptions)), [{ timeout: 3000 }]);
  run.flushIdle();
  assert.equal(run.scripts.length, 1);
  assert.equal(run.scripts[0].src, "https://www.googletagmanager.com/gtag/js?id=G-TEST1234");
  assert.equal(run.scripts[0].nonce, "abc", "nonce captured before the deferral");
});

test("bootstrap applies a stored acceptance as an update without region", () => {
  const { calls } = runBootstrap({ cookie: "cookieConsent=accepted" });
  const update = calls.find((c) => c[0] === "consent" && c[1] === "update");
  assert.ok(update);
  const state = update[2] as Record<string, unknown>;
  assert.equal(state.region, undefined);
  assert.equal(state.analytics_storage, "granted");
  assert.equal(state.ad_storage, "granted");
  assert.equal(state.ad_user_data, "granted");
  assert.equal(state.ad_personalization, "granted");
  const updateIndex = calls.indexOf(update);
  const configIndex = calls.findIndex((c) => c[0] === "config");
  assert.ok(updateIndex < configIndex);
});

for (const legacy of ["minimal", "declined"]) {
  test(`bootstrap treats legacy "${legacy}" as refused (all denied)`, () => {
    const { calls } = runBootstrap({ cookie: `cookieConsent=${legacy}` });
    const update = calls.find((c) => c[0] === "consent" && c[1] === "update");
    assert.ok(update);
    const state = update[2] as Record<string, unknown>;
    for (const key of ["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization"]) {
      assert.equal(state[key], "denied");
    }
  });
}

test("bootstrap reads the consent cookie and forwards the nonce", () => {
  const { calls, scripts } = runBootstrap({
    cookie: "foo=1; cookieConsent=accepted",
    nonce: "abc123",
  });
  const update = calls.find((c) => c[0] === "consent" && c[1] === "update");
  assert.equal((update?.[2] as Record<string, unknown>).analytics_storage, "granted");
  assert.equal(scripts[0].nonce, "abc123");
});

test("bootstrap rejects unsafe measurement ids", () => {
  assert.throws(() => buildConsentBootstrap("G-1');alert(1);//"));
});

test("normaliseStoredConsent maps old and new values", () => {
  assert.equal(normaliseStoredConsent("accepted"), "accepted");
  assert.equal(normaliseStoredConsent("minimal"), "refused");
  assert.equal(normaliseStoredConsent("declined"), "refused");
  assert.equal(normaliseStoredConsent("other"), null);
  assert.equal(normaliseStoredConsent(null), null);
});

test("GA client id is read unless the visitor refused", () => {
  const cookies = "foo=1; _ga=GA1.1.1194917214.1689149133; _ga_ABC=GS1.1.x";
  assert.equal(gaClientIdFromCookies(cookies, "accepted"), "1194917214.1689149133");
  // Undecided: the default grants analytics storage.
  assert.equal(gaClientIdFromCookies(cookies, null), "1194917214.1689149133");
  assert.equal(gaClientIdFromCookies(cookies, "refused"), undefined);
  assert.equal(gaClientIdFromCookies("foo=1", null), undefined);
  assert.equal(gaClientIdFromCookies("_ga=GA1.1.abc.def", null), undefined);
  assert.equal(gaClientIdFromCookies("_ga_ABC=GS1.1.1.2", null), undefined);
});

test("cookie is authoritative; localStorage only counts without cookies", () => {
  // Invalid local value never hides a valid cookie (e.g. a refusal).
  assert.equal(pickStoredConsent("garbage", "minimal", true), "minimal");
  assert.equal(pickStoredConsent("accepted", "declined", true), "declined");
  // Cookie expired (12 months) while localStorage remains: undecided again.
  assert.equal(pickStoredConsent("accepted", null, true), null);
  // Cookies blocked: the localStorage entry is the only store.
  assert.equal(pickStoredConsent("declined", null, false), "declined");
  assert.equal(pickStoredConsent("garbage", null, false), null);
});

test("the cookie shared by all ark-fid.ch hosts wins over this host's cookie", () => {
  assert.equal(pickStoredConsent(null, "accepted", true, "minimal"), "minimal");
  assert.equal(pickStoredConsent(null, "accepted", true, "garbage"), "accepted");
  assert.equal(pickStoredConsent("accepted", null, false, "declined"), "declined");
  assert.equal(pickStoredConsent("accepted", null, true, null), null);
});

test("shared cookie is scoped to .ark-fid.ch only", () => {
  assert.equal(sharedConsentDomain("tax.ark-fid.ch"), ".ark-fid.ch");
  assert.equal(sharedConsentDomain("ark-fid.ch"), ".ark-fid.ch");
  assert.equal(sharedConsentDomain("evil-ark-fid.ch"), null);
  assert.equal(sharedConsentDomain("localhost"), null);
  assert.match(buildSharedConsentCookie("accepted", "lba.ark-fid.ch", true), /^ark_consent=accepted; Path=\/; Max-Age=31536000; SameSite=Lax; Domain=\.ark-fid\.ch; Secure$/);
  assert.doesNotMatch(buildSharedConsentCookie("minimal", "localhost", false), /Domain|Secure/);
});

test("bootstrap reads the shared cookie first", () => {
  const run = runBootstrap({ cookie: "cookieConsent=accepted; ark_consent=minimal" });
  const update = run.calls.find((c) => c[0] === "consent" && c[1] === "update");
  assert.equal((update?.[2] as Record<string, unknown>).analytics_storage, "denied");
  const invalid = runBootstrap({ cookie: "ark_consent=x; cookieConsent=accepted" });
  const accepted = invalid.calls.find((c) => c[0] === "consent" && c[1] === "update");
  assert.equal((accepted?.[2] as Record<string, unknown>).analytics_storage, "granted");
});

test("bootstrap follows the same storage rule", () => {
  const refused = runBootstrap({ stored: "garbage", cookie: "cookieConsent=minimal" });
  const update = refused.calls.find((c) => c[0] === "consent" && c[1] === "update");
  assert.equal((update?.[2] as Record<string, unknown>).analytics_storage, "denied");
  const expired = runBootstrap({ stored: "accepted" });
  assert.equal(expired.calls.some((c) => c[0] === "consent" && c[1] === "update"), false);
  const noCookies = runBootstrap({ stored: "accepted", cookiesEnabled: false });
  const local = noCookies.calls.find((c) => c[0] === "consent" && c[1] === "update");
  assert.equal((local?.[2] as Record<string, unknown>).analytics_storage, "granted");
});

test("internal traffic: ?interne=1 marks the device, ?interne=0 clears it, local hosts are detected", () => {
  assert.equal(internalFlag("1", null), true);
  assert.equal(internalFlag(null, "1"), true);
  assert.equal(internalFlag("0", "1"), false);
  assert.equal(internalFlag(null, null), false);
  assert.equal(internalFlag("yes", null), false);
  for (const h of ["localhost", "LOCALHOST:5055", "127.0.0.1", "[::1]", "app.localhost"]) assert.equal(isLocalHost(h.split(/:(?=\d+$)/)[0]), true, h);
  for (const h of ["ark-fid.ch", "houle.ai", "localhost.example.com", ""]) assert.equal(isLocalHost(h), false, h);
});

test("bootstrap: an internal device loads neither gtag.js nor gtm.js", () => {
  const marked = runBootstrap({ search: "?interne=1", gtmId: "GTM-P6QT792D" });
  assert.equal(marked.scripts.length, 0);
  assert.equal(marked.local["mesure-interne"], "1");
  assert.equal(marked.win.__mesureInterne, true);
  const remembered = runBootstrap({ internal: "1", gtmId: "GTM-P6QT792D" });
  assert.equal(remembered.scripts.length, 0);
  const cleared = runBootstrap({ cookie: "ark_consent=accepted", internal: "1", search: "?interne=0", gtmId: "GTM-P6QT792D" });
  assert.equal(cleared.scripts.length, 2);
  assert.equal("mesure-interne" in cleared.local, false);
  assert.equal(runBootstrap({ cookie: "ark_consent=accepted", gtmId: "GTM-P6QT792D" }).scripts.length, 2);
});

test("bootstrap: ?interne=1 counts even without storage, and a flag set before the deferred load wins", () => {
  assert.equal(runBootstrap({ search: "?interne=1", storageThrows: true, gtmId: "GTM-P6QT792D" }).scripts.length, 0);
  const late = runBootstrap({ gtmId: "GTM-P6QT792D", hold: true });
  late.win.__mesureInterne = true;
  late.fireLoad();
  late.fireGesture();
  late.flushIdle();
  assert.equal(late.scripts.length, 0);
});

test("refusedInCookieHeader: refusal read from the request cookies, shared cookie first", () => {
  assert.equal(refusedInCookieHeader(null), false);
  assert.equal(refusedInCookieHeader(""), false);
  assert.equal(refusedInCookieHeader("ark_consent=declined"), true);
  assert.equal(refusedInCookieHeader("cookieConsent=minimal"), true);
  assert.equal(refusedInCookieHeader("cookieConsent=accepted"), false);
  // The shared cookie (latest choice on any ark-fid.ch host) wins over the host cookie.
  assert.equal(refusedInCookieHeader("cookieConsent=declined; ark_consent=accepted"), false);
  assert.equal(refusedInCookieHeader("cookieConsent=accepted; ark_consent=declined"), true);
  assert.equal(refusedInCookieHeader("ark_consent=garbage; cookieConsent=declined"), true);
});

for (const path of ["early", "hydrated", "cross-tab"]) {
  test(path + " refusal after pointerdown and idle precedes both initial events and scrubs both queues", () => {
    const run = runBootstrap({
      hold: true, hydrated: path === "hydrated", gtmId: "GTM-ABCD123", nonce: "test",
      session: { ai_source: "claude", [ATTRIBUTION_STORAGE_KEY]: "previous" },
    });
    run.fireGesture();
    run.flushIdle();
    // Undecided: no Google script, so no request at all.
    assert.equal(run.scripts.length, 0);
    assert.ok(!run.calls.some(c => c[0] === "config"));
    assert.doesNotMatch(JSON.stringify(run.gtmCalls), /gtm\.js/);
    withBrowser(run, () => {
      window.gtag("event", "queued", { ai_source: "claude" });
      window.gtag("set", "user_properties", { ai_source: "previous" });
      window.gtmDataLayer!.push({ ai_source: "previous" });
      window.gtmDataLayer!.push({ event: "queued", utm_source: "previous" });
      if (path === "early") run.tap("minimal");
      else if (path === "hydrated") writeStoredConsent("minimal");
      else run.crossTab("minimal");
      assert.equal(hasEffectiveConsent(), false);
      assert.deepEqual(run.session, {});
      assert.equal(run.win.__aiSource, undefined);
      assert.doesNotMatch(JSON.stringify([run.calls, run.gtmCalls]), /claude|previous/);
      run.fireGesture();
      run.flushIdle();
      assert.equal(run.scripts.length, 0, "a refusal never loads gtag.js or gtm.js");
    });
  });
}

test("readable acceptance cannot defeat a refused write, even when localStorage works", () => {
  const run = runBootstrap({ cookie: "ark_consent=accepted", rejectWrites: true, hold: true });
  withBrowser(run, () => {
    assert.equal(hasEffectiveConsent(), true);
    writeStoredConsent("minimal");
    assert.equal(run.win.__consentFallback, "minimal");
    assert.equal(hasEffectiveConsent(), false);
    run.fireGesture();
    run.flushIdle();
    run.execute();
    assert.equal(hasEffectiveConsent(), false);
    assert.deepEqual(run.calls.filter(c => c[0] === "consent").at(-1)?.[2], consentStateFor(false));
  });
});

test("each loader rechecks changes that arrive without a storage event", () => {
  const run = runBootstrap({ cookie: "cookieConsent=accepted", hold: true, gtmId: "GTM-ABCD123" });
  run.fireGesture();
  run.flushIdle();
  run.scripts[1].onload();
  assert.ok(!run.calls.some(c => c[0] === "config"));
  run.document.cookie = "ark_consent=minimal";
  run.scripts[0].onload();
  const config = run.calls.findIndex(c => c[0] === "config");
  assert.ok(config > 0);
  assert.deepEqual(run.calls.slice(0, config).filter(c => c[0] === "consent").at(-1)?.[2], consentStateFor(false));
});

test("early refusal overrides a newly readable acceptance even if cookies reject the write", () => {
  const opts = { hold: true, rejectWrites: true, cookie: "" };
  const run = runBootstrap(opts);
  opts.cookie = "ark_consent=accepted";
  run.tap("minimal");
  withBrowser(run, () => assert.equal(hasEffectiveConsent(), false));
});

test("no Google script before a choice or after a refusal; a later acceptance loads both once", () => {
  for (const cookie of ["", "ark_consent=minimal", "ark_consent=declined", "cookieConsent=minimal"]) {
    const run = runBootstrap({ cookie, gtmId: "GTM-ABCD123" });
    assert.equal(run.scripts.length, 0, cookie || "undecided");
  }
  const run = runBootstrap({ gtmId: "GTM-ABCD123", hold: true });
  run.fireLoad();
  run.fireGesture();
  run.flushIdle();
  assert.equal(run.scripts.length, 0);
  run.tap("accepted");
  run.flushIdle();
  run.fireGesture();
  run.flushIdle();
  assert.deepEqual(run.scripts.map(s => s.src), [
    "https://www.googletagmanager.com/gtag/js?id=G-TEST1234",
    "https://www.googletagmanager.com/gtm.js?id=GTM-ABCD123&l=gtmDataLayer",
  ]);
  const refused = runBootstrap({ gtmId: "GTM-ABCD123", hold: true });
  refused.fireLoad();
  refused.tap("minimal");
  refused.fireGesture();
  refused.flushIdle();
  assert.equal(refused.scripts.length, 0);
});
