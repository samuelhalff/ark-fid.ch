#!/usr/bin/env node
"use strict";

// Blocking guard: the firm's former name must never appear again, neither in
// the sources (code, JSON-LD, translations, public/, docs, config, tests) nor
// in the built output (.next HTML/RSC/JS, sitemap, llms.txt, out/).
// The pattern is assembled from pieces so this file does not match itself.
//
//   node scripts/check-former-name.js            sources (git-tracked files)
//   node scripts/check-former-name.js --built    .next/ and out/ if present

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const FORMER_NAME = new RegExp(
  ["a" + "x[- ]?fiduciaire", "a" + "xfid", "a" + "x-fiduciaire\\.ch"].join("|"),
  "i",
);

const BINARY_EXT = new Set([
  ".avif", ".webp", ".jpg", ".jpeg", ".png", ".gif", ".ico", ".woff", ".woff2",
  ".ttf", ".otf", ".eot", ".mp4", ".webm", ".zip", ".gz", ".br", ".map",
]);

function isText(file) {
  return !BINARY_EXT.has(path.extname(file).toLowerCase());
}

function scanText(text) {
  const hits = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(FORMER_NAME);
    if (m) hits.push({ line: i + 1, match: m[0] });
  }
  return hits;
}

function scanFiles(files) {
  const found = [];
  for (const file of files) {
    let buf;
    try {
      buf = fs.readFileSync(file);
    } catch {
      continue;
    }
    // PDFs and other binaries: search the raw bytes as latin1 so plain-text
    // streams are still caught.
    const text = isText(file) ? buf.toString("utf8") : buf.toString("latin1");
    if (!isText(file) && path.extname(file).toLowerCase() !== ".pdf") continue;
    for (const hit of scanText(text)) found.push({ file: path.relative(ROOT, file), ...hit });
  }
  return found;
}

const SOURCE_SKIP = new Set(["node_modules", ".git", ".next", "out", "cache"]);

function sourceFiles() {
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\0").filter(Boolean).map((f) => path.join(ROOT, f));
  } catch {
    // No git (deploy image): walk the tree instead.
    return walk(ROOT, [], SOURCE_SKIP);
  }
}

function walk(dir, acc = [], skip = new Set(["cache", "node_modules"])) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc, skip);
    else acc.push(full);
  }
  return acc;
}

function builtFiles() {
  return [
    ...walk(path.join(ROOT, ".next", "server")),
    ...walk(path.join(ROOT, ".next", "static")),
    ...walk(path.join(ROOT, "out")),
  ];
}

function run(mode) {
  const files = mode === "built" ? builtFiles() : sourceFiles();
  if (mode === "built" && files.length === 0) {
    console.error("check-former-name: no build output found (.next/server or out/).");
    return 1;
  }
  const hits = scanFiles(files);
  if (hits.length) {
    console.error(`check-former-name: former firm name found (${mode}):`);
    for (const h of hits) console.error(`  ${h.file}:${h.line}  ${h.match}`);
    return 1;
  }
  console.log(`check-former-name: ${files.length} ${mode} files clean.`);
  return 0;
}

module.exports = { FORMER_NAME, scanText, run };

if (require.main === module) {
  process.exit(run(process.argv.includes("--built") ? "built" : "source"));
}
