/**
 * Protection of the public write routes (contact form, questionnaires): client address, fixed-window
 * limiter, Cloudflare Turnstile check and cheap content checks. One implementation, no framework
 * import, so every route and the unit tests share it. Nothing a visitor typed is logged.
 */

export type Counter = { count: number; resetAt: number };

/** Fixed-window counter (per process; the site runs as a single Node instance). */
export function hit(store: Map<string, Counter>, key: string, max: number, windowMs: number, now = Date.now()) {
  if (store.size > 5000) for (const [k, entry] of store) if (entry.resetAt <= now) store.delete(k);
  const entry = store.get(key);
  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterMs: windowMs };
  }
  if (entry.count >= max) return { allowed: false, retryAfterMs: entry.resetAt - now };
  entry.count += 1;
  return { allowed: true, retryAfterMs: entry.resetAt - now };
}

export const clientIp = (request: Request) => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    // Rightmost entry is appended by our own front proxy: a value the client sends ends up to its left.
    const parts = forwarded.split(",");
    return parts[parts.length - 1]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") || "unknown";
};

/**
 * Reads the body as text and stops as soon as more than `maxBytes` were received: the declared
 * Content-Length is only a shortcut, the cap is on the bytes actually read. null = too large.
 */
export async function readBodyCapped(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get("content-length") || 0) > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

const SITE_DOMAIN = "ark-fid.ch";

/**
 * Hosts our Turnstile widgets run on: ark-fid.ch and its subdomains (tax., kyc., lba.), plus the
 * comma-separated TURNSTILE_ALLOWED_HOSTNAMES. Outside production every host passes (local
 * development, and Cloudflare's test keys answer with a dummy hostname).
 */
export function turnstileHostnameAllowed(hostname: string, envVars: Record<string, string | undefined> = process.env): boolean {
  if (envVars.NODE_ENV !== "production") return true;
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (host === SITE_DOMAIN || host.endsWith(`.${SITE_DOMAIN}`)) return true;
  return (envVars.TURNSTILE_ALLOWED_HOSTNAMES || "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean).includes(host);
}

/** True when a confirmed siteverify answer names a hostname that is not ours (a token solved on another site). */
export const turnstileForeignHostname = (data: { hostname?: unknown }, allowed: (hostname: string) => boolean = turnstileHostnameAllowed) =>
  typeof data.hostname === "string" && data.hostname !== "" && !allowed(data.hostname);

/**
 * ok: Cloudflare confirmed the token. failed: Cloudflare refused it (or refused our request).
 * unavailable: no verdict on the token could be had — network, timeout, Cloudflare 5xx or internal
 * error, or our secret missing or refused (a broken secret must not close the form) — the caller decides.
 */
export type TurnstileResult = "ok" | "failed" | "unavailable";

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_OUTAGE_CODES = new Set(["internal-error", "missing-input-secret", "invalid-input-secret"]);

export async function checkTurnstile(
  secret: string,
  token: string,
  ip: string,
  fetchImpl: typeof fetch = fetch,
  hostnameAllowed: (hostname: string) => boolean = turnstileHostnameAllowed,
): Promise<TurnstileResult> {
  if (!token) return "failed";
  if (!secret) return "unavailable";
  const body = new URLSearchParams({ secret, response: token });
  if (ip !== "unknown") body.append("remoteip", ip);
  try {
    const res = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(6_500),
    });
    if (!res.ok) return res.status >= 500 || res.status === 429 ? "unavailable" : "failed";
    const data = (await res.json()) as { success?: boolean; hostname?: unknown; "error-codes"?: string[] };
    if (data.success === true) {
      if (turnstileForeignHostname(data, hostnameAllowed)) {
        console.warn("[turnstile] refused: token issued for another hostname");
        return "failed";
      }
      return "ok";
    }
    return (data["error-codes"] || []).some((code) => TURNSTILE_OUTAGE_CODES.has(code)) ? "unavailable" : "failed";
  } catch {
    return "unavailable";
  }
}

// Reserved by RFC 2606 / RFC 6761 / RFC 6762: no mailbox can exist there.
const IMPOSSIBLE_TLDS = new Set(["invalid", "test", "local", "localhost", "example"]);
const IMPOSSIBLE_DOMAINS = new Set(["example.com", "example.org", "example.net"]);

