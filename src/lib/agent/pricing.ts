import type { Locale } from "../i18n-locales";
import { FEES } from "../offers";
import { feeKeys, isFee, renderFee, type Fee } from "./fees";
import { conversationLanguage } from "./language";
import type { AgentChatMessage } from "./request-validation";
import de from "../../translations/de/agent.json" with { type: "json" };
import en from "../../translations/en/agent.json" with { type: "json" };
import es from "../../translations/es/agent.json" with { type: "json" };
import fr from "../../translations/fr/agent.json" with { type: "json" };
import pt from "../../translations/pt/agent.json" with { type: "json" };

const translations = { de, en, es, fr, pt };
const number = String.raw`\d+(?:[.,'’]\d+|[ \u00a0\u202f]\d{3}\b)*`;
const currency = String.raw`(?:CHF|francs?(?: suisses?)?|Franken|Fr\.?)(?!\p{L})`;
const money = String.raw`(?:${currency}\s*:?\s*${number}|${number}\s*${currency})`;
const separator = String.raw`\s*(?:[–—-]|to|bis|à)\s*`;
const range = String.raw`(?:${money}|${number})${separator}(?:${money}|${number})`;
const worker = /(?:employees?|employé[es]*|salarié[es]*|collaborateurs?|mitarbeit\p{L}*|angestellte\p{L}*|arbeitnehmer\p{L}*|person|workers?|staff member|emplead[oa]s?|trabajador\p{L}*|funcionári[oa]s?|trabalhador\p{L}*|colaborador\p{L}*)/iu;
const yearly = /(?:calendar year|year|annum|année(?: civile)?|an|(?:kalender)?jahr|año(?: natural)?|ano(?: civil)?|annual(?:ly)?|annuel(?:lement)?|jährlich|anual(?:mente)?)/i;
const hasYear = new RegExp(String.raw`(?<!\p{L})${yearly.source}(?!\p{L})`, "iu");
const monthly = /(?:month(?:ly)?|mois|monat(?:lich)?|mes|mês|mensuel(?:lement)?|mensual(?:mente)?|mensal(?:mente)?)/i;
const per = String.raw`(?:(?:par|per|pro|je|im|por|al|a|au|chaque|cada)\s+|/\s*)`;
const unit = String.raw`(?:\s*(?:${per}(?:${worker.source}|${yearly.source}|${monthly.source})|(?:et|und|y|e|and)\s+${per}?(?:${yearly.source}|${monthly.source})|monthly|yearly|annually|mensuel(?:lement)?|annuel(?:lement)?|monatlich|jährlich|mensual(?:mente)?|mensal(?:mente)?|anual(?:mente)?)(?!\p{L}))`;
const once = String.raw`(?:,\s*(?:une fois|once|einmalig|una sola vez|uma única vez))`;
const calculation = new RegExp(String.raw`(?:\[\[fee:payroll\.perEmployeeMonthly\]\]|(?:^|\D)${FEES.payrollPerEmployeeMonth}\s*(?:CHF)?)\s*[×x]\s*12\s*=`, "i");
const quote = new RegExp(
  String.raw`(?:\b(?:from|dès|ab|desde|a partir de)\s+)?(?<value>\[\[fee:[^\]\n]*\]\]|${range}|${money}|${number})(?<units>${once}|${unit}{0,2})`,
  "giu",
);

