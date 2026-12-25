import { NextResponse } from "next/server";
import { emitPostHogLog, SeverityNumber } from "@/src/lib/posthog-logs";
import { ClientSecretCredential } from "@azure/identity";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { promises as dns } from "dns";
import {
  captureAiGeneration,
  getAiSessionId,
  type AiChatMessage,
} from "@/src/lib/ai/posthog";
import {
  extractResponseText,
  getAzureCredentialFromEnv,
  getFoundryAccessToken,
  isLegacyAssistantId,
  parseAgentReference,
  resolveFoundryAgentReference,
  type FoundryAgentReferenceCacheEntry,
} from "@/src/lib/ai/foundryAgent";
import { isFreshCacheEntry, runWithTimeout } from "@/src/lib/agent/resilience";
import { displayReply } from "@/src/lib/agent/pricing";
import { conversationLanguage } from "@/src/lib/agent/language";
import type { Locale } from "@/src/lib/i18n-locales";
import { buildAgentSystemPrompt } from "@/src/lib/agent/system-prompt";
import { turnstileForeignHostname } from "@/src/lib/form-guard";
import {
  readAgentChatRequest,
  type AgentChatMessage,
  type AgentChatRequest,
} from "@/src/lib/agent/request-validation";
import {
  buildSyntheticLeadSession,
  isSyntheticLeadId,
  isUsableLeadTokenSecret,
  signOdooLeadToken,
  verifyOdooLeadToken,
  verifySyntheticLeadToken,
} from "@/src/lib/lead-session";
import { refusedInCookieHeader } from "@/src/lib/consent-mode";
import { createAgentLeadConfirmer } from "@/src/lib/agent/lead-confirmation";
import { agentRequestKind, handleAnonymousRequest } from "@/src/lib/agent/anonymous-chat";
import {
  findOrCreateOdooWebsiteLead,
  syncOdooLeadTranscript,
  postOdooLeadNote,
} from "@/src/lib/odoo/leads";

export const runtime = "nodejs";
export const revalidate = 0;

type Role = "user" | "assistant";

const RATE_LIMIT_WINDOW_MS = Number.parseInt(
  process.env.AZURE_AGENT_RATE_LIMIT_WINDOW_MS || "600000",
  10
);
const RATE_LIMIT_MAX = Number.parseInt(
  process.env.AZURE_AGENT_RATE_LIMIT_MAX || "12",
  10
);

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
const agentReferenceCache = new Map<string, FoundryAgentReferenceCacheEntry>();

const getEnv = (key: string, fallback?: string) =>
  process.env[key] || fallback || "";

const normalizeFieldKey = (value: string) =>
  value.includes(" ") ? value.replace(/ /g, "_x0020_") : value;

const getFieldKey = (key: string, fallback: string) =>
  normalizeFieldKey(getEnv(key, fallback).trim());

const getRateLimitKey = (request: Request) => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    // Rightmost entry is appended by our own front proxy; leftmost values are
    // client-controlled and spoofable for rate-limit evasion.
    const parts = forwarded.split(",");
    return parts[parts.length - 1]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") || "unknown";
};

const normalizeOrigin = (origin: string) => origin.replace(/\/+$/, "");

const getAllowedOrigins = () => {
  const configured = (getEnv("AGENT_CHAT_ALLOWED_ORIGINS") || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const defaults = [getEnv("NEXT_PUBLIC_SITE_URL"), "https://ark-fid.ch"].filter(
    Boolean
  );
  const candidates = [...defaults, ...configured].map(normalizeOrigin);
  if (process.env.NODE_ENV !== "production") {
    candidates.push("http://localhost:3000", "http://localhost:5000");
  }
  return new Set(candidates);
};

const allowedOrigins = getAllowedOrigins();

const enforceOrigin = (request: Request) => {
  if (process.env.NODE_ENV !== "production") return true;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return allowedOrigins.has(normalizeOrigin(origin));
};

const applyRateLimit = (key: string) => {
  const now = Date.now();
  for (const [entryKey, entry] of rateLimitStore.entries()) {
    if (entry.resetAt <= now) rateLimitStore.delete(entryKey);
  }
  const entry = rateLimitStore.get(key);
  if (!entry || entry.resetAt <= now) {
    const resetAt = now + RATE_LIMIT_WINDOW_MS;
    rateLimitStore.set(key, { count: 1, resetAt });
    return { allowed: true, retryAfterMs: RATE_LIMIT_WINDOW_MS };
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterMs: entry.resetAt - now };
  }
  entry.count += 1;
  rateLimitStore.set(key, entry);
  return { allowed: true, retryAfterMs: entry.resetAt - now };
};

