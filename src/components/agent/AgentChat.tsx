"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import posthog from "@/src/lib/posthog-lazy";
import { Input } from "@/src/components/ui/input";
import { Textarea } from "@/src/components/ui/textarea";
import { WhatsAppIcon } from "@/src/components/icons/WhatsAppIcon";
import { WHATSAPP_URL } from "@/src/lib/whatsapp";
import { Button } from "@/src/components/ui/button";
import { HydrationPending } from "@/src/components/ui/hydration-pending";
import { useHydrated } from "@/src/lib/use-hydrated";
import {
  AGENT_CHAT_MAX_MESSAGES as MAX_MESSAGES,
  AGENT_CHAT_MESSAGE_MAX_LENGTH,
  STORAGE_KEY,
  chatHistory,
  clearChatStorage,
  originalQuestion,
  outgoingChat,
  readChatStorage,
} from "@/src/lib/agent/chat-history";
import { receiptAfterAttempt, restoredReceipt, visibleReceipt, type RequestReceipt } from "@/src/lib/agent/request-receipt";
import { cn } from "@/src/lib/utils";
import { getAttributionPayload } from "@/src/lib/attribution";
import { hasEffectiveConsent } from "@/src/lib/consent-mode";
import { trackEvent } from "@/src/lib/analytics";
import {
  LEAD_LIMITS,
  agentLeadContactWithinLimits,
  isLeadEmail,
  clearSubmissionId,
  getSubmissionId,
  leadFingerprint,
  fetchLead,
  projectLead,
  readLeadOutcome,
} from "@/src/lib/lead-contract";
import { contactHref, type ContactServiceId } from "@/src/lib/contact-service";
import { ArrowUp, CircleNotch } from "@phosphor-icons/react";

// react-markdown and remark-gfm (about 46 KB of compressed JS) load with the
// first answer, not before the page's first paint; plain text meanwhile.
const AgentMarkdown = lazy(() => import("@/src/components/agent/AgentMarkdown"));

type Role = "user" | "assistant";

type Message = {
  id: string;
  position?: number;
  role: Role;
  content: string;
};

type ContactInfo = {
  name: string;
  email: string;
  phone: string;
};

/** What the visitor asked for with the buttons under the conversation. */
type LeadIntent = "offer" | "callback";

type AnonymousSession = { id: string; token: string };

type LeadMeta = {
  id: string;
  token: string;
  odooLeadId?: number;
  odooLeadToken?: string;
};

type TurnstileInstance = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileInstance;
  }
}

export type AgentChatStrings = {
  lead: {
    title: string;
    description: string;
    helper: string;
    verificationLabel: string;
    verificationRequired: string;
    fields: {
      name: string;
      email: string;
      /** Required for a callback. */
      phone: string;
    };
    placeholders: {
      name: string;
      email: string;
      phone: string;
    };
    button: string;
    /** Buttons shown once the assistant has answered: the only way to a lead. */
    offerButton: string;
    callbackButton: string;
    whatsappLabel: string;
    whatsappOpen: string;
    /** Accessible name of the group of these buttons. */
    actionsLabel: string;
    /** Dialog title and description per request. */
    offerTitle: string;
    offerDescription: string;
    callbackTitle: string;
    callbackDescription: string;
    /** Closes the contact dialog and keeps the typed question. */
    cancel?: string;
    /** Shown once the offer or callback request is confirmed. */
    confirmed: string;
    /** Field errors of the dialog (the contact form's wording). */
    errors?: {
      required: string;
      invalidEmail: string;
    };
    /** Shown once the lead exists in Odoo and the assistant then fails (the contact form's confirmation). */
    received?: string;
  };
  chat: {
    placeholder: string;
    /** Accessible name of the message field (visually hidden label). */
    inputLabel?: string;
    send: string;
    thinking: string;
    error: string;
    rateLimit: string;
    startHint: string;
    invalidEmailDomain: string;
    payloadTooLarge: string;
    readyHint: string;
    reconnect: string;
    clearHistory: string;
    newConversation?: string;
    newConversationConfirm?: string;
    newConversationConfirmButton?: string;
    newConversationCancel?: string;
  };
  checklist: Record<"Title" | "LegalForm" | "Volume" | "Entries" | "Employees" | "Canton" | "Tasks" | "Vat" | "Start", string>;
  suggestions: {
    title: string;
  };
  disclaimer: string;
  /** One-line notice about the attribution sent with the lead. */
  attributionNotice?: string;
};

/** Storage data is considered stale and cleared after 24 hours */
const STORAGE_TTL_MS = 24 * 60 * 60 * 1000;
const LEAD_REQUEST_TIMEOUT_MS = 30_000;
const CHAT_REQUEST_TIMEOUT_MS = 90_000;

const defaultContact: ContactInfo = {
  name: "",
  email: "",
  phone: "",
};

type FieldErrors = { name?: string; email?: string; phone?: string };

/** Spacer under the messages before the composer is measured (former fixed h-36). */
const COMPOSER_FALLBACK_HEIGHT = 144;

const createId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const createSessionId = () => {
  if (typeof window === "undefined") return createId();
  return window.crypto?.randomUUID?.() ?? createId();
};

// Same e-mail rule as the server (src/lib/lead-contract.ts).
const isValidEmail = isLeadEmail;

