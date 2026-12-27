# Translation Keys Issue - Fix Summary

## Problem

Missing translation values showing as raw keys (e.g., `contact:Contact.CompanyName`) instead of actual translated text.

## Root Causes Identified

### 1. Missing i18n Import in Translation Components ❌

**Files affected:**

- `src/components/ui/translated-text.tsx`
- `src/components/ui/translated-text-array.tsx`

**Issue:** The i18n import was commented out:

```tsx
// import "@/src/i18n";  // ❌ WRONG - i18n not initialized!
```

**Fix:** Uncommented the imports:

```tsx
import "@/src/i18n"; // ✅ CORRECT - i18n initialized
```

### 2. Missing Translation Validation Script ❌

**Issue:** The `check-missing-translation-keys.js` script was accidentally deleted during repository cleanup.

**Fix:** Created two new validation scripts:

1. `scripts/validate-translations.js` - Validates 20 critical translation keys before build
2. `scripts/check-translation-usage.js` - Comprehensive codebase scanner (for manual use)

### 3. No Pre-build Validation ❌

**Issue:** No automated check to prevent missing translations from being deployed.

**Fix:** Added `prebuild` hook to package.json:

```json
"prebuild": "node scripts/validate-translations.js"
```

## Changes Made

### Fixed Files

1. ✅ `src/components/ui/translated-text.tsx` - Uncommented i18n import
2. ✅ `src/components/ui/translated-text-array.tsx` - Uncommented i18n import

### New Files

1. ✅ `scripts/validate-translations.js` - Pre-build validation (20 critical keys × 5 locales = 100 checks)
2. ✅ `scripts/check-translation-usage.js` - Comprehensive usage scanner

### Updated Files

1. ✅ `package.json` - Added `prebuild` hook and `validate:translations` command

## Validated Translation Keys

The validation now checks these critical keys across all 5 locales (en, fr, de, es, pt):

**Contact (8 keys):**

- `contact:Contact.CompanyName`
- `contact:Contact.Email`
- `contact:Contact.Phone`
- `contact:Contact.Address`
- `contact:Title`
- `contact:Form.Name`
- `contact:Form.Email`
- `contact:Form.Message`

**Navigation (4 keys):**

- `navbar:Home`

**Resources categories (7 keys):**

- `ressources:Categories.all`
- `ressources:Categories.accounting`
- `ressources:Categories.tax`
- `ressources:Categories.payroll`
- `ressources:Categories.corporate`
- `ressources:Categories.international`
- `ressources:Categories.digital`

**Resources article byline (1 key):**

- `ressources:PublicationResponsible` (top-level; publication-responsible line, not a review/authorship claim)

**Resources share controls (7 keys):**

- `ressources:Share.Article`
- `ressources:Share.LinkedIn`
- `ressources:Share.X`
- `ressources:Share.WhatsApp`
- `ressources:Share.Email`
- `ressources:Share.CopyLink`
- `ressources:Share.Copied`

- `navbar:Services`
- `navbar:About`
- `navbar:Contact`

**Footer (1 key):**

- `footer:Copyright`

**Home (3 keys):**

- `home:Hero.Title`
- `home:Hero.Description`
- `home:Services.Title`

**Cookie Consent (4 keys):**

- `cookie:Title`
- `cookie:Text`
- `cookie:Accept`
- `cookie:Decline`

**Total: 20 keys × 5 locales = 100 validations**

## Testing

```bash
# Manual validation
npm run validate:translations

# Runs automatically before build
npm run build
```

## Prevention

The pre-build validation will now:

1. ✅ Run before every `npm run build`
2. ✅ Check all critical translation keys exist
3. ✅ Validate across all 5 locales
4. ✅ Fail the build if any keys are missing
5. ✅ Display clear error messages

## Next Steps

1. Deploy the fix to production
2. Verify contact form displays correctly
3. Consider adding more keys to the validation list as needed
4. Run `npm run check-translation-usage` manually to scan for all used keys

## Notes

- The validation script is intentionally focused on critical keys (20) rather than all keys to keep build times fast
- For comprehensive validation, use `node scripts/check-translation-usage.js`
- All translation components now properly initialize i18n
- The `contact` namespace will now load correctly when used

## New Ressources Reference Keys (Oct 2025)

