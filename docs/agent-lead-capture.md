# Website Lead Capture

Website leads are captured in Odoo first. SharePoint remains a minimal token store for the instant-quote chat retry flow.

## Systems

- **Azure AI Foundry (chat):** permagest/pbm tenant (`AZURE_*` env vars)
- **Odoo lead handoff:** ark-fid Odoo (`ODOO_*` env vars)
- **Minimal chat token storage:** ark tenant SharePoint (`MSGRAPH_*` and `SP_*` env vars)

The Odoo token must stay server-side. Contact forms submit to `/api/contact`; the browser never receives Odoo or Formspark credentials.

## Odoo Mapping

- Model: `crm.lead`
- Owner: user matched by `ODOO_LEAD_DEFAULT_USER`, default `samuel`
- Source: native Odoo `source_id`, resolved from `ODOO_LEAD_SOURCE_NAME` (`ark-fid.ch` by default) when that `utm.source` exists
- Detail: `instant_quote` or `contact_form` is included in the description
- Handoff: form/chat context in `description`
- First question: the assistant's lead-only call carries the visitor's pending first question in `messages` (full text, up to the 2,000-character chat limit), so it is in the Odoo `description` from creation, even if the AI reply later fails (`resolveLeadMessage`, `src/lib/agent/request-validation.ts`). Formspark keeps its previous content (no question text). After a `lead_invalid` / `lead_required` answer, the question is kept for the new lead and sent once the session is back.
- Follow-up: successful quote-agent exchanges are appended to the Odoo lead chatter via `message_post`
- Conversions: `generate_lead` (contact form and assistant) and `agent_lead_confirmed` fire only when the server confirms an Odoo lead was created (`src/lib/lead-conversion.ts`): `/api/contact` answers `{ ok: true, leadCreated: true }`, the assistant's lead-only call returns an `odooLeadId`. Internal addresses (ark-fid.ch, pbm.law) and submissions the anti-abuse guard drops silently get a success answer without `leadCreated`, so they never count. The contact form keeps a visible confirmation on the page after sending (no automatic return to home) and both forms block a second request while one is in flight. Each submission carries a `submissionId` kept across retries of the same content (see « Lead submission contract » below: `src/lib/lead-contract.ts`); a retry never creates a second Odoo lead.
- Attribution: `Page` (origin + pathname), `Referrer` (external origin only), `UTM`, `Landing page`, `GCLID`, `Pages viewed` (max 20 pathnames) come from `src/lib/attribution.ts` (first touch, in memory; sessionStorage only after cookie acceptance). `GA Client ID` is added whenever a `_ga` cookie exists and the stored choice is not a refusal (so also for undecided visitors where the regional default grants analytics storage: Switzerland and rest of world; EEA/UK defaults set no `_ga` before "Accept"). Invalid attribution is dropped server-side and never blocks a lead. Formspark never receives attribution or the GA client id.

## Lead submission contract

Both journeys (contact form → `/api/contact`, assistant lead dialog → `/api/agent/chat` with `leadOnly`) follow `src/lib/lead-contract.ts`:

