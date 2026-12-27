/**
 * /llms.txt and /llms-full.txt: every link is the canonical URL of its page,
 * the fictional scenarios keep their label, the assistant sits
 * next to the contact form, and quoted prices keep their conditions.
 * Run with the tsx loader (JSON imports): see "test:faq" in package.json.
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { locales } from "./i18n-locales.ts";
import { buildOrganizationGraph, odooListing } from "./structuredData.ts";
import { SERVICE_PAGES } from "./service-pages.ts";
import { formation, formationSummary } from "./formation.ts";
import { buildAgentSystemPrompt } from "./agent/system-prompt.ts";
import { llmsTxt } from "./llms.ts";
import { llmsFullTxt } from "./llms-full.ts";
import { PAGE_PATH as barometerPath } from "./barometre.ts";
import { getModeles } from "./modeles.ts";
import { PUBLIC_LOCALES, canonicalLinks, canonicalUrl, pageUrl, publicPages } from "./public-pages.ts";
import { fillOfferTokens, offerPrice, offerStatement, payrollStatement } from "./offers.ts";

const txt = llmsTxt();
const full = llmsFullTxt();

/** Canonical URLs of the exported pages (built like the pages' canonical and hreflang), plus the article index
 *  the company barometer and the free templates (/modeles/, same path in every language, trailing slash). */
const CANONICAL = new Set(
  PUBLIC_LOCALES.flatMap((l) => [
    ...publicPages(l).map((p) => p.url),
    pageUrl("/ressources/articles", l),
    pageUrl(barometerPath, l),
    `https://ark-fid.ch/${l}/modeles/`,
    ...getModeles(l).templates.map((t) => `https://ark-fid.ch/${l}/modeles/${t.slug}/`),
  ]),
);

