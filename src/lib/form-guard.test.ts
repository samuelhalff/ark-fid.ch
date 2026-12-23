import assert from "node:assert/strict";
import test from "node:test";

import { checkTurnstile, clientIp, createFormGuard, hit, isImpossibleEmailDomain } from "./form-guard.ts";

const req = (headers: Record<string, string> = {}) => new Request("https://ark-fid.ch/api/contact/", { method: "POST", headers });
const quiet = () => {};

test("hit: fixed window allows max then refuses until the window ends", () => {
  const store = new Map();
  for (let i = 0; i < 3; i += 1) assert.equal(hit(store, "a", 3, 1000, 0).allowed, true);
  const refused = hit(store, "a", 3, 1000, 500);
  assert.equal(refused.allowed, false);
  assert.equal(refused.retryAfterMs, 500);
  assert.equal(hit(store, "b", 3, 1000, 500).allowed, true);
  assert.equal(hit(store, "a", 3, 1000, 1000).allowed, true);
});

test("clientIp: the rightmost forwarded entry wins, so a client-sent value cannot choose the key", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": "9.9.9.9, 203.0.113.7" })), "203.0.113.7");
  assert.equal(clientIp(req({ "x-real-ip": "203.0.113.8" })), "203.0.113.8");
  assert.equal(clientIp(req()), "unknown");
});

test("isImpossibleEmailDomain: reserved names only", () => {
  for (const email of ["x@evil.invalid", "a@b.test", "a@host.local", "a@localhost", "a@example.com", "a@mail.example.org", "a@EXAMPLE.NET", "a@foo.example"]) {
    assert.equal(isImpossibleEmailDomain(email), true, email);
  }
  for (const email of ["a@b.com", "jean@gmail.com", "a@examples.com", "a@example.ch", "a@test.ch", "a@invalid.com", "a@bluewin.ch"]) {
    assert.equal(isImpossibleEmailDomain(email), false, email);
  }
});

test("checkTurnstile: ok, failed and unavailable", async () => {
  const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({ success: true })), "ok");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({ success: false, "error-codes": ["invalid-input-response"] })), "failed");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({ success: false, "error-codes": ["timeout-or-duplicate"] })), "failed");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({ success: false, "error-codes": ["internal-error"] })), "unavailable");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({ success: false, "error-codes": ["invalid-input-secret"] })), "unavailable");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({}, 503)), "unavailable");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", answer({}, 400)), "failed");
  assert.equal(await checkTurnstile("s", "t", "1.1.1.1", (async () => { throw new Error("down"); }) as unknown as typeof fetch), "unavailable");
  assert.equal(await checkTurnstile("", "t", "1.1.1.1", answer({ success: true })), "unavailable");
  assert.equal(await checkTurnstile("s", "", "1.1.1.1", answer({ success: true })), "failed");
});

test("admit: 5 per 10 minutes per address, other addresses unaffected, spoofed left entries ignored", () => {
  let now = 0;
  const guard = createFormGuard({ name: "t", turnstile: null, now: () => now, log: quiet });
  for (let i = 0; i < 5; i += 1) assert.equal(guard.admit(req({ "x-forwarded-for": `10.0.0.${i}, 203.0.113.7` })).ok, true);
  const refused = guard.admit(req({ "x-forwarded-for": "8.8.8.8, 203.0.113.7" }));
  assert.deepEqual(refused, { ok: false, status: 429, error: "rate_limited", retryAfterSeconds: 600 });
  assert.equal(guard.admit(req({ "x-forwarded-for": "203.0.113.8" })).ok, true);
  now = 10 * 60_000;
  assert.equal(guard.admit(req({ "x-forwarded-for": "203.0.113.7" })).ok, true);
});

test("admit: 20 per day per address", () => {
  let now = 0;
  const guard = createFormGuard({ name: "t", turnstile: null, now: () => now, log: quiet });
  let allowed = 0;
  for (let i = 0; i < 30; i += 1) {
    if (guard.admit(req({ "x-forwarded-for": "203.0.113.7" })).ok) allowed += 1;
    now += 3 * 60_000; // one every 3 minutes: never more than 4 per 10 minutes
  }
  assert.equal(allowed, 20);
});