const FORMSPARK_ACTION_URL = process.env.FORMSPARK_ACTION_URL;
const GRAPH_SCOPE = "https://graph.microsoft.com/.default";
const GRAPH_TIMEOUT_MS = Number.parseInt(
  process.env.MSGRAPH_TIMEOUT_MS || "6500",
  10
);
const GRAPH_CACHE_TTL_MS = 10 * 60 * 1000;
const SP_SITE_HOSTNAME = (
  process.env.SP_SITE_HOSTNAME || "arkfiduciaire.sharepoint.com"
).trim();
const SP_SITE_PATH = (process.env.SP_SITE_PATH || "").trim();
const SP_SITE_ID = (process.env.SP_SITE_ID || "").trim();
const SP_LEADS_LIST_ID = (process.env.SP_LEADS_LIST_ID || "").trim();
const SP_LEADS_LIST_NAME = (process.env.SP_LEADS_LIST_NAME || "").trim();
const SP_MESSAGES_LIST_ID = (process.env.SP_MESSAGES_LIST_ID || "").trim();
const SP_MESSAGES_LIST_NAME = (process.env.SP_MESSAGES_LIST_NAME || "").trim();
const LEAD_TOKEN_SECRET = (process.env.AGENT_LEAD_TOKEN_SECRET || "").trim();
const DOMAIN_VALIDATION_TTL_MS = 12 * 60 * 60 * 1000;
const DOMAIN_VALIDATION_TIMEOUT_MS = 3500;
const DOMAIN_VALIDATION_MAX_ENTRIES = 400;
const TURNSTILE_SECRET_KEY = process.env.TURNSTILE_SECRET_KEY;
const TURNSTILE_TIMEOUT_MS = Number.parseInt(
  process.env.TURNSTILE_TIMEOUT_MS || "6500",
  10
);
const FORMSPARK_TIMEOUT_MS = Number.parseInt(
  process.env.FORMSPARK_TIMEOUT_MS || "5000",
  10
);
const INVALID_EMAIL_DOMAINS = (
  process.env.INVALID_EMAIL_DOMAINS ||
  "example.com,example.org,example.net,test.com,test.ch,invalid,localhost"
)
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);
const invalidDomains = new Set(INVALID_EMAIL_DOMAINS);

/**
 * Internal company domains. Emails from these domains are allowed to use
 * the chat but must NOT create prospect/lead records in SharePoint or
 * trigger Formspark submissions. This avoids polluting the prospect list
 * with internal test conversations.
 */
const INTERNAL_DOMAINS = new Set(["ark-fid.ch", "pbm.law"]);

const domainValidationCache = new Map<
  string,
  { valid: boolean; checkedAt: number }
>();
const DEBUG_VALIDATION = process.env.DEBUG_AGENT === "1";

const leadFieldMap = {
  title: getFieldKey("SP_LEADS_FIELD_TITLE", "Title"),
  email: getFieldKey("SP_LEADS_FIELD_EMAIL", "Email"),
  tokenHash: getFieldKey("SP_LEADS_FIELD_TOKEN_HASH", "LeadTokenHash"),
  transcript: getFieldKey("SP_LEADS_FIELD_TRANSCRIPT", "Messages"),
  name: getFieldKey("SP_LEADS_FIELD_NAME", "LeadName"),
  companyName: getFieldKey("SP_LEADS_FIELD_COMPANY", "LeadCompany"),
  phone: getFieldKey("SP_LEADS_FIELD_PHONE", "LeadPhone"),
  status: getFieldKey("SP_LEADS_FIELD_STATUS", "LeadStatus"),
  source: getFieldKey("SP_LEADS_FIELD_SOURCE", "LeadSource"),
  sessionId: getFieldKey("SP_LEADS_FIELD_SESSION_ID", "LeadSessionId"),
  pageUrl: getFieldKey("SP_LEADS_FIELD_PAGE_URL", "LeadPageUrl"),
  referrer: getFieldKey("SP_LEADS_FIELD_REFERRER", "LeadReferrer"),
  utmSource: getFieldKey("SP_LEADS_FIELD_UTM_SOURCE", "LeadUtmSource"),
  utmMedium: getFieldKey("SP_LEADS_FIELD_UTM_MEDIUM", "LeadUtmMedium"),
  utmCampaign: getFieldKey("SP_LEADS_FIELD_UTM_CAMPAIGN", "LeadUtmCampaign"),
  utmTerm: getFieldKey("SP_LEADS_FIELD_UTM_TERM", "LeadUtmTerm"),
  utmContent: getFieldKey("SP_LEADS_FIELD_UTM_CONTENT", "LeadUtmContent"),
  lastMessageAt: getFieldKey(
    "SP_LEADS_FIELD_LAST_MESSAGE_AT",
    "LeadLastMessageAt"
  ),
  lastUserMessage: getFieldKey(
    "SP_LEADS_FIELD_LAST_USER_MESSAGE",
    "LeadLastUserMessage"
  ),
  lastAssistantMessage: getFieldKey(
    "SP_LEADS_FIELD_LAST_ASSISTANT_MESSAGE",
    "LeadLastAssistantMessage"
  ),
  initialMessage: getFieldKey(
    "SP_LEADS_FIELD_INITIAL_MESSAGE",
    "LeadInitialMessage"
  ),
};

const messageFieldMap = {
  title: getFieldKey("SP_MESSAGES_FIELD_TITLE", "Title"),
  leadId: getFieldKey("SP_MESSAGES_FIELD_LEAD_ID", "LeadId"),
  role: getFieldKey("SP_MESSAGES_FIELD_ROLE", "Role"),
  content: getFieldKey("SP_MESSAGES_FIELD_CONTENT", "Content"),
  timestamp: getFieldKey("SP_MESSAGES_FIELD_TIMESTAMP", "Timestamp"),
  sessionId: getFieldKey("SP_MESSAGES_FIELD_SESSION_ID", "SessionId"),
};

type GraphTokenCache = { token: string; expiresAt: number };
const graphTokenCache: GraphTokenCache = { token: "", expiresAt: 0 };
const graphSiteCache = { id: "", expiresAt: 0 };
const graphListCache = new Map<string, { id: string; expiresAt: number }>();

