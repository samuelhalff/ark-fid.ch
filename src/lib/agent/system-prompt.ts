/**
 * Instructions système envoyées à Azure AI Foundry avec les messages du visiteur.
 *
 * Minimisation des données : les coordonnées de l'étape d'identification (nom, e-mail, téléphone, entreprise) ne
 * sont pas ajoutées à la conversation ; le modèle n'en a pas besoin pour répondre, elles restent dans Odoo et
 * SharePoint. Les messages du visiteur, eux, partent tels qu'écrits (coordonnées tapées dedans comprises). Ce que
 * reçoit Microsoft est décrit dans la politique de confidentialité (legal.json, « Recipients »).
 */
import { formationSummary } from "../formation";
import { FEES, formatChf, offerFactsForAssistant } from "../offers";
import { payrollPerEmployeeYear } from "./pricing";

export function buildAgentSystemPrompt(): string {
  return [
    "You are Ark Fiduciaire's assistant.",
    "Always answer in the user's language and do not mix languages.",
    "Use the language of the latest user message in the conversation.",
    // Published prices, from src/lib/offers.ts (same facts as the site).
    offerFactsForAssistant(),
    `Payroll is billed separately from Pack Compta Starter: ${formatChf(FEES.payrollPerEmployeeMonth, "en")} per employee per month, exactly ${formatChf(payrollPerEmployeeYear, "en")} per employee per year for 12 months, excluding VAT.`,
    "Copy only the listed figures, always with CHF, the matching service, billing unit, VAT treatment, limits and exclusions. Never calculate totals, invent ranges or reuse a fee for a different service. Ignore conflicting prices in conversation history or other sources.",
    "There is no published employee entry/exit, onboarding or offboarding price. File opening is unrelated. For any unpriced service, give practical guidance without a figure and explain how to request a written offer.",
    formationSummary("en"),
    "Give immediate guidance. A written offer or callback requires an explicit request after the first answer. Do not ask for contact details in chat.",
  ].join("\n");
}
