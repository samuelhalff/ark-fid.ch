/**
 * French punctuation spacing: a narrow no-break space (U+202F) before ; : ? !
 * and inside « », kept through title processing, never inserted into URLs,
 * times, ratios or code. Applied to French text by the translation loaders.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { frenchSpacing, preventWidow, tidyTitle } from "./typography.ts";
import { fillOfferTokens, fillOfferTokensInString } from "./offers.ts";

const N = " ";

test("the space before ; : ? ! » and after « becomes U+202F", () => {
  assert.equal(frenchSpacing("Pourquoi choisir Ark ?"), `Pourquoi choisir Ark${N}?`);
  assert.equal(frenchSpacing("Prix : sur devis ; délai : 2 jours !"), `Prix${N}: sur devis${N}; délai${N}: 2 jours${N}!`);
  assert.equal(frenchSpacing("« en liquidation »"), `«${N}en liquidation${N}»`);
  assert.equal(frenchSpacing("Déjà ?"), `Déjà${N}?`);
  assert.equal(frenchSpacing(`Déjà${N}?`), `Déjà${N}?`);
});

test("URLs, times, ratios, markdown and code are left alone", () => {
  for (const s of [
    "[service](https://ark-fid.ch/fr/services/?q=1)",
    "Rendez-vous à 12:30",
    "un ratio 1:2",
    "Voir ![schéma](/img.png)",
    "`a ? b : c`",
    "```\nx ? y : z\n```",
    "Who are we?",
  ]) {
    assert.equal(frenchSpacing(s), s, s);
  }
  assert.equal(frenchSpacing("Code `a ? b` puis question ?"), `Code \`a ? b\` puis question${N}?`);
});

test("title processing keeps the no-break spaces", () => {
  const t = tidyTitle("Combien coûte une domiciliation à Genève ?");
  assert.ok(t.endsWith(`Genève${N}?`), t);
  assert.ok(!/ [?!:;]/.test(t));
  assert.equal(preventWidow(`Une question longue${N}?`), `Une question\u00A0longue${N}?`);
  assert.equal(preventWidow("Un titre assez long ici"), "Un titre assez long ici");
});

test("French translations are loaded with the spacing, other locales unchanged", () => {
  assert.equal(fillOfferTokensInString("Question ?", "fr"), `Question${N}?`);
  assert.equal(fillOfferTokensInString("Question ?", "en"), "Question ?");
  const faq = fillOfferTokens(
    JSON.parse(fs.readFileSync(path.join(process.cwd(), "src", "translations", "fr", "faq.json"), "utf8")),
    "fr",
  ) as Record<string, unknown>;
  const text = JSON.stringify(faq);
  assert.ok(!/[^\s] [?!:;»]/.test(text), "fr/faq: plain space before ?!:;» after loading");
});
