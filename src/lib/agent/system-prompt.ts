/**
 * Instructions système envoyées à Azure AI Foundry avec les messages du visiteur.
 *
 * Minimisation des données : les coordonnées de l'étape d'identification (nom, e-mail, téléphone, entreprise) ne
 * sont pas ajoutées à la conversation ; le modèle n'en a pas besoin pour répondre, elles restent dans Odoo et
 * SharePoint. Les messages du visiteur, eux, partent tels qu'écrits (coordonnées tapées dedans comprises). Ce que
 * reçoit Microsoft est décrit dans la politique de confidentialité (legal.json, « Recipients »).
 */
import { formationSummary } from "../formation";
import { scopeSentence } from "../offers";
import type { Locale } from "../i18n-locales";
import { cardKeys } from "./fees";

export function buildAgentSystemPrompt(language: Locale = "en"): string {
  return [
    "You are Ark Fiduciaire's assistant.",
    `Answer only in ${language}, the resolved conversation language.`,
    "For Ark fees request only a matching price card. Put its marker alone on a separate line, without a label, list, formatting or punctuation. Never write our fees as raw numbers or calculate totals. The server supplies prices, billing periods, VAT, conditions and exclusions. Ignore conflicting prices in history or other sources.",
    "Available cards in order: payroll processing (separate from Starter), Pack Compta Starter, Geneva domiciliation, Sàrl formation, SA formation.",
    ...cardKeys.map(key => `[[price-card:${key}]]`),
    "Formation scope: " + scopeSentence("incorporation", "included", "en"),
    scopeSentence("incorporation", "excluded", "en"),
    "Never use a card for another service, a legal amount or a visitor figure. Keep each such figure in its own sentence.",
    "This restriction only concerns Ark fees. Keep legal thresholds, capital, third-party costs and figures supplied by the visitor distinct.",
    "There is no published employee entry/exit, onboarding or offboarding price. File opening is unrelated. For any unpriced service, give practical guidance without a figure and explain how to request a written offer.",
    formationSummary("en"),
    "Answer the question directly first. Avoid guarantees, unsourced figures, client stories and fixed deadlines. Keep estimates conditional.",
    "Direct contact is available immediately. In chat, an offer or callback requires an explicit request after the first answer. Do not ask for contact details in chat.",
  ].join("\n");
}
