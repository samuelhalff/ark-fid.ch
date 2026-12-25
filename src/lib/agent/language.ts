import { locales, type Locale } from "../i18n-locales";

// Common question words and service vocabulary. A short/ambiguous follow-up
// inherits the previous visitor turn, then the page language.
const cues: Record<Locale, RegExp> = {
  fr: /^(?:bonjour|merci|quel\w*|combien|coûte\w*|tarifs?|prix|pour|par|une|les|des|vous|je|nous|salaires?|salariés?|employés?|paie|mois|année|comptabilité|français|comment|est|faut|créer|entreprise|mon|ma|mesure)$/,
  en: /^(?:hello|hi|thanks|how|much|about|what|which|does|costs?|prices?|fees?|can|you|we|my|the|for|per|payroll|employees?|month|year|accounting|english|please|do|are|is)$/,
  de: /^(?:hallo|danke|bitte|was|wie|viel|welche\w*|kostet|kosten|preis\w*|ich|wir|sie|für|ein\w*|und|der|die|das|lohn\p{L}*|mitarbeit\p{L}*|monat\w*|jahr\w*|buchhaltung|deutsch|können|kann|brauche|firma|gründung|gründet|bitten|ihre|mit|ist|sind)$/u,
  es: /^(?:hola|gracias|cuánto|cuál|qué|cuesta\w*|precio\w*|una|los|las|el|al|empleado\w*|nóminas?|mes|año|contabilidad|español|cómo|necesito|quiero|constituirla)$/,
  pt: /^(?:olá|obrigad[oa]|quanto|qual|custa\w*|preço\w*|uma|os|da|folha|salários?|funcionários?|colaboradores?|mês|ano|contabilidade|português|preciso|quero|minha|mensalidade)$/,
};

export function conversationLanguage(messages: readonly { role: string; content: string }[], page: string): Locale {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "user") continue;
    const words = [...new Set(messages[i].content.toLowerCase().match(/\p{L}+/gu))];
    const ranked = locales.map(locale => ({ locale, score: words.filter(w => cues[locale].test(w)).length }))
      .sort((a, b) => b.score - a.score);
    // A single shared word (even repeated) cannot switch the conversation.
    if (ranked[0].score >= 2 && ranked[0].score > ranked[1].score) return ranked[0].locale;
  }
  return locales.find(locale => locale === page) ?? "en";
}