Added for a new multilingual article about company creation in Switzerland. These keys must exist in all locales under the `ressources` namespace:

- `ressources:KMU_Registre_Commerce` – Label for SECO/KMU Commercial Register guidance
- `ressources:GuideSocial_Creer_Son_Entreprise` – Label for “Guide Social” PDF about creating a business

Both keys have been added to: `src/translations/fr|en|de|es|pt/ressources.json`.

## New Ressources Reference Keys (Nov 2025 update)

- `ressources:admin_ch_optimisation_fiscale_patrimoine` – Label for the Fedlex Swiss Civil Code succession reference (used by the wealth management article).

## New Service Keys (Nov 2025)

Added for the Mergers & Acquisitions service launch. Ensure all locales include:

- `navbar:MAServices.Title`
- `servicesItems:MAServices.Title`
- `servicesItems:MAServices.Description`
- Full namespace `mna` for service page copy (`Hero.*`, `Presentation.*`)

### Service Card Toggle Labels (Nov 2025)

- `servicesItems:ShowMore`
- `servicesItems:ShowLess`

## New Agent Page Keys (Feb 2026)

Added for the new AI agent chat page. Ensure all locales include:

- `navbar:Agent`
- `agent:Title`
- `agent:Subtitle`
- `agent:Intro`
- `agent:Lead.Title`
- `agent:Lead.Description`
- `agent:Lead.Helper`
- `agent:Lead.VerificationLabel`
- `agent:Lead.VerificationRequired`
- `agent:Lead.Fields.Name`
- `agent:Lead.Fields.Email`
- `agent:Lead.Placeholders.Name`
- `agent:Lead.Placeholders.Email`
- `agent:Lead.Button`
- `agent:Lead.Confirmed`
- `agent:Chat.Placeholder`
- `agent:Chat.Send`
- `agent:Chat.Thinking`
- `agent:Chat.Error`
- `agent:Chat.UnverifiedPrice`
- `agent:Chat.RateLimit`
- `agent:Chat.StartHint`
- `agent:Chat.InvalidEmailDomain`
- `agent:Chat.PayloadTooLarge`
- `agent:Chat.ReadyHint`
- `agent:Chat.ClearHistory`
- `agent:Suggestions.Title`
- `agent:Suggestions.Items`
- `agent:Disclaimer`

### Assistant keys (Dec 2026)

- `agent:Suggestions.ServiceContext` and `agent:Suggestions.ServiceItems` (`{service}` = the service name, when the page is opened with `?service=<id>`)
- `agent:Chat.NewConversation`, `agent:Chat.NewConversationConfirm`, `agent:Chat.NewConversationConfirmButton`, `agent:Chat.NewConversationCancel`
- Reused from other namespaces (no copy): `contact:Errors.Required`, `contact:Errors.InvalidEmail`, `contact:Form.Success`, `servicesItems:*.Title`
- Explicit requests (round 6): `agent:Lead.OfferButton`, `agent:Lead.CallbackButton`, `agent:Lead.ActionsLabel`, `agent:Lead.OfferTitle`, `agent:Lead.OfferDescription`, `agent:Lead.CallbackTitle`, `agent:Lead.CallbackDescription`, `agent:Lead.Fields.Phone`, `agent:Lead.Placeholders.Phone`

## New AI Profile Keys (Jun 2026)

Added for the factual AI/search profile page. FR and EN include the full namespace; other locales currently fall back through the existing i18n behavior unless translated later.

- Full namespace `ai-profile` for profile page copy:
  - `ai-profile:Title`
  - `ai-profile:Intro`
  - `ai-profile:Sections`
  - `ai-profile:RecommendedTitle`
  - `ai-profile:RecommendedDescription`
  - `ai-profile:CanonicalTitle`
  - `ai-profile:CanonicalLinks`

## New Service Keys (Feb 2026 - Immigration)

Added for the Immigration service launch. Ensure all locales include:

- `servicesItems:ImmigrationServices.Title`
- `servicesItems:ImmigrationServices.Description`
- `services:ImmigrationServices.Title`
- `services:ImmigrationServices.Description`
- Full namespace `immigration` for service page copy (`Hero.*`, `Presentation.*`, `ImageAlt`)

## New Services Banner Keys (Feb 2026)

Added global service banner copy in the `services` namespace for all locales:

- `services:ExpertBanner.Title`
- `services:ExpertBanner.Description`
- `services:ExpertBanner.PrimaryCTA`
- `services:ExpertBanner.SecondaryCTA`

## New Services Scroll Hint Key (Feb 2026)

- `services:ScrollHint`

## New Home Trust Strip Keys (May 2026)

Added a compact landing-page trust strip for SO-FIT / OAR / SRO, Odoo and Swiss GAAP FER. Ensure all locales include:

- `home:Trust.Eyebrow`
- `home:Trust.Sofit.Title`
- `home:Trust.Sofit.Description`
- `home:Trust.Odoo.Title`
- `home:Trust.Odoo.Description`
- `home:Trust.Gaap.Title`
- `home:Trust.Gaap.Description`

## New Ressources Reference Keys (Feb 2026 - ANobAG)

Added for the ANobAG immigration article references. Ensure all locales include:

- `ressources:SVA Saint-Gall - ANobAG`
- `ressources:SVA Bâle-Campagne - ANobAG`
- `ressources:AKNW - ANobAG`
- `ressources:AKOW - ANobAG`
- `ressources:AK Zug - ANobAG`
- `ressources:Swissmem - ANobAG`
- `ressources:SEM - Travail UE/AELE`
- `ressources:SEM - Travail pays tiers`
- `ressources:SEM - Séjour en Suisse`
- `ressources:ch.ch - Travailler en Suisse`
- `ressources:Genève - Engager un étranger`

## New Service Long-Form Keys (Feb 2026 - SEO Expansion)

All service namespaces now include long-form copy for SEO and must be present across all locales:

- `Presentation.LongFormTitle`
- `Presentation.LongFormSections` (array of `{ Title, Body[] }`)

## New Home & CTA Keys (Feb 2026 - Translation & CTA Fixes)

### Home Scroll Hint

Added to the `home` namespace `Hero` object for floating scroll badge on the home page:

- `home:Hero.ScrollHint`
- `home:Services.Eyebrow`
- `home:About.Eyebrow`

### CTA Secondary Buttons

Added `SecondaryButtonText` to the `Contact` section of both `ressources` and `partners` namespaces across all locales so every CTA banner has both "Contact" and "Get instant quote" buttons:

- `ressources:Contact.SecondaryButtonText`
- `partners:Contact.SecondaryButtonText`

### Contact WhatsApp CTA

Added to the `contact` namespace across all locales for the global floating WhatsApp button and the contact-page WhatsApp badge:

- `contact:WhatsApp.Badge`
- `contact:WhatsApp.Open`

### Contact action panel polish (Mar 2026)

Added to the `contact` namespace across all locales for the redesigned contact-page action panel:

- `contact:BookingDescription`
- `contact:OrContactUs`
- `contact:CallLabel`
- `contact:CallDescription`
- `contact:WhatsApp.Description`

### Translation Bug Fix

Fixed article page (`app/[locale]/ressources/articles/[slug]/page.tsx`) which was accessing nested translation keys with raw object syntax (`ressources["Contact.Title"]`) instead of the `getTranslations()` dot-notation function. This caused the contact banner on articles to always show English fallback strings regardless of the active locale.

## New SO-FIT Affiliation Keys (Apr 2026)

Added for the discreet SO-FIT (OAR/SRO) affiliation mention across the site. Ensure all locales include:

### Footer namespace

- `footer:SoFitAffiliationPrefix` — rendered as small-print text next to a single external link to `https://so-fit.ch` in the footer legal area.
- `footer:OtherSites` (Nov 2026) — label of the small-print line linking the sister sites Ridger and houle.ai (brand names, never translated). Includes its colon (« Nos autres sites : »).
- `footer:MadeBy` (Nov 2026) — « Site réalisé par » credit; the link wraps this text and the houle.ai logo (`public/assets/houle-logo.svg` / `houle-logo-dark.svg`).

### Legal namespace

- `legal:Terms.SoFitAffiliation`
- `legal:Terms.SoFitAffiliationSuffix`

Both are rendered as a single discreet italicized small-print paragraph at the bottom of the Terms of Service page, with `SO-FIT` linked once to `https://so-fit.ch` (the name `SO-FIT` itself is never translated).

### Latest article translations