// Coordonnées de l'identification non ajoutées (src/lib/agent/system-prompt.ts) ; messages transmis tels qu'écrits.
const buildConversationItems = (messages: AgentChatMessage[], language: Locale) => {
  const systemPrompt = buildAgentSystemPrompt(language);
  return [
    {
      type: "message",
      role: "system",
      content: systemPrompt,
    },
    ...messages.map((message) => ({
      type: "message",
      role: message.role,
      content: message.content,
    })),
  ];
};

const normalizeSitePath = (path: string) => {
  const trimmed = path.trim();
  if (!trimmed) return "";
  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withSlash.replace(/\/+$/, "");
};

const isSharePointConfigured = () => {
  const siteReady = Boolean(SP_SITE_ID || (SP_SITE_HOSTNAME && SP_SITE_PATH));
  const leadsReady = Boolean(SP_LEADS_LIST_ID || SP_LEADS_LIST_NAME);
  return siteReady && leadsReady;
};

const isMessagesListConfigured = () =>
  Boolean(SP_MESSAGES_LIST_ID || SP_MESSAGES_LIST_NAME);

const getGraphCredential = () => {
  const tenantId = (process.env.MSGRAPH_TENANT_ID || "").trim();
  const clientId = (process.env.MSGRAPH_CLIENT_ID || "").trim();
  const clientSecret = (process.env.MSGRAPH_CLIENT_SECRET || "").trim();
  if (tenantId && clientId && clientSecret) {
    return new ClientSecretCredential(tenantId, clientId, clientSecret);
  }
  return getAzureCredentialFromEnv();
};

const getGraphAccessToken = async () => {
  const now = Date.now();
  if (graphTokenCache.token && graphTokenCache.expiresAt - 60_000 > now) {
    return graphTokenCache.token;
  }
  const credential = getGraphCredential();
  const token = await credential.getToken(GRAPH_SCOPE);
  if (!token?.token) {
    throw new Error("Graph token acquisition failed");
  }
  graphTokenCache.token = token.token;
  graphTokenCache.expiresAt =
    token.expiresOnTimestamp ?? now + GRAPH_CACHE_TTL_MS;
  return token.token;
};

type GraphRequestOptions = Omit<RequestInit, "body" | "headers"> & {
  body?: Record<string, unknown> | string;
  headers?: Record<string, string>;
};

const graphRequestJson = async (
  path: string,
  options: GraphRequestOptions = {}
) => {
  const token = await getGraphAccessToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GRAPH_TIMEOUT_MS);
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  headers.set("Authorization", `Bearer ${token}`);
  let resolvedBody: BodyInit | undefined;
  if (options.body && typeof options.body !== "string") {
    resolvedBody = JSON.stringify(options.body);
    headers.set("Content-Type", "application/json");
  } else if (typeof options.body === "string") {
    resolvedBody = options.body;
  }
  const url = path.startsWith("http")
    ? path
    : `https://graph.microsoft.com/v1.0${path}`;
  try {
    const res = await fetch(url, {
      ...options,
      headers,
      body: resolvedBody,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      const error = new Error(
        `Graph error ${res.status}: ${text.slice(0, 300)}`
      );
      (error as any).status = res.status;
      throw error;
    }
    return text ? JSON.parse(text) : {};
  } finally {
    clearTimeout(timeout);
  }
};

const getSharePointSiteId = async () => {
  if (SP_SITE_ID) return SP_SITE_ID;
  if (graphSiteCache.id && graphSiteCache.expiresAt > Date.now()) {
    return graphSiteCache.id;
  }
  const path = normalizeSitePath(SP_SITE_PATH);
  if (!path) {
    throw new Error("missing_sharepoint_site");
  }
  const site = await graphRequestJson(
    `/sites/${SP_SITE_HOSTNAME}:${path}`
  );
  if (!site?.id) {
    throw new Error("sharepoint_site_lookup_failed");
  }
  graphSiteCache.id = site.id;
  graphSiteCache.expiresAt = Date.now() + GRAPH_CACHE_TTL_MS;
  return site.id as string;
};

const getSharePointListId = async (
  listName: string,
  listId: string,
  cacheKey: string
) => {
  if (listId) return listId;
  if (!listName) {
    throw new Error("missing_sharepoint_list");
  }
  const cached = graphListCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.id;
  }
  const siteId = await getSharePointSiteId();
  const lists = await graphRequestJson(
    `/sites/${siteId}/lists?$select=id,name&$top=200`
  );
  const match = Array.isArray(lists?.value)
    ? lists.value.find(
        (list: any) =>
          typeof list?.name === "string" &&
          list.name.toLowerCase() === listName.toLowerCase()
      )
    : undefined;
  if (!match?.id) {
    throw new Error(`sharepoint_list_not_found:${listName}`);
  }
  graphListCache.set(cacheKey, {
    id: match.id,
    expiresAt: Date.now() + GRAPH_CACHE_TTL_MS,
  });
  return match.id as string;
};

const getLeadsListId = async () =>
  getSharePointListId(SP_LEADS_LIST_NAME, SP_LEADS_LIST_ID, "leads");

const getMessagesListId = async () =>
  getSharePointListId(
    SP_MESSAGES_LIST_NAME,
    SP_MESSAGES_LIST_ID,
    "messages"
  );

