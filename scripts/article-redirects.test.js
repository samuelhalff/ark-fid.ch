#!/usr/bin/env node
// Duplicate-article consolidation: every removed source slug must redirect (one hop,
// both slash forms, permanent) to a target that exists in all locales.
const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { LEGACY_ARTICLE_LOCALES } = require("./lib/articleLocales");

const ROOT = path.resolve(__dirname, "..");
const LOCALES = ["fr", "en", "de", "es", "pt"];
const ARTICLE_PREFIX = "/:locale/ressources/articles/";

const PAIRS = [
  [
    "domiciliation-suisse-entreprises-contrats-substance-risques-2026",
    // repointed 2026-10-26 when its former target was merged into the cluster winner
    "domiciliation-suisse-substance-risques-guide-2026",
  ],
  [
    "tva-2025-geneve-impact-pme-revision-fiscale",
    "impacts-tva-2025-geneve-pme",
  ],
  [
    "teletravail-frontaliers-2025-paie-geneve",
    "paie-frontaliers-teletravail-2026-regles-controle",
  ],
  [
    "certificat-de-salaire-suisse-2026-erreurs-frequentes-controles-checklist-employeur",
    "certificat-salaire-erreurs-controles",
  ],
  [
    "creer-sarl-ou-sa-geneve-2026-guide-complet",
    "creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026",
  ],
  // Cluster consolidation 2026-10-26 (domiciliation, outsourcing/payroll, PV)
  [
    "domiciliation-suisse-entreprises-2026-contrat-substance-risques",
    "domiciliation-suisse-substance-risques-guide-2026",
  ],
  [
    "outsourcing-administratif-pme-geneve-solutions-avantages-2025",
    "externalisation-comptabilite-geneve-pme-avantages-etapes-solutions-2025",
  ],
  [
    "reformer-l-externalisation-de-la-direction-financiere-pour-les-pme-a-geneve-en-2025",
    "outsourcing-finance-cfo-a-la-demande",
  ],
  [
    "swissdec-5-paie-geneve-obligations-2025",
    "swissdec-5-0-et-salaires-geneve-2025-points-cles",
  ],
  [
    "nouveautes-paie-geneve-2025-regles-frontaliers-teletravail",
    "paie-frontaliers-teletravail-2026-regles-controle",
  ],
  [
    "mise-en-place-ou-amelioration-du-controle-des-proces-verbaux-et-assemblees-generales-en-pme-geneve-2025-solutions-pratiques",
    "proces-verbal-assemblee-generale-obligations-redaction-suisse-2025",
  ],
  // Accented slug renamed to ASCII 2026-11-26 (the accented URL answered 404). Next.js
  // matches redirect sources against the percent-encoded path, hence "%C3%A8" for "è".
  [
    "frais-professionnels-dirigeant-pme-suisse-bar%C3%A8mes-2026-limites-justificatifs-controles",
    "frais-professionnels-dirigeant-pme-suisse-baremes-2026-limites-justificatifs-controles",
  ],
  // Duplicate AI-article consolidation 2026-12-05
  ["opting-out-revision-suisse-2026-conditions-risques-documents-checklist", "opting-out-revision-suisse-conditions-risques-checklist-2026"],
  ["frontaliers-teletravail-2026-geneve-paies-assurances-sociales-seuils-controles", "paie-frontaliers-teletravail-2026-regles-controle"],
  ["diversite-independance-conseil-administration-sa-suisse-2026", "nouvelles-exigences-gouvernance-pme-suisse-2026-conseil-administration"],
  ["facturation-electronique-suisse-2026-qr-archivage-odoo-automatismes-pme", "odoo-facture-qr-camt-rapprochement-bancaire-suisse-2026"],
  ["rapport-due-diligence-financiere-acquisition-pme-suisse-2026", "due-diligence-financiere-achat-pme-suisse-controles-cles-2026"],
  ["due-diligence-financiere-pme-suisse-controles-avant-acquisition-2026", "due-diligence-financiere-achat-pme-suisse-controles-cles-2026"],
  ["due-diligence-financiere-achat-pme-suisse-checklist-experts-2026", "due-diligence-financiere-achat-pme-suisse-controles-cles-2026"],
  ["risques-et-defis-domiciliation-bancaire-suisse-2026", "domiciliation-suisse-substance-risques-guide-2026"],
  ["choix-adresse-et-domiciliation-siege-suisse-2026-obligations-strategies-risques", "domiciliation-suisse-substance-risques-guide-2026"],
  ["reglementations-domiciliation-entreprise-suisse-substance-transparence-2026", "domiciliation-suisse-substance-risques-guide-2026"],
  ["preparer-dossier-audit-pme-suisse-2026-checklist-justificatifs-controles", "revision-controle-restreint-ordinaire-opting-out-suisse-2026"],
  ["revision-audit-controle-restreint-ordinaire-pme-suisse-2026", "revision-controle-restreint-ordinaire-opting-out-suisse-2026"],
  ["budget-forecast-pme-piloter-cashflow-2026", "tableau-de-bord-dirigeant-kpis-financiers-pme-suisse-2026"],
  ["tableau-de-bord-financier-pme-kpis-essentiels-indicateurs-suisse-2026", "tableau-de-bord-dirigeant-kpis-financiers-pme-suisse-2026"],
  ["transmission-entreprise-familiale-valorisation-fiscalite-comptabilite-suisse-2026", "transmission-entreprise-geneve-succession-strategique-pme-famille-2025"],
  ["succession-entrepreneur-cartographie-preparation-fiscalite-gouvernance-suisse-2026", "succession-entrepreneur-suisse-preparer-patrimoine-societe-fiscalite-2026"],
  ["processus-creation-sarl-geneve-etapes-registre-commerce-capital-2026", "creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026"],
  ["switzerland-vat-rate-2026-complete-guide-exceptions", "optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants"],
  ["modifications-tva-2025-changements-commerces-entreprises", "optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants"],
  ["odoo-controle-interne-droits-acces-piste-audit-factures-fournisseurs-pme-2026", "odoo-comptabilite-tva-suisse-parametrage-controles"],
  ["inventaire-stock-cloture-comptable-pme-suisse-2026", "cloture-comptable-pme-checklist-delais-controle"],
  ["controle-interne-pme-securisation-facturation-achats-paiements-acces-bancaires-2026", "controle-interne-pme-separation-taches-matrice-acces-risques-2026"],
];