/** Page URLs on ark-fid.ch (files such as /llms.txt or /assets/… and other hosts left out), fragment removed. */
function pageLinks(text: string): string[] {
  const urls = text.match(/https?:\/\/(?:www\.)?ark-fid\.ch(?:[/?#][^\s)\]>"'`*]*)?/gi) ?? [];
  return urls
    .map((u) => u.replace(/[.,;:!?]+$/, "").split("#")[0])
    .filter((u) => !/\.[a-z0-9]{1,8}$/i.test(new URL(u).pathname) && !new URL(u).pathname.startsWith("/assets/"));
}

test("canonicalUrl: locale, localized slug, trailing slash", () => {
  assert.equal(canonicalUrl("/services/accounting", "fr"), "https://ark-fid.ch/fr/services/comptabilite/");
  assert.equal(canonicalUrl("/fr/services/accounting/", "en"), "https://ark-fid.ch/fr/services/comptabilite/");
  assert.equal(canonicalUrl("https://ark-fid.ch/services/accounting", "en"), "https://ark-fid.ch/en/services/accounting/");
  assert.equal(canonicalUrl("https://www.ark-fid.ch/fr/contact", "en"), "https://ark-fid.ch/fr/contact/");
  assert.equal(canonicalUrl("/contact?service=x#form", "fr"), "https://ark-fid.ch/fr/contact/#form");
  assert.equal(canonicalUrl("/", "en"), "https://ark-fid.ch/en/");
  assert.equal(canonicalUrl("/assets/data/a.csv", "fr"), "https://ark-fid.ch/assets/data/a.csv");
  assert.equal(canonicalUrl("https://lba.ark-fid.ch/fr/", "fr"), "https://lba.ark-fid.ch/fr/");
  assert.equal(canonicalUrl("#top", "fr"), "#top");
  assert.equal(canonicalUrl("//ark-fid.ch/services/accounting", "fr"), "https://ark-fid.ch/fr/services/comptabilite/");
  assert.equal(canonicalUrl("https://ark-fid.ch.example.com/contact", "fr"), "https://ark-fid.ch.example.com/contact");
  assert.equal(
    canonicalLinks("See (https://ark-fid.ch/contact), [x](/services/taxes) and https://ark-fid.ch.example.com/contact.", "fr"),
    "See (https://ark-fid.ch/fr/contact/), [x](https://ark-fid.ch/fr/services/fiscalite/) and https://ark-fid.ch.example.com/contact.",
  );
});

test("every page URL in llms.txt and llms-full.txt is canonical", () => {
  for (const [name, text] of [["llms.txt", txt], ["llms-full.txt", full]] as const) {
    const links = pageLinks(text);
    assert.ok(links.length > (name === "llms.txt" ? 50 : 300), `${name}: too few links (${links.length})`);
    const bad = [...new Set(links.filter((u) => !CANONICAL.has(u)))];
    assert.deepEqual(bad, [], `${name}: non-canonical URLs`);
  }
  // No root-relative link left (the file is read off-site).
  assert.doesNotMatch(full, /\]\(\/(?!\/)/);
});

test("llms-full.txt keeps the fictional-example label next to every scenario", () => {
  const label = { fr: "Exemple fictif", en: "Fictional example" } as const;
  let checked = 0;
  for (const l of PUBLIC_LOCALES) {
    const dir = path.join(process.cwd(), "src", "translations", l);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      // As exported: tokens filled and French punctuation spacing applied.
      const cases = fillOfferTokens(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), l)?.TypicalSituations?.Cases;
      if (!Array.isArray(cases)) continue;
      for (const c of cases as { Situation?: string }[]) {
        if (!c?.Situation) continue;
        const lines = full.split("\n").filter((x) => x.includes(c.Situation!));
        assert.ok(lines.length > 0, `${l}/${f}: scenario missing from llms-full.txt`);
        for (const line of lines) assert.ok(line.startsWith(`**${label[l]} `), `${l}/${f}: scenario without its label: ${line.slice(0, 80)}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 8, `only ${checked} scenarios checked`);
  // The accounting and outsourcing pages, named in the brief, are among them.
  for (const slug of ["comptabilite", "externalisation"]) {
    const block = full.split("\n---\n").find((b) => b.includes(`URL: https://ark-fid.ch/fr/services/${slug}/`));
    assert.match(block ?? "", /\*\*Exemple fictif 1\.\*\*/, `fr/${slug}`);
  }
});

test("both extracts describe required contact fields and separate payroll pricing", () => {
  for (const output of [txt, full]) {
    assert.match(output, /name, email, message and consent to be contacted.*phone number is required only for a callback/);
    assert.ok(output.includes(payrollStatement("en")));
  }
  assert.match(full, /nom, votre e-mail, un message et votre accord.*téléphone est obligatoire uniquement pour un rappel/);
  assert.ok(full.includes(payrollStatement("fr")));
});

test("the assistant is a request channel next to the contact form", () => {
  for (const l of PUBLIC_LOCALES) {
    for (const p of ["/agent", "/contact"]) assert.ok(txt.includes(`](${pageUrl(p, l)})`), `llms.txt: ${l} ${p}`);
    assert.ok(full.includes(`URL: ${pageUrl("/agent", l)}`), `llms-full.txt: ${l} agent page`);
    const contact = full.split("\n---\n").find((b) => b.includes(`URL: ${pageUrl("/contact", l)}`));
    const response = JSON.parse(fs.readFileSync(`src/translations/${l}/contact.json`, "utf8")).Subtitle;
    assert.equal(contact?.split(response).length, 2, `${l} contact subtitle should appear once`);
    assert.ok(contact?.includes(`${response} ${l === "fr" ? "Assistant en ligne" : "Online assistant"} (${pageUrl("/agent", l)})`));
    assert.ok(contact?.includes(pageUrl("/agent", l)), `llms-full.txt: ${l} contact page does not point to the assistant`);
  }
  const channels = txt.slice(txt.indexOf("## How to request a quote"));
  assert.ok(channels.indexOf("/fr/agent/") < channels.indexOf("/fr/contact/"));
});

test("both exports explain anonymous guidance and explicit offer or callback requests", () => {
  for (const l of PUBLIC_LOCALES) {
    const agent = JSON.parse(fs.readFileSync(`src/translations/${l}/agent.json`, "utf8"));
    const summary = `${agent.Subtitle} ${agent.Intro}`;
    assert.match(summary, l === "fr"
      ? /[Ss]ans donner vos coordonnées.*réponse immédiate.*tarifs indicatifs.*uniquement.*Pack Compta Starter.*première réponse.*demander une offre écrite ou un rappel/
      : /[Ww]ithout giving contact details.*immediate guidance.*Indicative prices.*only.*Pack Compta Starter.*first reply.*request a written offer or a callback/);
    for (const p of ["/", "/services", "/contact", "/agent"]) {
      const block = full.split("\n---\n").find((b) => b.includes(`URL: ${pageUrl(p, l)}\n`));
      assert.ok(block?.includes(summary), `${l}${p}`);
    }
    assert.ok(txt.includes(summary), l);
  }
  for (const output of [txt, full]) {
    assert.ok(!/confirmed by a specialist|confirmée (?:ensuite )?par un spécialiste|For a written request, use|Pour une demande écrite, utilisez/i.test(output));
  }
});

test("Odoo: the official partner label, linked to the Odoo partner page", () => {
  // Owner fact (25.12.2026): Ark Fiduciaire SA is an Odoo Official Partner; the
  // programme name stays in English in every locale.
  const label = "Odoo Official Partner";
  const oldWording = /accounting-firm directory|annuaire des fiduciaires|Odoo-Verzeichnis|directorio de asesorías|diretório de empresas de contabilidade|listed in odoo/i;
  for (const l of locales) {
    const graph = JSON.stringify(buildOrganizationGraph(l));
    assert.ok(graph.includes(odooListing));
    const dir = path.join("src/translations", l);
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "ressources.json")) {
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      assert.equal(content.match(oldWording)?.[0], undefined, `${l}/${file}`);
    }
    const badge = JSON.parse(fs.readFileSync(path.join(dir, "odoo.json"), "utf8")).Hero.OdooListingBadge;
    assert.equal(badge, label, l);
  }
  for (const output of [txt, full]) {
    assert.doesNotMatch(output, oldWording);
    assert.ok(output.includes(label));
  }
});

test("llms-full.txt: each Starter price carries its conditions", () => {
  for (const l of PUBLIC_LOCALES) {
    const price = offerPrice("accountingStarter", l);
    // The FAQ introduces the offer in prose. From the price onward the statement is identical.
    const statement = fillOfferTokens(offerStatement("accountingStarter", l), l);
    const conditions = statement.slice(statement.indexOf(price));
    const quoting = full.split("\n---\n").filter((b) => b.includes(price) && b.includes(`URL: https://ark-fid.ch/${l}/`));
    // The home page (FAQ), the accounting page and the AI profile quote it.
    for (const p of ["/", "/services/accounting", "/ai-profile"]) {
      assert.ok(quoting.some((b) => b.includes(`URL: ${pageUrl(p, l)}\n`)), `${l}${p}: Starter price not quoted`);
    }
    for (const block of quoting) {
      const url = block.match(/URL: (\S+)/)?.[1];
      for (let i = block.indexOf(price); i >= 0; i = block.indexOf(price, i + price.length)) {
        assert.ok(block.startsWith(conditions, i), `${url}: incomplete price at offset ${i}`);
      }
    }
  }
});

test("extracts contain complete sentences around links and no UI templates", () => {
  for (const text of [txt, full]) {
    assert.doesNotMatch(text, /\{\w+\}|\[\[(?:offer|scope)\.|every public page|full text of the public pages/i);
  }
  assert.doesNotMatch(full, /(?:Complète la|affiliated with the SRO of|affiliée à l'OAR de|Supplement to the)$/m);
  assert.equal(full.match(/^(?:\.|-[ \t]*|Logo Odoo|Odoo logo)$/m)?.[0], undefined);
  assert.match(full, /\[SO-FIT\]\(https:\/\/so-fit.ch\)/);
  for (const l of PUBLIC_LOCALES) {
    const block = (p: string) => full.split("\n---\n").find((b) => b.includes(`URL: ${pageUrl(p, l)}\n`)) ?? "";
    const profile = block("/ai-profile");
    assert.match(profile, /## (?:Pages sources canoniques|Canonical source pages)\n\n- \[/);
    assert.ok(profile.includes(`](${pageUrl("/services/accounting", l)})`));
    assert.match(block("/"), /## (?:Nos services|Our services|Our Services|Services)\n\n### (?:Comptabilité|Accounting)/);
    const slug = "/ressources/articles/liquidation-societe-suisse";
    assert.match(block("/ressources/articles"), /## Liquidation\n\n- \[/);
    assert.ok(block("/ressources/articles").includes(`](${pageUrl(slug, l)})`));
    assert.match(block(slug), /Liquidation · .*Samuel Halff.*\d+ min/);
    assert.equal(block("/services/accounting").split(offerPrice("accountingStarter", l)).length, 2);
    if (l === "en") {
      assert.doesNotMatch(block("/services/domiciliation"), /one business day/);
      assert.doesNotMatch(block("/services/domiciliation"), /24 working hours|the day it arrives|few business days/);
      assert.match(block("/services/domiciliation"), /monthly summary/);
    }
  }
});

test("assistant and both exports agree on representation, banking and formation milestones", () => {
  const guidance = formationSummary("en");
  assert.ok(buildAgentSystemPrompt().includes(guidance));
  assert.ok(txt.includes(guidance));
  for (const locale of PUBLIC_LOCALES) {
    for (const p of ["/", "/services/incorporation"]) {
      const block = full.split("\n---\n").find((b) => b.includes(`URL: ${pageUrl(p, locale)}\n`));
      for (const fact of Object.values(formation)) assert.ok(block?.includes(fact[locale]), locale + p);
    }
  }
  for (const output of [txt, full]) {
    assert.doesNotMatch(output, /\[\[formation\.|instant[- ]quote|devis instantané|245[',]000 CHF|SO-FIT [—–] (Swiss professional training|Syndicat des organismes)/i);
  }
});

test("published extracts avoid unsupported promises and precision", () => {
  for (const output of [txt, full]) {
    assert.doesNotMatch(output, /garantie de conformité lors de contrôles|garantit la conformité|compliance guaranteed during AVS|ensures compliance during AVS|trois fois le coût d'un accompagnement|80\s*% (?:des PME|of SMEs)|salaires restent confidentiels vis-à-vis|point qui bloque le plus facilement/i);
  }
  for (const locale of locales) {
    const prompt = buildAgentSystemPrompt(locale);
    assert.match(prompt, /Avoid guarantees, unsourced figures/);
    assert.match(prompt, /Direct contact is available immediately/);
  }
});
