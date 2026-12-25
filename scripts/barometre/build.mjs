#!/usr/bin/env node
// Barometer of Geneva and Vaud companies: builds the monthly series from the
// SOGC (FOSC/SHAB) public API and writes the published data files.
//
//   node scripts/barometre/build.mjs [--to=YYYY-MM] [--full] [--refresh=3] [--rate=5] [--dry-run]
//
// --to       last month to include (default: previous calendar month, UTC)
// --full     rebuild every month from 2019-01 (bankruptcies from 2022-01, see lib.mjs)
// --refresh  months recomputed before the last stored one (default 3: late corrections)
// --rate     maximum requests per second to the API (default 5)
// --dry-run  compute and print, write nothing
//
// Outputs (only rewritten when a figure changes):
//   public/assets/data/barometre/barometre-ge-vd.json   monthly series, GE and VD
//   public/assets/data/barometre/barometre-ge-vd.csv    same, one row per month and canton
//   data/barometre/faillites-cles.json           dedup state: hashed company key -> first month
// Raw API responses are cached in .cache/barometre/ (not committed).
//
// Every figure comes from the API; the run fails if a listing does not match
// the API's own total (checked in scripts/lib/sogcReport.js).

import fs from "node:fs";
import path from "node:path";
import {
  CANTONS,
  FIRST_MONTH,
  KK_FIRST_MONTH,
  KK_RUBRICS,
  LEGAL_FORMS,
  LEGAL_FORM_KEYS,
  AI_TOKENS,
  TECH_TOKENS,
  PORTAL_URL,
  createFetcher,
  emptyCanton,
  fetchXml,
  listHr,
  listKk,
  mapPool,
  monthsBetween,
  parseHr01,
  parseKk,
  shiftMonth,
  assertMonth,
} from "./lib.mjs";
import { renderSvg } from "./svg.mjs";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "assets", "data", "barometre");
const JSON_OUT = path.join(OUT_DIR, "barometre-ge-vd.json");
const CSV_OUT = path.join(OUT_DIR, "barometre-ge-vd.csv");
const STATE_OUT = path.join(ROOT, "data", "barometre", "faillites-cles.json");
const CACHE_DIR = path.join(ROOT, ".cache", "barometre");
const REVIEW_OUT = path.join(CACHE_DIR, "review-noms-ia-tech.tsv");

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  })
);

function previousMonth(d = new Date()) {
  const cur = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return shiftMonth(cur, -1);
}

const log = (...m) => console.log(...m);
const target = assertMonth(args.to || previousMonth());
const rate = Number(args.rate || 5);
const CONCURRENCY = Number(args.concurrency || 4);
const refresh = Number(args.refresh ?? 3);
const dryRun = Boolean(args["dry-run"] || args.from);

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

const existing = args.full || args.from ? null : readJson(JSON_OUT, null);
const storedMonths = existing ? existing.months.map((m) => m.month) : [];
const lastStored = storedMonths.length ? storedMonths[storedMonths.length - 1] : null;
if (lastStored && lastStored > target) throw new Error(`Stored data reach ${lastStored}, after --to=${target}`);

// Months to (re)compute.
// --from (test only) computes a few months without dedup history and forces --dry-run.
const startMonth = args.from
  ? assertMonth(args.from)
  : lastStored
    ? [shiftMonth(lastStored, -refresh + 1), FIRST_MONTH].sort().pop()
    : FIRST_MONTH;
const months = monthsBetween(startMonth, target);

// Dedup state: drop keys first seen in a recomputed month.
const seen = new Map(Object.entries(lastStored ? readJson(STATE_OUT, {}) : {}));
if (lastStored && seen.size === 0) throw new Error(`${STATE_OUT} missing: run with --full`);
for (const [k, m] of seen) if (m >= startMonth) seen.delete(k);

const today = new Date().toISOString().slice(0, 10);
const { fetchImpl, stats } = createFetcher({
  cacheDir: CACHE_DIR,
  ratePerSecond: rate,
  // A month's listing is cached once the month is more than 60 days old.
  listCacheBefore: new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10),
  log,
});

const review = [];

async function bankruptcies(ym) {
  const items = [];
  for (const rubric of KK_RUBRICS) {
    for (const it of await listKk(rubric, ym, fetchImpl)) items.push({ ...it, rubric });
  }
  const parsed = await mapPool(items, CONCURRENCY, async (it) => ({ ...it, ...parseKk(await fetchXml(it.id, fetchImpl)) }));
  // First notice per company: earliest day, then KK01 < KK02 < KK03, then id.
  parsed.sort((a, b) => a.day.localeCompare(b.day) || a.rubric.localeCompare(b.rubric) || a.id.localeCompare(b.id));
  const counts = Object.fromEntries(CANTONS.map((c) => [c, 0]));
  const debtorTypes = {};
  for (const p of parsed) {
    debtorTypes[p.type] = (debtorTypes[p.type] || 0) + 1;
    for (const key of p.keys) {
      if (seen.has(key)) continue;
      seen.set(key, ym);
      counts[p.canton]++;
    }
  }
  return { counts, notices: parsed.length, debtorTypes };
}

