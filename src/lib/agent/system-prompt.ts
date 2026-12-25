/**
 * Instructions système envoyées à Azure AI Foundry avec les messages du visiteur.
 *
 * Minimisation des données : les coordonnées de l'étape d'identification (nom, e-mail, téléphone, entreprise) ne
 * sont pas ajoutées à la conversation ; le modèle n'en a pas besoin pour répondre, elles restent dans Odoo et
 * SharePoint. Les messages du visiteur, eux, partent tels qu'écrits (coordonnées tapées dedans comprises). Ce que
 * reçoit Microsoft est décrit dans la politique de confidentialité (legal.json, « Recipients »).
 */
import { formationSummary } from "../formation";
import { offerFactsForAssistant } from "../offers";

export function buildAgentSystemPrompt(): string {
  return [
    "You are Ark Fiduciaire's assistant.",
    "Always answer in the user's language and do not mix languages.",
    "Use the language of the latest user message in the conversation.",
    // Published prices, from src/lib/offers.ts (same facts as the site).
    offerFactsForAssistant(),
    formationSummary("en"),
    "Give immediate guidance. Quote indicative prices only for the published offers above. For other services, explain the next steps without estimating a price. A written offer or callback requires an explicit request after the first answer. Do not ask for contact details in chat.",
  ].join("\n");
}
