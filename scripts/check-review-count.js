#!/usr/bin/env node
"use strict";

// Blocking guard (owner, 25.12.2026): no Google review count on the site and
// no AggregateRating / review-count markup in the JSON-LD. The rating alone
// may be shown. Scans the built HTML/RSC (.next/server, out/).
//   node scripts/check-review-count.js

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PATTERNS = [
  /"?aggregateRating"?\s*:/i,
  /"@type"\s*:\s*"AggregateRating"/i,
  /"?(?:reviewCount|ratingCount|userRatingCount)"?\s*:/i,
  /\b\d+\s*(?:avis Google|Google[- ]?(?:reviews|Bewertungen))/i,
  /\b\d+\s*(?:reviews?|avis|Bewertungen|reseñas|avaliações|valoraciones)\s+(?:on |sur |auf |en |no )?Google\b/i,
];

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, acc);
    else if (/\.(html|body|rsc|xml|txt|json)$/.test(e.name)) acc.push(full);
  }
  return acc;
}

function scan(text) {
  for (const re of PATTERNS) {
    const m = text.match(re);
    if (m) return m[0];
  }
  return null;
}

function run() {
  const files = [...walk(path.join(ROOT, ".next", "server", "app")), ...walk(path.join(ROOT, "out"))];
  if (!files.length) {
    console.error("check-review-count: no build output found.");
    return 1;
  }
  const hits = [];
  for (const f of files) {
    const hit = scan(fs.readFileSync(f, "utf8"));
    if (hit) hits.push(`${path.relative(ROOT, f)}: ${hit}`);
  }
  if (hits.length) {
    console.error("check-review-count: review count or rating markup found:");
    for (const h of hits) console.error(`  ${h}`);
    return 1;
  }
  console.log(`check-review-count: ${files.length} built files clean.`);
  return 0;
}

module.exports = { scan, PATTERNS };
if (require.main === module) process.exit(run());
