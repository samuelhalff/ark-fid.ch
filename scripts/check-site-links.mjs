#!/usr/bin/env node
/**
 * Crawls the rendered site and fails when an internal link leads to a 404
 * (or any 4xx/5xx). Starts from the sitemap plus the home, resources hub and
 * articles index of every locale, then follows every internal page link it
 * finds (same origin, no file extension), up to --max-pages pages.
 *
 *   node scripts/check-site-links.mjs [base] [--max-pages 4000]
 *
 * base defaults to http://127.0.0.1:5000 (a local `next start` or the
 * standalone server after `npm run build`). Absolute links to
 * https://ark-fid.ch are rewritten to base, so production can be checked too.
 * Each crawled page is also checked for structured data that the visitor
 * cannot see: every FAQPage question must appear in the visible text, and
 * no Review or AggregateRating markup is allowed (reviews are not ours to
 * mark up).
 * Exit code 1 when a link is broken, a JSON-LD check fails, or the crawl
 * cannot start.
 */
const args = process.argv.slice(2);
const maxIdx = args.indexOf("--max-pages");
const MAX_PAGES = maxIdx >= 0 ? Number(args[maxIdx + 1]) : 4000;
const positional = args.filter((a, i) => !a.startsWith("--") && (maxIdx < 0 || i !== maxIdx + 1));
const BASE = (positional[0] || "http://127.0.0.1:5000").replace(/\/+$/, "");
const PROD = "https://ark-fid.ch";
const LOCALES = ["fr", "en", "de", "es", "pt"];
const CONCURRENCY = 8;
const SKIP_PREFIXES = ["/_next/", "/api/", "/assets/", "/.well-known/", "/cdn-cgi/"];
const FILE_EXT_RE = /\.[a-z0-9]{1,8}$/i;

// Written exceptions to the "FAQPage question visible in the HTML" check.
// Each entry: page pattern, reason, who, date to review.
const FAQ_VISIBILITY_EXCEPTIONS = [
  {
    page: /^\/(fr|en|de|es|pt)\/$/,
    reason:
      "Home FAQ is rendered after load by <Defer> (visible to visitors, not in the no-JS HTML). Render it on the server, then remove this entry.",
    by: "fix/exactitude-sure",
    review: "2027-01-31",
  },
];

const BASE_ORIGIN = new URL(BASE).origin;

/**
 * Internal page path (no query, no hash) of href as seen from fromPath, or
 * null for anything else. Relative hrefs are resolved; absolute links to
 * https://ark-fid.ch count as internal.
 */
function toInternalPath(href, fromPath = "/") {
  const raw = href.trim().replace(/&amp;/g, "&");
  if (!raw || raw.startsWith("#") || /^(mailto|tel|javascript|data):/i.test(raw)) return null;
  let url;
  try {
    url = new URL(raw, `${BASE}${fromPath}`);
  } catch {
    return null;
  }
  if (url.origin !== BASE_ORIGIN && url.origin !== PROD) return null;
  const path = url.pathname;
  if (!path || SKIP_PREFIXES.some((p) => path.startsWith(p))) return null;
  if (FILE_EXT_RE.test(path)) return null;
  return path;
}

async function fetchPath(path, redirects = 0) {
  const res = await fetch(`${BASE}${path}`, {
    redirect: "manual",
    headers: { "User-Agent": "ark-link-check" },
    signal: AbortSignal.timeout(30000),
  });
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location") || "";
    await res.body?.cancel();
    const next = toInternalPath(location, path);
    if (!next) return { status: res.status, text: "", finalPath: path };
    if (redirects >= 5) return { status: 599, text: "", finalPath: path };
    return fetchPath(next, redirects + 1);
  }
  const type = res.headers.get("content-type") || "";
  const text = type.includes("text/html") ? await res.text() : "";
  if (!text) await res.body?.cancel().catch(() => {});
  return { status: res.status, text, finalPath: path };
}

function extractLinks(html, fromPath) {
  const out = new Set();
  // Only <a href>, not <link rel="alternate"> (hreflang is covered elsewhere).
  const re = /<a\b[^>]*?\shref\s*=\s*"([^"]+)"/gi;
  let m;
  while ((m = re.exec(html))) {
    const p = toInternalPath(m[1], fromPath);
    if (p) out.add(p);
  }
  return out;
}