The article `aml-lba-domiciliation-incorporation-suisse-so-fit` (date `2026-04-21`) is now available in `fr`, `en`, `de`, `es`, `pt`, each with a small-print SO-FIT affiliation footnote at the end of the body.

## Service related articles (Oct 2026)

Added to the `services` namespace in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `services:ServiceRelated.Title` — heading of the related-articles list at the end of each service page (`src/components/ui/service-related-articles.tsx`, slugs mapped in `src/lib/serviceArticles.ts`).

## Assistant CTA, reviewer byline, pillar label, typical situations (Oct 2026)

Added in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `ressources:AssistantBlock.Eyebrow`, `.Title`, `.Description`, `.PrimaryCTA`, `.SecondaryCTA` — end-of-article block pointing to the assistant (`/agent/`) with contact as secondary (`app/[locale]/ressources/articles/[slug]/page.tsx`, tracked as `cta_click` `article_end_agent` / `article_end_contact`).
- `ressources:ReviewedBy` — reviewer byline, rendered only when an article has `reviewedBy` (team slug) and a `reviewedAt` date covering its current version.
- `services:ServiceRelated.PillarLabel` — label of the highlighted reference guide in the related-articles block (`servicePillarArticle` in `src/lib/serviceArticles.ts`).
- `services:TypicalSituations.Title`, `.Disclaimer`, `.SituationLabel`, `.WhatWeDoLabel` — shared labels of the typical situations block (`src/components/ui/service-typical-situations.tsx`).
- `<service>:TypicalSituations.Cases[].Situation` / `.WhatWeDo` in `domiciliation`, `payroll`, `accounting`, `incorporation`, `outsourcing` — two fictional examples per service; `accounting:TypicalSituations.PriceNote` — the only price shown (from `faq.json` Answer15).

## Consent Mode regional defaults and lead attribution (Oct 2026)

Added in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `contact:Form.AttributionNotice` — one-line notice above the contact form submit button (`src/components/ui/contact-form.tsx`).
- `agent:AttributionNotice` — same notice under the assistant start button (`src/components/agent/AgentChat.tsx`).
- `legal:Cookies.Measurement.Title`, `legal:Cookies.Measurement.Content[0..6]` — "How we measure visits" section of the cookies policy (Consent Mode, regional defaults, cookieless pings, how to refuse; [6] covers lba.ark-fid.ch).
- `legal:Privacy.WebAnalytics.Title`, `legal:Privacy.WebAnalytics.Content[0..3]` — web analytics and lead attribution section of the privacy policy.
- `legal:Privacy.DataCollection.WebsiteData.Items[5]` — attribution data item.

Changed values: `cookie:Title`, `cookie:Text`, `cookie:Accept` ("Accept"), `cookie:Decline` ("Refuse"), `legal:Cookies.Introduction.Content[1]`, `legal:Cookies.Types.Analytics.Description`, `legal:Cookies.Types.Marketing.Description`, `legal:Cookies.Types.Marketing.Providers`, `legal:Cookies.Management.ConsentBanner.Description`, `legal:Cookies.Management.ConsentBanner.Options[0..1]`.

## Same opt-out rule for every country (Nov 2026)

`legal:Cookies.Measurement.Content` now has 8 paragraphs (`[0..7]`, rendered by `app/[locale]/legal/cookies/page.tsx`): [0] the rule (no refusal counts as « Accepter »), [1] tools (GA4, GTM, PostHog, OpenAI pixel), [2] what is measured, [3] PostHog session replay, [4] retention, [5] US transfers (Swiss-U.S. DPF / standard contractual clauses), [6] how to refuse and what a refusal stops, [7] lba.ark-fid.ch. The regional (Switzerland / EU-EEA-UK / other countries) paragraphs are gone.

Changed values in all locales: `cookie:Text`, `legal:Cookies.Introduction.Content[1]`, `legal:Cookies.Types.Analytics.Providers`, `legal:Cookies.Types.Marketing.Description`, `legal:Cookies.Management.ConsentBanner.Options[0..1]`, `legal:Privacy.WebAnalytics.Content[0]` and `[2]`, `legal:Privacy.InternationalTransfers.Destinations.1`, and `locales.<locale>.cookies.text` in `src/lba/meta.json`.

## Mobile menu (Oct 2026)

