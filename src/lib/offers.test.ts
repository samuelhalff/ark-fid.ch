/**
 * Commercial facts come from src/lib/offers.ts only: price lines, FAQ answers,
 * JSON-LD offers, /llms.txt, the AI profile and the assistant prompt. No
 * price literal elsewhere, no trace of the withdrawn CHF 2'500 package, and an
 * Offer only in the markup of the page that shows its price.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
  OFFER_LIST,
  fillOfferTokens,
  fillOfferTokensInString,
  formatChf,
  offerFactsForAssistant,
  offerPrice,
  offerSummary,
} from "./offers.ts";
import { buildOfferNode, buildOrganizationGraph } from "./structuredData.ts";

const LOCALES = ["fr", "en", "de", "es", "pt"] as const;
const ROOT = process.cwd();
const tdir = (l: string) => path.join(ROOT, "src", "translations", l);
const readRaw = (l: string, ns: string) => JSON.parse(fs.readFileSync(path.join(tdir(l), `${ns}.json`), "utf8"));
const read = (l: string, ns: string) => fillOfferTokens(readRaw(l, ns), l);

/** Price figures that may only be written in offers.ts. */
const PRICE_LITERALS = [
  /\b149\b/, // Pack Compta Starter
  /\b2['’.,   ]?750\b/, // Sàrl formation
  /CHF[\s  ]*2['’.,   ]?500\b/, // withdrawn "Pack Création" price
  /["']2500["']/,
];

function findLiterals(text: string): string[] {
  const clean = text.replace(/\[\[offer\.[A-Za-z]+\.(?:price|summary)\]\]/g, "");
  return PRICE_LITERALS.flatMap((re) => {
    const m = clean.match(re);
    return m ? [m[0]] : [];
  });
}

function walk(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p, exts);
    return exts.some((x) => e.name.endsWith(x)) ? [p] : [];
  });
}

test("prices are formatted as written on the site", () => {
  assert.equal(formatChf(149, "fr"), "CHF 149");
  assert.equal(formatChf(2750, "fr"), "CHF 2'750");
  assert.equal(formatChf(2750, "de"), "CHF 2'750");
  assert.equal(formatChf(2750, "en"), "CHF 2,750");
  assert.equal(formatChf(2750, "es"), "CHF 2.750");
  assert.equal(formatChf(2750, "pt"), "CHF 2.750");
  assert.equal(fillOfferTokensInString("a [[offer.sarlFormation.price]] b", "en"), "a CHF 2,750 b");
  assert.throws(() => fillOfferTokensInString("[[offer.nope.price]]", "fr"));
});

test("every offer token in the translations resolves", () => {
  for (const l of LOCALES) {
    for (const f of fs.readdirSync(tdir(l)).filter((x) => x.endsWith(".json"))) {
      const filled = JSON.stringify(read(l, f.replace(/\.json$/, "")));
      assert.ok(!filled.includes("[[offer."), `${l}/${f}: unresolved offer token`);
    }
  }
});

test("the price line of each offer page is the registry's, in every locale", () => {
  for (const o of OFFER_LIST) {
    for (const l of LOCALES) {
      const raw = readRaw(l, o.namespace).TypicalSituations?.PriceNote as string;
      assert.ok(raw?.startsWith(`[[offer.${o.id}.summary]]`), `${l}/${o.namespace}: PriceNote must start with the ${o.id} token`);
      const shown = read(l, o.namespace).TypicalSituations.PriceNote as string;
      assert.ok(shown.startsWith(offerSummary(o.id, l)));
      assert.ok(shown.includes(offerPrice(o.id, l)));
    }
  }
});

test("no price literal outside offers.ts", () => {
  const files = [
    // Translations except articles (their own sources and history).
    ...LOCALES.flatMap((l) => walk(tdir(l), [".json"]).filter((f) => !f.endsWith("ressources.json"))),
    // Code: pages, API routes, components and top-level libraries.
    ...walk(path.join(ROOT, "app"), [".ts", ".tsx"]),
    ...walk(path.join(ROOT, "src", "components"), [".ts", ".tsx"]),
    ...fs
      .readdirSync(path.join(ROOT, "src", "lib"))
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts") && f !== "offers.ts")
      .map((f) => path.join(ROOT, "src", "lib", f)),
  ];
  assert.ok(files.length > 50);
  const hits = files.flatMap((f) => findLiterals(fs.readFileSync(f, "utf8")).map((m) => `${path.relative(ROOT, f)}: ${m}`));
  assert.deepEqual(hits, [], "price literal outside src/lib/offers.ts (use the registry or an [[offer.*]] token)");
});

test("the site-wide graph carries no offer price", () => {
  for (const l of LOCALES) {
    const json = JSON.stringify(buildOrganizationGraph(l));
    assert.ok(!/"(price|minPrice|maxPrice)"/.test(json), `${l}: price in the site-wide graph`);
    assert.ok(json.includes(`"priceRange":"From ${formatChf(149, "en")} per month`));
  }
});

test("offer markup matches the visible price line and sits only on its page", () => {
  for (const o of OFFER_LIST) {
    for (const l of LOCALES) {
      const node = buildOfferNode(o.id, l) as Record<string, unknown>;
      const shown = read(l, o.namespace).TypicalSituations.PriceNote as string;
      assert.ok(shown.includes(node.description as string), `${l}/${o.id}: Offer description not shown on the page`);
      const amount = String(o.amount);
      const spec = node.priceSpecification as Record<string, unknown> | undefined;
      assert.equal(o.kind === "from" ? spec?.minPrice : node.price, amount);
    }
    // buildOfferNode("<id>") is called from that page only.
    const callers = walk(path.join(ROOT, "app"), [".tsx", ".ts"]).filter((f) =>
      fs.readFileSync(f, "utf8").includes(`buildOfferNode("${o.id}"`),
    );
    assert.deepEqual(
      callers.map((f) => path.relative(ROOT, f)),
      [path.join("app", "[locale]", ...o.page.split("/").filter(Boolean), "page.tsx")],
      `${o.id}: Offer markup outside ${o.page}`,
    );
  }
});

test("AI profile and assistant state the registry prices", () => {
  for (const l of ["fr", "en"] as const) {
    const items = (read(l, "ai-profile").Sections as { Items: string[] }[]).flatMap((s) => s.Items);
    for (const o of OFFER_LIST) assert.ok(items.includes(offerSummary(o.id, l)), `${l}/ai-profile: ${o.id} missing`);
  }
  const prompt = offerFactsForAssistant();
  for (const o of OFFER_LIST) assert.ok(prompt.includes(offerSummary(o.id, "en")));
});