/** True for an address whose domain cannot receive mail (reserved names), so no real lead is lost. */
export function isImpossibleEmailDomain(email: string): boolean {
  const domain = (email.split("@").pop() || "").trim().toLowerCase().replace(/\.$/, "");
  if (!domain) return false;
  const labels = domain.split(".");
  if (IMPOSSIBLE_TLDS.has(labels[labels.length - 1])) return true;
  return IMPOSSIBLE_DOMAINS.has(labels.slice(-2).join("."));
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type FormGuardOptions = {
  /** Used in the log lines only. */
  name: string;
  /** Per client address, counted on every request (default: 5 per 10 minutes, 20 per day). */
  perAddress?: Array<{ max: number; windowMs: number }>;
  /** Ceiling on accepted submissions per hour, all addresses together (default 60). */
  acceptedPerHour?: number;
  /** Ceiling on submissions accepted while Turnstile could not be reached, per hour (default 10). */
  unverifiedPerHour?: number;
  /** null = check skipped (local development without a secret). */
  turnstile: ((token: string, ip: string) => Promise<TurnstileResult>) | null;
  now?: () => number;
  log?: (message: string) => void;
};

export type GuardRefusal = { ok: false; status: 400 | 429; error: string; retryAfterSeconds?: number };
export type GuardAdmission = { ok: true; ip: string } | GuardRefusal;
export type GuardVerdict = { ok: true } | { ok: false; silent: true } | (GuardRefusal & { silent?: false });

export function createFormGuard(options: FormGuardOptions) {
  const perAddress = options.perAddress || [
    { max: 5, windowMs: 10 * MINUTE },
    { max: 20, windowMs: 24 * HOUR },
  ];
  const acceptedPerHour = options.acceptedPerHour ?? 60;
  const unverifiedPerHour = options.unverifiedPerHour ?? 10;
  const now = options.now || Date.now;
  const log = options.log || ((message: string) => console.warn(message));
  const addressStores = perAddress.map(() => new Map<string, Counter>());
  const globalStore = new Map<string, Counter>();
  const tooMany = (retryAfterMs: number): GuardRefusal => ({
    ok: false,
    status: 429,
    error: "rate_limited",
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  });

  return {
    /** Step 1, before the body is read: the per-address limit. */
    admit(request: Request): GuardAdmission {
      const ip = clientIp(request);
      // Without an address every visitor would share one counter: the other checks still apply.
      if (ip === "unknown") return { ok: true, ip };
      for (let i = 0; i < perAddress.length; i += 1) {
        const result = hit(addressStores[i], ip, perAddress[i].max, perAddress[i].windowMs, now());
        if (!result.allowed) {
          log(`[${options.name}] refused: address limit ${perAddress[i].max}/${Math.round(perAddress[i].windowMs / MINUTE)}min`);
          return tooMany(result.retryAfterMs);
        }
      }
      return { ok: true, ip };
    },

    /** Step 2, on a well-formed body: impossible address, Turnstile, honeypot, global ceilings. */
    async screen(input: { ip: string; email: string; honeypot?: unknown; turnstileToken?: string }): Promise<GuardVerdict> {
      // A robot filled the hidden field. A browser extension could too, so a submission Cloudflare
      // confirmed still goes through: the honeypot never costs a real lead.
      const honeypotFilled = typeof input.honeypot === "string" ? input.honeypot.trim() !== "" : input.honeypot != null;
      const dropped = (): GuardVerdict => {
        log(`[${options.name}] dropped: honeypot filled`);
        return { ok: false, silent: true };
      };
      if (isImpossibleEmailDomain(input.email)) {
        if (honeypotFilled) return dropped();
        log(`[${options.name}] refused: reserved e-mail domain`);
        return { ok: false, status: 400, error: "invalid_request" };
      }
      if (!options.turnstile) {
        if (honeypotFilled) return dropped();
      } else {
        const token = (input.turnstileToken || "").trim();
        if (!token) {
          if (honeypotFilled) return dropped();
          log(`[${options.name}] refused: no Turnstile token`);
          return { ok: false, status: 400, error: "turnstile_required" };
        }
        const result = await options.turnstile(token, input.ip);
        if (result !== "ok" && honeypotFilled) return dropped();
        if (result === "failed") {
          log(`[${options.name}] refused: Turnstile token rejected`);
          return { ok: false, status: 400, error: "turnstile_failed" };
        }
        if (result === "unavailable") {
          // A lost lead costs more than a junk one: accept, within a small hourly budget.
          const budget = hit(globalStore, "unverified", unverifiedPerHour, HOUR, now());
          if (!budget.allowed) {
            log(`[${options.name}] refused: Turnstile unavailable and unverified budget spent`);
            return tooMany(budget.retryAfterMs);
          }
          console.error(`[${options.name}] Turnstile unavailable: submission accepted without the check`);
        }
        if (honeypotFilled) log(`[${options.name}] honeypot filled but Turnstile confirmed: accepted`);
      }
      const ceiling = hit(globalStore, "accepted", acceptedPerHour, HOUR, now());
      if (!ceiling.allowed) {
        console.error(`[${options.name}] refused: hourly ceiling of ${acceptedPerHour} accepted submissions reached`);
        return tooMany(ceiling.retryAfterMs);
      }
      return { ok: true };
    },
  };
}