Added in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `navbar:AllServices` — "all services" hub link at the end of the collapsible services list in the mobile menu (`src/components/navigation/ServicesMobile.tsx`).

## Google rating (Nov 2026)

`services:GoogleReviews` now holds only copy; the figures come from `src/data/google-rating.json` (Places API, refreshed weekly by `.github/workflows/google-rating-weekly.yml`, hidden after 60 days without a successful fetch). Rendered by `src/components/ui/google-rating.tsx` under the hero CTAs (home and service pages) and as a pill lower down (`google-reviews-badge.tsx`).

In all locales (`fr`, `en`, `de`, `es`, `pt`):

- `services:GoogleReviews.Label` — visible link text ("Google reviews"); the review count is no longer shown (Sam, 09.12.2026).
- `services:GoogleReviews.AriaLabel` — link label, `{rating}` placeholder.

Removed: `services:GoogleReviews.Rating`, `.Count`, `.Label`, `.CTA` (the hardcoded "30+" was never shown and is gone); `.One` / `.Other` removed 09.12.2026 with the count.

## Google reviews in the testimonials carousel (Nov 2026)

Two verbatim Google reviews at the top of `testimonials:List` in all locales: Pierre S. (Jul 2026, written in English; replaces the earlier paraphrased « Pierre Saouter » entry) and Mathis L. (Oct 2026, written in French). Fields: `source: "google"`, `date` (YYYY-MM), `lang`, `original`. In other languages the card shows the translation plus « translated from … · original: "…" »; quotes over 240 characters are clamped to five lines with a toggle. New keys in all locales: `testimonials:GoogleSource`, `testimonials:TranslatedFrom.fr` / `.en`, `testimonials:Original`, `testimonials:ReadMore`, `testimonials:ReadLess`.

## « Comment nous avez-vous trouvés ? » (Dec 2026)

Added to the `contact` namespace in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `contact:Form.FoundVia.Label`, `.Placeholder` — optional select after the message field of the contact form (`src/components/ui/contact-form.tsx`, strings built by `buildFoundViaStrings` in `src/lib/found-via.ts`).
- `contact:Form.FoundVia.Options.Google` / `.AiAssistant` / `.LinkedIn` / `.Recommendation` / `.Other` — option labels (values `google`, `ai_assistant`, `linkedin`, `recommendation`, `other`).
- `contact:Form.FoundVia.DetailLabel`, `.DetailPlaceholderAi`, `.DetailPlaceholderOther` — optional « Précisez » input shown for `ai_assistant` and `other`.

The value reaches the Odoo lead description (`Found via:` line, detail in brackets) and the Formspark email (`foundVia`, `foundViaDetail`). Only the select value goes to analytics, as `found_via` on `generate_lead`; the free text never does.

### Contact form anti-abuse messages (Dec 2026)

Added to the `contact` namespace across all locales for the contact form's refusals (Turnstile check not completed, too many submissions from one address; see `src/lib/form-guard.ts`):

- `contact:Form.VerificationError`
- `contact:Form.RateLimited`

### Assistant contact dialog (Dec 2026)

Added to the `agent` namespace in all locales (`fr`, `en`, `de`, `es`, `pt`), read by `app/[locale]/agent/page.tsx` and `src/components/agent/AgentChat.tsx`:

- `agent:Lead.Cancel` — button that closes the contact dialog without sending anything (Escape does the same); the typed question stays in the composer.
- `agent:Lead.Notice` — line under the composer, shown until the visitor has given a name and an email, announcing that both are asked before the first answer.

`agent:Lead.Description` now names both fields (name and email).

### Assistant composer label and estimate tips (Dec 2026)

Added to the `agent` namespace in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `agent:Chat.InputLabel` — visually hidden label of the assistant's message field (`src/components/agent/AgentChat.tsx`); the placeholder is no longer its only name.
- `agent:EstimateTips` lists useful details in the assistant extract. `agent:Outcome` introduces the indicative estimate and optional written offer on the page.

`contact:Form.Success` now says that Ark Fiduciaire received the message and reuses the reply time of `contact:Subtitle`; it is shown as a persistent confirmation in place of the form (`src/components/ui/contact-form.tsx`) instead of a toast followed by a redirect.

### Reading time, AI profile footer link and articles index metadata (Dec 2026)