- **Fields and limits:** `LEAD_LIMITS` (name 120, e-mail 254, company 160, phone 80, subject 160, message 500, assistant first question 240). The browser schema and both server schemas are built by `leadFields` (`src/lib/lead-schema.ts`); the assistant dialog checks the same name and e-mail limits.
- **Consent projection:** `projectLead` returns the CRM context (page, referrer origin, attribution, GA client id) and the `generate_lead` parameters separately. After "Refuser": no utm_*, gclid, page trail nor GA client id in the CRM payload; analytics never receives the CRM payload.
- **Submission id:** one id per submission (sessionStorage `leadSubmission:<form>`, with a short hash of the submitted values so a corrected submission gets a new id), sent as `submissionId`, cleared after a confirmed lead. The server replays the first successful result for the same form + id + submitted fields (and, for the assistant, the same chat session) (in memory, 30 min, per process) and waits for a request still running: a retry after a lost answer creates no second Odoo lead nor Formspark copy. Failures are not kept. The submission identity (`<id> | <form> | <fields hash>`, the hash also covering the assistant's chat session) is written in the Odoo description (`Submission ID: …`): after a create that timed out, lost the network or got a gateway error (502, 503, 504), and on any retry after a failed attempt, `createOdooWebsiteLead` returns an existing lead only if its address and one description line match that identity exactly; otherwise it creates (a failed lookup never blocks the lead). The assistant keeps its chat session until the lead is confirmed (the session is part of its replay key).
- **Notification:** Formspark receives the visitor's fields only (name, e-mail, company, phone, subject, message, consent, found-via), never the page, referrer, attribution nor ids.
- **E-mail rule:** `LEAD_EMAIL_PATTERN` (zod's `.email()` pattern) on both servers, the contact form and the assistant dialog.
- **Confirmation:** `leadCreated: true` (both routes) is the only success; `readLeadOutcome` maps the other answers to the verification, rate-limit, e-mail-domain or generic message, announced by the toaster's live region (contact form) or `role="alert"` (assistant dialog). `generate_lead` (and PostHog `agent_lead_confirmed`) are sent only on `leadCreated`.
- Tests: `src/lib/lead-contract.test.ts` (`npm run test:form-guard`), Odoo lookup in `src/lib/odoo/leads.test.ts` (`npm run test:unit`).

## Analytics and consent

- `app/layout.tsx` inlines the Consent Mode v2 bootstrap from `src/lib/consent-mode.ts` (nonced): one default, all four signals granted everywhere (Sam, 23.11.2026: ignoring the banner = accepting; see docs/DECISIONS.md), then the stored choice (`cookieConsent` / `ark_consent`) as an update, `ai_source` for AI-assistant referrers, then gtag.js and gtm.js after load + idle.
- `CookieConsent` only stores the choice and sends `consent update` for all four keys (both layers). GTM (`GTM-P6QT792D`) loads for every visitor on its own dataLayer (`gtmDataLayer`) and receives `generate_lead` via `trackEvent` (enriched with `lead_utm_*` and `ai_source`). The OpenAI pixel and PostHog (persistent, replay outside client-data pages, `src/lib/replay-policy.ts`) follow `hasEffectiveConsent()`: on unless refused. `EngagementTracker` sends scroll, outbound click, file_download, select_content, faq_open, web_vitals.
- Unit tests: `npm run test:unit` (`src/lib/consent-mode.test.ts`, `src/lib/engagement.test.ts`, `src/lib/attribution.test.ts`).

## Minimal SharePoint Setup

- **Site:** `https://arkfiduciaire.sharepoint.com/sites/CRM`
- **List:** `Prospects`
- **Required columns (internal names):**
  - `Title`
  - `Email`
  - `LeadTokenHash`
  - `Messages`

The app write path now keeps SharePoint readable by writing only the core token/status fields. Older attribution columns can remain in the list, but they are no longer required by the app.

## Environment Variables

```bash
# Azure AI Foundry (permagest/pbm)
AZURE_AGENT_ENDPOINT=
AZURE_AGENT_CHAT_NAME=
AZURE_TENANT_ID=
AZURE_CLIENT_ID=
AZURE_CLIENT_SECRET=
AZURE_CREDENTIALS=

# Odoo lead capture
ODOO_OWN_URL=
ODOO_OWN_DB=
ODOO_OWN_TOKEN=
ODOO_LEAD_DEFAULT_USER=samuel
ODOO_LEAD_SOURCE_NAME=ark-fid.ch
ODOO_CAPTURE_INTERNAL_LEADS=0

# SharePoint token storage (ark tenant)
MSGRAPH_TENANT_ID=
MSGRAPH_CLIENT_ID=
MSGRAPH_CLIENT_SECRET=
AGENT_LEAD_TOKEN_SECRET=<random-32+ chars>
SP_SITE_HOSTNAME=arkfiduciaire.sharepoint.com
SP_SITE_PATH=/sites/CRM
SP_LEADS_LIST_NAME=Prospects
SP_LEADS_FIELD_EMAIL=Email
SP_LEADS_FIELD_TOKEN_HASH=LeadTokenHash
SP_LEADS_FIELD_TRANSCRIPT=Messages

# Optional fallback/contact copy
FORMSPARK_ACTION_URL=
```

## SharePoint Permissions

Grant the crm-dev app Microsoft Graph permissions:

- Recommended: `Sites.Selected` with access granted to the CRM site
- Alternative: `Sites.ReadWrite.All`

Admin consent must be applied.