describe("article slugs", () => {
  it("are lowercase ASCII (an accented slug answered 404 in every locale)", () => {
    for (const locale of LOCALES) {
      for (const slug of slugsFor(locale)) {
        assert.match(slug, /^[a-z0-9-]+$/, `${locale}: ${slug}`);
      }
    }
  });
});

const slugsFor = (locale) => {
  const file = path.join(ROOT, "src/translations", locale, "ressources.json");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return new Set((data.Articles || []).map((a) => a.slug));
};

describe("duplicate article redirects", () => {
  let rules = [];

  before(async () => {
    const config = require(path.join(ROOT, "next.config.js"));
    rules = await config.redirects();
  });

  for (const [source, target] of PAIRS) {
    describe(source, () => {
      it("redirects permanently in both slash forms to the target", () => {
        for (const form of [
          `${ARTICLE_PREFIX}${source}/`,
          `${ARTICLE_PREFIX}${source}`,
        ]) {
          const matches = rules.filter((r) => r.source === form);
          assert.equal(matches.length, 1, `exactly one rule for ${form}`);
          assert.equal(matches[0].permanent, true);
          assert.equal(matches[0].destination, `${ARTICLE_PREFIX}${target}/`);
        }
      });

      it("is absent from every locale and the target exists in FR/EN/DE", () => {
        for (const locale of LOCALES) {
          const slugs = slugsFor(locale);
          assert.equal(slugs.has(source), false, `${source} still in ${locale}`);
          // ES/PT only carry older articles (FR/EN/DE-only policy): a target may be absent there.
          if (!LEGACY_ARTICLE_LOCALES.includes(locale)) {
            assert.equal(slugs.has(target), true, `${target} missing in ${locale}`);
          }
        }
      });

      it("does not chain (target is not itself a redirect source)", () => {
        const redirectedSlugs = new Set(
          rules
            .filter((r) => r.source.startsWith(ARTICLE_PREFIX))
            .map((r) =>
              r.source.slice(ARTICLE_PREFIX.length).replace(/\/$/, ""),
            ),
        );
        assert.equal(redirectedSlugs.has(target), false);
      });
    });
  }

  // Articles redirected to a service page (2026-12-05): FR has localized service slugs.
  for (const [source, base, fr] of [
    ["outsourcing-bpo-pme-geneve-2026-avantages-risques-mythes-realite", "/services/outsourcing", "/services/externalisation"],
    ["declaration-personnes-privees-suisse-processus-outils-canton-2026", "/services/taxes", "/services/fiscalite"],
  ]) {
    it(`${source} redirects in one hop to the localized service page`, () => {
      for (const slash of ["/", ""]) {
        const frRule = rules.filter((r) => r.source === `/fr/ressources/articles/${source}${slash}`);
        assert.equal(frRule.length, 1);
        assert.equal(frRule[0].permanent, true);
        assert.equal(frRule[0].destination, `/fr${fr}/`);
        const other = rules.filter((r) => r.source === `/:locale(en|de|es|pt)/ressources/articles/${source}${slash}`);
        assert.equal(other.length, 1);
        assert.equal(other[0].destination, `/:locale${base}/`);
      }
      for (const locale of LOCALES) {
        assert.equal(slugsFor(locale).has(source), false, `${source} still in ${locale}`);
      }
    });
  }

  it("leaves no article content or references linking to a removed slug", () => {
    for (const locale of LOCALES) {
      const raw = fs.readFileSync(
        path.join(ROOT, "src/translations", locale, "ressources.json"),
        "utf8",
      );
      for (const [source] of PAIRS) {
        // encoded and decoded forms (a source may be percent-encoded, e.g. "%C3%A8")
        for (const form of new Set([source, decodeURIComponent(source)])) {
          const re = new RegExp(`articles/${form}(?![\\w-])`);
          assert.equal(re.test(raw), false, `${locale} still links to ${form}`);
        }
      }
    }
  });
});