Added in all locales (`fr`, `en`, `de`, `es`, `pt`):

- `ressources:ReadingTimeValue` — reading-time line of an article page, with a `{minutes}` placeholder (« 7 min de lecture », "7 min read"…). Replaces the former « Temps de lecture: 7min (1455 words) » line, whose word count was always in English.
- `footer:Resources.AiProfile` — footer link to `/ai-profile/`, shown on French and English pages only (the profile is noindex in the other languages).
- `metadata:pages./ressources/articles` (`title`, `description`, `keywords`) — dedicated metadata for the article index, which used to fall back to the default company description.

### Parcours et ressources (r7, 25.12.2026)

Clés synchronisées en français, anglais, allemand, espagnol et portugais.

| Fichier | Clés | Usage |
| --- | --- | --- |
| `agent.json` | `EstimateTitle`, `Suggestions.ServiceItems` | Estimation indicative et question sur l’offre écrite |
| `contact.json` | `Form.Subject`, `Form.ChooseSubject`, `Form.MessageHelp`, `Form.RequiredFields`, `Form.ExtraDetails`, `Form.DataUse` | Libellés du formulaire, aide, précisions et transmission des données |
| `faq.json` | `Question11` à `Question16`, `Answer11` à `Answer16` | Même ordre dans les cinq langues, dont les délais de constitution (11), le siège (14), les honoraires (15) et la fiscalité (16) |
| `home.json`, `accounting.json`, `odoo.json` | `Hero.OdooListingBadge` | Inscription dans l’annuaire des fiduciaires Odoo |
| `outsourcing.json` | `Presentation.Handover.Title`, `Presentation.Handover.Steps` | Étapes de la reprise comptable |
| `ressources.json` | `Contents`, `Categories.liquidation` | Sommaire des articles et classement de la liquidation |

Le formulaire réutilise `footer.Legal.Privacy` pour le lien vers la politique de confidentialité.

### 25 décembre 2026 · Constitution, offres et assistant

Les cinq langues utilisent les mêmes textes de référence de `src/lib/formation.ts`. Le chargeur de traductions résout ces jetons avant le rendu HTML, la création des FAQ structurées et les exports.

| Jeton ou clé | Utilisation |
| --- | --- |
| `[[formation.founders]]` | Représentation en Suisse et distinction entre domicile et autorisation de travail |
| `[[formation.bank]]` | Consignation du capital, puis demande de compte courant |
| `[[formation.timing]]` | Constitution et inscription, puis délai global jusqu’au démarrage |
| `agent.Subtitle` et `agent.Intro` | Première réponse sans coordonnées, périmètre des prix indicatifs et demande explicite d’offre écrite ou de rappel |
| `agent.Guidance` | Première réponse sans promesse de prix pour les services sans offre au registre |
| `ressources.CategoryFilter` | Nom accessible du sélecteur de catégories |
| `ressources.Categories.general` | Libellé de la catégorie générale |
| `agent.Suggestions.Items` et `agent.Suggestions.ServiceItems` | Chaque bouton associe `label` et `question`. Le champ `service` de `Items` identifie la prestation tarifée. Les modèles de `ServiceItems` contiennent `{service}`. |

Les montants et les conditions restent dans `src/lib/offers.ts`. Les réponses 10 à 12 de `faq.json` et la FAQ de `incorporation.json` réutilisent les jetons de constitution. Les guides de création et du registre du commerce reprennent le même calendrier. Le délai d’une succursale reste distinct.

#### Sources et périmètre des corrections du 25 décembre 2026