async function computeMonth(ym) {
  const row = { month: ym };
  for (const c of CANTONS) row[c] = emptyCanton();
  const quality = { unmappedLegalForms: {} };

  const hr01 = await listHr("HR01", ym, fetchImpl);
  const details = await mapPool(hr01, CONCURRENCY, async (it) => ({ ...it, ...parseHr01(await fetchXml(it.id, fetchImpl)) }));
  for (const d of details) {
    const r = row[d.canton];
    r.creations++;
    const bucket = LEGAL_FORMS[d.legalForm];
    if (!bucket) quality.unmappedLegalForms[d.legalForm] = (quality.unmappedLegalForms[d.legalForm] || 0) + 1;
    r.legalForms[bucket || "other"]++;
    if (d.seatTransfer) r.seatTransferMentions++;
    if (d.legalForm !== "0101") {
      r.namedEntities++;
      if (d.ai) r.aiNames++;
      if (d.tech) r.techNames++;
      if (d.ai || d.tech) review.push([ym, d.canton, d.ai ? "IA" : "", d.tech ? "Tech" : "", d._name].join("\t"));
    }
  }

  for (const it of await listHr("HR03", ym, fetchImpl)) row[it.canton].deletions++;

  if (ym >= KK_FIRST_MONTH) {
    const kk = await bankruptcies(ym);
    for (const c of CANTONS) row[c].bankruptcies = kk.counts[c];
    quality.kkNotices = kk.notices;
    quality.kkDebtorTypes = kk.debtorTypes;
  } else {
    for (const c of CANTONS) row[c].bankruptcies = null;
  }
  row.quality = quality;
  return row;
}

async function main() {
  log(`Barometer GE/VD: ${months[0]}..${target}, ${rate} req/s`);
  const computed = [];
  for (const ym of months) {
    const row = await computeMonth(ym);
    computed.push(row);
    log(
      `${ym}  GE +${row.GE.creations} -${row.GE.deletions} kk ${row.GE.bankruptcies}  VD +${row.VD.creations} -${row.VD.deletions} kk ${row.VD.bankruptcies}  (net ${stats.network}, cache ${stats.cached})`
    );
  }

  if (args.from) return;
  const kept = existing ? existing.months.filter((m) => m.month < startMonth) : [];
  const all = [...kept, ...computed];
  // Continuity: no gap in the series.
  const expected = monthsBetween(FIRST_MONTH, target);
  if (all.length !== expected.length || all.some((m, i) => m.month !== expected[i])) {
    throw new Error("Monthly series has a gap or a duplicate month");
  }

  const legalFormCodes = {};
  for (const m of all) for (const [code, n] of Object.entries(m.quality.unmappedLegalForms || {})) legalFormCodes[code] = (legalFormCodes[code] || 0) + n;

  const data = {
    schema: 1,
    title: "Baromètre des entreprises Genève et Vaud",
    source: {
      name: "Feuille officielle suisse du commerce (FOSC/SHAB), amtsblattportal.ch",
      url: PORTAL_URL,
      rubrics: { creations: "HR01", deletions: "HR03", bankruptcies: KK_RUBRICS },
      bankruptciesFrom: KK_FIRST_MONTH,
      dateBasis: "publication date",
    },
    licence: "Libre réutilisation avec un lien vers https://ark-fid.ch/fr/barometre-entreprises-geneve-vaud/",
    legalFormKeys: LEGAL_FORM_KEYS,
    legalFormCodes: LEGAL_FORMS,
    unmappedLegalFormCodes: legalFormCodes,
    nameTokens: { ai: AI_TOKENS, tech: TECH_TOKENS },
    firstMonth: FIRST_MONTH,
    lastMonth: target,
    updated: existing?.updated || today,
    months: all,
  };

  const strip = (d) => JSON.stringify({ ...d, updated: null });
  const changed = !existing || strip(existing) !== strip(data);
  if (changed) data.updated = today;

  const csv = toCsv(all);
  if (dryRun) {
    log(`Dry run: ${changed ? "data changed" : "no change"}; ${all.length} months`);
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(STATE_OUT), { recursive: true });
  if (changed) {
    fs.writeFileSync(JSON_OUT, `${JSON.stringify(data, null, 1)}\n`);
    fs.writeFileSync(CSV_OUT, csv);
  }
  for (const lang of ["fr", "en", "de"]) {
    const file = path.join(OUT_DIR, `barometre-ge-vd-${lang}.svg`);
    const svg = renderSvg(data, lang);
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== svg) fs.writeFileSync(file, svg);
  }
  const state = Object.fromEntries([...seen.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  fs.writeFileSync(STATE_OUT, `${JSON.stringify(state)}\n`);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(REVIEW_OUT, `${review.join("\n")}\n`);
  log(`${changed ? "Wrote" : "Unchanged"} ${path.relative(ROOT, JSON_OUT)} (${all.length} months); review list: ${path.relative(ROOT, REVIEW_OUT)} (${review.length} names)`);
  log(`Requests: ${stats.network} network, ${stats.cached} cache`);
}

function toCsv(rows) {
  const head = [
    "mois",
    "canton",
    "inscriptions_hr01",
    "radiations_hr03",
    "faillites_societes",
    ...LEGAL_FORM_KEYS.map((k) => `forme_${k}`),
    "noms_ia",
    "noms_tech",
    "entites_hors_ei",
  ];
  const lines = [head.join(",")];
  for (const m of rows) {
    const total = Object.fromEntries(Object.keys(m.GE).map((k) => [k, k === "legalForms" ? {} : m.GE[k] === null ? null : m.GE[k] + m.VD[k]]));
    for (const k of LEGAL_FORM_KEYS) total.legalForms[k] = m.GE.legalForms[k] + m.VD.legalForms[k];
    for (const [c, r] of [["GE", m.GE], ["VD", m.VD], ["GE+VD", total]]) {
      lines.push(
        [m.month, c, r.creations, r.deletions, r.bankruptcies ?? "", ...LEGAL_FORM_KEYS.map((k) => r.legalForms[k]), r.aiNames, r.techNames, r.namedEntities].join(",")
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