const payroll = /payroll|pay ?slip|paie\b|gestion des salaires|salaires\b|lohn(?:buchhaltung|abrechnung|administration)|nóminas?|folha de (?:pagamento|salários)|salários\b/i;
const opening = /file opening|opening (?:a |the )?file|ouverture (?:du |de )?dossier|dossiereröffnung|apertura del expediente|abertura do processo/i;
const domicile = /domicili(?:ation|ación|ação)|domizil|domicilio social|sede social|registered office/i;
const formation = /formation|incorporat|création|constit[uü]|gründung/i;
const changes = /on (?:entry|exit)|employee (?:entry|exit)|entry\s*\/\s*exit|(?:on|off)boarding|entrée\s*\/\s*sortie|eintritt\s*\/\s*austritt|alta\s*\/\s*baja|entrada\s*\/\s*saída/i;
const fee = /\b(?:ark|our|we (?:charge|bill|invoice|quote)|nous facturons|notre|nos|wir berechnen|unser\w*|cobramos|nuestro\w*|nosso\w*)\b/i;
const priceLabel = /^\s*(?:(?:the|le|les|der|die|el|os?)\s+)?(?:fees?|pricing|price|quote|tarifs?|honoraires?|forfait|prix|gebühren?|honorar|preis|tarifas?|honorários?|honorarios?|precio|preço)\b/i;
const legal = /capital|kapital|einbezahlt|paid.in|libér[ée]|liberiert|liberad|desembolsad|turnover|threshold|seuil|chiffre d.affaires|umsatz|schwelle|umbral|limiar|facturación|faturação|volum(?:e|en) (?:de )?(?:negocios|negócios)/i;
const thirdParty = /registration fees|register fees?|commercial register|registre du commerce|frais rc\b|handelsregister|registro mercantil|registo comercial|bank|banque|banc[aoá]|notar[yie]|notaire|third.party/i;
const visitor = /\b(?:your|you (?:said|pay|mentioned|provided|gave)|visitor|votre|vos|vous (?:payez|avez)|ihr\w*|sie (?:zahlen|haben)|tu|su|seu|sua|budget|salary|wage|revenue|revenu|income|assets|transaction)\b/i;
const unpriced = /^\s*(?:[-|:]\s*)?(?:(?:la|le|die|el|a)\s+)?(?:accounting|bookkeeping|comptabilité|tenue comptable|buchhaltung|contabilidad|contabilidade|consultation|advisory|consulting|tax returns?|service fees?|setup fees?)(?!\p{L})/iu;
const clause = /[,;]|\s+(?:and|et|und|y|e)\s+/i;
const equation = /[×=]|\d\s*x\s*\d/i;

function service(context: string, units: string, sentence: string): Fee | undefined {
  if (changes.test(context)) return;
  if (opening.test(context)) return "opening";
  if (domicile.test(context)) return "domiciliation.yearly";
  if (/\bstarter\b/i.test(context)) return "starter.monthly";
  if (formation.test(sentence)) {
    if (/\b(?:sàrl|sarl|gmbh)\b/i.test(context)) return "sarlFormation";
    if (/\b(?:SA|AG)\b/.test(context)) return "saFormation";
  }
  if (payroll.test(context) || worker.test(units)) {
    return hasYear.test(units) || /\b(?:annual|yearly|annuel|jährlich|anual)\b/i.test(context)
      ? "payroll.perEmployeeYearly" : "payroll.perEmployeeMonthly";
  }
}