- **Accueil, réponse 2.** La [fiche de l’administration fiscale genevoise](https://www.ge.ch/impot-source/qui-est-soumis-impot-source) citée dans la revue distingue les salariés étrangers résidant en Suisse sans permis C des salariés résidant à l’étranger. La précision sur le ménage commun avec un conjoint suisse ou titulaire d’un permis C concerne le premier groupe.
- **Constitution.** Dans la version `1125d6dd`, le guide `creer-entreprise-suisse` de `fr/ressources.json` indiquait 1 à 3 semaines, formalités comprises. Ark réserve cette estimation aux dossiers simples de Sàrl ou de SA, de la réception du dossier complet à l’inscription. La rubrique `Presentation.CommonQuestions` de `fr/incorporation.json` indiquait 3 à 6 semaines à Genève du premier entretien au démarrage de l’activité. Les deux estimations se recouvrent. La revue cite le [Portail PME de la Confédération](https://www.kmu.admin.ch/fr/voici-comment-inscrire-une-entreprise) qui indique 5 à 60 jours pour la seule inscription selon les circonstances. Cette source justifie la réserve sur le délai de traitement. Les deux estimations d’Ark restent indicatives.
- **Liquidation.** Le rapport r8, point 8, documente le retrait volontaire du communiqué `admin.ch/fr/newnsb/UDalr4CV5UX2_sLwdBHN_` sur la gestion durable des entreprises. Il ne justifiait aucune étape de la liquidation. Les références pertinentes du guide sont conservées.

Les sources externes sont celles relevées dans la revue. La correction a été effectuée hors ligne.

## Round 9 — assistant and contact

Keys are available in French, English, German, Spanish and Portuguese.

- `agent.Action` opens the assistant for questions and indicative estimates. It is primary on Home and in service introductions with a registry price card, including payroll.
- `agent.WrittenOffer` and `agent.Lead.OfferButton` link to Contact with `intent=offer`. The assistant’s `agent.Lead.CallbackButton` uses `intent=callback`. Both preserve the selected service. Generic visits start with `contact.Form.General`.
- `contact.Form.Name` and `contact.Form.Placeholders.Name` refer to the given name. `contact.Form.LastName` labels the optional family name.
- `agent.Checklist` uses `Title`, `LegalForm`, `Vat` and `Start` alongside `Volume`, `Entries`, `Employees`, `Canton` or `Tasks` according to the service or selected draft. `agent.Suggestions.Items` includes separate Sàrl and SA drafts for accounting and incorporation.
- Services without a price card lead with `agent.WrittenOffer`. The secondary `agent.AskQuestion` links to the assistant. Both links keep the selected service.
- `contact.Form.LoadError` explains a failed download and offers a retry or a call. `contact.Form.NoScript` introduces the phone and email links when JavaScript is off.
- `contact.Form.Loading` explains an early activation. `contact.Form.MessageHelp`, `AccountingHelp`, `PayrollHelp`, `OutsourcingHelp` and `CallbackHelp` guide the message by subject and intent.
- `agent.Scope` names the services with indicative prices. `agent.Tailored` describes guidance for other mandates.
- `agent.Example` and `agent.ExampleQuestion` were removed with the static assistant example (27 Dec 2026).
- `faq.More` labels the folded questions of the home FAQ. `home.Hero.Facts` was removed with the hero sentence (27 Dec 2026).
- `accounting.Hero.Location` explains how the Geneva office serves clients in Vaud.
- `home.Hero.Eyebrow` is the line above the home H1, inside the `h1` (27 Dec 2026). French only: the other titles already name Geneva, so the key is empty there.

### R9 review follow-up (fr, en, de, es, pt)

- `contact.Form.Title` heads the contact form. `contact.Form.RequestType`, `General` (default), `WrittenOffer` and `Callback` label the choice on Home, Services and Contact. `contact.Form.CallbackPhone` labels the required phone field for callbacks.
- `agent.PayrollGuidance` distinguishes payroll estimates from individually quoted HR advice. `agent.Scope`, `agent.Subtitle` and the assistant metadata include payroll. `agent.Tailored` and the outsourcing FAQ explain the pricing limit.
- The liquidation article uses the same deregistration citation as its deadline table. The distribution reference stays on article 745.

- `services.Directory.<service id>` provides the short summaries on the services index. `services.Directory.quote` labels services without a published price.
- `[[offer.payroll.statement]]` supplies `agent.PayrollGuidance`, payroll FAQs and the French and English AI profiles with the processing fee and the boundary for separate quotes.
- `agent.OutsourcingGuidance` (25.12.2026) is the outsourcing hero card: the published payroll fee (`[[offer.payroll.statement]]`) and a tailored quote for the rest; the outsourcing payroll FAQ answer also carries the payroll statement.
- `home.About.Reasons` (27 Dec 2026) lists the three one-line reasons under « Pourquoi choisir Ark Fiduciaire ? »; the sentence about the named contact moved there from `home.About.Innovation.Content`.