const setLeadField = (
  fields: Record<string, unknown>,
  key: string,
  value: unknown
) => {
  if (!key) return;
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim() === "") return;
  fields[key] = value;
};

const hashLeadToken = (token: string) => {
  const hash = createHash("sha256");
  if (LEAD_TOKEN_SECRET) {
    hash.update(LEAD_TOKEN_SECRET);
    hash.update("|");
  }
  hash.update(token);
  return hash.digest("hex");
};

const safeEqualHex = (left: string, right: string) => {
  if (!left || !right) return false;
  try {
    const leftBuf = Buffer.from(left, "hex");
    const rightBuf = Buffer.from(right, "hex");
    if (leftBuf.length !== rightBuf.length) return false;
    return timingSafeEqual(leftBuf, rightBuf);
  } catch {
    return false;
  }
};

const formatTranscriptEntry = (role: Role, content: string) => {
  const timestamp = new Date().toISOString();
  const safeContent = content.replace(/\r\n/g, "\n").trim();
  return `[${timestamp}] ${role}\n${safeContent}`;
};

const appendTranscript = (current: string, entry: string) => {
  if (!current) return entry;
  return `${current}\n${entry}`;
};

const buildLeadCreateFields = (
  payload: AgentChatRequest,
  leadTokenHash: string
) => {
  const fields: Record<string, unknown> = {};
  setLeadField(fields, leadFieldMap.title, `Lead - ${payload.email}`);
  setLeadField(fields, leadFieldMap.email, payload.email);
  setLeadField(fields, leadFieldMap.name, payload.name);
  setLeadField(fields, leadFieldMap.status, "new");
  setLeadField(fields, leadFieldMap.source, "AI agent chat");
  setLeadField(fields, leadFieldMap.initialMessage, payload.leadMessage);
  setLeadField(fields, leadFieldMap.tokenHash, leadTokenHash);
  return fields;
};

const createSharePointLead = async (payload: AgentChatRequest) => {
  if (!leadFieldMap.tokenHash) {
    throw new Error("missing_sharepoint_lead_token_field");
  }
  const leadToken = randomBytes(32).toString("hex");
  const leadTokenHash = hashLeadToken(leadToken);
  const fields = buildLeadCreateFields(payload, leadTokenHash);
  const siteId = await getSharePointSiteId();
  const listId = await getLeadsListId();
  const result = await graphRequestJson(
    `/sites/${siteId}/lists/${listId}/items`,
    {
      method: "POST",
      body: { fields },
    }
  );
  if (!result?.id) {
    throw new Error("sharepoint_lead_create_failed");
  }
  return { leadId: `${result.id}`, leadToken };
};

const fetchLeadFields = async (
  leadId: string,
  includeTranscript: boolean
) => {
  const selectFields = [leadFieldMap.tokenHash];
  if (includeTranscript && leadFieldMap.transcript) {
    selectFields.push(leadFieldMap.transcript);
  }
  const select = selectFields.filter(Boolean).join(",");
  const siteId = await getSharePointSiteId();
  const listId = await getLeadsListId();
  const result = await graphRequestJson(
    `/sites/${siteId}/lists/${listId}/items/${leadId}?expand=fields($select=${encodeURIComponent(
      select
    )})`
  );
  return result?.fields ?? {};
};

const updateLeadFields = async (
  leadId: string,
  fields: Record<string, unknown>
) => {
  if (!Object.keys(fields).length) return;
  const siteId = await getSharePointSiteId();
  const listId = await getLeadsListId();
  await graphRequestJson(
    `/sites/${siteId}/lists/${listId}/items/${leadId}/fields`,
    {
      method: "PATCH",
      body: fields,
    }
  );
};

const logLeadMessage = async ({
  leadId,
  role,
  content,
  sessionId,
  email,
  existingTranscript,
}: {
  leadId: string;
  role: Role;
  content: string;
  sessionId?: string;
  email: string;
  existingTranscript?: string;
}): Promise<string | undefined> => {
  const timestamp = new Date().toISOString();
  let nextTranscript: string | undefined;
  if (isMessagesListConfigured()) {
    const messageFields: Record<string, unknown> = {};
    setLeadField(messageFields, messageFieldMap.title, `${role} - ${email}`);
    setLeadField(messageFields, messageFieldMap.leadId, leadId);
    setLeadField(messageFields, messageFieldMap.role, role);
    setLeadField(messageFields, messageFieldMap.content, content);
    setLeadField(messageFields, messageFieldMap.timestamp, timestamp);
    setLeadField(messageFields, messageFieldMap.sessionId, sessionId);
    const siteId = await getSharePointSiteId();
    const listId = await getMessagesListId();
    await graphRequestJson(
      `/sites/${siteId}/lists/${listId}/items`,
      {
        method: "POST",
        body: { fields: messageFields },
      }
    );
  } else {
    if (!leadFieldMap.transcript) {
      throw new Error("missing_sharepoint_transcript_field");
    }
    const entry = formatTranscriptEntry(role, content);
    nextTranscript = appendTranscript(existingTranscript || "", entry);
    const updateFields: Record<string, unknown> = {
      [leadFieldMap.transcript]: nextTranscript,
    };
    await updateLeadFields(leadId, updateFields);
  }
  const leadUpdate: Record<string, unknown> = {};
  setLeadField(leadUpdate, leadFieldMap.lastMessageAt, timestamp);
  if (role === "user") {
    setLeadField(leadUpdate, leadFieldMap.lastUserMessage, content);
    setLeadField(leadUpdate, leadFieldMap.status, "engaged");
  } else {
    setLeadField(leadUpdate, leadFieldMap.lastAssistantMessage, content);
  }
  await updateLeadFields(leadId, leadUpdate);
  return nextTranscript;
};

