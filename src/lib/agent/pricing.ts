import { locales, type Locale } from "../i18n-locales";
import { cardKeys, isPriceCard, renderCard, type PriceCard } from "./fees";
import historicalCards from "./historical-starter-cards.json" with { type: "json" };
import { AGENT_CHAT_MESSAGE_MAX_LENGTH } from "./chat-history";
import { conversationLanguage } from "./language";
import type { AgentChatMessage } from "./request-validation";
import de from "../../translations/de/agent.json" with { type: "json" };
import en from "../../translations/en/agent.json" with { type: "json" };
import es from "../../translations/es/agent.json" with { type: "json" };
import fr from "../../translations/fr/agent.json" with { type: "json" };
import pt from "../../translations/pt/agent.json" with { type: "json" };

const translations = { de, en, es, fr, pt };
const number = String.raw`\d+(?:[.,'’]\d+|[ \u00a0\u202f]\d{3}\b)*`;
const currency = String.raw`(?:CHF|francs?|francos?|Franken|Fr\.?)(?!\p{L})`;
const period = String.raw`(?:[.!?](?!\d)|$|/(?=\p{L})|a (?:month|year|week|day)|(?:per|par|pro|je|im|por|al(?!\.)|au|monthly|yearly|annually|mensuel\w*|annuel\w*|monatlich|jährlich|mensual\w*|mensal\w*|anual\w*)\b)`;
const amount = new RegExp(String.raw`(?:${currency}\s*:?\s*${number}|(?<![\p{L}\d])${number}\s*(?:${currency}|${period}))`, "iu");
const explicitAmount = new RegExp(String.raw`(?:${currency}\s*:?\s*\d|\d\s*${currency})`, "iu");
const payroll = /payroll|pay ?slip|\bpaie\b|(?:gestion|traitement) des salaires|(?:frais|tarif|prix) (?:pour |des )(?:vos )?salaires|lohn(?:buchhaltung|abrechnung|administration)|nóminas?|folha de (?:pagamento|salários)/i;
const domicile = /domicili(?:ation|ación|ação)|domizil|domicilio social|sede social|registered office/i;
const formation = /\bformation|incorporat|création|constit[uü]|gründung|gründen|setting up/i;
const starter = /\bstarter\b/i;
const accounting = /\b(?:accounting|bookkeeping|comptabilité|tenue comptable|buchhaltung|buchführung|contabilidad|contabilidade)(?!\p{L})/iu;
// These events are quoted separately even when the wording also names payroll.
const staffChanges = /(?:on|off)[ -]?boarding|(?:employee|staff|payroll) (?:entr(?:y|ies)|exits?|hires?|departures?)|entr(?:y|ies)\s*(?:and|&|\/)\s*exits?|(?<!\p{L})(?:entrées?|sorties?|embauches?|(?<!de )départs?|(?:personal|mitarbeiter)?(?:ein|aus)tritt(?:e|en)?|altas?|bajas?|entradas?|salidas?|saídas?|admiss(?:ão|ões)|demiss(?:ão|ões)|desligamentos?)(?!\p{L})/iu;
const advice = /advisory|advice|consult(?:ing|ation|oría|oria)|conseil|beratung|asesor|assessor|aconselhamento/i;
const other = /tax returns?|tax preparation|tax services?|vat returns?|déclaration (?:fiscale|d.impôt)|steuererklärung|declaraci[oó]n (?:fiscal|de impuestos)|declaração (?:fiscal|de impostos)|family office|immigra|inmigra|einwander|odoo|outsourcing|externalisa|externaliza|fusion|fusões|mergers?|acquisition|corporate services?|file opening|ouverture (?:du |de )?dossier|dossiereröffnung|apertura del expediente|abertura do processo/i;
const ours = /(?<!\p{L})(?:ark|we|our|nous|notre|nos|wir|unser\w*|nosotr[oa]s|nuestr[oa]s?|nós|noss[oa]s?|cobramos|facturamos)(?!\p{L})/iu;
const cost = /costs?|pricing|prices?|fees?|charg\w*|bill\w*|tarif\w*|coût\w*|prix|honoraire\w*|frais|factur\w*|preis\w*|kost\w*|gebühr\w*|berechnen|honorar\w*|cuesta\w*|precio\w*|cobra\w*|custa\w*|custo\w*|preço\w*|honorário\w*/i;
const legal = /payroll tax|taxes|lohnsteuer|impôt sur les salaires|impuestos sobre la nómina|impostos sobre a folha|capital|kapital|paid.in|libér[ée]|einbezahlt|liberiert|desembolsad|threshold|seuil|schwelle|umbral|limiar|turnover|chiffre d.affaires|umsatz|facturación|faturação|volum(?:e|en) (?:de )?(?:negocios|negócios)|allowance|indemnité|allocation|zulage|pauschale|entschädigung|dieta|verpflegung|essensgeld|subsidio|subsídio|abono|ajuda de custo|tax (?:due|liability)|impôts? (?:dû|à payer)|steuerbetrag|impuestos? a pagar|impostos? a pagar/i;
const personal = /payroll provider|budget|orçamento|presupuesto|salary|wage|revenu|income|assets|renda|rendimento|ingresos|einkommen|you (?:said|pay|mentioned|provided)|vous (?:payez|avez indiqué)|sie (?:zahlen|haben angegeben)|usted paga|você paga/i;
const external = /registr(?:ation|y) fees?|register fees?|commercial register|registre du commerce|frais rc\b|handelsregister|registro mercantil|registo comercial|bank fees?|frais bancaires|bankgebühren|notar|notaire|third.party|tiers|dritt\w*|terceros|terceiros/i;
const marker = /^\[\[price-card:([a-zA-Z]+)\]\]$/;
const thirdPartyFee = /^(?:(?:the|les|die|los|os) )?(?:notar|frais de notaire|honor[aá]rios notar|commercial register|handelsregister)/i;
const clause = /[,;]|\s+(?:and|et|und|y|e)\s+/i;
const invalid = /\[\[\s*(?:fee|price-card)\s*:/i;
const sentenceBreak = /((?<=\d\sFr\.)[ \t]+(?!par |per |pro |por |je |im |al |\/)|(?<=[.!?])(?<!\b(?:Fr|env|ca|approx|aprox|min|exkl|e\.g|z\.B)\.)[ \t]+)/iu;

function service(text: string): PriceCard | undefined {
  const keys: PriceCard[] = [];
  if (payroll.test(text)) keys.push("payroll");
  if (starter.test(text)) keys.push("starter");
  if (domicile.test(text)) keys.push("domiciliation");
  if (formation.test(text)) {
    if (/\b(?:sàrl|sarl|gmbh)\b/i.test(text)) keys.push("sarlFormation");
    if (/\b(?:SA|AG)\b/.test(text)) keys.push("saFormation");
  }
  return keys.length === 1 ? keys[0] : undefined;
}

function protectedFigure(text: string) {
  return legal.test(text) || personal.test(text) || external.test(text);
}

function quoteFor(sentence: string): PriceCard | "fallback" | undefined {
  if (invalid.test(sentence)) return "fallback";
  const plain = sentence.replace(/[*_`~\u200b]/g, "");
  const match = amount.exec(plain);
  if (!match) return;
  const explicit = explicitAmount.test(plain);
  if (!explicit && !cost.test(plain) && /(?:^|\D)(?:19|20)\d{2}[.!?]?$/.test(plain)) return;
  const before = plain.slice(0, match.index);
  const after = plain.slice(match.index + match[0].length);
  // Require a figure belonging to the visitor or third party. "Your payroll"
  // and "including notary fees" alone do not establish that ownership.
  const subject = before.split(clause).at(-1)!;
  if (legal.test(subject) || personal.test(subject)) return;
  if (legal.test(plain) && !cost.test(before)) return;
  if (external.test(subject) && !ours.test(subject) && (!service(subject) || thirdPartyFee.test(subject.trim()))) return;
  if (/^\s*(?:for|of|de|en|in|an|für|para|por)\s+/i.test(after) &&
      protectedFigure(after) && !cost.test(before)) return;
  // Only the clause that carries the amount decides: "with advice on deadlines"
  // after a payroll price must not suppress it.
  const priced = `${before.split(/[,;:!?]|\.\s/).at(-1)} ${match[0]}${after.split(/[,;!?]|\.(?:\s|$)/)[0]}`;
  if (staffChanges.test(priced) || advice.test(priced)) return "fallback";
  const key = service(plain);
  if (key) return key;
  if (other.test(plain) || accounting.test(plain) || formation.test(plain) ||
      payroll.test(plain) || starter.test(plain) || domicile.test(plain) ||
      (ours.test(plain) && cost.test(plain))) return "fallback";
  // A stand-alone price or price label is also an implicit quote.
  if (explicit && /^[\s|:–—-]*(?:(?:from|dès|ab|desde|a partir de)\s+)?$/i.test(before) &&
      !protectedFigure(after)) return "fallback";
  if (/^\s*(?:prices?|fees?|tarifs?|prix|preis|precios?|preços?|honoraires?)\s*[:|]/i.test(before)) return "fallback";
}

// A rolling transcript may no longer include the turn that established the
// language. Only complete, byte-identical registry blocks can bypass parsing.
const approved = new Set(locales.flatMap(locale => cardKeys.map(key => renderCard(key, locale))));
// Frozen renderCard("starter") outputs from 6271d0ba and 87f5d2e4. Never
// authorise a retired card in a new reply, even if the model echoes it.
const transcriptCards = new Set([...approved, ...Object.values(historicalCards).flatMap(cards => Object.values(cards))]);

function compatible(label: string, key: PriceCard): boolean {
  if (!label || approved.has(label) || marker.test(label)) return true;
  if (staffChanges.test(label) || advice.test(label) || other.test(label)) return false;
  if (/[.!?]$/.test(label) && !cost.test(label)) return true;
  if (legal.test(label) || external.test(label)) return false;
  if (accounting.test(label) && key !== "starter") return false;
  const identified = service(label);
  return identified ? identified === key : !formation.test(label) && !cost.test(label);
}

/** Keep independent figures separate, e.g. visitor turnover followed by a quote. */
function sentences(line: string) {
  const parts = line.split(sentenceBreak);
  const result: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    if (!explicitAmount.test(parts[i])) {
      result.push(parts[i], parts[i + 1] ?? "");
      continue;
    }
    const pieces = parts[i].split(/([,;]\s+|\s+(?:and|et|und|y|e)\s+)/i);
    if (pieces.length === 3 && explicitAmount.test(pieces[0]) && explicitAmount.test(pieces[2]) &&
        (protectedFigure(pieces[0]) || protectedFigure(pieces[2]))) {
      result.push(...pieces);
    } else result.push(parts[i]);
    result.push(parts[i + 1] ?? "");
  }
  return result;
}

/** Validate prose first. Never substitute digits or units inside a sentence. */
export function renderReply(reply: string, locale: Locale, cards = approved): string {
  const fallback = translations[locale].Chat.UnverifiedPrice;
  let previous = "";
  const lines = reply.split("\n").flatMap(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    const label = previous;
    previous = trimmed;
    if (cards.has(line) || !/\d|\[\[/.test(line)) return line;
    const key = marker.exec(trimmed)?.[1];
    if (key) return isPriceCard(key) && compatible(label, key) ? renderCard(key, locale) : fallback;

    const parts = sentences(line);
    const blocks: string[] = [];
    let prose = "";
    let separator = "";
    for (let i = 0; i < parts.length; i += 2) {
      const quote = quoteFor(parts[i]);
      if (!quote) {
        prose += separator + parts[i];
        separator = parts[i + 1];
        continue;
      }
      if (prose.trim()) blocks.push(prose.trimEnd());
      prose = separator = "";
      blocks.push(quote === "fallback" ? fallback : renderCard(quote, locale));
    }
    if (!blocks.length) return line;
    if (prose) blocks.push(prose);
    return blocks;
  });
  // Prevent Markdown lazy continuation from attaching prose to a quote.
  const standalone = (line: string) => cards.has(line) || line === fallback;
  return lines.map((line, i) => {
    if (!line || !lines[i - 1]) return line;
    return standalone(line) || standalone(lines[i - 1]) ? "\n" + line : line;
  }).join("\n");
}

/** Apply the same size budget before display as the browser's rolling history.
 * Never send half a card to the visitor or to the CRM. */
export function displayReply(raw: string, locale: Locale): string {
  const reply = renderReply(raw.trim(), locale);
  if (reply.length <= AGENT_CHAT_MESSAGE_MAX_LENGTH) return reply;
  const prefix = reply.slice(0, AGENT_CHAT_MESSAGE_MAX_LENGTH - 3);
  const lastBlock = prefix.lastIndexOf("\n\n");
  if (lastBlock > 0) return prefix.slice(0, lastBlock).trimEnd() + "\n\n…";
  return prefix.trimEnd() + "…";
}

export function checkedTranscript(messages: AgentChatMessage[], page: string) {
  return messages.map((message, index) => message.role === "user" ? message : {
    ...message,
    content: renderReply(message.content, conversationLanguage(messages.slice(0, index), page), transcriptCards),
  });
}
