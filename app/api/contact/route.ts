import { runWithTimeout } from "@/src/lib/agent/resilience";
import { createContactHandler, type FormsparkPayload } from "@/src/lib/contact-handler";
import { checkTurnstile, createFormGuard } from "@/src/lib/form-guard";
import { findOrCreateOdooWebsiteLead } from "@/src/lib/odoo/leads";

export const runtime = "nodejs";
export const revalidate = 0;

const FORMSPARK_ACTION_URL = process.env.FORMSPARK_ACTION_URL;
const FORMSPARK_TIMEOUT_MS = Number.parseInt(
  process.env.FORMSPARK_TIMEOUT_MS || "5000",
  10,
);
const turnstileSecret = () => (process.env.TURNSTILE_SECRET_KEY || "").trim();
// Local development without a secret: no widget, no check. In production the check always runs.
const turnstileOn = () => process.env.NODE_ENV === "production" || turnstileSecret() !== "";

const submitFormspark = async (payload: FormsparkPayload) => {
  if (!FORMSPARK_ACTION_URL) return;
  const res = await runWithTimeout(
    (signal) =>
      fetch(FORMSPARK_ACTION_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        signal,
      }),
    FORMSPARK_TIMEOUT_MS,
    "formspark_contact",
  );
  if (!res.ok) {
    throw new Error(`Formspark contact failed (${res.status})`);
  }
};

// Limits and checks: src/lib/form-guard.ts (per address 5 / 10 min and 20 / day, Turnstile, honeypot,
// reserved e-mail domains, hourly ceilings). A refused submission reaches neither Odoo nor Formspark.
const handleContact = createContactHandler({
  guard: createFormGuard({
    name: "contact",
    turnstile: turnstileOn() ? (token, ip) => checkTurnstile(turnstileSecret(), token, ip) : null,
  }),
  createLead: findOrCreateOdooWebsiteLead,
  sendFormspark: submitFormspark,
  debug: process.env.DEBUG_AGENT === "1",
});

export async function POST(request: Request) {
  return handleContact(request);
}