const isLikelyInvalidDomain = (domain: string) => {
  if (!domain || domain.length < 4 || !domain.includes(".")) return true;
  if (invalidDomains.has(domain)) return true;
  if (domain.endsWith(".local")) return true;
  if (domain.startsWith("example.")) return true;
  return false;
};

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number) => {
  let timeoutHandle: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutHandle = setTimeout(() => reject(new Error("timeout")), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
};

const validateEmailDomain = async (domain: string) => {
  if (isLikelyInvalidDomain(domain)) return false;
  const cached = domainValidationCache.get(domain);
  if (isFreshCacheEntry(cached, Date.now(), DOMAIN_VALIDATION_TTL_MS)) {
    return cached.valid;
  }
  const lookup = async (
    label: string,
    promise: Promise<unknown>
  ): Promise<boolean> => {
    try {
      const records = await withTimeout(promise, DOMAIN_VALIDATION_TIMEOUT_MS);
      return Array.isArray(records) && records.length > 0;
    } catch (error) {
      if (DEBUG_VALIDATION) {
        console.warn(`[agent] ${label} lookup failed`, domain, error);
      }
      return false;
    }
  };
  const check = async () => {
    const lookups = [
      lookup("MX", dns.resolveMx(domain)),
      lookup("A", dns.resolve4(domain)),
      lookup("AAAA", dns.resolve6(domain)),
    ];
    try {
      await Promise.any(
        lookups.map(async (promise) => {
          const ok = await promise;
          if (!ok) throw new Error("empty");
          return ok;
        })
      );
      return true;
    } catch {
      return false;
    }
  };
  const valid = await check();
  if (domainValidationCache.size >= DOMAIN_VALIDATION_MAX_ENTRIES) {
    let oldestKey: string | undefined;
    let oldestTimestamp = Number.POSITIVE_INFINITY;
    for (const [key, value] of domainValidationCache.entries()) {
      if (value.checkedAt < oldestTimestamp) {
        oldestTimestamp = value.checkedAt;
        oldestKey = key;
      }
    }
    if (oldestKey) domainValidationCache.delete(oldestKey);
  }
  domainValidationCache.set(domain, { valid, checkedAt: Date.now() });
  return valid;
};

const getEmailDomain = (email: string) =>
  email.split("@")[1]?.toLowerCase() || "";

/** Returns true when the email belongs to an internal company domain */
const isInternalEmail = (email: string) =>
  INTERNAL_DOMAINS.has(getEmailDomain(email));

const verifyTurnstile = async (token: string, ip?: string) => {
  if (!TURNSTILE_SECRET_KEY) return false;
  const body = new URLSearchParams({
    secret: TURNSTILE_SECRET_KEY,
    response: token,
  });
  if (ip && ip !== "unknown") {
    body.append("remoteip", ip);
  }
  const res = await runWithTimeout(
    (signal) =>
      fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal,
      }),
    TURNSTILE_TIMEOUT_MS,
    "turnstile_verify"
  );
  if (!res.ok) {
    if (DEBUG_VALIDATION) {
      console.warn("[agent] Turnstile verify failed", res.status);
    }
    return false;
  }
  const payload = (await res.json()) as { success?: boolean; hostname?: unknown };
  return payload.success === true && !turnstileForeignHostname(payload);
};

const submitLead = async (
  payload: AgentChatRequest,
  message?: string
) => {
  if (!FORMSPARK_ACTION_URL) {
    throw new Error("Missing FORMSPARK_ACTION_URL");
  }
  const body = {
    fullName: payload.name || "",
    email: payload.email,
    companyName: payload.companyName || "",
    phone: payload.phone || "",
    message: message || "",
    source: "AI agent chat",
  };
  const res = await runWithTimeout(
    (signal) =>
      fetch(FORMSPARK_ACTION_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
        signal,
      }),
    FORMSPARK_TIMEOUT_MS,
    "formspark_submit"
  );
  if (!res.ok) {
    const detail = await res.text();
    if (DEBUG_VALIDATION) {
      console.warn("[agent] Lead submission failed", res.status, detail);
    }
    throw new Error("Lead submission failed");
  }
};

// Lead-only confirmation (src/lib/agent/lead-confirmation.ts): Odoo lead looked up by its
// submission identity before every create, in-memory replay as the fast path.
const confirmLead = createAgentLeadConfirmer({
  isInternal: isInternalEmail,
  syntheticSession: () => buildSyntheticLeadSession(LEAD_TOKEN_SECRET),
  createLead: findOrCreateOdooWebsiteLead,
  syncTranscript: syncOdooLeadTranscript,
  chatSession: createSharePointLead,
  notify: async (payload, message) => {
    if (!FORMSPARK_ACTION_URL) return;
    try {
      await submitLead(payload, message);
    } catch (error) {
      if (DEBUG_VALIDATION) {
        console.warn("[agent] Formspark submission failed", error);
      }
      throw error;
    }
  },
  signOdooLead: (leadId, odooLeadId) => signOdooLeadToken(LEAD_TOKEN_SECRET, leadId, odooLeadId),
});

