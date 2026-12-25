const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true",
  openAnalyzer: false,
});

// Cluster consolidation (2026-10-26): weak articles overlapping a stronger article
// on the same queries (90-day GSC data), removed from every locale. [source, winner]
const ARTICLE_CONSOLIDATIONS_2026_10 = [
  ["domiciliation-suisse-entreprises-2026-contrat-substance-risques", "domiciliation-suisse-substance-risques-guide-2026"],
  ["outsourcing-administratif-pme-geneve-solutions-avantages-2025", "externalisation-comptabilite-geneve-pme-avantages-etapes-solutions-2025"],
  ["reformer-l-externalisation-de-la-direction-financiere-pour-les-pme-a-geneve-en-2025", "outsourcing-finance-cfo-a-la-demande"],
  ["swissdec-5-paie-geneve-obligations-2025", "swissdec-5-0-et-salaires-geneve-2025-points-cles"],
  ["nouveautes-paie-geneve-2025-regles-frontaliers-teletravail", "paie-frontaliers-teletravail-2026-regles-controle"],
  ["mise-en-place-ou-amelioration-du-controle-des-proces-verbaux-et-assemblees-generales-en-pme-geneve-2025-solutions-pratiques", "proces-verbal-assemblee-generale-obligations-redaction-suisse-2025"],
];
// Duplicate AI-article consolidation (audit 2026-12-05): source removed from every
// locale, unique content merged into the winner first where the audit asked for it.
const ARTICLE_CONSOLIDATIONS_2026_12 = [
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
// Articles whose best destination is a service page. Only FR localizes service
// slugs (src/lib/paths.ts), so FR gets its own rule to avoid a second hop.
// [source slug, base service path, FR service path]
const ARTICLE_TO_SERVICE_2026_12 = [
  ["outsourcing-bpo-pme-geneve-2026-avantages-risques-mythes-realite", "/services/outsourcing", "/services/externalisation"],
  ["declaration-personnes-privees-suisse-processus-outils-canton-2026", "/services/taxes", "/services/fiscalite"],
];
const ARTICLE_PREFIX = "/:locale/ressources/articles/";
const consolidationRedirects = (pairs) =>
  pairs.flatMap(([source, target]) =>
    [`${ARTICLE_PREFIX}${source}/`, `${ARTICLE_PREFIX}${source}`].map((from) => ({
      source: from,
      destination: `${ARTICLE_PREFIX}${target}/`,
      permanent: true,
    })),
  );
const articleToServiceRedirects = (rows) =>
  rows.flatMap(([source, servicePath, frServicePath]) =>
    ["/", ""].flatMap((slash) => [
      {
        source: `/fr/ressources/articles/${source}${slash}`,
        destination: `/fr${frServicePath}/`,
        permanent: true,
      },
      {
        source: `/:locale(en|de|es|pt)/ressources/articles/${source}${slash}`,
        destination: `/:locale${servicePath}/`,
        permanent: true,
      },
    ]),
  );

/** @type {import('next').NextConfig} */
const baseConfig = {
  trailingSlash: true,
  // Let middleware own URL canonicalization so slashless requests do not hit
  // a framework-level redirect before locale normalization/noindex headers apply.
  skipTrailingSlashRedirect: true,
  // Metadata (title, description, canonical, hreflang) goes in <head> for
  // every client instead of being streamed into <body>: crawlers that do not
  // run JavaScript (GPTBot, ClaudeBot, PerplexityBot) and Googlebot read it there.
  htmlLimitedBots: /.*/,
  // Disable source maps on CI by default. Enable explicitly with BUILD_SOURCEMAPS=true
  productionBrowserSourceMaps: process.env.BUILD_SOURCEMAPS === "true",
  experimental: {
    optimizePackageImports: ["lucide-react", "react-hook-form", "sonner"],
    optimizeCss: true,
    swcPlugins: [
      // Configure SWC to skip polyfills for modern browsers
    ],
    esmExternals: true, // prefer native ESM deps
  },
  // Ensure runtime access to JSON translation files in standalone/serverless outputs.
  outputFileTracingIncludes: {
    "/**/*": ["src/translations/**/*"],
  },
  ...(process.env.NODE_ENV === "production" ? { output: "standalone" } : {}),
  images: {
    unoptimized: false,
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 640, 768, 1024, 1280, 1920],
    imageSizes: [16, 24, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 31536000, // 1 year for static assets
  },
  compiler: {
    removeConsole:
      process.env.NODE_ENV === "production"
        ? { exclude: ["error", "warn"] }
        : false,
    reactRemoveProperties: true,
  },
  // First-load JS: the root layout and the [locale] layout are separate entries,
  // and webpack's default 20 KB minimum keeps the small modules they share
  // (theme provider, icons, analytics helper, next/dynamic runtime…) copied
  // into each of them. Both load on every page, so one shared chunk is never
  // a waste: put those modules in it once.
  webpack(config, { isServer, dev }) {
    const splitChunks = config.optimization && config.optimization.splitChunks;
    if (!isServer && !dev && splitChunks && splitChunks.cacheGroups) {
      splitChunks.cacheGroups.layoutShared = {
        name: "layout-shared",
        chunks: "all",
        minChunks: 2,
        enforce: true,
        priority: 20,
        test: /[\\/]node_modules[\\/](next-themes|clsx)[\\/]|[\\/]node_modules[\\/]next[\\/]dist[\\/](esm[\\/])?(shared[\\/]lib[\\/](lazy-dynamic[\\/]|app-dynamic)|api[\\/]app-dynamic)|[\\/]src[\\/]lib[\\/](analytics|utils|paths)\.ts$|[\\/]src[\\/]components[\\/](Defer|icons[\\/]lite-icons|ui[\\/]tracked-link)\.tsx$/,
      };
    }
    return config;
  },
  async redirects() {
    // Redirect old FR English-slugged URLs to localized French slugs
    return [
      // Redirect non-locale service URLs to French locale equivalents
      {
        source: "/services/accounting",
        destination: "/fr/services/comptabilite/",
        permanent: true,
      },
      {
        source: "/services/accounting/",
        destination: "/fr/services/comptabilite/",
        permanent: true,
      },
      {
        source: "/services/taxes",
        destination: "/fr/services/fiscalite/",
        permanent: true,
      },
      {
        source: "/services/taxes/",
        destination: "/fr/services/fiscalite/",
        permanent: true,
      },
      {
        source: "/services/payroll",
        destination: "/fr/services/paie/",
        permanent: true,
      },
      {
        source: "/services/payroll/",
        destination: "/fr/services/paie/",
        permanent: true,
      },
      {
        source: "/services/incorporation",
        destination: "/fr/services/constitution-entreprise/",
        permanent: true,
      },
      {
        source: "/services/incorporation/",
        destination: "/fr/services/constitution-entreprise/",
        permanent: true,
      },
      {
        source: "/services/outsourcing",
        destination: "/fr/services/externalisation/",
        permanent: true,
      },
      {
        source: "/services/outsourcing/",
        destination: "/fr/services/externalisation/",
        permanent: true,
      },
      {
        source: "/services/corporate",
        destination: "/fr/services/services-corporatifs/",
        permanent: true,
      },
      {
        source: "/services/corporate/",
        destination: "/fr/services/services-corporatifs/",
        permanent: true,
      },
      {
        source: "/services/domiciliation",
        destination: "/fr/services/domiciliation/",
        permanent: true,
      },
      {
        source: "/services/domiciliation/",
        destination: "/fr/services/domiciliation/",
        permanent: true,
      },
      {
        source: "/services/odoo",
        destination: "/fr/services/odoo/",
        permanent: true,
      },
      {
        source: "/services/odoo/",
        destination: "/fr/services/odoo/",
        permanent: true,
      },
      {
        source: "/services/family-office",
        destination: "/fr/services/family-office/",
        permanent: true,
      },
      {
        source: "/services/family-office/",
        destination: "/fr/services/family-office/",
        permanent: true,
      },
      {
        source: "/services/mergers-acquisitions",
        destination: "/fr/services/fusions-acquisitions/",
        permanent: true,
      },
      {
        source: "/services/mergers-acquisitions/",
        destination: "/fr/services/fusions-acquisitions/",
        permanent: true,
      },
      {
        source: "/services/paie",
        destination: "/fr/services/paie/",
        permanent: true,
      },
      {
        source: "/services/paie/",
        destination: "/fr/services/paie/",
        permanent: true,
      },
      // Redirect old FR English-slugged URLs to localized French slugs
      {
        source: "/fr/services/accounting",
        destination: "/fr/services/comptabilite/",
        permanent: true,
      },
      {
        source: "/fr/services/accounting/",
        destination: "/fr/services/comptabilite/",
        permanent: true,
      },
      {
        source: "/fr/services/taxes",
        destination: "/fr/services/fiscalite/",
        permanent: true,
      },
      {
        source: "/fr/services/taxes/",
        destination: "/fr/services/fiscalite/",
        permanent: true,
      },
      {
        source: "/fr/services/payroll",
        destination: "/fr/services/paie/",
        permanent: true,
      },
      {
        source: "/fr/services/payroll/",
        destination: "/fr/services/paie/",
        permanent: true,
      },
      {
        source: "/fr/services/outsourcing",
        destination: "/fr/services/externalisation/",
        permanent: true,
      },
      {
        source: "/fr/services/outsourcing/",
        destination: "/fr/services/externalisation/",
        permanent: true,
      },
      {
        source: "/fr/services/mergers-acquisitions",
        destination: "/fr/services/fusions-acquisitions/",
        permanent: true,
      },
      {
        source: "/fr/services/mergers-acquisitions/",
        destination: "/fr/services/fusions-acquisitions/",
        permanent: true,
      },
      {
        source: "/fr/services/corporate",
        destination: "/fr/services/services-corporatifs/",
        permanent: true,
      },
      {
        source: "/fr/services/corporate/",
        destination: "/fr/services/services-corporatifs/",
        permanent: true,
      },
      {
        source: "/fr/services/incorporation",
        destination: "/fr/services/constitution-entreprise/",
        permanent: true,
      },
      {
        source: "/fr/services/incorporation/",
        destination: "/fr/services/constitution-entreprise/",
        permanent: true,
      },
      ...consolidationRedirects(ARTICLE_CONSOLIDATIONS_2026_10),
      ...consolidationRedirects(ARTICLE_CONSOLIDATIONS_2026_12),
      ...articleToServiceRedirects(ARTICLE_TO_SERVICE_2026_12),
      // Duplicate-article consolidation (Oct 2026): source removed from all locales
      {
        source: "/:locale/ressources/articles/domiciliation-suisse-entreprises-contrats-substance-risques-2026/",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-suisse-entreprises-contrats-substance-risques-2026",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/tva-2025-geneve-impact-pme-revision-fiscale/",
        destination: "/:locale/ressources/articles/impacts-tva-2025-geneve-pme/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/tva-2025-geneve-impact-pme-revision-fiscale",
        destination: "/:locale/ressources/articles/impacts-tva-2025-geneve-pme/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/teletravail-frontaliers-2025-paie-geneve/",
        destination: "/:locale/ressources/articles/paie-frontaliers-teletravail-2026-regles-controle/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/teletravail-frontaliers-2025-paie-geneve",
        destination: "/:locale/ressources/articles/paie-frontaliers-teletravail-2026-regles-controle/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/certificat-de-salaire-suisse-2026-erreurs-frequentes-controles-checklist-employeur/",
        destination: "/:locale/ressources/articles/certificat-salaire-erreurs-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/certificat-de-salaire-suisse-2026-erreurs-frequentes-controles-checklist-employeur",
        destination: "/:locale/ressources/articles/certificat-salaire-erreurs-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/creer-sarl-ou-sa-geneve-2026-guide-complet/",
        destination: "/:locale/ressources/articles/creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/creer-sarl-ou-sa-geneve-2026-guide-complet",
        destination: "/:locale/ressources/articles/creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026/",
        permanent: true,
      },
      // SOGC statistics: monthly URL replaced by the evergreen page (fr/en/de only;
      // the report was never published in es/pt). 301 as requested by the owner.
      {
        source: "/:locale(fr|en|de)/ressources/articles/creations-entreprises-geneve-suisse-romande-septembre-2026/",
        destination: "/:locale/ressources/articles/creations-entreprises-geneve-suisse-romande-statistiques/",
        statusCode: 301,
      },
      {
        source: "/:locale(fr|en|de)/ressources/articles/creations-entreprises-geneve-suisse-romande-septembre-2026",
        destination: "/:locale/ressources/articles/creations-entreprises-geneve-suisse-romande-statistiques/",
        statusCode: 301,
      },
      // Slug published with an accent ("barèmes"): every locale answered 404 while the
      // sitemap listed it. Slugs are ASCII only now; the accented URL keeps working.
      {
        source: "/:locale/ressources/articles/frais-professionnels-dirigeant-pme-suisse-bar%C3%A8mes-2026-limites-justificatifs-controles/",
        destination: "/:locale/ressources/articles/frais-professionnels-dirigeant-pme-suisse-baremes-2026-limites-justificatifs-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/frais-professionnels-dirigeant-pme-suisse-bar%C3%A8mes-2026-limites-justificatifs-controles",
        destination: "/:locale/ressources/articles/frais-professionnels-dirigeant-pme-suisse-baremes-2026-limites-justificatifs-controles/",
        permanent: true,
      },
      // Consolidated article redirects — avoid 404s for merged content
      {
        source: "/:locale/ressources/articles/odoo-18-nouveautes-comptabilite-suisse-2025/",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-nouveautes-comptabilite-suisse-2025",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-nouveautes-comptabilite-fiduciaire-geneve/",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-nouveautes-comptabilite-fiduciaire-geneve",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-nouveautes-pour-gestion-comptable-et-paie-geneve-2025/",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-nouveautes-pour-gestion-comptable-et-paie-geneve-2025",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-paie-comptabilite-nouveautes-geneve-2025/",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-18-paie-comptabilite-nouveautes-geneve-2025",
        destination: "/:locale/services/odoo/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/optimiser-les-charges-sociales-en-suisse-romande-2026-erreurs-frequentes-pour-pme-independants/",
        destination: "/:locale/ressources/articles/optimisation-charges-sociales-suisse-romande-guide-independants-pme-2025/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/optimiser-les-charges-sociales-en-suisse-romande-2026-erreurs-frequentes-pour-pme-independants",
        destination: "/:locale/ressources/articles/optimisation-charges-sociales-suisse-romande-guide-independants-pme-2025/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/creer-sarl-ou-sa-geneve-differences-couts-gouvernance-fiscalite/",
        destination: "/:locale/ressources/articles/creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/creer-sarl-ou-sa-geneve-differences-couts-gouvernance-fiscalite",
        destination: "/:locale/ressources/articles/creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/creer-une-sarl-ou-une-sa-geneve-criteres-couts-gouvernance-fiscalite/",
        destination: "/:locale/ressources/articles/creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/creer-une-sarl-ou-une-sa-geneve-criteres-couts-gouvernance-fiscalite",
        destination: "/:locale/ressources/articles/creer-sarl-sa-geneve-criteres-capital-fiscalite-gouvernance-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/lba-fiduciaire-obligations-kyc-mros-2026/",
        destination: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/lba-fiduciaire-obligations-kyc-mros-2026",
        destination: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-suisse-comptabilite-parametrage-tva/",
        destination: "/:locale/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-suisse-comptabilite-parametrage-tva",
        destination: "/:locale/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-suisse-parametrage-comptabilite-tva-erreurs/",
        destination: "/:locale/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-suisse-parametrage-comptabilite-tva-erreurs",
        destination: "/:locale/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-suisse-parametrage-tva-erreurs/",
        destination: "/:locale/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/odoo-suisse-parametrage-tva-erreurs",
        destination: "/:locale/ressources/articles/odoo-comptabilite-tva-suisse-parametrage-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-documents-delais-erreurs-couts/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-documents-delais-erreurs-couts",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-guide-inscription-documents-delais-erreurs-couts-2026/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-guide-inscription-documents-delais-erreurs-couts-2026",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-guide-pratique-documents-delais-erreurs/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-guide-pratique-documents-delais-erreurs",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-inscription-guide-pratique/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-inscription-guide-pratique",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-suisse-entreprise-verifications-substance-risques-2026/",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-suisse-entreprise-verifications-substance-risques-2026",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-suisse-risques-substance-contrats/",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-suisse-risques-substance-contrats",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-transparence-ayants-droit-economiques-2026-sa-sarl-obligations-controle/",
        destination: "/:locale/ressources/articles/ayants-droit-economiques-registre-actions-sa-sarl-obligations-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-transparence-ayants-droit-economiques-2026-sa-sarl-obligations-controle",
        destination: "/:locale/ressources/articles/ayants-droit-economiques-registre-actions-sa-sarl-obligations-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/certificat-de-salaire-erreurs-controle-bonnes-pratiques-2026/",
        destination: "/:locale/ressources/articles/certificat-salaire-erreurs-controles/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/certificat-de-salaire-erreurs-controle-bonnes-pratiques-2026",
        destination: "/:locale/ressources/articles/certificat-salaire-erreurs-controles/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/succession-entrepreneur-preparer-patrimoine-societe-fiscalite-suisse-2026/",
        destination:
          "/:locale/ressources/articles/succession-entrepreneur-suisse-preparer-patrimoine-societe-fiscalite-2026/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/succession-entrepreneur-preparer-patrimoine-societe-fiscalite-suisse-2026",
        destination:
          "/:locale/ressources/articles/succession-entrepreneur-suisse-preparer-patrimoine-societe-fiscalite-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/preparer-pme-independants-tva-2026/",
        destination:
          "/:locale/ressources/articles/optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/preparer-pme-independants-tva-2026",
        destination:
          "/:locale/ressources/articles/optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/anticiper-tva-geneve-fin-2025-preparer-2026/",
        destination:
          "/:locale/ressources/articles/optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/anticiper-tva-geneve-fin-2025-preparer-2026",
        destination:
          "/:locale/ressources/articles/optimiser-declaration-tva-suisse-2026-erreurs-courantes-et-guides-concrets-pme-independants/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/domiciliation-suisse-entreprise-contrat-substance-risques-2026/",
        destination:
          "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/domiciliation-suisse-entreprise-contrat-substance-risques-2026",
        destination:
          "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/domiciliation-suisse-entreprises-controles-substance-risques-2026/",
        destination:
          "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source:
          "/:locale/ressources/articles/domiciliation-suisse-entreprises-controles-substance-risques-2026",
        destination:
          "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-guide-2026/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/registre-commerce-suisse-guide-2026",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/guide-registre-commerce-suisse-documents-delais-erreurs-couts/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/guide-registre-commerce-suisse-documents-delais-erreurs-couts",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/guide-pratique-registre-commerce-suisse/",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/guide-pratique-registre-commerce-suisse",
        destination: "/:locale/ressources/articles/registre-commerce-suisse-inscription-etapes-documents-delais-erreurs-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-dossier-conformite-fiduciaire/",
        destination: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-dossier-conformite-fiduciaire",
        destination: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/lba-aml-obligations-fiduciaire-kyc-risques/",
        destination: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/lba-aml-obligations-fiduciaire-kyc-risques",
        destination: "/:locale/ressources/articles/lba-aml-obligations-kyc-risques-fiduciaire-suisse/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/regles-pv-assemblee-generale-suisse-2026-guide-pratique-pme-independants/",
        destination: "/:locale/ressources/articles/proces-verbal-assemblee-generale-obligations-redaction-suisse-2025/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/regles-pv-assemblee-generale-suisse-2026-guide-pratique-pme-independants",
        destination: "/:locale/ressources/articles/proces-verbal-assemblee-generale-obligations-redaction-suisse-2025/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/cotisations-sociales-suisse-guide-2026-employeur-exemples-erreurs-faq/",
        destination: "/:locale/ressources/articles/guide-cotisations-sociales-employeurs-suisse-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/cotisations-sociales-suisse-guide-2026-employeur-exemples-erreurs-faq",
        destination: "/:locale/ressources/articles/guide-cotisations-sociales-employeurs-suisse-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/cloture-comptable-pme-checklist-delais-controle-qualite/",
        destination: "/:locale/ressources/articles/cloture-comptable-pme-delais-controle-interne-et-erreurs-courantes/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/cloture-comptable-pme-checklist-delais-controle-qualite",
        destination: "/:locale/ressources/articles/cloture-comptable-pme-delais-controle-interne-et-erreurs-courantes/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-entreprise-definition-contrats-risques/",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/domiciliation-entreprise-definition-contrats-risques",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/optimiser-domiciliation-et-direction-pme-suisse-romande-2026-pieges-etapes-conseils-pratiques/",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
      {
        source: "/:locale/ressources/articles/optimiser-domiciliation-et-direction-pme-suisse-romande-2026-pieges-etapes-conseils-pratiques",
        destination: "/:locale/ressources/articles/domiciliation-suisse-substance-risques-guide-2026/",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    // Map localized French slugs to existing English-slug routes for rendering
    return [
      {
        source: "/fr/services/comptabilite",
        destination: "/fr/services/accounting",
      },
      {
        source: "/fr/services/comptabilite/",
        destination: "/fr/services/accounting/",
      },
      { source: "/fr/services/fiscalite", destination: "/fr/services/taxes" },
      { source: "/fr/services/fiscalite/", destination: "/fr/services/taxes/" },
      { source: "/fr/services/paie", destination: "/fr/services/payroll" },
      { source: "/fr/services/paie/", destination: "/fr/services/payroll/" },
      {
        source: "/fr/services/externalisation",
        destination: "/fr/services/outsourcing",
      },
      {
        source: "/fr/services/externalisation/",
        destination: "/fr/services/outsourcing/",
      },
      {
        source: "/fr/services/fusions-acquisitions",
        destination: "/fr/services/mergers-acquisitions",
      },
      {
        source: "/fr/services/fusions-acquisitions/",
        destination: "/fr/services/mergers-acquisitions/",
      },
      {
        source: "/fr/services/services-corporatifs",
        destination: "/fr/services/corporate",
      },
      {
        source: "/fr/services/services-corporatifs/",
        destination: "/fr/services/corporate/",
      },
      {
        source: "/fr/services/constitution-entreprise",
        destination: "/fr/services/incorporation",
      },
      {
        source: "/fr/services/constitution-entreprise/",
        destination: "/fr/services/incorporation/",
      },
    ];
  },
  async headers() {
    return [
      // Cache Next.js static files aggressively
      {
        source: "/_next/static/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Public assets: file names carry no hash, so no "immutable" (a replaced
      // file must reach visitors). Indexable: the JSON-LD logo, share images
      // and team photos are meant to be found.
      {
        source: "/assets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=2592000, stale-while-revalidate=86400",
          },
        ],
      },
      // Favicons and icons
      {
        source:
          "/:icon(favicon\\.ico|favicon\\.png|favicon\\.svg|apple-touch-icon\\.png)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Self-hosted fonts in /public/fonts
      {
        source: "/fonts/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // Web manifests change rarely but validate on each request
      {
        source: "/:manifest(site\\.webmanifest|manifest\\.webmanifest)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      // Robots and sitemaps (revalidate each request)
      {
        source: "/:file(robots\\.txt|sitemap\\.xml|sitemap_index\\.xml)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      // Next.js internals - noindex
      {
        source: "/_next/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
    ];
  },
};

module.exports = withBundleAnalyzer(baseConfig);
