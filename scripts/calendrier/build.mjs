#!/usr/bin/env node
// Fiscal and social calendar 2027 (Geneva, Vaud): checks data/echeances-2027.json
// and writes the ICS files served under public/calendrier/.
//
//   node scripts/calendrier/build.mjs          write the ICS files
//   node scripts/calendrier/build.mjs --check  validate only (fails on any problem)
//
// Guardrails: every deadline needs at least one official https source, a date
// in the calendar year, and a title and rule in fr, en and de. A deadline
// without a source is never published.

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data", "echeances-2027.json");
const OUT = path.join(ROOT, "public", "assets", "calendrier");
export const LANGS = ["fr", "en", "de"];
export const CANTONS = ["GE", "VD"];
const OFFICIAL_HOSTS = [/\.admin\.ch$/, /^www\.ge\.ch$/, /^ge\.ch$/, /^www\.vd\.ch$/, /^vd\.ch$/, /^www\.ahv-iv\.ch$/, /^ahv-iv\.ch$/];

export function validate(data) {
  const errors = [];
  const ids = new Set();
  for (const e of data.events) {
    const where = e.id || "(no id)";
    if (!/^[a-z0-9-]+$/.test(e.id || "")) errors.push(`${where}: bad id`);
    if (ids.has(e.id)) errors.push(`${where}: duplicate id`);
    ids.add(e.id);
    for (const d of eventDates(e)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !d.startsWith(`${data.year}-`)) errors.push(`${where}: date ${d} outside ${data.year}`);
    }
    if (!Array.isArray(e.cantons) || !e.cantons.length || e.cantons.some((c) => !CANTONS.includes(c))) errors.push(`${where}: cantons`);
    for (const l of LANGS) {
      if (!e.title?.[l]) errors.push(`${where}: title.${l} missing`);
      if (!e.rule?.[l]) errors.push(`${where}: rule.${l} missing`);
    }
    if (!Array.isArray(e.sources) || e.sources.length === 0) errors.push(`${where}: no source`);
    for (const s of e.sources || []) {
      let host = "";
      try {
        const u = new URL(s.url);
        if (u.protocol !== "https:") errors.push(`${where}: source not https`);
        host = u.hostname;
      } catch {
        errors.push(`${where}: bad source URL`);
      }
      if (!OFFICIAL_HOSTS.some((re) => re.test(host))) errors.push(`${where}: source ${host} is not an official host`);
      if (!s.label) errors.push(`${where}: source label missing`);
    }
  }
  return errors;
}

export function eventDates(e) {
  return e.recurrence?.dates?.length ? e.recurrence.dates : [e.date];
}

function icsEscape(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// RFC 5545: lines folded at 75 octets.
function fold(line) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
    }
    cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

const CAL_NAME = {
  fr: (c) => `Échéances fiscales et sociales 2027 – ${c === "GE" ? "Genève" : "Vaud"} (Ark Fiduciaire)`,
  en: (c) => `Tax and social deadlines 2027 – ${c === "GE" ? "Geneva" : "Vaud"} (Ark Fiduciaire)`,
  de: (c) => `Steuer- und Sozialtermine 2027 – ${c === "GE" ? "Genf" : "Waadt"} (Ark Fiduciaire)`,
};
const SOURCE_WORD = { fr: "Source :", en: "Source:", de: "Quelle:" };
const CHECK_WORD = {
  fr: "Délai sous réserve de prolongation ou de report par l'autorité ; vérifiez la source.",
  en: "Deadline subject to extension or postponement by the authority; check the source.",
  de: "Frist vorbehaltlich Verlängerung oder Verschiebung durch die Behörde; Quelle prüfen.",
};

export function icsFile(data, canton, lang) {
  const stamp = `${data.checked.replace(/-/g, "")}T000000Z`;
  const pageUrl = `https://ark-fid.ch/${lang}/calendrier-fiscal-social-2027-geneve-vaud/`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ark Fiduciaire//Calendrier 2027//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(CAL_NAME[lang](canton))}`,
    "X-WR-TIMEZONE:Europe/Zurich",
  ];
  for (const e of data.events.filter((x) => x.cantons.includes(canton))) {
    for (const d of eventDates(e)) {
      const day = d.replace(/-/g, "");
      const next = new Date(`${d}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      const desc = [e.rule[lang], ...e.sources.map((s) => `${SOURCE_WORD[lang]} ${s.label} ${s.url}`), CHECK_WORD[lang], pageUrl].join("\n");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${e.id}-${day}-${canton.toLowerCase()}@ark-fid.ch`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day}`,
        `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
        `SUMMARY:${icsEscape(e.title[lang])}`,
        `DESCRIPTION:${icsEscape(desc)}`,
        `URL:${e.sources[0].url}`,
        "TRANSP:TRANSPARENT",
        "END:VEVENT"
      );
    }
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export const icsName = (canton, lang) => `calendrier-2027-${canton.toLowerCase()}${lang === "fr" ? "" : `-${lang}`}.ics`;

function main() {
  const data = JSON.parse(fs.readFileSync(DATA, "utf8"));
  const errors = validate(data);
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  if (process.argv.includes("--check")) {
    // The committed ICS files must match the data.
    for (const c of CANTONS)
      for (const l of LANGS) {
        const file = path.join(OUT, icsName(c, l));
        if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== icsFile(data, c, l)) {
          console.error(`${path.relative(ROOT, file)} is out of date: run node scripts/calendrier/build.mjs`);
          process.exit(1);
        }
      }
    console.log(`Calendar ${data.year}: ${data.events.length} deadlines, sources and ICS files OK`);
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const c of CANTONS) for (const l of LANGS) fs.writeFileSync(path.join(OUT, icsName(c, l)), icsFile(data, c, l));
  console.log(`Wrote ${CANTONS.length * LANGS.length} ICS files to ${path.relative(ROOT, OUT)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