const postJson = async (
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  timeoutMs: number
) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      const error = new Error(
        `Azure Agent error ${res.status}: ${text.slice(0, 300)}`
      );
      (error as any).status = res.status;
      throw error;
    }
    return text ? JSON.parse(text) : {};
  } finally {
    clearTimeout(timeout);
  }
};

const buildSafetyIdentifier = (email: string) => {
  const hash = createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
  return hash;
};

/**
 * One answer of the Foundry agent for the conversation (system prompt first, the
 * visitor's messages as written). safetyIdentifier: a hash, never an address in clear.
 * Throws Error("missing_configuration") without an agent, and the model's errors with
 * their `status` (429 for its rate limit).
 */
const askFoundryAgent = async (
  messages: AgentChatMessage[],
  safetyIdentifier: string,
  aiSessionKey: string,
  language: string,
): Promise<string> => {
  const azureEndpoint = getEnv("AZURE_AGENT_ENDPOINT");
  const agentName = getEnv("AZURE_AGENT_CHAT_NAME", getEnv("AZURE_AGENT_NAME"));
  const apiVersion =
    getEnv("AZURE_AGENT_CHAT_RESPONSES_API_VERSION") ||
    getEnv("AZURE_AGENT_RESPONSES_API_VERSION", "2025-11-15-preview");
  const timeoutMs = Number.parseInt(
    getEnv("AZURE_AGENT_RESPONSES_TIMEOUT_MS", "45000"),
    10
  );
  const maxOutputTokens = Number.parseInt(
    getEnv("AZURE_AGENT_RESPONSES_MAX_OUTPUT_TOKENS", "0"),
    10
  );
  if (!azureEndpoint || !agentName || isLegacyAssistantId(agentName)) {
    throw new Error("missing_configuration");
  }

  const apiKey = getEnv("AZURE_AGENT_API_KEY");
  let accessToken: string | undefined;
  let authHeaders: Record<string, string> | undefined;
  try {
    const credential = getAzureCredentialFromEnv();
    accessToken = await getFoundryAccessToken(credential);
    authHeaders = { Authorization: `Bearer ${accessToken}` };
  } catch (error) {
    if (!apiKey) {
      throw error;
    }
    if (DEBUG_VALIDATION) {
      console.warn("[agent] Azure token acquisition failed; using API key");
    }
    authHeaders = { "api-key": apiKey };
  }
  if (!authHeaders) {
    throw new Error("missing_configuration");
  }

  const baseUrl = `${azureEndpoint.replace(/\/+$/, "")}/openai`;
  let agentRef;
  try {
    agentRef = await resolveFoundryAgentReference({
      endpoint: azureEndpoint,
      agentName,
      apiVersion,
      token: accessToken,
      headers: authHeaders,
      cache: agentReferenceCache,
    });
  } catch (error) {
    if (DEBUG_VALIDATION) {
      console.warn("[agent] Agent metadata lookup failed; using name-only ref");
    }
    agentRef = parseAgentReference(agentName);
  }

  const resolved = conversationLanguage(messages, language);
  const aiInput = buildConversationItems(messages, resolved).map(
    (message) => ({
      role: message.role as AiChatMessage["role"],
      content: message.content,
    })
  );
  const aiSessionId = getAiSessionId("agent", aiSessionKey);
  const aiTraceId = randomUUID();
  const conversation = await postJson(
    `${baseUrl}/conversations?api-version=${apiVersion}`,
    authHeaders,
    { items: aiInput },
    timeoutMs
  );

  const responseStartedAt = Date.now();
  let response: unknown;
  try {
    response = await postJson(
      `${baseUrl}/responses?api-version=${apiVersion}`,
      authHeaders,
      {
        conversation: conversation.id,
        agent: agentRef,
        safety_identifier: safetyIdentifier,
        ...(Number.isFinite(maxOutputTokens) && maxOutputTokens > 0
          ? { max_output_tokens: maxOutputTokens }
          : {}),
      },
      timeoutMs
    );
  } catch (error) {
    await captureAiGeneration({
      distinctId: aiSessionId,
      sessionId: aiSessionId,
      traceId: aiTraceId,
      spanName: "azure_foundry_agent_response",
      input: aiInput,
      latencyMs: Date.now() - responseStartedAt,
      error,
    });
    throw error;
  }

  const rawReply = extractResponseText(response);
  if (!rawReply) {
    const error = new Error("Empty response from agent");
    await captureAiGeneration({
      distinctId: aiSessionId,
      sessionId: aiSessionId,
      traceId: aiTraceId,
      spanName: "azure_foundry_agent_response",
      input: aiInput,
      response,
      latencyMs: Date.now() - responseStartedAt,
      error,
    });
    throw error;
  }
  // Both anonymous and confirmed chats pass here before display or lead logging.
  const reply = displayReply(rawReply, resolved);
  const responseLatencyMs = Date.now() - responseStartedAt;
  await captureAiGeneration({
    distinctId: aiSessionId,
    sessionId: aiSessionId,
    traceId: aiTraceId,
    spanName: "azure_foundry_agent_response",
    input: aiInput,
    output: reply,
    response,
    latencyMs: responseLatencyMs,
  });
  emitPostHogLog({
    body: "Instant quote assistant response completed",
    severityNumber: SeverityNumber.INFO,
    attributes: {
      event: "agent_response_completed",
      route: "/api/agent/chat",
      duration_ms: responseLatencyMs,
    },
  });
  return reply;
};

