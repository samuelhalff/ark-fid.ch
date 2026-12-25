import type { Nodes, Paragraph } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import type { FAQEntry } from "./structuredData";

const markdown = unified().use(remarkParse).use(remarkGfm);
const faqHeading = /\bFAQs?\b|Questions fréquentes|Frequently asked questions|Häufige Fragen|Preguntas frecuentes|Perguntas frequentes/i;
const clean = (text: string) => text.replace(/[ \t\r\n]+/g, " ").trim();

// Keep literal text (including case numbers and comparison operators). Only
// separate blocks, so inline emphasis or links never split a word or punctuation.
function plainText(node: Nodes): string {
  if (node.type === "break") return " ";
  if ("value" in node) return node.value;
  if (!("children" in node)) return "";
  const block = ["list", "listItem", "blockquote", "table", "tableRow"].includes(node.type);
  return node.children.map(plainText).join(block ? " " : "");
}

// Older supplementary sections use bold questions in paragraphs or numbered lists.
function boldQuestion(paragraph: Paragraph) {
  const first = paragraph.children[0];
  if (first?.type !== "strong") return;
  const question = clean(plainText(first));
  if (!/[?？]$/.test(question)) return;
  return { question, answer: paragraph.children.slice(1).map(plainText).join("") };
}

export function extractFaqFromContent(content: string): FAQEntry[] {
  const entries: FAQEntry[] = [];
  let inFaq = false;
  let current: FAQEntry | undefined;
  for (const node of markdown.parse(content).children) {
    if (node.type === "thematicBreak" || (node.type === "heading" && node.depth <= 2)) {
      current = undefined;
      inFaq = node.type === "heading" && node.depth === 2 && faqHeading.test(plainText(node));
      continue;
    }
    if (!inFaq) continue;
    if (node.type === "heading" && node.depth === 3) {
      const question = clean(plainText(node));
      current = /[?？]$/.test(question) ? { question, answer: "" } : undefined;
      if (current) entries.push(current);
      continue;
    }
    if (node.type === "paragraph") {
      const pair = boldQuestion(node);
      if (pair) {
        current = pair;
        entries.push(pair);
        continue;
      }
    }
    if (node.type === "list") {
      const pairs = node.children.flatMap(({ children }) => {
        const first = children[0];
        const pair = first?.type === "paragraph" && boldQuestion(first);
        if (!pair) return [];
        pair.answer += " " + children.slice(1).map(plainText).join(" ");
        return [pair];
      });
      if (pairs.length) {
        entries.push(...pairs);
        current = undefined;
        continue;
      }
    }
    if (current) current.answer += " " + plainText(node);
  }
  return entries.map(({ question, answer }) => ({ question, answer: clean(answer) }))
    .filter(({ answer }) => answer);
}
