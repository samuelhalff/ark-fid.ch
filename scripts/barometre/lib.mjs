// Barometer of Geneva and Vaud companies: data layer.
//
// Source: the public SOGC (FOSC/SHAB) API, https://amtsblattportal.ch/api/v1
// (no credentials). Listing, paging and filter checks reuse
// scripts/lib/sogcReport.js; this module adds a polite fetch (throttle,
// generic User-Agent, on-disk cache of raw responses), the per-notice parsers
// the barometer needs and the monthly aggregation.
//
// No names of people or companies leave this module: company names are only
// used to set the AI/Tech flags, and bankrupt companies are deduplicated by a
// truncated SHA-256 of their UID (or normalised name).

import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const sogc = require("../lib/sogcReport.js");

export const { API_BASE, PORTAL_URL, monthRange, monthsBetween, shiftMonth, assertMonth, normalizeText, decodeXmlEntities } = sogc;

export const CANTONS = Object.freeze(["GE", "VD"]);
export const FIRST_MONTH = "2019-01"; // first full year in the portal archive
// Bankruptcy notices (KK) are in the portal archive only from January 2022
// (checked 25.12.2026: none for GE/VD before December 2021, one that month).
// Earlier months carry no bankruptcy figure (null), and 2022 is a run-in year
// for the dedup: a company whose first notice predates 2022 counts in 2022.
export const KK_FIRST_MONTH = "2022-01";
export const KK_RUBRICS = Object.freeze(["KK01", "KK02", "KK03"]);
export const USER_AGENT = "ark-fid.ch-barometre/1.0 (+https://ark-fid.ch/fr/barometre-entreprises-geneve-vaud/)";

// Federal legal-form codes (eCH-0097) seen in HR01 exports, grouped for the chart.
export const LEGAL_FORMS = Object.freeze({
  "0101": "ei", // entreprise individuelle
  "0103": "snc", // société en nom collectif
  "0104": "other", // société en commandite
  "0105": "other", // société en commandite par actions
  "0106": "sa", // société anonyme
  "0107": "sarl", // société à responsabilité limitée
  "0108": "other", // société coopérative
  "0109": "assoc", // association
  "0110": "assoc", // fondation
  "0111": "branch", // succursale d'une entreprise étrangère
  "0113": "other", // forme juridique particulière
  "0114": "other", // société en commandite de placements collectifs
  "0115": "other", // SICAV
  "0116": "other", // SICAF
  "0117": "other", // institut de droit public
  "0151": "branch", // succursale suisse
});
export const LEGAL_FORM_KEYS = Object.freeze(["sa", "sarl", "ei", "snc", "assoc", "branch", "other"]);

// Whole-word tokens in new company names (sole proprietorships excluded: their
// names are people's names). Tokens are split on anything that is not a letter
// or a digit, so "FinTech" or "Aitken" never match, "AI-Solutions" does.
export const AI_TOKENS = Object.freeze(["ai", "ia"]);
export const TECH_TOKENS = Object.freeze(["tech"]);

export function nameTokens(name) {
  return normalizeText(name)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function nameFlags(name) {
  const tokens = new Set(nameTokens(name));
  return {
    ai: AI_TOKENS.some((t) => tokens.has(t)),
    tech: TECH_TOKENS.some((t) => tokens.has(t)),
  };
}

function xmlFirst(xml, tag) {
  const m = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml);
  return m ? decodeXmlEntities(m[1].trim()) : null;
}

/** HR01 export: legal form, name flags, seat-transfer mention. No name is returned. */
export function parseHr01(xml) {
  const base = sogc.parseHr01Xml(xml);
  if (base.subRubric !== "HR01") throw new Error(`Expected HR01, got ${base.subRubric}`);
  const companyBlock = /<commonsNew>\s*<company>([\s\S]*?)<\/company>/.exec(xml);
  const name = companyBlock ? xmlFirst(companyBlock[1], "name") : null;
  if (!name) throw new Error("HR01 export without company name");
  const flags = base.legalForm === "0101" ? { ai: false, tech: false } : nameFlags(name);
  return { legalForm: base.legalForm || "none", seatTransfer: base.seatTransferMention, ...flags, _name: name };
}