const fetchWithTimeout = async (
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
) => {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchLead(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
};

export type Suggestion = { label: string; question: string; service?: ContactServiceId };

export default function AgentChat({
  strings,
  suggestions,
  service: initialService,
  localePrefix,
  contextTitle,
}: {
  strings: AgentChatStrings;
  suggestions: Suggestion[];
  service: ContactServiceId | null;
  localePrefix: string;
  contextTitle?: string;
}) {
  const hydrated = useHydrated();
  const [service, setService] = useState(initialService);
  const tips = strings.checklist;
  const volume = service === "accounting" ? tips.Entries
    : service === "payroll" ? tips.Employees
    : service === "incorporation" || service === "domiciliation" ? tips.Canton
    : service ? tips.Tasks : tips.Volume;
  const [contact, setContact] = useState<ContactInfo>(defaultContact);
  const [leadConfirmed, setLeadConfirmed] = useState(false);
  const [confirmedEmail, setConfirmedEmail] = useState("");
  const [leadMeta, setLeadMeta] = useState<LeadMeta>({ id: "", token: "" });
  const [sessionId, setSessionId] = useState("");
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  // Contact details only on request: the dialog opens from « Recevoir une offre écrite »
  // or « Être rappelé », never before the first answer.
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [leadIntent, setLeadIntent] = useState<LeadIntent>("offer");
  // Anonymous session (src/lib/agent/anonymous-chat.ts): issued after the anti-robot check
  // of the first message; nothing of the conversation is stored on our side with it.
  const [anonSession, setAnonSession] = useState<AnonymousSession>({ id: "", token: "" });
  const [anonStarting, setAnonStarting] = useState(false);
  // Inline anti-robot check for the first message, shown once the visitor starts writing.
  const [verificationRequested, setVerificationRequested] = useState(false);
  const [anonTurnstileKey, setAnonTurnstileKey] = useState(0);
  const [turnstileReady, setTurnstileReady] = useState(false);
  // The anti-robot script could not load (blocked, offline): say so instead of waiting.
  const [turnstileFailed, setTurnstileFailed] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileWidgetId, setTurnstileWidgetId] = useState<string | null>(
    null,
  );
  const [turnstileRenderKey, setTurnstileRenderKey] = useState(0);
  const [firstQuestion, setFirstQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectAvailable, setReconnectAvailable] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [domainInvalid, setDomainInvalid] = useState(false);
  const [isMultiline, setIsMultiline] = useState(false);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  // Odoo created the lead (not an internal address): kept with the conversation.
  const [leadCreated, setLeadCreated] = useState(false);
  // The assistant failed after the lead was created: the visitor is told the request
  // was received, apart from the assistant's error, until a new conversation.
  // Accusé « demande reçue » lié au seul message confirmé enregistré (src/lib/agent/request-receipt.ts).
  const [requestReceipt, setRequestReceipt] = useState<RequestReceipt>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [composerHeight, setComposerHeight] = useState(COMPOSER_FALLBACK_HEIGHT);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const resetConfirmRef = useRef<HTMLButtonElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const anonTurnstileRef = useRef<HTMLDivElement | null>(null);
  const anonWidgetIdRef = useRef<string | null>(null);
  const anonTokenRef = useRef("");
  const anonStartingRef = useRef(false);
  const lastSavedRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  // Bumped by a new conversation: an answer to a request of the previous one is dropped.
  const conversationRef = useRef(0);
  // First message, waiting for the anonymous session; auto-sent once it exists.
  const pendingAutoSendRef = useRef<string | null>(null);
  // One lead request at a time (double click, Enter + click): a second call would create a
  // second Odoo lead.
  const leadRequestRef = useRef(false);

  const TEXTAREA_MIN_HEIGHT = 40;
  const FALLBACK_TEXTAREA_MAX_HEIGHT = 360;
  const [textareaMaxHeight, setTextareaMaxHeight] = useState(
    FALLBACK_TEXTAREA_MAX_HEIGHT,
  );

  const turnstileSiteKey = (
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""
  ).trim();
  const turnstileEnabled = turnstileSiteKey.length > 0;

  const emailValid = useMemo(
    () => isValidEmail(contact.email),
    [contact.email],
  );

  const normalizedEmail = useMemo(() => contact.email.trim(), [contact.email]);
  const normalizedName = useMemo(() => contact.name.trim(), [contact.name]);
  const normalizedPhone = useMemo(() => contact.phone.trim(), [contact.phone]);
  const inputTooLarge = input.trim().length > AGENT_CHAT_MESSAGE_MAX_LENGTH;

  const canConfirmLead = useMemo(() => {
    // Same limits as the server (src/lib/lead-contract.ts).
    const phoneOk =
      normalizedPhone.length <= LEAD_LIMITS.phone &&
      (leadIntent !== "callback" || normalizedPhone.length > 0);
    return (
      emailValid &&
      phoneOk &&
      agentLeadContactWithinLimits({ name: normalizedName, email: normalizedEmail })
    );
  }, [emailValid, leadIntent, normalizedEmail, normalizedName, normalizedPhone]);

  const leadReady = useMemo(() => {
    if (!leadConfirmed) return false;
    return (
      normalizedEmail.length > 0 &&
      emailValid &&
      confirmedEmail.length > 0 &&
      confirmedEmail === normalizedEmail &&
      leadMeta.id.length > 0 &&
      leadMeta.token.length > 0
    );
  }, [
    confirmedEmail,
    emailValid,
    leadConfirmed,
    leadMeta.id,
    leadMeta.token,
    normalizedEmail,
  ]);

  const anonReady = anonSession.id.length > 0 && anonSession.token.length > 0;
  // After a confirmed request the lead's session carries the conversation (Odoo notes);
  // before it, the anonymous session (model only).
  const canChat = leadReady ? !domainInvalid : anonReady;
  const showClearHistory = chatError === strings.chat.error;
  const showModalClearHistory = modalError === strings.chat.error;

  const resetTurnstile = useCallback(() => {
    setTurnstileToken("");
    if (typeof window !== "undefined" && turnstileWidgetId && window.turnstile) {
      window.turnstile.remove(turnstileWidgetId);
    }
    setTurnstileWidgetId(null);
    setTurnstileRenderKey((prev) => prev + 1);
  }, [turnstileWidgetId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = readChatStorage(window);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as {
        contact?: ContactInfo;
        firstQuestion?: string;
        messages?: Message[];
        leadConfirmed?: boolean;
        confirmedEmail?: string;
        leadId?: string;
        leadToken?: string;
        odooLeadId?: number;
        odooLeadToken?: string;
        sessionId?: string;
        anonId?: string;
        anonToken?: string;
        leadCreated?: boolean;
        requestReceivedFor?: string | null;
        savedAt?: number;
      };

      // Clear stale data after 24 hours to keep the quote form fresh
      if (
        typeof saved.savedAt === "number" &&
        Date.now() - saved.savedAt > STORAGE_TTL_MS
      ) {
        clearChatStorage(window);
        return;
      }

      if (saved.contact) {
        setContact({ ...defaultContact, ...saved.contact });
      }
      if (Array.isArray(saved.messages)) {
        setFirstQuestion(originalQuestion(saved));
        setMessages(saved.messages.slice(-MAX_MESSAGES));
      }
      const savedEmail =
        typeof saved.confirmedEmail === "string"
          ? saved.confirmedEmail
          : saved.contact?.email;
      const normalizedEmail = (savedEmail ?? "").trim();
      const savedLeadId = typeof saved.leadId === "string" ? saved.leadId : "";
      const savedLeadToken =
        typeof saved.leadToken === "string" ? saved.leadToken : "";
      const savedOdooLeadToken =
        typeof saved.odooLeadToken === "string" ? saved.odooLeadToken : undefined;
      // The odooLeadId is only usable with its signature; restore them as a pair.
      const savedOdooLeadId =
        typeof saved.odooLeadId === "number" &&
        Number.isFinite(saved.odooLeadId) &&
        savedOdooLeadToken
          ? saved.odooLeadId
          : undefined;
      const savedSessionId =
        typeof saved.sessionId === "string" ? saved.sessionId : "";

      if (
        saved.leadConfirmed &&
        isValidEmail(normalizedEmail) &&
        savedLeadId &&
        savedLeadToken
      ) {
        setLeadConfirmed(true);
        setConfirmedEmail(normalizedEmail);
        setLeadMeta({
          id: savedLeadId,
          token: savedLeadToken,
          ...(savedOdooLeadId && savedOdooLeadToken
            ? { odooLeadId: savedOdooLeadId, odooLeadToken: savedOdooLeadToken }
            : {}),
        });
        if (saved.contact?.email && saved.contact.email !== normalizedEmail) {
          setContact((prev) => ({ ...prev, email: normalizedEmail }));
        }
        if (saved.leadCreated === true) setLeadCreated(true);
        setRequestReceipt(
          restoredReceipt({ ...saved, messages: Array.isArray(saved.messages) ? saved.messages.slice(-MAX_MESSAGES) : [] }),
        );
      } else if (saved.leadConfirmed) {
        setLeadConfirmed(false);
        setConfirmedEmail("");
        setLeadMeta({ id: "", token: "" });
      }

      if (savedSessionId) {
        setSessionId(savedSessionId);
      }
      // Checked by the server (signature and expiry); an expired one is replaced on the next send.
      if (typeof saved.anonId === "string" && typeof saved.anonToken === "string" && saved.anonId.startsWith("anon-")) {
        setAnonSession({ id: saved.anonId, token: saved.anonToken });
      }
    } catch {
      clearChatStorage(window);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Build the comparison payload without savedAt to avoid invalidating
    // the dedup check on every state change (Date.now() would always differ).
    const corePayload = {
      contact,
      firstQuestion,
      messages: messages.slice(-MAX_MESSAGES),
      leadConfirmed,
      confirmedEmail,
      leadId: leadMeta.id,
      leadToken: leadMeta.token,
      odooLeadId: leadMeta.odooLeadId,
      odooLeadToken: leadMeta.odooLeadToken,
      sessionId,
      anonId: anonSession.id,
      anonToken: anonSession.token,
      leadCreated,
      requestReceivedFor: requestReceipt,
    };
    try {
      const coreJson = JSON.stringify(corePayload);
      if (lastSavedRef.current === coreJson) return;
      lastSavedRef.current = coreJson;
      // Include savedAt timestamp so we can clear stale data after STORAGE_TTL_MS
      const withTimestamp = { ...corePayload, savedAt: Date.now() };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(withTimestamp));
    } catch {
      lastSavedRef.current = null;
    }
  }, [
    contact,
    confirmedEmail,
    leadMeta.id,
    leadMeta.odooLeadId,
    leadMeta.odooLeadToken,
    leadMeta.token,
    firstQuestion,
    messages,
    leadConfirmed,
    sessionId,
    anonSession.id,
    anonSession.token,
    leadCreated,
    requestReceipt,
  ]);

  useEffect(() => {
    if (!leadConfirmed) return;
    if (
      !normalizedEmail ||
      !emailValid ||
      !confirmedEmail ||
      normalizedEmail !== confirmedEmail ||
      !leadMeta.id ||
      !leadMeta.token
    ) {
      setLeadConfirmed(false);
      setConfirmedEmail("");
      setLeadMeta({ id: "", token: "" });
    }
  }, [
    contact.email,
    confirmedEmail,
    emailValid,
    leadConfirmed,
    leadMeta.id,
    leadMeta.token,
    normalizedEmail,
  ]);

  useEffect(() => {
    setDomainInvalid(false);
    setChatError(null);
    setModalError(null);
    setReconnectAvailable(false);
  }, [contact.email]);

  useEffect(() => {
    if (leadReady) {
      setLeadModalOpen(false);
    }
  }, [leadReady]);

  useEffect(() => {
    if (!endRef.current) return;
    // Nothing to follow yet: the page opens on its title and instructions.
    if (messages.length === 0 && !sending) return;
    endRef.current.scrollIntoView({
      block: "end",
    });
  }, [messages, sending, composerHeight]);

  // The messages reserve the composer's real height (suggestions, notices, errors and the
  // keyboard offset included), so its fixed panel never covers the last lines above it.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    const update = () => setComposerHeight(Math.ceil(el.getBoundingClientRect().height));
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    // Border box: the keyboard offset is a padding of this panel.
    observer.observe(el, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const updateMaxHeight = () => {
      setTextareaMaxHeight(Math.floor(window.innerHeight * 0.66));
    };
    updateMaxHeight();
    window.addEventListener("resize", updateMaxHeight);
    return () => window.removeEventListener("resize", updateMaxHeight);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateOffset = () => {
      const next = Math.max(
        0,
        Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
      );
      setKeyboardOffset(next);
    };
    updateOffset();
    viewport.addEventListener("resize", updateOffset);
    viewport.addEventListener("scroll", updateOffset);
    window.addEventListener("orientationchange", updateOffset);
    return () => {
      viewport.removeEventListener("resize", updateOffset);
      viewport.removeEventListener("scroll", updateOffset);
      window.removeEventListener("orientationchange", updateOffset);
    };
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    const nextHeight = Math.min(
      Math.max(el.scrollHeight, TEXTAREA_MIN_HEIGHT),
      textareaMaxHeight,
    );
    el.style.height = `${nextHeight}px`;
    el.style.overflowY =
      el.scrollHeight > textareaMaxHeight ? "auto" : "hidden";
    setIsMultiline(nextHeight > TEXTAREA_MIN_HEIGHT + 4);
  }, [input, textareaMaxHeight]);

  useEffect(() => {
    if (!turnstileEnabled) return;
    if (window.turnstile) {
      setTurnstileReady(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/"]',
    );
    if (existing) {
      existing.addEventListener("load", () => setTurnstileReady(true), {
        once: true,
      });
      existing.addEventListener("error", () => setTurnstileFailed(true), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => setTurnstileReady(true);
    script.onerror = () => setTurnstileFailed(true);
    document.head.appendChild(script);
  }, [turnstileEnabled]);

  useEffect(() => {
    if (!leadModalOpen) {
      resetTurnstile();
      setModalError(null);
      return;
    }
    if (!turnstileEnabled || !turnstileReady || !turnstileRef.current) return;
    if (turnstileWidgetId || !window.turnstile) return;
    const widgetId = window.turnstile.render(turnstileRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => {
        setTurnstileToken(token);
        setModalError(null);
      },
      "expired-callback": () => {
        setTurnstileToken("");
        setModalError(strings.lead.verificationRequired);
      },
      "error-callback": () => setModalError(strings.lead.verificationRequired),
    });
    setTurnstileWidgetId(widgetId);
  }, [
    leadModalOpen,
    turnstileEnabled,
    turnstileReady,
    turnstileWidgetId,
    turnstileSiteKey,
    resetTurnstile,
    strings.lead.verificationRequired,
  ]);

  const removeAnonWidget = useCallback(() => {
    anonTokenRef.current = "";
    if (typeof window !== "undefined" && anonWidgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.remove(anonWidgetIdRef.current);
      } catch {
        // Already gone.
      }
    }
    anonWidgetIdRef.current = null;
  }, []);

  // The anonymous session: one anti-robot check, then the stashed first message is sent.
  const startAnonymous = async (token: string) => {
    if (anonStartingRef.current) return;
    anonStartingRef.current = true;
    setAnonStarting(true);
    const conversation = conversationRef.current;
    let ok = false;
    try {
      const res = await fetchWithTimeout(
        "/api/agent/chat/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ anonymousStart: true, ...(token ? { turnstileToken: token } : {}) }),
        },
        LEAD_REQUEST_TIMEOUT_MS,
      );
      const payload = (await res.json().catch(() => ({}))) as { error?: string; leadId?: string; leadToken?: string };
      if (conversationRef.current !== conversation) return;
      if (res.ok && payload.leadId && payload.leadToken) {
        ok = true;
        setAnonSession({ id: payload.leadId, token: payload.leadToken });
        setVerificationRequested(false);
        setChatError(null);
        return;
      }
      if (payload.error === "turnstile_required" || payload.error === "turnstile_failed") {
        setChatError(strings.lead.verificationRequired);
      } else if (res.status === 429) {
        setRateLimited(true);
        setChatError(strings.chat.rateLimit);
      } else {
        setChatError(strings.chat.error);
      }
    } catch {
      if (conversationRef.current === conversation) setChatError(strings.chat.error);
    } finally {
      anonStartingRef.current = false;
      setAnonStarting(false);
      // A token is single-use: a new check for the next attempt.
      removeAnonWidget();
      if (!ok && conversationRef.current === conversation) {
        // The stashed message goes back to the draft; nothing was sent.
        const pending = pendingAutoSendRef.current;
        pendingAutoSendRef.current = null;
        if (pending) setInput((draft) => (draft.trim() ? draft : pending));
        if (turnstileEnabled) setAnonTurnstileKey((key) => key + 1);
      }
    }
  };
  // No check possible: the stashed message goes back to the draft, with the reason.
  const failPendingVerification = () => {
    const pending = pendingAutoSendRef.current;
    pendingAutoSendRef.current = null;
    if (pending) setInput((draft) => (draft.trim() ? draft : pending));
    setChatError(strings.lead.verificationRequired);
  };
  const failPendingRef = useRef(failPendingVerification);
  failPendingRef.current = failPendingVerification;
  useEffect(() => {
    if (turnstileFailed && pendingAutoSendRef.current) failPendingRef.current();
  }, [turnstileFailed]);

  const startAnonymousRef = useRef(startAnonymous);
  startAnonymousRef.current = startAnonymous;

  // Called with the first message (stashed in pendingAutoSendRef).
  const beginAnonymous = () => {
    if (turnstileEnabled && turnstileFailed) {
      failPendingVerification();
      return;
    }
    if (!turnstileEnabled) {
      void startAnonymous("");
      return;
    }
    if (anonTokenRef.current) {
      void startAnonymous(anonTokenRef.current);
      return;
    }
    setVerificationRequested(true);
  };

  useEffect(() => {
    if (!turnstileEnabled || !verificationRequested || anonReady || leadReady) return;
    if (!turnstileReady || !anonTurnstileRef.current || anonWidgetIdRef.current || !window.turnstile) return;
    anonWidgetIdRef.current = window.turnstile.render(anonTurnstileRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => {
        anonTokenRef.current = token;
        if (pendingAutoSendRef.current) void startAnonymousRef.current(token);
      },
      "expired-callback": () => {
        anonTokenRef.current = "";
      },
      "error-callback": () => setChatError(strings.lead.verificationRequired),
    });
  }, [
    anonReady,
    anonTurnstileKey,
    leadReady,
    strings.lead.verificationRequired,
    turnstileEnabled,
    turnstileReady,
    turnstileSiteKey,
    verificationRequested,
  ]);

  useEffect(() => {
    if (anonReady || leadReady) removeAnonWidget();
  }, [anonReady, leadReady, removeAnonWidget]);

  useEffect(() => {
    if (!leadModalOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
      'button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])',
    );
    const first = focusable?.[0];
    const last = focusable?.[focusable.length - 1];
    first?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancelLeadModalRef.current();
        return;
      }
      if (event.key === "Tab" && focusable && first && last) {
        const active = document.activeElement;
        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      previousFocusRef.current?.focus();
    };
  }, [leadModalOpen]);

  useEffect(() => {
    if (leadModalOpen) {
      setModalError(null);
    }
  }, [leadModalOpen]);

  // Cancel / Escape: close the dialog without sending anything; the typed
  // question stays in the composer so the visitor can come back to it.
  const cancelLeadModal = () => {
    if (leadSubmitting) return;
    setModalError(null);
    setFieldErrors({});
    // A rejected e-mail domain in this dialog must not lock the composer:
    // the next send reopens the dialog so the visitor can correct it.
    if (!leadReady) {
      setDomainInvalid(false);
      setChatError(null);
    }
    setLeadModalOpen(false);
  };
  const cancelLeadModalRef = useRef(cancelLeadModal);
  cancelLeadModalRef.current = cancelLeadModal;

  const updateContact = (field: keyof ContactInfo) => (value: string) => {
    setContact((prev) => ({ ...prev, [field]: value }));
  };

  const requestLeadAccess = async ({
    forceNewSession = false,
    silent = false,
  }: {
    forceNewSession?: boolean;
    silent?: boolean;
  } = {}) => {
    if (
      normalizedEmail !== contact.email ||
      normalizedName !== contact.name ||
      normalizedPhone !== contact.phone
    ) {
      setContact((prev) => ({
        ...prev,
        email: normalizedEmail,
        name: normalizedName,
        phone: normalizedPhone,
      }));
    }
    if (!canConfirmLead) {
      if (!silent) {
        setModalError(strings.chat.startHint);
      }
      return false;
    }
    if (turnstileEnabled && !turnstileToken) {
      if (!silent) {
        setModalError(strings.lead.verificationRequired);
      }
      return false;
    }

    if (leadRequestRef.current) return false;
    leadRequestRef.current = true;

    const resolvedSessionId = forceNewSession
      ? createSessionId()
      : ensureSessionId();
    if (forceNewSession) {
      setSessionId(resolvedSessionId);
    }

    setModalError(null);
    setChatError(null);
    setReconnectAvailable(false);
    setLeadSubmitting(true);

    let requestUsedTurnstile = false;
    let connected = false;
    try {
      const { attribution, analytics } = getRequestContext();
      // Same id for every retry of this confirmation (src/lib/lead-contract.ts): the
      // server replays its first result instead of creating a second lead.
      // Kept in sessionStorage until the lead is confirmed or a new conversation starts, so a
      // retry after a reload carries it too.
      const submissionId = getSubmissionId(
        "agent_lead",
        leadFingerprint({
          email: normalizedEmail,
          name: normalizedName,
          phone: leadIntent === "callback" ? normalizedPhone : "",
          intent: leadIntent,
          question: firstQuestion,
          ...(service ? { service } : {}),
        }),
      );
      const transcript = chatHistory(messages);
      requestUsedTurnstile = Boolean(turnstileToken);
      const res = await fetchWithTimeout(
        "/api/agent/chat/",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept-Language": document.documentElement.lang,
          },
          // The explicit request (offer or callback), the details it needs and the
          // conversation so far: the only request that creates a lead.
          body: JSON.stringify({
            name: normalizedName,
            email: normalizedEmail,
            // Only a callback sends the phone (a cancelled callback may have left one).
            ...(leadIntent === "callback" && normalizedPhone ? { phone: normalizedPhone } : {}),
            leadOnly: true,
            leadIntent,
            leadMessage: firstQuestion,
            messages: transcript,
            transcriptOffset: messages.at(-transcript.length)?.position,
            submissionId,
            ...(service ? { service } : {}),
            sessionId: resolvedSessionId,
            ...(attribution ? { attribution } : {}),
            ...(turnstileToken ? { turnstileToken } : {}),
          }),
        },
        LEAD_REQUEST_TIMEOUT_MS,
      );
      const payload = (await res.json()) as {
        error?: string;
        leadId?: string;
        leadToken?: string;
        odooLeadId?: number;
        odooLeadToken?: string;
      };
      const outcome = readLeadOutcome(res.status, payload);

      if (outcome.status === "failed") {
        if (outcome.reason === "invalidEmailDomain") {
          setDomainInvalid(true);
          setChatError(strings.chat.invalidEmailDomain);
          setModalError(strings.chat.invalidEmailDomain);
          return false;
        }
        if (outcome.reason === "verification") {
          resetTurnstile();
          setModalError(strings.lead.verificationRequired);
          return false;
        }
        if (outcome.reason === "rateLimited") {
          setModalError(strings.chat.rateLimit);
          return false;
        }
        setReconnectAvailable(true);
        setModalError(strings.chat.error);
        return false;
      }

      if (!payload.leadId || !payload.leadToken) {
        setReconnectAvailable(true);
        setModalError(strings.chat.error);
        return false;
      }

      clearSubmissionId("agent_lead");
      setLeadConfirmed(true);
      setConfirmedEmail(normalizedEmail);
      // Both conversion events only when the server created the lead (not for an
      // internal address, which gets a session without a lead).
      setLeadCreated(outcome.status === "confirmed");
      setRequestReceipt(null);
      if (outcome.status === "confirmed") {
        trackEvent("generate_lead", analytics);
        posthog.capture("agent_lead_confirmed", { form_id: "agent_lead" });
      }
      setLeadMeta({
        id: payload.leadId,
        token: payload.leadToken,
        ...(payload.odooLeadId && payload.odooLeadToken
          ? { odooLeadId: payload.odooLeadId, odooLeadToken: payload.odooLeadToken }
          : {}),
      });
      setLeadModalOpen(false);
      setModalError(null);
      setReconnectAvailable(false);
      connected = true;
      inputRef.current?.focus();
      return true;
    } catch {
      setReconnectAvailable(true);
      setModalError(strings.chat.error);
      return false;
    } finally {
      if (turnstileEnabled && requestUsedTurnstile && !connected) {
        resetTurnstile();
      }
      leadRequestRef.current = false;
      setLeadSubmitting(false);
    }
  };

  // Everything of this enquiry on this device: history, identity, submission id and chat
  // session. The next confirmation is a new submission, hence a new CRM lead.
  const resetConversation = () => {
    conversationRef.current += 1;
    sendingRef.current = false;
    pendingAutoSendRef.current = null;
    setLeadCreated(false);
    setRequestReceipt(null);
    setFieldErrors({});
    setConfirmingReset(false);
    setContact({ ...defaultContact });
    setLeadConfirmed(false);
    setConfirmedEmail("");
    setLeadMeta({ id: "", token: "" });
    setSessionId("");
    setLeadSubmitting(false);
    setLeadIntent("offer");
    setAnonSession({ id: "", token: "" });
    setVerificationRequested(false);
    removeAnonWidget();
    setAnonTurnstileKey((key) => key + 1);
    resetTurnstile();
    clearSubmissionId("agent_lead");
    setFirstQuestion("");
    setMessages([]);
    setService(initialService);
    setInput("");
    setSending(false);
    setReconnecting(false);
    setReconnectAvailable(false);
    setChatError(null);
    setModalError(null);
    setRateLimited(false);
    setDomainInvalid(false);
    lastSavedRef.current = null;
    if (typeof window === "undefined") return;
    clearChatStorage(window);
  };

  const handleClearHistory = () => {
    resetConversation();
    setLeadModalOpen(false);
    inputRef.current?.focus();
  };

  // « Recevoir une offre écrite » / « Être rappelé »: the explicit request that opens the dialog.
  const openLeadDialog = (intent: LeadIntent) => {
    if (leadSubmitting || leadConfirmed) return;
    setLeadIntent(intent);
    setFieldErrors({});
    setModalError(null);
    setLeadModalOpen(true);
  };

  const hasConversation = messages.length > 0 || leadConfirmed;
  const hasAssistantReply = messages.some((message) => message.role === "assistant");
  const showNewConversation =
    Boolean(strings.chat.newConversation) &&
    (hasConversation || Boolean(contact.email.trim() || contact.name.trim()));

  const handleNewConversation = () => {
    if (sending || leadSubmitting) return;
    // A conversation or a confirmed identity is lost on reset: ask first.
    if (hasConversation) {
      setConfirmingReset(true);
      return;
    }
    resetConversation();
    inputRef.current?.focus();
  };

  const confirmNewConversation = () => {
    resetConversation();
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (confirmingReset) resetConfirmRef.current?.focus();
  }, [confirmingReset]);

  const ensureSessionId = () => {
    if (sessionId) return sessionId;
    const nextSessionId = createSessionId();
    setSessionId(nextSessionId);
    return nextSessionId;
  };

  const getRequestContext = () => {
    // First-touch attribution (src/lib/attribution.ts), read when the lead is requested and
    // projected by the lead contract: nothing at all after « Refuser ».
    const consented = hasEffectiveConsent();
    const { crm, analytics } = projectLead({
      consented,
      attribution: getAttributionPayload(consented),
      form: "agent_lead",
    });
    return { attribution: crm.attribution, analytics };
  };

  // Same rules as the server (src/lib/lead-contract.ts), one message per field.
  const fieldError = (field: keyof ContactInfo, value: string): string | undefined => {
    const errors = strings.lead.errors;
    if (!errors) return undefined;
    const trimmed = value.trim();
    if (field === "phone") {
      // Required only for a callback.
      return leadIntent === "callback" && !trimmed ? errors.required : undefined;
    }
    if (!trimmed) return errors.required;
    if (field === "email" && !isValidEmail(trimmed)) return errors.invalidEmail;
    return undefined;
  };

  const validateField = (field: keyof ContactInfo, value: string) => {
    setFieldErrors((prev) => ({ ...prev, [field]: fieldError(field, value) }));
  };

  const handleStart = async () => {
    if (leadSubmitting || leadConfirmed) return;
    const errors: FieldErrors = {
      email: fieldError("email", contact.email),
      name: fieldError("name", contact.name),
      phone: fieldError("phone", contact.phone),
    };
    if (errors.email || errors.name || errors.phone) {
      setFieldErrors(errors);
      setModalError(null);
      (errors.email ? emailInputRef : errors.name ? nameInputRef : phoneInputRef).current?.focus();
      return;
    }
    await requestLeadAccess();
  };

  // « Reconnecter »: in the dialog, a new attempt of the same request (same submission id, so
  // a lost answer never turns into a second lead); in the chat, a new send of the draft.
  const handleReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    setRateLimited(false);
    setChatError(null);
    setModalError(null);
    try {
      setReconnectAvailable(false);
      if (leadModalOpen) {
        if (turnstileEnabled) {
          resetTurnstile();
          return;
        }
        await requestLeadAccess();
        return;
      }
      inputRef.current?.focus();
    } finally {
      setReconnecting(false);
    }
  };

  const agentOpenTracked = useRef(false);
  useEffect(() => {
    if (agentOpenTracked.current) return;
    agentOpenTracked.current = true;
    trackEvent("agent_open");
  }, []);

  const sendMessage = async (messageText?: string) => {
    const { trimmed, remainingDraft } = outgoingChat(input, messageText);
    if (!trimmed || sending || sendingRef.current) return;
    // L'accusé d'un envoi précédent ne vaut pas pour celui-ci, même refusé avant l'envoi.
    setRequestReceipt(null);
    if (trimmed.length > AGENT_CHAT_MESSAGE_MAX_LENGTH) {
      setChatError(strings.chat.payloadTooLarge);
      return;
    }
    if (!canChat) {
      // No session yet: no contact details asked. The message waits for the anonymous
      // session (one anti-robot check) and is sent as soon as it exists.
      pendingAutoSendRef.current = trimmed;
      setChatError(null);
      setRateLimited(false);
      if (!anonStartingRef.current) beginAnonymous();
      return;
    }
    sendingRef.current = true;
    const conversation = conversationRef.current;
    const current = () => conversationRef.current === conversation;
    let messageSaved = false;
    const resolvedSessionId = ensureSessionId();

    setChatError(null);
    setRateLimited(false);
    setReconnectAvailable(false);
    setSending(true);
    const position = (messages.at(-1)?.position ?? messages.length - 1) + 1;
    const nextMessage: Message = {
      id: createId(),
      position,
      role: "user",
      content: trimmed,
    };
    const nextMessages = [...messages, nextMessage].slice(-MAX_MESSAGES);
    const restoreDraft = () => {
      if (!current()) return;
      setMessages((prev) =>
        prev.filter((message) => message.id !== nextMessage.id),
      );
      setInput((draft) => draft.trim() ? draft : trimmed);
    };
    setMessages(nextMessages);
    setInput(remainingDraft);
    posthog.capture("agent_message_sent", {
      message_number: nextMessages.filter((message) => message.role === "user").length,
    });

    // Before a confirmed request: the anonymous session only (no name, no e-mail, no
    // attribution). After it: the lead's session, whose messages are added to the lead.
    const usingLead = leadReady;
    const session = usingLead
      ? {
          name: normalizedName,
          email: normalizedEmail,
          leadId: leadMeta.id,
          leadToken: leadMeta.token,
          odooLeadId: leadMeta.odooLeadId,
          odooLeadToken: leadMeta.odooLeadToken,
        }
      : { leadId: anonSession.id, leadToken: anonSession.token };

    try {
      const res = await fetchWithTimeout(
        "/api/agent/chat/",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept-Language": document.documentElement.lang,
          },
          body: JSON.stringify({
            ...session,
            sessionId: resolvedSessionId,
            messages: chatHistory(nextMessages),
          }),
        },
        CHAT_REQUEST_TIMEOUT_MS,
      );

      if (!current()) return;
      if (res.status === 429) {
        const limited = (await res.json().catch(() => ({}))) as { messageSaved?: unknown };
        const receipt = receiptAfterAttempt({
          messageId: nextMessage.id,
          leadCreated: usingLead && leadCreated,
          messageSaved: limited.messageSaved === true,
          replied: false,
        });
        // Message enregistré : il reste dans l'historique (l'accusé s'y rattache), pas de brouillon à renvoyer.
        if (!receipt) restoreDraft();
        setRateLimited(true);
        setChatError(strings.chat.rateLimit);
        setRequestReceipt(receipt);
        return;
      }

      const payload = (await res.json()) as { reply?: string; error?: string; messageSaved?: unknown };
      if (!current()) return;
      messageSaved = payload.messageSaved === true;
      if (payload.error === "invalid_email_domain") {
        restoreDraft();
        setDomainInvalid(true);
        setChatError(strings.chat.invalidEmailDomain);
        return;
      }
      if (payload.error === "payload_too_large") {
        restoreDraft();
        setChatError(strings.chat.payloadTooLarge);
        return;
      }
      if (
        payload.error === "lead_required" ||
        payload.error === "lead_invalid"
      ) {
        // Expired or unknown session: a new anonymous one (new anti-robot check), then the
        // same message is sent again. Never a new lead without a new explicit request.
        restoreDraft();
        if (usingLead) {
          setLeadConfirmed(false);
          setConfirmedEmail("");
          setLeadMeta({ id: "", token: "" });
        }
        setAnonSession({ id: "", token: "" });
        pendingAutoSendRef.current = trimmed;
        beginAnonymous();
        return;
      }
      const reply = payload.reply ?? "";
      if (!res.ok || !reply) {
        throw new Error("Agent response invalid");
      }
      setRequestReceipt(null);
      if (!nextMessages.some((message) => message.role === "assistant")) {
        trackEvent("agent_first_message");
        posthog.capture("agent_first_response");
      }
      setFirstQuestion((first) => first || trimmed);
      setMessages((prev) => [
        ...prev,
        { id: createId(), position: position + 1, role: "assistant", content: reply },
      ]);
    } catch {
      if (!current()) return;
      // Only when the server confirms the lead now holds this message (an Odoo note,
      // app/api/agent/chat/route.ts): said apart from the assistant's error. A saved message
      // stays in the history the receipt points to; an unsaved one goes back to the draft.
      const receipt = receiptAfterAttempt({ messageId: nextMessage.id, leadCreated: usingLead && leadCreated, messageSaved, replied: false });
      if (!receipt) restoreDraft();
      setReconnectAvailable(true);
      setChatError(strings.chat.error);
      setRequestReceipt(receipt);
    } finally {
      if (current()) {
        sendingRef.current = false;
        setSending(false);
      }
    }
  };

  // Auto-send the first message once the anonymous session exists.
  useEffect(() => {
    if (!canChat) return;
    const pending = pendingAutoSendRef.current;
    if (!pending) return;
    pendingAutoSendRef.current = null;
    void sendMessage(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canChat]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  // Enter submits the dialog; with an invalid field it shows the field's error.
  const handleLeadKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void handleStart();
  };

  // An example fills an editable draft: never sent as the visitor's own question.
  const applySuggestion = (item: Suggestion) => {
    setService(item.service ?? initialService);
    setInput(item.question);
    setChatError(null);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  return (
    <>
      {showNewConversation && (
        <div className="mx-auto max-w-4xl px-5 sm:px-8">
          {confirmingReset ? (
            <div
              role="group"
              aria-labelledby="agent-reset-question"
              className="flex flex-col gap-3 rounded-[18px] bg-surface-warm p-4 text-sm sm:flex-row sm:items-center sm:justify-between dark:bg-card"
            >
              <p id="agent-reset-question" className="text-foreground">
                {strings.chat.newConversationConfirm}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  ref={resetConfirmRef}
                  type="button"
                  size="sm"
                  onClick={confirmNewConversation}
                  disabled={sending || leadSubmitting}
                  className="rounded-full"
                >
                  {strings.chat.newConversationConfirmButton}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmingReset(false)}
                  className="rounded-full"
                >
                  {strings.chat.newConversationCancel}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={handleNewConversation}
                disabled={sending || leadSubmitting}
                className="h-auto p-0 text-sm text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                {strings.chat.newConversation}
              </Button>
            </div>
          )}
        </div>
      )}
      {/* Messages — grow with page scroll */}
      <div role="log" aria-live="polite" className="ph-no-capture" hidden={!hasConversation && !sending}>
        <div className="mx-auto max-w-4xl space-y-5 px-5 py-5 sm:px-8 md:py-6">
          {messages.map((message) => (
            <div
              key={message.id}
              className={cn(
                "flex",
                message.role === "user" ? "justify-end" : "justify-start",
              )}
            >
              <div
                className={cn(
                  "max-w-[85%] rounded-[24px] px-4 py-3 text-sm leading-relaxed shadow-sm sm:max-w-[75%]",
                  message.role === "user"
                    ? "bg-foreground text-background whitespace-pre-wrap dark:bg-primary dark:text-primary-foreground"
                    : "bg-surface-warm text-foreground dark:bg-card",
                )}
              >
                {message.role === "assistant" ? (
                  <div className="prose prose-sm max-w-none text-foreground dark:prose-invert prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-1 prose-p:text-foreground prose-li:text-foreground prose-strong:text-foreground prose-a:text-foreground">
                    <Suspense
                      fallback={
                        <p className="whitespace-pre-wrap">{message.content}</p>
                      }
                    >
                      <AgentMarkdown>{message.content}</AgentMarkdown>
                    </Suspense>
                  </div>
                ) : (
                  message.content
                )}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-[24px] bg-surface-warm px-4 py-3 text-sm text-muted-foreground shadow-sm dark:bg-card">
                <span className="sr-only">{strings.chat.thinking}</span>
                <span className="typing-dots" aria-hidden="true">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </span>
              </div>
            </div>
          )}
          {/* Spacer: the composer's measured height, so nothing ends under the fixed panel */}
          <div style={{ height: composerHeight + 16 }} aria-hidden="true" />
          <div ref={endRef} />
        </div>
      </div>

      {/* Keep the first draft in the page flow. Pin the composer once the conversation starts. */}
      <div
        data-agent-composer
        ref={composerRef}
        className={cn(
          "px-5 pt-3 sm:px-8",
          hasConversation && "fixed inset-x-0 bottom-0 z-10 bg-background/95 shadow-lg backdrop-blur-sm",
        )}
        style={{ paddingBottom: hasConversation ? `calc(${keyboardOffset + 20}px + env(safe-area-inset-bottom, 0px))` : 20 }}
      >
        <div className="mx-auto max-w-4xl">
          {visibleReceipt(requestReceipt, messages) && strings.lead.received && (
            <p
              role="status"
              className="mb-2 rounded-[12px] bg-surface-warm px-3 py-2 text-xs leading-5 text-foreground dark:bg-card"
            >
              {strings.lead.received}
            </p>
          )}
          {contextTitle && messages.length === 0 && (
            <p className="mb-2 text-xs text-muted-foreground">
              {contextTitle}
            </p>
          )}
          {leadConfirmed && leadCreated && (
            <p
              role="status"
              className="mb-2 rounded-[12px] bg-surface-warm px-3 py-2 text-xs leading-5 text-foreground dark:bg-card"
            >
              {strings.lead.confirmed}
            </p>
          )}
          {/* The only way to a lead: an explicit request, once the assistant has answered. */}
          {(hasAssistantReply || leadConfirmed) && (
            <div role="group" aria-label={strings.lead.actionsLabel} className="mb-3 flex flex-wrap gap-2">
              {!leadConfirmed && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openLeadDialog("offer")}
                    disabled={!hydrated || sending || leadSubmitting}
                    aria-busy={!hydrated || undefined}
                    aria-haspopup="dialog"
                    className="rounded-full"
                  >
                    {strings.lead.offerButton}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openLeadDialog("callback")}
                    disabled={!hydrated || sending || leadSubmitting}
                    aria-busy={!hydrated || undefined}
                    aria-haspopup="dialog"
                    className="rounded-full"
                  >
                    {strings.lead.callbackButton}
                  </Button>
                </>
              )}
              <Button asChild size="sm" variant="outline" className="agent-whatsapp rounded-full max-sm:size-8 max-sm:has-[>svg]:px-0">
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={strings.lead.whatsappOpen}
                  onClick={() => trackEvent("contact_channel_click", { channel: "whatsapp", placement: "agent" })}
                >
                  <WhatsAppIcon className="size-5 sm:size-4" />
                  <span className="sr-only sm:not-sr-only">{strings.lead.whatsappLabel}</span>
                </a>
              </Button>
            </div>
          )}
          {turnstileEnabled && verificationRequested && !canChat && (
            <div className="mb-3 space-y-1">
              <p className="text-xs font-semibold text-muted-foreground">
                {anonStarting ? strings.chat.thinking : strings.lead.verificationLabel}
              </p>
              <div key={anonTurnstileKey} ref={anonTurnstileRef} className="min-h-[65px] w-full max-w-[300px]" />
            </div>
          )}
          {chatError && (
            <div
              className={cn(
                "mb-2 text-xs",
                rateLimited ? "text-amber-600" : "text-red-500",
              )}
            >
              {chatError}
            </div>
          )}
          {reconnectAvailable && !rateLimited && (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => void handleReconnect()}
              disabled={reconnecting || sending || leadSubmitting}
              className="mb-3 h-auto p-0 text-xs text-foreground hover:text-muted-foreground"
            >
              {reconnecting ? strings.chat.thinking : strings.chat.reconnect}
            </Button>
          )}
          {showClearHistory && (
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={handleClearHistory}
              className="mb-3 h-auto p-0 text-xs text-red-500 hover:text-red-600"
            >
              {strings.chat.clearHistory}
            </Button>
          )}
          <div
            className={cn(
              "flex items-end gap-3 bg-background px-4 py-2 shadow-[0_12px_28px_rgba(0,0,0,0.12)] focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background dark:shadow-[0_18px_32px_rgba(0,0,0,0.34)]",
              isMultiline ? "rounded-[10px]" : "rounded-[18px]",
            )}
          >
            <label htmlFor="agent-chat-input" className="sr-only">
              {strings.chat.inputLabel || strings.chat.placeholder}
            </label>
            <Textarea
              id="agent-chat-input"
              aria-describedby={hasConversation ? undefined : "estimate-checklist"}
              ref={inputRef}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                if (!hasConversation && !event.target.value.trim()) setService(initialService);
                // The anti-robot check of the first message starts while the visitor writes.
                if (!canChat && turnstileEnabled && event.target.value.trim()) setVerificationRequested(true);
                if (
                  event.target.value.trim().length >
                  AGENT_CHAT_MESSAGE_MAX_LENGTH
                ) {
                  setChatError(strings.chat.payloadTooLarge);
                } else if (chatError === strings.chat.payloadTooLarge) {
                  setChatError(null);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder={strings.chat.placeholder}
              rows={1}
              className="resize-none overflow-hidden min-h-[40px] border-0 bg-background px-1 py-2 text-base leading-6 text-foreground placeholder:text-muted-foreground shadow-none !outline-none !ring-0 !ring-offset-0 !shadow-none focus:!outline-none focus:!ring-0 focus:!ring-offset-0 focus:!shadow-none focus-visible:!outline-none focus-visible:!ring-0 focus-visible:!ring-offset-0 focus-visible:!shadow-none"
              disabled={sending}
              readOnly={!hydrated}
              aria-busy={!hydrated || undefined}
            />
            <Button
              type="button"
              size="icon"
              onClick={() => void sendMessage()}
              disabled={sending || anonStarting || !input.trim() || inputTooLarge || !hydrated}
              aria-busy={!hydrated || undefined}
              aria-label={strings.chat.send}
              className="self-center !rounded-full bg-[#1f1b19] text-white shadow-sm hover:bg-[#2b2521] dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90"
            >
              <span className="sr-only">{strings.chat.send}</span>
              <ArrowUp className="size-4" aria-hidden />
            </Button>
          </div>
          {!hasConversation && (
            <div id="estimate-checklist" aria-live="polite" className="mt-2 text-sm leading-5 text-muted-foreground">
              <strong>{tips.Title}</strong>
              <ul className="flex flex-wrap gap-x-3">
                {[tips.LegalForm, volume, tips.Vat, tips.Start].map(detail => (
                  <li key={detail} className="before:mr-1 before:content-['•']">{detail}</li>
                ))}
              </ul>
            </div>
          )}
          {!domainInvalid &&
            suggestions.length > 0 &&
            messages.length === 0 &&
            !input.trim() && (
              <div className="mt-5 space-y-2">
                <p className="text-xs font-semibold text-foreground">
                  {strings.suggestions.title}
                </p>
                <div className="grid auto-rows-fr grid-cols-2 gap-2">
                  {suggestions.map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => applySuggestion(item)}
                      className="min-h-11 rounded-xl bg-surface-warm px-3 py-2 text-left text-sm hover:underline"
                      disabled={sending}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          {!hasConversation && (
            <div className="mt-3 flex flex-wrap gap-x-5 text-sm underline-offset-4">
              <a className="inline-flex min-h-11 items-center underline" href={contactHref(localePrefix, service, "offer")}>
                {strings.lead.offerButton}
              </a>
              <a className="inline-flex min-h-11 items-center underline" href={contactHref(localePrefix, service, "callback")}>
                {strings.lead.callbackButton}
              </a>
            </div>
          )}
        </div>
      </div>

      {leadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 px-4 py-10"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lead-modal-title"
        >
          <div
            className="my-auto w-full max-w-[420px] rounded-[26px] bg-white/8 p-[12px] shadow-xl backdrop-blur-sm"
            ref={modalRef}
          >
            <div className="rounded-[20px] bg-surface-warm p-5 shadow-sm dark:bg-card">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p id="lead-modal-title" className="text-base font-semibold">
                    {leadIntent === "callback" ? strings.lead.callbackTitle : strings.lead.offerTitle}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {leadIntent === "callback" ? strings.lead.callbackDescription : strings.lead.offerDescription}
                  </p>
                  <p className="text-xs text-muted-foreground mt-2">
                    {strings.lead.helper}
                  </p>
                </div>
              </div>
              <div className="grid gap-4 mt-4">
                <div className="grid gap-1.5 text-sm font-medium">
                  <label htmlFor="agent-lead-email">
                    {strings.lead.fields.email}
                    <span className="text-green-600 ml-0.5" aria-hidden="true">*</span>
                  </label>
                  <Input
                    id="agent-lead-email"
                    ref={emailInputRef}
                    value={contact.email}
                    onChange={(event) => {
                      updateContact("email")(event.target.value);
                      if (fieldErrors.email) validateField("email", event.target.value);
                    }}
                    onBlur={(event) => validateField("email", event.target.value)}
                    onKeyDown={handleLeadKeyDown}
                    placeholder={strings.lead.placeholders.email}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    maxLength={LEAD_LIMITS.email}
                    required
                    aria-required="true"
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={fieldErrors.email ? "agent-lead-email-error" : undefined}
                    readOnly={!hydrated}
                    aria-busy={!hydrated || undefined}
                    className="bg-background/80 focus-visible:ring-0"
                  />
                  {fieldErrors.email && (
                    <p id="agent-lead-email-error" className="text-xs font-normal text-destructive">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
                <div className="grid gap-1.5 text-sm font-medium">
                  <label htmlFor="agent-lead-name">
                    {strings.lead.fields.name}
                    <span className="text-green-600 ml-0.5" aria-hidden="true">*</span>
                  </label>
                  <Input
                    id="agent-lead-name"
                    ref={nameInputRef}
                    value={contact.name}
                    onChange={(event) => {
                      updateContact("name")(event.target.value);
                      if (fieldErrors.name) validateField("name", event.target.value);
                    }}
                    onBlur={(event) => validateField("name", event.target.value)}
                    onKeyDown={handleLeadKeyDown}
                    placeholder={strings.lead.placeholders.name}
                    inputMode="text"
                    autoComplete="name"
                    maxLength={LEAD_LIMITS.name}
                    required
                    aria-required="true"
                    aria-invalid={fieldErrors.name ? true : undefined}
                    aria-describedby={fieldErrors.name ? "agent-lead-name-error" : undefined}
                    readOnly={!hydrated}
                    aria-busy={!hydrated || undefined}
                    className="bg-background/80 focus-visible:ring-0"
                  />
                  {fieldErrors.name && (
                    <p id="agent-lead-name-error" className="text-xs font-normal text-destructive">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>
                {leadIntent === "callback" && (
                  <div className="grid gap-1.5 text-sm font-medium">
                    <label htmlFor="agent-lead-phone">
                      {strings.lead.fields.phone}
                      <span className="text-green-600 ml-0.5" aria-hidden="true">*</span>
                    </label>
                    <Input
                      id="agent-lead-phone"
                      ref={phoneInputRef}
                      value={contact.phone}
                      onChange={(event) => {
                        updateContact("phone")(event.target.value);
                        if (fieldErrors.phone) validateField("phone", event.target.value);
                      }}
                      onBlur={(event) => validateField("phone", event.target.value)}
                      onKeyDown={handleLeadKeyDown}
                      placeholder={strings.lead.placeholders.phone}
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={LEAD_LIMITS.phone}
                      required
                      aria-required="true"
                      aria-invalid={fieldErrors.phone ? true : undefined}
                      aria-describedby={fieldErrors.phone ? "agent-lead-phone-error" : undefined}
                      readOnly={!hydrated}
                      aria-busy={!hydrated || undefined}
                      className="bg-background/80 focus-visible:ring-0"
                    />
                    {fieldErrors.phone && (
                      <p id="agent-lead-phone-error" className="text-xs font-normal text-destructive">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>
                )}
              </div>
              {turnstileEnabled && (
                <div className="mt-3 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {strings.lead.verificationLabel}
                  </p>
                  <div className="flex justify-center">
                    <div
                      key={turnstileRenderKey}
                      ref={turnstileRef}
                      className="w-full max-w-[300px]"
                    />
                  </div>
                </div>
              )}
              {modalError && (
                <p role="alert" className="text-xs text-red-500 mt-3">
                  {modalError}
                </p>
              )}
              {showModalClearHistory && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={handleClearHistory}
                  className="mt-2 h-auto p-0 text-xs text-red-500 hover:text-red-600"
                >
                  {strings.chat.clearHistory}
                </Button>
              )}
              {reconnectAvailable && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={() => void handleReconnect()}
                  disabled={reconnecting || sending || leadSubmitting}
                  className="mt-2 h-auto p-0 text-xs text-foreground hover:text-muted-foreground"
                >
                  {reconnecting ? strings.chat.thinking : strings.chat.reconnect}
                </Button>
              )}
              <div className="flex flex-col gap-3 mt-4">
                <Button
                  type="button"
                  onClick={() => void handleStart()}
                  disabled={leadSubmitting || leadConfirmed || !hydrated}
                  aria-busy={leadSubmitting || !hydrated || undefined}
                  className="w-full"
                >
                  <HydrationPending hydrated={hydrated} />
                  {leadSubmitting ? (
                    <span className="inline-flex items-center gap-2">
                      <CircleNotch className="size-4 animate-spin" aria-hidden />
                      {strings.chat.thinking}
                    </span>
                  ) : (
                    strings.lead.button
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={cancelLeadModal}
                  disabled={leadSubmitting}
                  className="w-full"
                >
                  {strings.lead.cancel || "Annuler"}
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  {strings.disclaimer}
                </p>
                {strings.attributionNotice ? (
                  <p className="text-xs text-muted-foreground text-center">
                    {strings.attributionNotice}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
