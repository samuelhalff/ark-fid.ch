/**
 * Sitemap lastmod must be each page's content date, not a bulk build date:
 * no single day may carry more than 20 % of the URLs unless that day really
 * changed content (a commit touching the translations or the team data).
 * JSON-LD contact points list only the languages the page exists in.
 * Run with the tsx loader: see "test:faq" in package.json.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { GET } from "../../app/sitemap.xml/route.ts";
import { pageLanguages } from "./page-languages.ts";
import { buildOrganizationGraph } from "./structuredData.ts";

const MAX_SHARE = 0.2;
const CONTENT_PATHS = ["src/translations", "src/lib/team.ts", "src/data", "app/sitemap.xml/route.ts"];

function contentChangedOn(day: string): boolean {
  try {
    const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], { encoding: "utf8" }).trim();
    if (shallow === "true") return false;
    const next = new Date(`${day}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const out = execFileSync(
      "git",
      ["log", "--format=%H", `--since=${day}T00:00:00`, `--until=${next.toISOString().slice(0, 10)}T00:00:00`, "--", ...CONTENT_PATHS],
      { encoding: "utf8" },
    );
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

test("sitemap lastmod is spread over real content dates", async () => {
  const res = await GET(new Request("https://ark-fid.ch/sitemap.xml"));
  const xml = await res.text();
  const days = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  assert.ok(days.length > 50, `only ${days.length} URLs`);
  const today = new Date().toISOString().slice(0, 10);
  const counts = new Map<string, number>();
  for (const d of days) {
    assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(d <= today, `lastmod in the future: ${d}`);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  for (const [day, n] of counts) {
    if (n / days.length <= MAX_SHARE) continue;
    assert.ok(
      contentChangedOn(day),
      `${n}/${days.length} URLs share lastmod ${day} and no content commit exists that day: bulk date?`,
    );
  }
});

test("JSON-LD languages follow the page's real languages", () => {
  assert.deepEqual(pageLanguages("/fr/ai-profile/"), ["fr", "en"]);
  assert.deepEqual(pageLanguages("/en/legal/app-privacy/"), ["fr", "en"]);
  assert.deepEqual(pageLanguages("/fr/services/accounting/"), ["fr", "en", "de", "es", "pt"]);
  assert.deepEqual(pageLanguages("/fr/ressources/articles/x/", () => ["en", "fr", "de"]), ["fr", "en", "de"]);

  const graph = buildOrganizationGraph("fr", ["fr", "en"])["@graph"] as Record<string, unknown>[];
  const org = graph.find((n) => "contactPoint" in n) as { contactPoint: { availableLanguage: string[] }[] };
  for (const cp of org.contactPoint) assert.deepEqual(cp.availableLanguage, ["fr", "en"]);
});