function repairSentence(sentence: string, locale: Locale, preceding: string): string | null {
  if (!/\d|\[\[fee:/i.test(sentence)) return sentence;
  // Ignore Markdown decoration for recognition but preserve the original
  // surrounding sentence (including links) when replacing a price span.
  const offsets: number[] = [];
  const plain = sentence.replace(/[\s\S]/g, (char, offset) => {
    if (/[*_`~\u200b]/.test(char)) return "";
    offsets.push(offset);
    return char;
  });
  const matches = [...plain.matchAll(quote)];
  // A price-only response or a range is an implicit quote. A period alone
  // inside explanatory prose (benefits, statutory limits, etc.) is not.
  const bare = !plain.replace(quote, "").replace(/\b(?:to|bis|à|a|from|per event)\b|[\s|():.?!–—-]/gi, "");
  const annualCalculation = calculation.test(plain);
  const marketRate = /averag|durchschnitt|de media|média|varia conforme|en moyenne/i.test(plain);
  const legalFigure = legal.test(plain);
  let previous: Fee | undefined;
  let repaired = "";
  let end = 0;
  for (const [i, match] of matches.entries()) {
    const { value, units } = match.groups!;
    const start = match.index!;
    const after = start + match[0].length;
    const before = matches[i - 1];
    const left = plain.slice(before ? before.index! + before[0].length : 0, start).split(clause).at(-1)!;
    const right = plain.slice(after, matches[i + 1]?.index).split(clause)[0];
    const context = left + " " + right;
    const token = value.startsWith("[[") ? value.slice(6, -2) : undefined;
    const change = changes.test(context);
    let key = service(context, units, plain);
    if (!key && !change) {
      // Allow "For a Sàrl, our formation price ..." and short follow-up quotes.
      if (formation.test(context)) key = service(plain.slice(0, start), units, plain);
      else if (fee.test(context) && priceLabel.test(context.replace(fee, ""))) key = service(preceding, units, preceding);
      else if (previous?.startsWith("payroll.") && units) key = service("payroll", units, plain);
    }
    if (token !== undefined) {
      if (!isFee(token) || change || (unpriced.test(context) && !key)) return null;
      // A payroll token already specifies its period. Never let another
      // service's token silently supply the price.
      if (!key || (key.startsWith("payroll.") && token.startsWith("payroll.") && !units)) key = token;
    } else {
      const table = plain.includes("|") && /^\s*\|/.test(right) && (key || change);
      if (!/CHF|fr/i.test(value) && !units && !table && !annualCalculation) continue;
      // A standalone server rendering can reappear without its service
      // label in a submitted transcript. Match the whole unit and period.
      if (bare && matches.length === 1 && feeKeys.some(id => renderFee(id, locale) === match[0])) continue;

      const ours = fee.test(context) || priceLabel.test(plain);
      if (thirdParty.test(context) || legal.test(context) || (!fee.test(context) && visitor.test(context))) continue;
      if (!ours && (marketRate || (legalFigure && (!key || key.endsWith("Formation"))))) continue;
      if (!ours && !bare && !annualCalculation && !change && !key && !unpriced.test(context)) continue;
      // Salary totals and customer payments are not payroll processing fees.
      if (!ours && !units && /(?:\d+ employees?,|salaires?\s*\+|salários?\s*\+|client paie)/i.test(plain)) continue;
    }
    if (annualCalculation && (!key || key.startsWith("payroll."))) {
      return renderFee("payroll.perEmployeeYearly", locale) + ".";
    }
    if (!key || equation.test(plain)) return null;
    previous = key;
    const rendered = renderFee(key, locale);
    // A minimum may already be introduced by a verb in the sentence.
    const replacement = key === "starter.monthly" && /(?:starts at|commence à|beginnt bei|empieza en|começa em)\s*$/i.test(left)
      ? rendered.slice(rendered.indexOf("CHF")) : rendered;
    if (match[0] === replacement) continue;
    const prefix = sentence.slice(end, offsets[start]);
    end = offsets[after - 1] + 1;
    const span = sentence.slice(offsets[start], end);
    const decoration = prefix.match(/[*_`~]+$/)?.[0];
    repaired += prefix + replacement + (decoration && span.includes(decoration) ? decoration : "");
  }
  const result = repaired + sentence.slice(end);
  return /\[\[fee:/i.test(result) ? null : result;
}

/** Validate before rendering so server-generated amounts never become model input here. */
export function renderReply(reply: string, locale: Locale): string {
  let dropped = false;
  const parts = reply.split(/(\n+|(?<=\d\sFr\.)[ \t]+(?!par |per |pro |por |je |im |al |\/)|(?<=[.!?])(?<!\bFr\.)(?<!\b(?:env|ca|approx|aprox|min|exkl|e\.g|z\.B)\.)[ \t]+)/iu);
  let result = "";
  for (let i = 0; i < parts.length; i += 2) {
    const rendered = repairSentence(parts[i], locale, parts[i - 2] ?? "");
    const separator = parts[i + 1] ?? "";
    if (rendered !== null) result += rendered + separator;
    else {
      dropped = true;
      if (separator.includes("\n")) result += separator;
    }
  }
  if (!dropped) return result;
  const fallback = translations[locale].Chat.UnverifiedPrice;
  return [result.trim(), fallback].filter(Boolean).join("\n\n");
}

export function checkedTranscript(messages: AgentChatMessage[], page: string) {
  return messages.map((message, index) => message.role === "user" ? message : {
    ...message,
    content: renderReply(message.content, conversationLanguage(messages.slice(0, index), page)),
  });
}