export async function POST(request: Request) {
  if (!enforceOrigin(request)) {
    return NextResponse.json(
      { error: "forbidden" },
      { status: 403 }
    );
  }

  const rateKey = getRateLimitKey(request);
  const limit = applyRateLimit(rateKey);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(limit.retryAfterMs / 1000).toString(),
        },
      }
    );
  }

  const validation = await readAgentChatRequest(request);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error }, { status: validation.status });
  }
  const language = request.headers.get("accept-language")?.slice(0, 2).toLowerCase() ?? "en";
  let payload = validation.data;
  // A refusal stored in the cookies wins over what the page sent (src/lib/lead-contract.ts).
  if (refusedInCookieHeader(request.headers.get("cookie"))) payload = { ...payload, attribution: undefined };

  // Anonymous start and anonymous messages (src/lib/agent/anonymous-chat.ts): a first answer
  // before any contact details; nothing goes to Odoo, SharePoint or Formspark.
  const kind = agentRequestKind(payload);
  if (kind === "anonymous_start" || kind === "anonymous_chat") {
    const result = await handleAnonymousRequest(payload, {
      secret: LEAD_TOKEN_SECRET,
      turnstileConfigured: Boolean(TURNSTILE_SECRET_KEY),
      production: process.env.NODE_ENV === "production",
      verifyTurnstile: (token) => verifyTurnstile(token, rateKey),
      reply: (messages, safetyIdentifier) =>
        askFoundryAgent(messages, safetyIdentifier, payload.leadId || "", language),
      rateLimit: applyRateLimit,
    });
    if (result.status >= 500 || result.status === 429) {
      emitPostHogLog({
        body: "Instant quote assistant response failed",
        severityNumber: SeverityNumber.ERROR,
        attributes: {
          event: "agent_response_failed",
          route: "/api/agent/chat",
          status_code: result.status,
        },
      });
    }
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate", ...(result.headers ?? {}) },
    });
  }

  // Set once the chat request is authenticated: if the assistant then fails, the visitor's
  // message still reaches the Odoo lead (the page tells them their request was received).
  let unansweredNote: { odooLeadId: number; message: string } | undefined;
  try {
    // Email is validated by zod, so a single "@" is safe to split.
    // Internal company domains bypass DNS validation since they are trusted.
    const email = payload.email ?? "";
    const emailDomain = getEmailDomain(email);
    if (
      !emailDomain ||
      (!INTERNAL_DOMAINS.has(emailDomain) &&
        !(await validateEmailDomain(emailDomain)))
    ) {
      return NextResponse.json(
        { error: "invalid_email_domain" },
        { status: 400 }
      );
    }

    // Stateless synthetic sessions and Odoo note bindings are HMAC-signed, so
    // a usable secret is mandatory. Fail closed at request time (not module
    // load — prod env may be absent during the Next.js build).
    if (!isUsableLeadTokenSecret(LEAD_TOKEN_SECRET)) {
      return NextResponse.json(
        { error: "missing_configuration" },
        { status: 500 }
      );
    }

    const messages = payload.messages ?? [];
    const lastUserMessage = messages
      .filter((message) => message.role === "user")
      .at(-1)?.content;
    // The visitor's first question: the lead's message (the whole conversation goes with it).
    const firstUserMessage = messages.find((message) => message.role === "user")?.content;
    const leadMessage = payload.leadMessage || firstUserMessage || "";
    const sharePointEnabled = isSharePointConfigured();
    const missingLeadTokenField = !leadFieldMap.tokenHash;
    const missingTranscriptField =
      !isMessagesListConfigured() && !leadFieldMap.transcript;

    if (payload.leadOnly) {
      // Verify Turnstile EXACTLY ONCE — tokens are single-use, so a second
      // siteverify on the same token always fails ("timeout-or-duplicate").
      // A duplicated check here is what looped the lead modal forever.
      if (TURNSTILE_SECRET_KEY) {
        if (!payload.turnstileToken) {
          return NextResponse.json({ error: "turnstile_required" }, { status: 400 });
        }
        if (!(await verifyTurnstile(payload.turnstileToken, rateKey))) {
          return NextResponse.json({ error: "turnstile_failed" }, { status: 400 });
        }
      } else if (process.env.NODE_ENV === "production") {
        // Fail closed: no Turnstile secret in prod = never mint a session.
        return NextResponse.json({ error: "missing_configuration" }, { status: 500 });
      }

      // A retry of the same confirmation (same submission id, fields, service and chat session,
      // after a lost answer or a restart) gets the first lead back: one Odoo lead, one notification.
      const leadResult = await confirmLead(payload, leadMessage, {
        persistentSession: sharePointEnabled && !missingLeadTokenField,
        pageLanguage: language,
      });
      return NextResponse.json(leadResult.body, {
        status: leadResult.status,
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      });
    }

    // Synthetic sessions (SharePoint unavailable, or internal testers) skip
    // SharePoint persistence but are NOT trusted on the leadId prefix alone —
    // the signed leadToken is verified below. Only the "synthetic-"/"odoo-"
    // prefix selects the verification path (never authorizes by itself).
    const syntheticSession = isSyntheticLeadId(payload.leadId);

    if (!syntheticSession) {
      if (!sharePointEnabled) {
        return NextResponse.json(
          { error: "missing_configuration" },
          { status: 500 }
        );
      }
      if (missingLeadTokenField || missingTranscriptField) {
        return NextResponse.json(
          { error: "missing_configuration" },
          { status: 500 }
        );
      }
    }

    // Authenticate the lead session BEFORE any Azure/Foundry call, so a forged
    // request cannot trigger paid-backend auth/metadata traffic on its way to
    // a 401.
    const includeTranscript = !isMessagesListConfigured();
    let leadFields: Record<string, unknown> = {};
    if (syntheticSession) {
      // Verify the HMAC-signed synthetic token: the prefix is not proof of a
      // server-issued session. A forged "synthetic-1" + arbitrary token fails.
      if (
        !verifySyntheticLeadToken(
          LEAD_TOKEN_SECRET,
          payload.leadId || "",
          payload.leadToken || "",
        )
      ) {
        return NextResponse.json(
          { error: "lead_invalid" },
          { status: 401 }
        );
      }
    } else {
      try {
        leadFields = await fetchLeadFields(
          payload.leadId || "",
          includeTranscript
        );
      } catch (error) {
        const status = (error as any)?.status;
        if (status === 403 || status === 404) {
          return NextResponse.json(
            { error: "lead_invalid" },
            { status: 401 }
          );
        }
        throw error;
      }
      const storedHash =
        typeof leadFields?.[leadFieldMap.tokenHash] === "string"
          ? (leadFields[leadFieldMap.tokenHash] as string)
          : "";
      const providedToken = payload.leadToken || "";
      if (!safeEqualHex(storedHash, hashLeadToken(providedToken))) {
        return NextResponse.json(
          { error: storedHash ? "lead_invalid" : "lead_required" },
          { status: 401 }
        );
      }
    }

    // Odoo note posting is authorized independently of the chat session: only
    // an odooLeadId whose HMAC binding (odooLeadToken) matches THIS leadId is
    // trusted. Prevents posting chatter notes to arbitrary lead IDs.
    const boundOdooLeadId =
      payload.odooLeadId &&
      verifyOdooLeadToken(
        LEAD_TOKEN_SECRET,
        payload.leadId || "",
        payload.odooLeadId,
        payload.odooLeadToken,
      )
        ? payload.odooLeadId
        : undefined;
    if (!lastUserMessage) {
      return NextResponse.json(
        { error: "invalid_request" },
        { status: 400 }
      );
    }
    if (boundOdooLeadId) {
      unansweredNote = { odooLeadId: boundOdooLeadId, message: lastUserMessage };
    }

    // Log user message (skip for internal users – no SharePoint record exists)
    let updatedTranscript: string | undefined;
    if (!syntheticSession) {
      try {
        updatedTranscript = await logLeadMessage({
          leadId: payload.leadId || "",
          role: "user",
          content: lastUserMessage,
          sessionId: payload.sessionId || "",
          email,
          existingTranscript: includeTranscript
            ? (leadFields?.[leadFieldMap.transcript] as string | undefined)
            : undefined,
        });
      } catch (error) {
        if (DEBUG_VALIDATION) {
          console.warn("[agent] Failed to log user message", error);
        }
      }
    }

    const reply = await askFoundryAgent(messages, buildSafetyIdentifier(email), payload.leadId || "", language);
    unansweredNote = undefined;

    // Log assistant reply (skip for internal users – no SharePoint record)
    if (!syntheticSession) {
      try {
        await logLeadMessage({
          leadId: payload.leadId || "",
          role: "assistant",
          content: reply,
          sessionId: payload.sessionId || "",
          email,
          existingTranscript: includeTranscript ? updatedTranscript : undefined,
        });
      } catch (error) {
        if (DEBUG_VALIDATION) {
          console.warn("[agent] Failed to log assistant reply", error);
        }
      }
    }
    if (boundOdooLeadId) {
      void postOdooLeadNote(
        boundOdooLeadId,
        [
          "Instant quote conversation update",
          "",
          `User: ${lastUserMessage}`,
          "",
          `Assistant: ${reply}`,
        ].join("\n"),
      );
    }

    return NextResponse.json(
      { reply },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (error) {
    const status = (error as any)?.status;
    emitPostHogLog({
      body: "Instant quote assistant response failed",
      severityNumber: SeverityNumber.ERROR,
      attributes: {
        event: "agent_response_failed",
        route: "/api/agent/chat",
        status_code: typeof status === "number" ? status : 500,
      },
    });
    if (DEBUG_VALIDATION) {
      console.warn("[agent] Agent request failed", error);
    }
    // Awaited: `messageSaved` tells the page the message is in the Odoo lead, the only case
    // where it says the request was received (src/components/agent/AgentChat.tsx).
    const messageSaved = unansweredNote
      ? await postOdooLeadNote(
          unansweredNote.odooLeadId,
          [
            "Instant quote: the assistant could not answer",
            "",
            `User: ${unansweredNote.message}`,
          ].join("\n"),
        )
      : false;
    const saved = messageSaved ? { messageSaved: true } : {};
    if (error instanceof Error && error.message === "missing_configuration") {
      return NextResponse.json({ error: "missing_configuration", ...saved }, { status: 500 });
    }
    if (status === 429) {
      return NextResponse.json(
        { error: "rate_limited", ...saved },
        {
          status: 429,
          headers: {
            "Retry-After": "30",
          },
        }
      );
    }
    return NextResponse.json(
      { error: "agent_error", ...saved },
      { status: 500 }
    );
  }
}
