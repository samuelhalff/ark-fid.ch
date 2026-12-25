/**
 * Commercial facts come from src/lib/offers.ts only: price lines, scope
 * blocks, FAQ answers, JSON-LD offers, /llms.txt, the AI profile and the
 * assistant prompt. No price, cap or fee literal elsewhere, no trace of the
 * withdrawn CHF 2'500 package, and an Offer only in the markup of the page
 * that shows its price, with the same text.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
  FEES,
  OFFER_LIST,
  OFFERS,
  starterFirstYear,
  STARTER_ENTRIES_PER_YEAR,
  fillOfferTokens,
  fillOfferTokensInString,
  formatChf,
  getOfferScope,
  offerFactsForAssistant,
  offerConditions,
  offerFactLines,
  offerPrice,
  offerStatement,
  offerSummary,
  offersOfNamespace,
  scopeSentence,
  VAT_EXCLUDED,
  type OfferId,
} from "./offers.ts";
import { buildArkService, buildOfferNode, buildOrganizationGraph } from "./structuredData.ts";

const LOCALES = ["fr", "en", "de", "es", "pt"] as const;
const ROOT = process.cwd();
const tdir = (l: string) => path.join(ROOT, "src", "translations", l);
const readRaw = (l: string, ns: string) => JSON.parse(fs.readFileSync(path.join(tdir(l), `${ns}.json`), "utf8"));
const read = (l: string, ns: string) => fillOfferTokens(readRaw(l, ns), l);

// Separators written between thousands and around "CHF".
const SEP = "['\\u2019.,\\u00a0\\u202f ]";
const SP = "[\\s\\u00a0\\u202f]*";
// An amount not followed by more digits: CHF 500'000 is not CHF 500.
const END = `(?!\\d|${SEP}\\d)`;

/** Figures that may only be written in offers.ts. */
const PRICE_LITERALS = [
  /\b149\b/, // Pack Compta Starter
  new RegExp(`\\b2${SEP}?750\\b`), // Sàrl formation
  new RegExp(`CHF${SP}3${SEP}?500${END}`), // SA formation
  /["']3500["']/,
  new RegExp(`CHF${SP}2${SEP}?500\\b`), // withdrawn "Pack Création" price
  /["']2500["']/,
  new RegExp(`CHF${SP}40${END}`), // payroll, per employee and month
  new RegExp(`CHF${SP}500${END}`), // file opening
  /\b200\s+(?:accounting\s+)?(?:écritures|entries|Buchungen|asientos|lançamentos)/i, // Starter cap
];

function findLiterals(text: string): string[] {
  return PRICE_LITERALS.flatMap((re) => {
    const m = text.match(re);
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
  assert.equal(formatChf(3500, "fr"), "CHF 3'500");
  assert.equal(fillOfferTokensInString("a [[offer.sarlFormation.price]] b", "en"), "a CHF 2,750 b");
  assert.equal(fillOfferTokensInString("[[offer.saFormation.vat]]", "fr"), "hors TVA");
  assert.throws(() => fillOfferTokensInString("[[offer.nope.price]]", "fr"));
  assert.throws(() => fillOfferTokensInString("[[offer.sarlFormation.terms]]", "fr"));
  assert.throws(() => fillOfferTokensInString("[[scope.payroll.included]]", "fr"));
});

test("the guard catches literals and spares unrelated amounts", () => {
  for (const s of ["CHF 149", "CHF 2'750", "CHF 3’500", "CHF 3.500", "CHF 40 par employé", "CHF 500, une fois", "200 écritures", "200 accounting entries"]) {
    assert.ok(findLiterals(s).length, `not caught: ${s}`);
  }
  for (const s of ["CHF 500'000", "CHF 500,000", "CHF 400", "CHF 40'000", "CHF 200-400", "2026"]) {
    assert.deepEqual(findLiterals(s), [], `false positive: ${s}`);
  }
});

test("the facts decided on 24.12.2026", () => {
  assert.equal(STARTER_ENTRIES_PER_YEAR, 200);
  assert.deepEqual(FEES, { payrollPerEmployeeMonth: 40, fileOpening: 500 });
  assert.equal(
    offerSummary("accountingStarter", "fr"),
    "Pack Compta Starter : dès CHF 149 par mois (hors TVA), jusqu'à 200 écritures par an, comptes annuels inclus. " + starterFirstYear("fr"),
  );
  assert.equal(offerSummary("sarlFormation", "fr"), "Création d'une Sàrl : CHF 2'750 (hors TVA), frais de notaire inclus, émoluments du registre du commerce en sus.");
  assert.equal(offerSummary("saFormation", "fr"), "Création d'une SA : CHF 3'500 (hors TVA), frais de notaire inclus, émoluments du registre du commerce en sus.");
  assert.deepEqual(offersOfNamespace("incorporation").map((o) => o.id), ["sarlFormation", "saFormation"]);
  for (const l of LOCALES) {
    const acc = getOfferScope("accounting", l)!;
    assert.ok(acc.excluded.some((i) => i.includes(formatChf(40, l))), `${l}: payroll fee`);
    assert.ok(acc.excluded.some((i) => i.includes(formatChf(500, l))), `${l}: file opening fee`);
    assert.ok(acc.note);
    const inc = getOfferScope("incorporation", l)!;
    assert.equal(inc.included.length, 5);
    assert.equal(inc.excluded.length, 4);
  }
});

test("Starter totals track changes to both registry amounts, including in the AI facts", () => {
  const monthly = OFFERS.accountingStarter.amount;
  const opening = FEES.fileOpening;
  try {
    for (const [amount, fileOpening] of [[monthly, opening], [monthly + 1, opening], [monthly, opening + 1]]) {
      OFFERS.accountingStarter.amount = amount;
      Object.assign(FEES, { fileOpening });
      for (const locale of LOCALES) {
        const line = starterFirstYear(locale);
        assert.ok(line.includes(formatChf(amount * 12 + fileOpening, locale)));
        assert.ok(line.includes(formatChf(fileOpening, locale)));
        assert.ok(line.includes(VAT_EXCLUDED[locale]));
        assert.ok(offerStatement("accountingStarter", locale).includes(line));
      }
      assert.ok(offerFactLines()[0].includes(starterFirstYear("en")));
    }
  } finally {
    OFFERS.accountingStarter.amount = monthly;
    Object.assign(FEES, { fileOpening: opening });
  }
});

test("every offer token in the translations resolves", () => {
  for (const l of LOCALES) {
    for (const f of fs.readdirSync(tdir(l)).filter((x) => x.endsWith(".json"))) {
      const filled = JSON.stringify(read(l, f.replace(/\.json$/, "")));
      assert.ok(!/\[\[(offer|scope)\./.test(filled), `${l}/${f}: unresolved offer token`);
    }
  }
});

test("the price line of each offer page is the registry's, in every locale", () => {
  for (const o of OFFER_LIST) {
    for (const l of LOCALES) {
      const raw = readRaw(l, o.namespace).TypicalSituations?.PriceNote as string;
      const field = o.id === "accountingStarter" ? "statement" : "summary";
      assert.ok(raw?.includes(`[[offer.${o.id}.${field}]]`), `${l}/${o.namespace}: PriceNote must hold the ${o.id} token`);
      const shown = read(l, o.namespace).TypicalSituations.PriceNote as string;
      assert.ok(shown.includes(offerStatement(o.id, l)));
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

/** Superseded commercial figures (formation packs, set-up fees, fiduciary "from" prices) that contradict the registry. */
const RANGE = `${SP}[–-]${SP}`;
/** A range written with a dash or a word ("90 à 180", "2,000 to 4,000", "zwischen 2'500 und 8'000"). */
const ALT = `(?:${SP}[–-]${SP}|${SP}(?:à|a|to|bis|und|et|and|y|e)${SP})(?:CHF${SP})?`;
const STALE_OFFER_FIGURES = [
  new RegExp(`1${SEP}?250${RANGE}1${SEP}?900`), // old Sàrl formation pack
  new RegExp(`1${SEP}?800${RANGE}2${SEP}?800`), // old SA formation pack
  new RegExp(`\\b450${RANGE}900\\b`), // old bookkeeping set-up fee
  new RegExp(`\\b200${RANGE}400\\b`), // unapproved legalization estimate
  new RegExp(`CHF${SP}80\\b[^.]{0,20}CHF${SP}150\\b`), // old payroll range per employee
  new RegExp(
    `(services fiduciaires|fiduciary services|Treuhanddienstleistungen|servicios fiduciarios|serviços fiduciários)[^.\\n]{0,60}(CHF${SP})?2${SEP}500`,
    "i",
  ),
  // Unsourced market ranges removed on 24.12.2026: domiciliation per month (the
  // registry's yearly price replaces it), ANobAG support, permit coordination,
  // on-demand CFO retainer. Only a dated, cited market estimate could bring one back.
  new RegExp(`\\b90${ALT}180\\b`),
  new RegExp(`\\b2${SEP}?000${ALT}4${SEP}?000\\b`),
  new RegExp(`\\b2${SEP}?500${ALT}4${SEP}?000\\b`),
  new RegExp(`\\b2${SEP}?500${ALT}8${SEP}?000\\b`),
];

test("articles and pages carry no superseded offer figure", () => {
  for (const s of ["dès CHF 1’250–1’900 HT", "CHF 1,800–2,800", "CHF 450–900", "CHF 200-400", "CHF 80 à CHF 150", "services fiduciaires dès CHF 2'500", "Servicios fiduciarios (x): desde 2.500 CHF", "dès CHF 90–180 HT / mois", "CHF 90 to 180", "entre 2'000 et 4'000 CHF", "CHF 2,000 to 4,000", "2.500–4.000 CHF", "**2’500 et 8’000 CHF**", "CHF 2'000 bis 4'000"]) {
    assert.ok(STALE_OFFER_FIGURES.some((re) => re.test(s)), `not caught: ${s}`);
  }
  for (const l of LOCALES) {
    for (const f of walk(tdir(l), [".json"])) {
      const text = JSON.stringify(fillOfferTokens(JSON.parse(fs.readFileSync(f, "utf8")), l));
      const hits = STALE_OFFER_FIGURES.flatMap((re) => text.match(re)?.[0] ?? []);
      assert.deepEqual(hits, [], `${l}/${path.basename(f)}: superseded offer figure`);
    }
    // The domiciliation guides quote the registry's yearly price, not a monthly range.
    const articles = readRaw(l, "ressources").Articles as { slug: string; content: string }[];
    for (const slug of ["domiciliation-entreprise-geneve", "creer-succursale-suisse"]) {
      const a = articles.find((x) => x.slug === slug);
      assert.ok(a?.content.includes("[[offer.domiciliation.price]]"), `${l}/ressources ${slug}: domiciliation price token missing`);
    }
    // The formation guide states the registry's prices and scope, as the incorporation page does.
    const guide = (readRaw(l, "ressources").Articles as { slug: string; content: string }[]).find((a) => a.slug === "creer-entreprise-suisse");
    for (const token of ["[[offer.sarlFormation.summary]]", "[[offer.saFormation.summary]]", "[[scope.incorporation.excluded]]"]) {
      assert.ok(guide?.content.includes(token), `${l}/ressources creer-entreprise-suisse: ${token} missing`);
    }
  }
});

test("the site-wide graph carries no offer price", () => {
  for (const l of LOCALES) {
    const json = JSON.stringify(buildOrganizationGraph(l));
    assert.ok(!/"(price|minPrice|maxPrice)"/.test(json), `${l}: price in the site-wide graph`);
    // No site-wide price summary either: a price is only quoted with its conditions (Service offers).
    assert.ok(!json.includes(`"priceRange"`), `${l}: priceRange in the site-wide graph`);
    assert.ok(!json.includes(formatChf(149, l)), `${l}: Starter price in the site-wide graph`);
  }
});

test("offer markup: the visible price line and the page's scope block, on the page's Service only", () => {
  for (const o of OFFER_LIST) {
    for (const l of LOCALES) {
      const node = buildOfferNode(o.id, l) as Record<string, unknown>;
      // Price line shown in the hero (PriceNote) and the scope block (offerSummary), then the
      // conditions that block lists (src/components/service/offer-scope.tsx).
      const shown = read(l, o.namespace).TypicalSituations.PriceNote as string;
      assert.ok(shown.includes(offerSummary(o.id, l)), `${l}/${o.id}: price line not shown on the page`);
      assert.equal(node.description, offerStatement(o.id, l));
      assert.equal(offerStatement(o.id, l), [offerSummary(o.id, l), ...offerConditions(o.id, l)].join(" "));
      const scope = getOfferScope(o.namespace, l);
      for (const c of offerConditions(o.id, l)) {
        assert.ok(scope, `${l}/${o.id}: conditions without a scope block`);
        assert.ok(
          [scopeSentence(o.namespace, "excluded", l), scope.note].includes(c),
          `${l}/${o.id}: condition not shown in the scope block: ${c}`,
        );
      }
      const amount = o.amount; // a number, not a string
      const spec = node.priceSpecification as Record<string, unknown> | undefined;
      assert.equal(o.kind === "from" ? spec?.minPrice : node.price, amount);
      assert.equal(spec?.valueAddedTaxIncluded, false, `${l}/${o.id}: prices exclude VAT`);
      // The offer sits on the page's Service entity (not in the site-wide graph).
      const service = buildArkService(o.namespace, l, {}) as Record<string, unknown>;
      const offers = ([] as Record<string, unknown>[]).concat((service.offers as Record<string, unknown>) ?? []);
      assert.ok(offers.some((x) => x.description === node.description), `${l}/${o.id}: offer not on its Service`);
      assert.equal(service["@type"], "Service");
      assert.equal(service.url, node.url, `${l}/${o.id}: Service and Offer URLs differ`);
      assert.deepEqual(service.provider, { "@id": "https://ark-fid.ch/#organization" });
    }
    // The Service markup with offers is built on that page only (buildArkServicePageSchema("<ns>")).
    const callers = walk(path.join(ROOT, "app"), [".tsx", ".ts"]).filter((f) =>
      new RegExp(`buildArkServicePageSchema\\(\\s*"${o.namespace}"`).test(fs.readFileSync(f, "utf8")),
    );
    assert.deepEqual(
      callers.map((f) => path.relative(ROOT, f)),
      [path.join("app", "[locale]", ...o.page.split("/").filter(Boolean), "page.tsx")],
      `${o.id}: Offer markup outside ${o.page}`,
    );
  }
  const direct = walk(path.join(ROOT, "app"), [".tsx", ".ts"]).filter((f) => fs.readFileSync(f, "utf8").includes("buildOfferNode("));
  assert.deepEqual(direct, [], "offers are built through the page's Service (buildArkServicePageSchema)");
});

test("the site-wide graph models services as Service entities without offers", () => {
  for (const l of LOCALES) {
    const graph = buildOrganizationGraph(l)["@graph"] as unknown as Record<string, unknown>[];
    const services = graph.filter((n) => n["@type"] === "Service");
    assert.deepEqual(
      services.map((n) => n["@id"]).sort(),
      ["accounting", "domiciliation", "incorporation", "odoo"].map((k) => `https://ark-fid.ch/#service-${k}`).sort(),
    );
    for (const n of services) assert.ok(!("offers" in n), `${l}: offers in the site-wide graph`);
    const orgs = graph.filter((n) => n["@id"] === "https://ark-fid.ch/#organization");
    assert.equal(orgs.length, 1);
    assert.ok(!("offers" in orgs[0]));
    // Same entity on the page and in the graph: type, name, service type, URL, provider.
    for (const n of services) {
      const key = String(n["@id"]).split("#service-")[1] as "accounting";
      const page = buildArkService(key, l, { description: "x" }) as Record<string, unknown>;
      for (const k of ["@type", "name", "serviceType", "url", "provider"]) assert.deepEqual(page[k], n[k], `${l}/${key}: ${k}`);
    }
  }
});

test("offer pages render the scope block; no copy says the register fees are included", () => {
  const template = fs.readFileSync(path.join(ROOT, "src", "components", "service", "service-page-template.tsx"), "utf8");
  assert.match(template, /config\.offer \? <OfferScope ns=\{config\.namespace\}/);
  for (const l of LOCALES) {
    const text = JSON.stringify(read(l, "incorporation"));
    assert.ok(
      !/(registre du commerce|commercial register|Handelsregister|registro mercantil|registo comercial)[^.]{0,40}\b(inclus|included|inbegriffen|incluid|incluíd)/i.test(text),
      `${l}/incorporation: register fees said to be included`,
    );
  }
});

test("AI profile, llms.txt facts and assistant state the registry facts", () => {
  for (const l of ["fr", "en"] as const) {
    const items = (read(l, "ai-profile").Sections as { Items: string[] }[]).flatMap((s) => s.Items);
    for (const o of OFFER_LIST) assert.ok(items.includes(offerStatement(o.id, l)), `${l}/ai-profile: ${o.id} missing`);
    assert.ok(items.some((i) => i.includes(formatChf(40, l))), `${l}/ai-profile: payroll fee missing`);
  }
  const prompt = offerFactsForAssistant();
  for (const line of offerFactLines()) assert.ok(prompt.includes(line));
  for (const o of OFFER_LIST) assert.ok(prompt.includes(offerStatement(o.id, "en")));
});

/** What must go with each price wherever it is quoted (owner decisions of 24.12.2026). */
const RC_FEES = /registre du commerce|commercial register|Handelsregister|registro mercantil|registo comercial/i;
const NOTARY = /notaire|notar/i; // notary, notarial, Notariat, notariales, notariais
function missingConditions(id: OfferId, text: string, l: (typeof LOCALES)[number]): string[] {
  const has = (x: string) => text.toLowerCase().includes(x.toLowerCase());
  const need: [string, boolean][] = [["VAT treatment", has(VAT_EXCLUDED[l])]];
  if (id === "accountingStarter") {
    const scope = getOfferScope("accounting", l)!;
    need.push(
      ["first year including opening", has(starterFirstYear(l))],
      ["cap", text.includes(String(STARTER_ENTRIES_PER_YEAR))],
      ["annual accounts", has(scope.included[1])],
      ["payroll fee", text.includes(formatChf(FEES.payrollPerEmployeeMonth, l))],
      ["file opening fee", text.includes(formatChf(FEES.fileOpening, l))],
      ["VAT returns and tax return billed separately", scope.excluded.slice(0, 2).every(has)],
      ["rule above the cap", text.includes(scope.note!)],
    );
  }
  if (id === "sarlFormation" || id === "saFormation") {
    need.push(["notary included", NOTARY.test(text)], ["register fees on top", RC_FEES.test(text)]);
  }
  return need.filter(([, ok]) => !ok).map(([what]) => what);
}

test("every surface quoting a price carries its conditions", () => {
  const surfaces: [string, (typeof LOCALES)[number], string][] = [];
  for (const l of LOCALES) {
    for (const o of OFFER_LIST) {
      surfaces.push([`${l} Offer JSON-LD ${o.id}`, l, (buildOfferNode(o.id, l) as { description: string }).description]);
    }
    // Every translated text quoting a price (home and page FAQs, AI profile, articles…), except
    // the hero price line, which the page's scope block completes (asserted below).
    for (const f of walk(tdir(l), [".json"])) {
      const walkText = (v: unknown, key: string) => {
        if (typeof v === "string") {
          if (!key.endsWith(".TypicalSituations.PriceNote")) surfaces.push([`${l}/${path.basename(f)}${key}`, l, v]);
        } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walkText(x, `${key}.${k}`);
      };
      walkText(fillOfferTokens(JSON.parse(fs.readFileSync(f, "utf8")), l), "");
    }
  }
  for (const line of offerFactLines()) surfaces.push(["llms.txt / assistant fact", "en", line]);
  const failures = surfaces.flatMap(([where, l, text]) =>
    OFFER_LIST.filter((o) => o.id !== "domiciliation" && text.includes(offerPrice(o.id, l))).flatMap((o) => {
      const missing = missingConditions(o.id, text, l);
      return missing.length ? [`${where} (${o.id}): ${missing.join(", ")}`] : [];
    }),
  );
  assert.deepEqual(failures, []);
  // Domiciliation: a yearly price; every text naming the service with it says so.
  const YEAR = /année civile|calendar year|Kalenderjahr|año natural|ano civil/;
  const domFailures = surfaces.filter(
    ([, l, text]) =>
      text.includes(offerPrice("domiciliation", l)) &&
      /domicil|registered office|Firmensitz|Geschäftssitz|domicilio social|sede social/i.test(text) &&
      !(YEAR.test(text) && text.includes(VAT_EXCLUDED[l])),
  );
  assert.deepEqual(domFailures.map(([w]) => w), []);
  // The hero price line is completed by the scope block of the same page.
  for (const o of OFFER_LIST.filter((x) => offerConditions(x.id, "fr").length)) {
    assert.ok(getOfferScope(o.namespace, "fr"), `${o.id}: conditions need the scope block`);
  }
});

test("the articles loader serves filled prices, never raw tokens", async () => {
  const { loadRessourcesData } = await import("./ressources.ts");
  for (const locale of ["fr", "en", "de", "es", "pt"] as const) {
    const data = loadRessourcesData(locale);
    const text = JSON.stringify(data);
    assert.ok(!text.includes("[[offer.") && !text.includes("[[scope."), `${locale}: unresolved token in ressources`);
    const guide = data.Articles.find((a) => a.slug === "creer-entreprise-suisse");
    assert.ok(guide, `${locale}: formation guide missing`);
    assert.ok(/2[’'’ .,]?750/.test(JSON.stringify(guide)), `${locale}: formation guide lacks the Sàrl price`);
  }
});

test("domiciliation page: body and FAQ state the registry's yearly price, no 'no standard price' claim", () => {
  // The hero and the Offer JSON-LD publish the registry price; the body and the FAQ
  // (which also feeds the FAQPage JSON-LD, src/lib/page-faq.ts) must say the same.
  const NO_FIXED_PRICE = /forfait standard|standard package|Standardpaket|paquete estándar|pacote padrão|Le prix dépend|The price depends|Der Preis hängt|El precio depende|O preço depende/i;
  for (const l of LOCALES) {
    const raw = readRaw(l, "domiciliation");
    const faq = (raw.Faq.Questions as { Question: string; Answer: string }[])[1];
    assert.ok(faq.Answer.includes("[[offer.domiciliation.price]]"), `${l}: domiciliation FAQ price token missing`);
    const filled = read(l, "domiciliation");
    const answer = (filled.Faq.Questions as { Answer: string }[])[1].Answer;
    assert.ok(answer.includes(offerPrice("domiciliation", l)), `${l}: domiciliation FAQ does not state ${offerPrice("domiciliation", l)}`);
    const body = JSON.stringify(filled.Presentation);
    assert.ok(body.includes(offerPrice("domiciliation", l)), `${l}: domiciliation body does not state the registry price`);
    assert.doesNotMatch(JSON.stringify(filled), NO_FIXED_PRICE, `${l}: domiciliation page denies the fixed price`);
    // Mail forwarding is described as included on this page: never also as billed by use.
    assert.doesNotMatch(
      JSON.stringify(filled),
      /(selon l'usage|according to use|nach Nutzung|según el uso|consoante o uso)[^"]{0,40}(réexpédition|forwarding|weiterleitung|reenvío|reenvio)/i,
      `${l}: mail forwarding both included and billed by use`,
    );
  }
});
