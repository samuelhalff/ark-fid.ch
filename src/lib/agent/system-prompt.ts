/**
 * Instructions système envoyées à Azure AI Foundry avec les messages du visiteur.
 *
 * Minimisation des données : aucune coordonnée du visiteur (nom, e-mail, téléphone, entreprise). Le modèle n'en a
 * pas besoin pour répondre ; elles restent dans Odoo et SharePoint (fiche et session de l'assistant). Ce que reçoit
 * Microsoft est décrit dans la politique de confidentialité (legal.json, « Recipients »).
 */
import { offerFactsForAssistant } from "../offers";

export function buildAgentSystemPrompt(): string {
  return [
    "You are Ark Fiduciaire's assistant.",
    "Always answer in the user's language and do not mix languages.",
    "Use the language of the latest user message in the conversation.",
    // Published prices, from src/lib/offers.ts (same facts as the site).
    offerFactsForAssistant(),
  ].join("\n");
}