export function normalizeCompanyName(name) {
  return normalizeText(name)
    .replace(/\b(en liquidation|in liquidation|in liquidazione|en liquidation concordataire)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function companyKey({ uid, name }) {
  const digits = (uid || "").replace(/\D/g, "");
  const raw = digits.length === 9 ? `uid:${digits}` : `name:${normalizeCompanyName(name || "")}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

/** KK01-KK03 export: debtor type and, for companies, one dedup key per company. */
export function parseKk(xml) {
  const subRubric = xmlFirst(xml, "subRubric");
  const debtor = /<debtor>([\s\S]*?)<\/debtor>/.exec(xml);
  if (!debtor) return { subRubric, type: "none", keys: [] };
  const type = (/<selectType>([^<]*)<\/selectType>/.exec(debtor[1]) || [])[1]?.trim() || "none";
  if (type !== "company") return { subRubric, type, keys: [] };
  const companies = [...debtor[1].matchAll(/<company>([\s\S]*?)<\/company>/g)].map((m) => ({
    uid: xmlFirst(m[1], "uid"),
    name: xmlFirst(m[1], "name"),
  }));
  if (companies.length === 0) throw new Error(`${subRubric} company debtor without <company>`);
  return { subRubric, type, keys: [...new Set(companies.map(companyKey))] };
}

// ---------------------------------------------------------------------------
// Polite fetch: throttle, User-Agent, raw cache.

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function createFetcher({ cacheDir, ratePerSecond = 5, listCacheBefore, log = () => {} }) {
  const minGap = 1000 / ratePerSecond;
  let nextSlot = 0;
  const stats = { network: 0, cached: 0 };
  fs.mkdirSync(cacheDir, { recursive: true });

  function cachePath(url) {
    const h = crypto.createHash("sha256").update(url).digest("hex");
    return path.join(cacheDir, h.slice(0, 2), `${h}.${url.includes("/xml") ? "xml" : "json"}`);
  }

  // Lists are cached only when the whole range ends before `listCacheBefore`
  // (closed months); detail exports are immutable and always cached.
  function cacheable(url) {
    if (/\/publications\/[0-9a-f-]{36}\/xml$/.test(url)) return true;
    const end = new URL(url).searchParams.get("publicationDate.end");
    return Boolean(end && listCacheBefore && end < listCacheBefore);
  }

  function fakeResponse(body) {
    return { status: 200, ok: true, json: async () => JSON.parse(body), text: async () => body };
  }

  async function fetchImpl(url, init = {}) {
    const file = cachePath(url);
    if (cacheable(url) && fs.existsSync(file)) {
      stats.cached++;
      return fakeResponse(fs.readFileSync(file, "utf8"));
    }
    const now = Date.now();
    const slot = Math.max(now, nextSlot);
    nextSlot = slot + minGap;
    if (slot > now) await sleep(slot - now);
    stats.network++;
    if (stats.network % 1000 === 0) log(`  ${stats.network} requests (${stats.cached} from cache)`);
    const res = await globalThis.fetch(url, {
      ...init,
      headers: { ...(init.headers || {}), "User-Agent": USER_AGENT },
    });
    if (!res.ok) return res;
    const body = await res.text();
    if (cacheable(url)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.tmp`, body);
      fs.renameSync(`${file}.tmp`, file);
    }
    return fakeResponse(body);
  }
  return { fetchImpl, stats };
}

export async function fetchXml(id, fetchImpl) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetchImpl(`${API_BASE}/publications/${id}/xml`, { headers: { Accept: "application/xml" }, signal: AbortSignal.timeout(30000) });
      if (res.status === 404) throw Object.assign(new Error(`404 for ${id}`), { fatal: true });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${id}`);
      return await res.text();
    } catch (e) {
      if (e.fatal || attempt === 4) throw e;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw new Error("unreachable");
}

export async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---------------------------------------------------------------------------
// Listing per month (GE and VD, each publication counted once).

/** HR01/HR03: strict listing per canton, an item listed under both goes to GE. */
export async function listHr(subRubric, ym, fetchImpl) {
  const { start, end } = monthRange(ym);
  const seen = new Set();
  const out = [];
  for (const canton of CANTONS) {
    const items = await sogc.listPublications({ subRubric, canton, start, end, fetchImpl, lenient: false });
    for (const it of items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push({ id: it.id, canton });
    }
  }
  return out;
}

/**
 * KK: the API's canton filter is wider than the publication's own canton, so
 * each item is kept only when its own cantons include GE or VD (GE first) and
 * its own publication date is inside the month (checked by listPublications).
 */
export async function listKk(subRubric, ym, fetchImpl) {
  const { start, end } = monthRange(ym);
  const seen = new Set();
  const out = [];
  for (const canton of CANTONS) {
    const items = await sogc.listPublications({ subRubric, canton, start, end, fetchImpl, lenient: true });
    for (const it of items) {
      if (seen.has(it.id)) continue;
      const own = CANTONS.find((c) => it.cantons.includes(c));
      if (!own) continue;
      seen.add(it.id);
      out.push({ id: it.id, canton: own, day: it.day });
    }
  }
  return out;
}

export function emptyLegal() {
  return Object.fromEntries(LEGAL_FORM_KEYS.map((k) => [k, 0]));
}

export function emptyCanton() {
  return {
    creations: 0,
    deletions: 0,
    bankruptcies: 0,
    legalForms: emptyLegal(),
    aiNames: 0,
    techNames: 0,
    namedEntities: 0, // HR01 entries other than sole proprietorships (AI/Tech denominator)
    seatTransferMentions: 0,
  };
}
