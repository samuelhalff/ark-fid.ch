# AI Visibility Content Cleanup Plan

## Purpose

Reduce duplicate and near-duplicate resource content so search engines and AI assistants can identify the strongest canonical pages for Ark Fiduciaire SA topics.

## Canonical Article Clusters

| Topic cluster | Keep as canonical | Merge or redirect candidates | Recommendation |
| --- | --- | --- | --- |
| Registre du commerce | `/ressources/articles/registre-commerce-suisse-guide-pratique-documents-delais-erreurs/` | `registre-commerce-suisse-documents-delais-erreurs-couts`, `registre-commerce-suisse-guide-inscription-documents-delais-erreurs-couts-2026`, `registre-commerce-suisse-inscription-guide-pratique`, `registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026` | Keep the practical documents/delays/errors guide. Merge distinct examples into the canonical article, then 301 old slugs where mappings are exact. Some redirects already exist in `next.config.js`; review remaining slugs before adding more. |
| LBA / AML / KYC | `/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/` | `lba-aml-obligations-fiduciaire-kyc-risques`, `aml-lba-domiciliation-incorporation-suisse-so-fit` | Keep the broad obligations guide. Merge SO-FIT specific proof into a short section if verified. Add canonical/noindex to narrower duplicates if redirect mapping is not yet approved. |
| Domiciliation / substance | `/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/` | `domiciliation-suisse-risques-substance-contrats`, `domiciliation-suisse-entreprises-controles-substance-risques-2026`, `domiciliation-entreprise-geneve` | Keep one Switzerland substance guide plus the Geneva service page as commercial target. Merge repeated contract/substance/risk sections. Use service-page internal links for buyer intent. |
| SA / Sàrl creation | `/ressources/articles/creer-sarl-ou-sa-geneve-differences-couts-gouvernance-fiscalite/` | `creer-sarl-ou-sa-geneve-2026-guide-complet`, `creer-une-sarl-ou-une-sa-geneve-criteres-couts-gouvernance-fiscalite`, `constitution-societe-geneve-etapes-actualisees-2025-solutions-pme-independants`, `creer-entreprise-suisse` | Keep the Geneva SA/Sàrl comparison as canonical for buyer searches. Keep a broader Switzerland company-creation guide only if it has a clearly distinct national scope. |
| Odoo accounting / TVA | `/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/` | `odoo-suisse-parametrage-tva-erreurs`, `odoo-suisse-comptabilite-parametrage-tva`, `odoo-suisse-parametrage-comptabilite-tva-erreurs`, `odoo-18-nouveautes-comptabilite-suisse-2025`, `odoo-18-nouveautes-comptabilite-fiduciaire-geneve` | Keep one evergreen Swiss Odoo accounting and TVA guide. Merge useful Odoo 18 points into a dated changelog section or noindex dated duplicates. Link prominently to `/services/odoo/`. |
| Payroll / social charges | `/ressources/articles/cotisations-sociales-suisse-guide-2026-employeur-exemples-erreurs-faq/` | `guide-cotisations-sociales-employeurs-suisse-2026`, `optimisation-charges-sociales-suisse-romande-guide-independants-pme-2025`, `optimiser-les-charges-sociales-en-suisse-romande-2026-erreurs-frequentes-pour-pme-independants`, `swissdec-5-paie-geneve-obligations-2025`, `swissdec-5-0-et-salaires-geneve-2025-points-cles` | Keep one employer social charges guide. Keep Swissdec as a narrow technical article only if it remains maintained; otherwise merge into payroll guide and noindex dated duplicates. |
| TVA reform / compliance | `/ressources/articles/optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants/` | `anticiper-tva-geneve-fin-2025-preparer-2026`, `impacts-tva-2025-geneve-pme`, `tva-2025-geneve-impact-pme-revision-fiscale`, `preparer-pme-independants-tva-2026`, `modifications-tva-2025-changements-commerces-entreprises` | Keep one updated TVA declaration guide. Consolidate dated reform articles after confirming what remains legally current. |
| Clôture comptable | `/ressources/articles/cloture-comptable-pme-checklist-delais-controle/` | `cloture-comptable-pme-delais-controle-interne-et-erreurs-courantes`, `inventaire-stock-cloture-comptable-pme-suisse-2026` | Keep the checklist as main guide. Keep inventory/stock only as a specialized subtopic if internally linked from the checklist. |

## Safe Changes Implemented Now

- Service page longform content was replaced with concise, service-specific structures in FR and EN.
- No articles were deleted.
- No new article redirects were added beyond existing redirect mappings.
- Public pages do not claim rankings, awards, review counts or client volumes.

## TODOs Requiring Business or Editorial Confirmation

