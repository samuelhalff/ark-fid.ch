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
- When a visitor requests an offer or callback, `leadMessage` carries the original question (up to 2,000 characters) separately from the bounded conversation in `messages`. Odoo receives it at creation even if it has left the rolling history (`resolveLeadMessage` in `src/lib/agent/request-validation.ts`). Formspark and the SharePoint session record receive the request type without the question. After `lead_invalid` or `lead_required`, the assistant retries the pending message in a new anonymous session. Creating another lead requires a new explicit request.
- Follow-up: successful quote-agent exchanges are appended to the Odoo lead chatter via `message_post`
- The forms count `generate_lead` and the assistant counts `agent_lead_confirmed` only after the server confirms Odoo creation with `leadCreated: true` (`readLeadOutcome` in `src/lib/lead-contract.ts`). The assistant also receives an `odooLeadId`. Internal addresses (ark-fid.ch, pbm.law) and silently dropped submissions never count. The contact form keeps a visible confirmation on the page without redirecting. Both forms block concurrent submissions and reuse the same `submissionId` on retries.
- Attribution (only when the visitor has not refused cookies; ignoring the banner counts as acceptance): `Channel` (first-touch channel), `Referrer` (referring domain only), `UTM`, `Landing page` (pathname), `AI source`, from `src/lib/attribution.ts` (first touch, in memory and sessionStorage, both wiped by "Refuser", nothing recorded while refused). After "Refuser" (during the visit or stored from an earlier one) none of these lines exist. Never the page list, the gclid, the GA client id nor the sending page's address (owner rule of 23.11.2026, docs/DECISIONS.md). Unknown attribution keys are dropped server-side; invalid attribution never blocks a lead. Formspark never receives first-touch attribution. Refusal also removes the self-declared channel and its detail from Odoo and Formspark, and the channel from analytics.

## Lead submission contract

Both journeys (contact form → `/api/contact`, assistant lead dialog → `/api/agent/chat` with `leadOnly`) follow `src/lib/lead-contract.ts`.

The assistant answers before asking anything (`src/lib/agent/anonymous-chat.ts`): the first message triggers one Turnstile check (`anonymousStart`), which returns a signed anonymous session (`anon-…`, 24 h, `src/lib/lead-session.ts`). Anonymous messages go to Azure AI Foundry only, with a hash of the random session id as safety identifier: no Odoo lead or note, no SharePoint record, no Formspark mail. The per-address limit of the route and a per-session limit apply. A lead exists only after « Recevoir une offre écrite » or « Être rappelé » (buttons shown once the assistant has answered) and the dialog (name, e-mail, phone for a callback, Turnstile): `leadOnly` with `leadIntent` (`offer` | `callback`) and the conversation so far, written in the Odoo description (`Request: …`, `Conversation:`). The following messages use the lead's session and are added to the lead as notes.

- **Fields and limits:** `LEAD_LIMITS` (name 120, e-mail 254, company 160, phone 80, subject 160, message 500, assistant first question 2000). Chat requests are limited to 64 KiB before parsing and 12 messages of up to 2000 characters each, with 16,000 characters in total. The browser schema and both server schemas are built by `leadFields` (`src/lib/lead-schema.ts`); the assistant dialog checks the same name and e-mail limits.
- **Consent projection:** `projectLead` returns the CRM context (`attribution` only: channel, referring domain, utm_*, landing pathname, AI label) and the `generate_lead` parameters separately. After "Refuser": an empty CRM context; analytics never receives the CRM payload.
- **Submission id:** one id per submission (sessionStorage `leadSubmission:<form>`, with a short hash of the submitted values so a corrected submission gets a new id), sent as `submissionId`, cleared after a confirmed lead. The server replays the first successful result for the same form + id + submitted fields (and, for the assistant, the same chat session) (in memory, 30 min, per process) and waits for a request still running: a retry after a lost answer creates no second Odoo lead nor Formspark copy. Failures are not kept. The submission identity (`<id> | <form> | <fields hash>`, the hash also covering the assistant's chat session) is written in the Odoo description (`Submission ID: …`): after a create that timed out, lost the network or got a gateway error (502, 503, 504), and on any retry after a failed attempt, `createOdooWebsiteLead` returns an existing lead only if its address and one description line match that identity exactly; otherwise it creates after a successful lookup. If the lookup fails, the assistant returns a retryable error and the contact form still attempts creation. The assistant stores the original question separately from the rolling history. On retry, it compares the submitted turns with the Odoo description and appends missing turns to the same lead.
- **Contact form notification:** Formspark receives the visitor's fields only (name, e-mail, company, phone, subject, message, consent, found-via unless refused), never the page, referrer, attribution nor ids.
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