test("admit: an unknown address is not limited (one shared counter would close the form for everyone)", () => {
  const guard = createFormGuard({ name: "t", turnstile: null, now: () => 0, log: quiet });
  for (let i = 0; i < 50; i += 1) assert.equal(guard.admit(req()).ok, true);
});

test("screen: a filled honeypot is dropped silently unless Cloudflare confirmed the visitor", async () => {
  const error = console.error;
  console.error = quiet;
  try {
    const verdicts = { good: "ok", bad: "failed", down: "unavailable" } as const;
    const guard = createFormGuard({ name: "t", turnstile: async (token) => verdicts[token as keyof typeof verdicts], log: quiet });
    const silent = { ok: false, silent: true };
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", honeypot: "http://spam" }), silent);
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", honeypot: "http://spam", turnstileToken: "bad" }), silent);
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", honeypot: "http://spam", turnstileToken: "down" }), silent);
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "x@evil.invalid", honeypot: "http://spam", turnstileToken: "good" }), silent);
    // An extension that filled the hidden field of a real visitor does not cost the lead.
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", honeypot: "autofill", turnstileToken: "good" }), { ok: true });
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", honeypot: "", turnstileToken: "good" }), { ok: true });
    const dev = createFormGuard({ name: "t", turnstile: null, log: quiet });
    assert.deepEqual(await dev.screen({ ip: "1.1.1.1", email: "a@b.com", honeypot: "x" }), silent);
  } finally {
    console.error = error;
  }
});

test("screen: reserved domain, missing token and rejected token are refused", async () => {
  const guard = createFormGuard({ name: "t", turnstile: async (token) => (token === "good" ? "ok" : "failed"), log: quiet });
  assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "x@evil.invalid", turnstileToken: "good" }), { ok: false, status: 400, error: "invalid_request" });
  assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com" }), { ok: false, status: 400, error: "turnstile_required" });
  assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", turnstileToken: "bad" }), { ok: false, status: 400, error: "turnstile_failed" });
  assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", turnstileToken: "good" }), { ok: true });
});

test("screen: Turnstile unreachable accepts (fail open) within the unverified budget, then refuses", async () => {
  const error = console.error;
  console.error = quiet;
  try {
    const guard = createFormGuard({ name: "t", turnstile: async () => "unavailable", unverifiedPerHour: 2, now: () => 0, log: quiet });
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", turnstileToken: "t" }), { ok: true });
    assert.deepEqual(await guard.screen({ ip: "1.1.1.2", email: "a@b.com", turnstileToken: "t" }), { ok: true });
    const third = await guard.screen({ ip: "1.1.1.3", email: "a@b.com", turnstileToken: "t" });
    assert.equal(third.ok, false);
    assert.equal(!third.ok && !third.silent && third.status, 429);
    // No token at all is refused even when Turnstile is down.
    assert.deepEqual(await guard.screen({ ip: "1.1.1.4", email: "a@b.com" }), { ok: false, status: 400, error: "turnstile_required" });
  } finally {
    console.error = error;
  }
});

test("screen: hourly ceiling counts accepted submissions only, so junk cannot spend it", async () => {
  const error = console.error;
  console.error = quiet;
  try {
    let now = 0;
    const guard = createFormGuard({ name: "t", turnstile: async (token) => (token === "good" ? "ok" : "failed"), acceptedPerHour: 3, now: () => now, log: quiet });
    for (let i = 0; i < 50; i += 1) await guard.screen({ ip: "6.6.6.6", email: "a@b.com", turnstileToken: "bad" });
    for (let i = 0; i < 50; i += 1) await guard.screen({ ip: "6.6.6.6", email: "a@b.com", honeypot: "x" });
    for (let i = 0; i < 3; i += 1) assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", turnstileToken: "good" }), { ok: true });
    const fourth = await guard.screen({ ip: "1.1.1.1", email: "a@b.com", turnstileToken: "good" });
    assert.equal(!fourth.ok && !fourth.silent && fourth.status, 429);
    now = 60 * 60_000;
    assert.deepEqual(await guard.screen({ ip: "1.1.1.1", email: "a@b.com", turnstileToken: "good" }), { ok: true });
  } finally {
    console.error = error;
  }
});