- Confirm which article in each cluster should be the official canonical source before adding more redirects.
- Confirm whether dated 2025 articles should be updated, noindexed, merged, or kept as historical resources.
- Confirm whether the SO-FIT/OAR-SRO LBA affiliation has a public listing that can be linked.
- Confirm whether Odoo partner directory details can be linked from the Odoo service page.
- Confirm any approved anonymized case studies before publishing proof content.

## Internal Link Updates To Prioritize

- Point domiciliation/substance articles to `/fr/services/domiciliation/` and `/en/services/domiciliation/`.
- Point SA/Sàrl articles to `/fr/services/constitution-entreprise/` and `/en/services/incorporation/`.
- Point Odoo articles to `/fr/services/odoo/` and `/en/services/odoo/`.
- Point payroll/social charge articles to `/fr/services/paie/` and `/en/services/payroll/`.
- Point accounting close/checklist articles to `/fr/services/comptabilite/` and `/en/services/accounting/`.

## Consolidation 2026-12-05 (audit of AI-written duplicates)

24 duplicate articles were removed from every locale and redirected permanently, in one hop, to the article
or service page that stays (`ARTICLE_CONSOLIDATIONS_2026_12` and `ARTICLE_TO_SERVICE_2026_12` in
`next.config.js`, tested in `scripts/article-redirects.test.js`). Where the audit asked for a merge, the
short unique and legally checked content of the source was moved into the winner first.

| Winner | Removed (301) |
| --- | --- |
| `opting-out-revision-suisse-conditions-risques-checklist-2026` | `opting-out-revision-suisse-2026-conditions-risques-documents-checklist` |
| `paie-frontaliers-teletravail-2026-regles-controle` | `frontaliers-teletravail-2026-geneve-paies-assurances-sociales-seuils-controles` |
| `nouvelles-exigences-gouvernance-pme-suisse-2026-conseil-administration` | `diversite-independance-conseil-administration-sa-suisse-2026` (merged) |
| `odoo-facture-qr-camt-rapprochement-bancaire-suisse-2026` | `facturation-electronique-suisse-2026-qr-archivage-odoo-automatismes-pme` (merged) |
| `due-diligence-financiere-achat-pme-suisse-controles-cles-2026` | `rapport-due-diligence-financiere-acquisition-pme-suisse-2026`, `due-diligence-financiere-pme-suisse-controles-avant-acquisition-2026`, `due-diligence-financiere-achat-pme-suisse-checklist-experts-2026` |
| `domiciliation-suisse-substance-risques-guide-2026` | `risques-et-defis-domiciliation-bancaire-suisse-2026`, `choix-adresse-et-domiciliation-siege-suisse-2026-obligations-strategies-risques`, `reglementations-domiciliation-entreprise-suisse-substance-transparence-2026` |
| `revision-controle-restreint-ordinaire-opting-out-suisse-2026` | `preparer-dossier-audit-pme-suisse-2026-checklist-justificatifs-controles`, `revision-audit-controle-restreint-ordinaire-pme-suisse-2026` (merged) |
| `tableau-de-bord-dirigeant-kpis-financiers-pme-suisse-2026` | `budget-forecast-pme-piloter-cashflow-2026`, `tableau-de-bord-financier-pme-kpis-essentiels-indicateurs-suisse-2026` (merged) |
| `/services/outsourcing` (FR `/services/externalisation`) | `outsourcing-bpo-pme-geneve-2026-avantages-risques-mythes-realite` |
| `transmission-entreprise-geneve-succession-strategique-pme-famille-2025` | `transmission-entreprise-familiale-valorisation-fiscalite-comptabilite-suisse-2026` |
| `succession-entrepreneur-suisse-preparer-patrimoine-societe-fiscalite-2026` | `succession-entrepreneur-cartographie-preparation-fiscalite-gouvernance-suisse-2026` |
| `/services/taxes` (FR `/services/fiscalite`) | `declaration-personnes-privees-suisse-processus-outils-canton-2026` |
| `creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026` | `processus-creation-sarl-geneve-etapes-registre-commerce-capital-2026` |
| `optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants` | `switzerland-vat-rate-2026-complete-guide-exceptions`, `modifications-tva-2025-changements-commerces-entreprises` |
| `odoo-comptabilite-tva-suisse-parametrage-controles` | `odoo-controle-interne-droits-acces-piste-audit-factures-fournisseurs-pme-2026` (merged) |
| `cloture-comptable-pme-checklist-delais-controle` | `inventaire-stock-cloture-comptable-pme-suisse-2026` (merged) |
| `controle-interne-pme-separation-taches-matrice-acces-risques-2026` | `controle-interne-pme-securisation-facturation-achats-paiements-acces-bancaires-2026` |