function normalizeText(text) {
  return text
    .replace(/&nbsp;|&#160;|\u00a0|\u202f/g, " ")
    .replace(/&#x27;|&#39;|&rsquo;|[\u2018\u2019]/g, "'")
    .replace(/&quot;|[\u201c\u201d]/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** JSON-LD problems on one page: hidden FAQ questions, review markup. */
function checkJsonLd(html, pagePath) {
  const faqException = FAQ_VISIBILITY_EXCEPTIONS.some((e) => e.page.test(pagePath));
  const problems = [];
  const blocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (m) => m[1],
  );
  const visible = normalizeText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
  const nodes = [];
  const collect = (value) => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") {
      nodes.push(value);
      Object.values(value).forEach(collect);
    }
  };
  for (const raw of blocks) {
    try {
      collect(JSON.parse(raw));
    } catch {
      problems.push("JSON-LD block does not parse");
    }
  }
  const faqPages = nodes.filter((n) => [].concat(n["@type"] || []).includes("FAQPage"));
  if (faqPages.length > 1) problems.push(`${faqPages.length} FAQPage blocks on one page`);
  for (const node of nodes) {
    const types = [].concat(node["@type"] || []);
    if (types.some((t) => t === "Review" || t === "AggregateRating") || node.aggregateRating || node.review) {
      problems.push("Review or AggregateRating markup");
    }
    if (types.includes("FAQPage") && !faqException) {
      for (const q of [].concat(node.mainEntity || [])) {
        const name = normalizeText(String(q?.name || ""));
        if (name && !visible.includes(name)) problems.push(`FAQPage question not visible: "${name.slice(0, 80)}"`);
      }
    }
  }
  return [...new Set(problems)];
}

async function main() {
  const sitemapRes = await fetch(`${BASE}/sitemap.xml`, { signal: AbortSignal.timeout(30000) }).catch(
    (error) => ({ ok: false, status: String(error) }),
  );
  if (!sitemapRes.ok) {
    console.error(`FAIL sitemap.xml unavailable (${sitemapRes.status})`);
    process.exit(1);
  }
  const sitemap = await sitemapRes.text();
  // A truncated or wrong document must not pass with a few URLs.
  if (!/^\s*(<\?xml[^>]*>\s*)?<urlset\b[\s\S]*<\/urlset>\s*$/.test(sitemap)) {
    console.error("FAIL sitemap.xml is not a complete <urlset> document");
    process.exit(1);
  }
  const seeds = new Set();
  for (const m of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const p = toInternalPath(m[1]);
    if (p) seeds.add(p);
  }
  if (seeds.size === 0) {
    console.error("FAIL sitemap.xml lists no page of this site");
    process.exit(1);
  }
  for (const l of LOCALES) {
    seeds.add(`/${l}/`);
    seeds.add(`/${l}/ressources/`);
    seeds.add(`/${l}/ressources/articles/`);
  }

  const jsonLdProblems = new Map(); // path -> problems
  const status = new Map(); // path -> HTTP status
  const sources = new Map(); // path -> Set of pages linking to it
  const queue = [...seeds];
  const queued = new Set(queue);
  let crawled = 0;
  let skipped = 0; // links left unchecked because of --max-pages

  async function worker() {
    while (queue.length) {
      const path = queue.shift();
      let result;
      try {
        result = await fetchPath(path);
      } catch (error) {
        result = { status: 0, text: "", error };
      }
      status.set(path, result.status);
      if (result.status !== 200 || !result.text) continue;
      crawled++;
      // Relative links resolve against the page actually served (after redirects).
      const pagePath = result.finalPath || path;
      const problems = checkJsonLd(result.text, pagePath);
      if (problems.length) jsonLdProblems.set(path, problems);
      for (const link of extractLinks(result.text, pagePath)) {
        if (!sources.has(link)) sources.set(link, new Set());
        sources.get(link).add(path);
        if (queued.has(link)) continue;
        if (queued.size >= MAX_PAGES) {
          skipped++;
          continue;
        }
        queued.add(link);
        queue.push(link);
      }
    }
  }
  // Workers stop when the queue is momentarily empty; loop until it stays so.
  while (queue.length) {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  if (crawled === 0) {
    console.error(`FAIL no page could be fetched from ${BASE}`);
    process.exit(1);
  }

  const broken = [...status].filter(([, s]) => s === 0 || s >= 400);
  const brokenSeeds = broken.filter(([p]) => !sources.has(p));
  const brokenLinks = broken.filter(([p]) => sources.has(p));
  for (const [p, s] of brokenLinks) {
    const from = [...sources.get(p)].slice(0, 5).join(", ");
    console.error(`FAIL ${p} -> HTTP ${s || "error"} (linked from ${from}${sources.get(p).size > 5 ? ", ..." : ""})`);
  }
  for (const [p, s] of brokenSeeds) {
    console.error(`FAIL ${p} (sitemap or seed) -> HTTP ${s || "error"}`);
  }
  for (const [p, problems] of jsonLdProblems) {
    for (const problem of problems) console.error(`FAIL ${p}: ${problem}`);
  }
  console.log(
    `${crawled} pages crawled, ${status.size} URLs checked, ${broken.length} broken, ${jsonLdProblems.size} pages with JSON-LD problems`,
  );
  if (skipped) {
    console.error(`FAIL crawl incomplete: ${skipped} links not checked (raise --max-pages above ${MAX_PAGES})`);
  }
  process.exit(broken.length || jsonLdProblems.size || skipped ? 1 : 0);
}

main().catch((error) => {
  console.error(`FAIL ${error?.stack || error}`);
  process.exit(1);
});
