import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { localizeCountries } from "../../questionnaire/countries";
import { parseDate } from "../../tax-questionnaire/format";
import { toWinAnsi } from "../../tax-questionnaire/server/pdf";
import { displayValue, fieldText, isBlockAsked, isRowFieldVisible, label, rowsOf, rowTitle, visibleSteps } from "../engine";
import { computedText, holderLines } from "../holders";
import { declarations, isOp, isPM, isPP } from "../schema";
import type { Answers, Block, FieldDef, KycLocale, StepDef } from "../types";
import { ARK_LOGO_PNG_BASE64 } from "./ark-logo";
import { signatureId, type SignatureMethod } from "./signature-proof";
import type { SubmissionRecord } from "./service";

/**
 * The KYC form to sign (A4, client's language), laid out like Dima's Word form: Ark letterhead,
 * sections A–I, declarations and signature blocks. Its look is the firm's offers' (Sam, 2026-12-17:
 * « ça devrait ressembler à nos courriers ou offres »): the logo top left, Helvetica, near-black text,
 * the « fid » orange for the short rule under each heading, a ruled footer with the page number. Every page carries the declaration reference
 * (case, revision, start of the SHA-256 of the submitted JSON) so a signed scan can be matched to
 * the exact version. Plain text only (no links, forms or scripts): client input cannot inject
 * anything into the document.
 */

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 57;
const FOOTER = 35;
const KEY_WIDTH = 190;
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
// The offers' colours (ark-offer-pdf): « fid » orange, near-black titles, body text, grey notes and rules.
const ORANGE = hex("#D79171");
const NEAR = hex("#141414");
const BLACK = hex("#2B2B2B");
const GREY = hex("#8A8A8A");
const RULE = hex("#DDDDDD");
const LINE = hex("#BFBFBF");
const DRAFT = rgb(0.7, 0.16, 0.12);
/** The logo on the letterhead: 120 pt wide, about 29 pt high. */
const LOGO_WIDTH = 120;

const TEXT = {
  controllers: { fr: "Personnes à 25 % ou plus (calculé)", en: "Persons with 25% or more (computed)" },
  owners: { fr: "Ayants droit économiques (calculé)", en: "Beneficial owners (computed)" },
  title: { fr: "Questionnaire client", en: "Client questionnaire" },
  pp: { fr: "Personnes physiques", en: "Natural persons" },
  pmOp: { fr: "Personnes morales", en: "Legal entities" },
  pmNonOp: { fr: "Personnes morales – sociétés non opérationnelles", en: "Legal entities – non-operating companies" },
  ref: { fr: "Réf.", en: "Ref." },
  draft: { fr: "Brouillon — non signé", en: "Draft — not signed" },
  draftMark: { fr: "BROUILLON", en: "DRAFT" },
  printed: { fr: "Imprimé le", en: "Printed on" },
  draftNote: {
    fr: "Réponses enregistrées à ce jour. Document de travail d'Ark Fiduciaire SA : il n'est pas signé et ne remplace pas le formulaire signé.",
    en: "Answers recorded to date. Working document of Ark Fiduciaire SA: it is not signed and does not replace the signed form.",
  },
  sent: { fr: "Envoyé en ligne le", en: "Submitted online on" },
  page: { fr: "Page", en: "Page" },
  confidential: { fr: "Confidentiel", en: "Confidential" },
  documents: { fr: "Documents", en: "Documents" },
  uploaded: { fr: "joint", en: "attached" },
  files: { fr: ["fichier", "fichiers"], en: ["file", "files"] },
  later: { fr: "transmis séparément", en: "sent separately" },
  na: { fr: "sans objet", en: "not applicable" },
  place: { fr: "Lieu et date", en: "Place and date" },
  name: { fr: "Nom, prénom et fonction", en: "Name, first name and position" },
  namePp: { fr: "Nom et prénom", en: "Name and first name" },
  signerEmail: { fr: "E-mail", en: "Email" },
  signature: { fr: "Signature", en: "Signature" },
  // Online, nothing is filled in by hand: the date is the signature's, on the final page (Sam, 2026-12-17).
  onlineSignature: { fr: "Date et signature : en ligne, voir la dernière page", en: "Date and signature: online, see the final page" },
  instructions: {
    fr: "Merci de vérifier et de signer ce document, puis d'en déposer sur kyc.ark-fid.ch une copie numérisée ou une photo lisible de toutes les pages.",
    en: "Please check and sign this document, then upload a legible scanned copy or photograph of every page to kyc.ark-fid.ch.",
  },
  online: {
    title: { fr: "Signature en ligne : trace de signature", en: "Online signature: signature trace" },
    intro: {
      fr: "Le présent formulaire a été signé en ligne sur kyc.ark-fid.ch. Chaque signataire ci-dessous a utilisé sa propre session, ouverte avec un code envoyé à son adresse e-mail, puis a confirmé les déclarations et choisi son mode de signature. Sa signature figure ci-dessous. Il ne s'agit pas d'une signature électronique qualifiée.",
      en: "This form was signed online at kyc.ark-fid.ch. Each signatory below used their own session, opened with a code sent to their e-mail address, then confirmed the declarations and chose how to sign. Their signature appears below. This is not a qualified electronic signature.",
    },
    signer: { fr: "Signataire déclaré", en: "Declared signatory" },
    typed: { fr: "Nom du signataire", en: "Name of the signatory" },
    drawn: { fr: "Signature", en: "Signature" },
    method: { fr: "Mode de signature", en: "Signature method" },
    methods: {
      auto: { fr: "Nom en écriture manuscrite (automatique)", en: "Name in handwriting (automatic)" },
      drawn: { fr: "Dessinée", en: "Drawn" },
      image: { fr: "Image importée", en: "Uploaded image" },
    },
    present: { fr: "Signé sur l'écran du cabinet, en présence de {name}", en: "Signed on the firm's screen, in the presence of {name}" },
    introFirm: {
      fr: "Les signatures marquées « sur l'écran du cabinet » ont été données devant un collaborateur d'Ark Fiduciaire SA, depuis son appareil, sans code envoyé au signataire : l'adresse IP et le navigateur indiqués sont ceux de l'appareil du cabinet. Le signataire en reçoit un avis à son adresse e-mail.",
      en: "Signatures marked « on the firm's screen » were given in front of a member of Ark Fiduciaire SA, on their device, with no code sent to the signatory: the IP address and browser shown are those of the firm's device. The signatory is notified at their e-mail address.",
    },
    ipFirm: { fr: "Adresse IP (appareil du cabinet)", en: "IP address (firm's device)" },
    userAgentFirm: { fr: "Navigateur (appareil du cabinet)", en: "Browser (firm's device)" },
    emailFirm: { fr: "Adresse e-mail du signataire (aucun code envoyé)", en: "Signatory's e-mail address (no code sent)" },
    signatureId: { fr: "ID de signature", en: "Signature ID" },
    hash: { fr: "SHA-256 de la signature", en: "SHA-256 of the signature" },
    email: { fr: "Adresse e-mail du code", en: "E-mail address of the code" },
    byArk: { fr: " (adresse indiquée par Ark)", en: " (address given by Ark)" },
    setByArk: { fr: " (désigné par Ark après la remise du formulaire)", en: " (named by Ark after the form was handed in)" },
    at: { fr: "Date et heure (Suisse)", en: "Date and time (Swiss time)" },
    ip: { fr: "Adresse IP", en: "IP address" },
    userAgent: { fr: "Navigateur (user agent)", en: "Browser (user agent)" },
    link: { fr: "Référence du lien personnel", en: "Personal link reference" },
    pdf: { fr: "SHA-256 du formulaire signé (pages précédentes)", en: "SHA-256 of the form signed (previous pages)" },
    json: { fr: "SHA-256 des réponses (questionnaire.json)", en: "SHA-256 of the answers (questionnaire.json)" },
  },
} as const;

const swissDate = (iso: string) => {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${get("day")}.${get("month")}.${get("year")} ${get("hour")}:${get("minute")}`;
};

/**
 * French typography for the printed text: a non-breaking space before « ? : ; ! % » and after « « »,
 * so a question mark is never carried alone onto the next line.
 */
export const keepPunctuation = (text: string) => text.replace(/[ \t]+([?:;!%»])/g, "\u00a0$1").replace(/«[ \t]+/g, "«\u00a0");

/** A Swiss number as it is usually written (« +41 78 602 08 79 », « 078 602 08 79 »); any other as typed. */
export function formatPhone(raw: string): string {
  const compact = raw.replace(/\(0\)/g, "").replace(/[\s().\/-]/g, "");
  const international = compact.match(/^(?:\+41|0041)(\d{9})$/);
  const national = compact.match(/^0(\d{9})$/);
  const d = international?.[1] || national?.[1];
  if (!d) return raw;
  return `${international ? "+41 " : "0"}${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7)}`;
}

/** An answer as the PDF prints it: dates as dd.mm.yyyy, countries in the form's language, Swiss phone numbers spaced. */
export function pdfValue(field: FieldDef, value: unknown, L: KycLocale, a?: Answers): string {
  const text = displayValue(field, value, L, a);
  if (!text) return text;
  if (field.type === "date") {
    const d = parseDate(text);
    return d ? `${String(d.day).padStart(2, "0")}.${String(d.month).padStart(2, "0")}.${d.year}` : text;
  }
  if (field.type === "tel") return formatPhone(text);
  if (field.suggest) return localizeCountries(text, L);
  return text;
}

/** « joint (2 fichiers) »: what the form holds for a document, never the stored files' names. */
export function documentStatus(status: "uploaded" | "later" | "na", files: number, L: KycLocale): string {
  const word = TEXT[status][L];
  return files ? `${word} (${files} ${TEXT.files[L][files > 1 ? 1 : 0]})` : word;
}

/** Stands in for a page while a block is measured: nothing is drawn. */
const NO_PAGE = { drawText() {}, drawLine() {}, drawImage() {}, drawRectangle() {} } as unknown as PDFPage;

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  private readonly doc: PDFDocument;
  readonly font: PDFFont;
  readonly bold: PDFFont;
  constructor(doc: PDFDocument, font: PDFFont, bold: PDFFont) {
    this.doc = doc;
    this.font = font;
    this.bold = bold;
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage(A4);
    this.pages.push(this.page);
    this.y = A4[1] - MARGIN;
  }
  ensure(height: number) {
    if (this.y - height < MARGIN + FOOTER) this.newPage();
  }
  /** The height `draw` takes, drawing nothing. */
  measure(draw: () => void): number {
    const saved = { page: this.page, y: this.y, pages: this.pages };
    this.page = NO_PAGE;
    this.y = 1e6;
    this.pages = [];
    try {
      draw();
      return 1e6 - this.y;
    } finally {
      Object.assign(this, saved);
    }
  }
  wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const out: string[] = [];
    for (const paragraph of keepPunctuation(text).split("\n")) {
      let line = "";
      // Ordinary spaces only: a non-breaking space keeps its two words together (WinAnsi prints it as a space).
      for (const word of paragraph.split(/[ \t\r\f\v]+/).map(toWinAnsi).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) {
          line = candidate;
          continue;
        }
        if (line) out.push(line);
        // A single word longer than the line is cut.
        let rest = word;
        while (font.widthOfTextAtSize(rest, size) > width) {
          let cut = rest.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
          out.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        line = rest;
      }
      out.push(line);
    }
    return out;
  }
  text(text: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number; width?: number; gap?: number } = {}) {
    const size = opts.size || 9.5;
    const font = opts.bold ? this.bold : this.font;
    const x = opts.x ?? MARGIN;
    const width = opts.width ?? A4[0] - MARGIN - x;
    for (const line of this.wrap(text, font, size, width)) {
      this.ensure(size + 3);
      this.page.drawText(line, { x, y: this.y - size, size, font, color: opts.color || BLACK });
      this.y -= size + 3;
    }
    this.y -= opts.gap ?? 2;
  }
  pair(key: string, value: string, indent = 0) {
    const size = 9.5;
    const keyLines = this.wrap(key, this.font, size, KEY_WIDTH - 8 - indent);
    const valueLines = this.wrap(value || "–", this.bold, size, A4[0] - 2 * MARGIN - KEY_WIDTH);
    const rows = Math.max(keyLines.length, valueLines.length);
    // A question and its answer stay on one page (a long answer still flows onto the next).
    this.ensure(Math.min(rows, 6) * (size + 3));
    for (let i = 0; i < rows; i++) {
      this.ensure(size + 3);
      if (keyLines[i]) this.page.drawText(keyLines[i], { x: MARGIN + indent, y: this.y - size, size, font: this.font, color: GREY });
      if (valueLines[i]) this.page.drawText(valueLines[i], { x: MARGIN + KEY_WIDTH, y: this.y - size, size, font: this.bold, color: NEAR });
      this.y -= size + 3;
    }
    this.y -= 2;
  }
  heading(text: string) {
    this.ensure(44);
    this.y -= 10;
    this.page.drawText(toWinAnsi(text), { x: MARGIN, y: this.y - 11.5, size: 11.5, font: this.bold, color: NEAR });
    this.y -= 18;
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: MARGIN + 36, y: this.y }, thickness: 1.2, color: ORANGE });
    this.y -= 9;
  }
  /** The offers' ruled footer: text on the left, the page number on the right. */
  footer(page: PDFPage, left: string, right = "") {
    page.drawLine({ start: { x: MARGIN, y: 64 }, end: { x: A4[0] - MARGIN, y: 64 }, thickness: 0.6, color: RULE });
    page.drawText(toWinAnsi(left), { x: MARGIN, y: 52, size: 7.6, font: this.font, color: GREY });
    if (right) page.drawText(right, { x: A4[0] - MARGIN - this.font.widthOfTextAtSize(right, 7.6), y: 52, size: 7.6, font: this.font, color: GREY });
  }
  rule(x1: number, x2: number) {
    this.page.drawLine({ start: { x: x1, y: this.y }, end: { x: x2, y: this.y }, thickness: 0.5, color: LINE });
  }
}

/**
 * `draft`: the answers as they stand, printed for Ark before (or without) a signature: same
 * layout, marked « Brouillon — non signé » on every page, with no reference, no documents list and
 * no signature blocks, so nothing on it can be taken for the signed form.
 */
export async function buildKycPdf(record: SubmissionRecord, declarationId: string, options: { online?: boolean; draft?: { printedAt: string } } = {}): Promise<Uint8Array> {
  const L: KycLocale = record.language;
  const a: Answers = record.answers;
  const doc = await PDFDocument.create();
  doc.setTitle(`${TEXT.title[L]} – ${record.clientName}`);
  doc.setAuthor("Ark Fiduciaire SA");
  doc.setProducer("kyc.ark-fid.ch");
  // Internal metadata (not printed on the form): which answers Ark entered during an assisted session.
  const entered = Object.entries(record.enteredBy || {});
  if (entered.length) doc.setKeywords([`ark-assisted: ${entered.length} answer(s) entered by Ark (${[...new Set(entered.map(([, by]) => by))].join(", ")})`, `ark-entered-ids: ${entered.map(([id]) => id).join(" ")}`]);
  const w = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));

  // Letterhead (the logo, as on the offers), then the title with the offers' short orange rule.
  const logo = await doc.embedPng(Buffer.from(ARK_LOGO_PNG_BASE64, "base64"));
  const logoHeight = (LOGO_WIDTH * logo.height) / logo.width;
  w.page.drawImage(logo, { x: MARGIN, y: w.y - logoHeight, width: LOGO_WIDTH, height: logoHeight });
  w.y -= logoHeight + 10;
  w.text("Ark Fiduciaire SA · 26, boulevard Georges-Favon · 1204 Genève · T. +41 22 512 50 50 · info@ark-fid.ch · ark-fid.ch", { size: 8, color: GREY, gap: 22 });
  w.text(TEXT.title[L], { bold: true, size: 15, color: NEAR, gap: 4 });
  w.page.drawLine({ start: { x: MARGIN, y: w.y }, end: { x: MARGIN + 44, y: w.y }, thickness: 1.3, color: ORANGE });
  w.y -= 12;
  w.text(isPP(a) ? TEXT.pp[L] : a.route === "pm-nonop" ? TEXT.pmNonOp[L] : TEXT.pmOp[L], { size: 11, color: NEAR, gap: 6 });
  if (options.draft) {
    w.text(`${record.clientName} · ${TEXT.printed[L]} ${swissDate(options.draft.printedAt)}`, { size: 8.5, color: GREY, gap: 4 });
    w.text(TEXT.draft[L], { bold: true, size: 10, color: DRAFT, gap: 2 });
    w.text(TEXT.draftNote[L], { size: 8.5, color: GREY, gap: 6 });
  } else {
    w.text(`${record.clientName} · ${TEXT.ref[L]} ${declarationId} · ${TEXT.sent[L]} ${swissDate(record.submittedAt)}`, { size: 8.5, color: GREY, gap: 4 });
    // Online: the form is checked and signed on the site, and this page becomes the signed form itself,
    // so it carries no « please sign » line (Sam, 2026-12-17). Paper keeps the instruction it is printed with.
    if (!options.online) w.text(TEXT.instructions[L], { size: 8.5, color: GREY, gap: 6 });
  }

  const sectionTitle = (section: string, title: string) => `${section}.  ${title}`;
  const renderBlock = (block: Block) => {
    // Only what the form asks today: an old draft's answers to retired questions stay stored, and Ark
    // reads them in the file; the PDF does not print them (Sam, 2026-12-17).
    if (!isBlockAsked(block, a)) return;
    if (block.kind === "heading") {
      // A section starting inside a screen (F and G on the money screen) is a section here too.
      if (block.section) w.heading(sectionTitle(block.section, label(block.label, L)));
      else if (!block.prefill?.onlyWhenPrefilled) w.text(label(block.label, L), { bold: true, size: 10, color: NEAR, gap: 2 });
    } else if (block.kind === "field") {
      if (block.id === "i.accept") return;
      // On paper, the place is on the « Lieu et date » line above the signature.
      if (block.id === "i.place" && !options.draft && !options.online) return;
      w.pair(label(fieldText(block, a).label, L), pdfValue(block, a[block.id], L, a));
    } else if (block.kind === "group" && block.ui === "holders") {
      // The holders, indented by level, then the people the shares lead to (computed).
      // The section's title already asks « Qui détient la société ? ».
      const lines = holderLines(a);
      if (!lines.length) w.pair(label(block.label, L), "");
      for (const line of lines) w.text(line.text[L], { size: 9.5, x: MARGIN + 8 * line.depth, gap: 1 });
      const computed = computedText(a, isOp(a));
      if (computed) w.pair(TEXT[isOp(a) ? "controllers" : "owners"][L], computed[L]);
    } else if (block.kind === "group") {
      // The signatories are named once, at their signature.
      if (block.id === "i.signers" && !options.draft) return;
      w.text(label(block.label, L), { bold: true, size: 10, color: NEAR, gap: 1 });
      const rows = rowsOf(a, block.id);
      rows.forEach((row, index) => {
        const title = rowTitle(block, row);
        w.text(title || `${label(block.itemLabel, L)} ${index + 1}`, { bold: true, size: 9.5, x: MARGIN + 8, gap: 1 });
        for (const field of block.fields) {
          if (!isRowFieldVisible(field, a, row)) continue;
          const value = pdfValue(field, row[field.id], L, a);
          // The name (or the bank) is the line's title: not printed a second time below it.
          if (value && block.titleFields?.includes(field.id)) continue;
          // A signatory without an e-mail signs on paper: no « – » line for an address nobody gave.
          if (block.id === "i.signers" && field.id === "email" && !value) continue;
          w.pair(label(field.label, L), value, 8);
        }
      });
    } else if (block.kind === "note" && block.id === "i.declarations" && !options.draft) {
      const text = declarations(a);
      w.text(label(text.intro, L), { gap: 2 });
      for (const item of text.items) w.text(`–  ${label(item, L)}`, { x: MARGIN + 10, gap: 1 });
      w.y -= 4;
      w.text(label(text.closing, L), { size: 8.5, color: GREY, gap: 6 });
    }
  };

  // Signature blocks: one per signatory (company), or the client.
  const signers: { name: string; email?: string }[] = isPM(a)
    ? rowsOf(a, "i.signers").map((r) => ({ name: `${String(r.lastName || "").toLocaleUpperCase("fr-CH")} ${r.firstName || ""}, ${r.function || ""}`.trim(), email: String(r.email || "") }))
    : [{ name: record.clientName }];
  const colon = L === "fr" ? " : " : ": ";
  const signerLines = (signer: { name: string; email?: string }, gap: number) => {
    w.text(`${isPM(a) ? TEXT.name[L] : TEXT.namePp[L]}${colon}${signer.name}`, { gap: signer.email ? 2 : gap });
    if (signer.email) w.text(`${TEXT.signerEmail[L]}${colon}${signer.email}`, { gap });
  };
  const signatureBlocks = () => {
    if (options.online) {
      // Signed online: the place is the « Lieu » answered just above; the date and the signature are on the final page.
      w.y -= 10;
      for (const signer of signers) {
        signerLines(signer, 2);
        w.text(TEXT.onlineSignature[L], { size: 8.5, color: GREY, gap: 12 });
      }
      return;
    }
    w.y -= 10;
    w.text(`${TEXT.place[L]}${colon}${String(a["i.place"] || "")}, ____________________`, { gap: 18 });
    for (const signer of signers) {
      signerLines(signer, 30);
      w.rule(MARGIN, MARGIN + 240);
      w.y -= 4;
      w.text(TEXT.signature[L], { size: 8.5, color: GREY, gap: 16 });
    }
  };
  const renderStep = (step: StepDef) => {
    w.heading(sectionTitle(step.section!, label(step.title, L)));
    if (step.special === "documents") for (const d of record.documents) w.pair(d.label, documentStatus(d.status, d.files.length, L));
    else step.blocks.forEach(renderBlock);
  };

  for (const step of visibleSteps(a)) {
    if (!step.section) continue;
    // The documents are the file's « Pièces », not something a draft can state.
    if (options.draft && step.special === "documents") continue;
    if (step.id !== "i" || options.draft) {
      renderStep(step);
      continue;
    }
    // The signature never stands alone on a page: the declarations it confirms go with it, onto a
    // new page together when they do not fit here.
    const draw = () => {
      renderStep(step);
      signatureBlocks();
    };
    const height = w.measure(draw);
    if (w.y - height < MARGIN + FOOTER && height <= A4[1] - 2 * MARGIN - FOOTER) w.newPage();
    draw();
  }

  if (options.draft) return finishDraft(doc, w, L);

  // Footer with the reference on every page.
  const total = w.pages.length;
  w.pages.forEach((page, index) => w.footer(page, `${TEXT.title[L]} · ${TEXT.ref[L]} ${declarationId} · ${TEXT.confidential[L]}`, `${index + 1} / ${total}`));
  return doc.save();
}

/** A draft's pages: « Brouillon — non signé » and the page number in the footer, a light diagonal mark. */
async function finishDraft(doc: PDFDocument, w: Writer, L: KycLocale): Promise<Uint8Array> {
  const total = w.pages.length;
  const mark = TEXT.draftMark[L];
  const size = 96;
  const width = w.bold.widthOfTextAtSize(mark, size);
  const [pw, ph] = A4;
  const r = Math.SQRT1_2;
  w.pages.forEach((page, index) => {
    // At 45°, the text's middle on the page's middle.
    page.drawText(mark, { x: pw / 2 - (width / 2) * r + (size / 3) * r, y: ph / 2 - (width / 2) * r - (size / 3) * r, size, font: w.bold, color: DRAFT, opacity: 0.13, rotate: degrees(45) });
    w.footer(page, `${TEXT.title[L]} · ${TEXT.draft[L]} · ${TEXT.confidential[L]}`, `${index + 1} / ${total}`);
  });
  return doc.save();
}

/**
 * The form signed online: the PDF the signatories checked, unchanged, plus a last page recording
 * each signature (declared signatory, name typed, code address, Swiss time) and the SHA-256 of
 * the form and of the answers.
 */
export async function appendOnlineSignatures(
  original: Uint8Array,
  info: {
    language: KycLocale;
    declarationId: string;
    signers: { name: string; function?: string; setByArk?: boolean; typed: string; email: string; at: string; drawnPng?: string; ip?: string; userAgent?: string; linkRef?: string; byArk?: boolean; method?: SignatureMethod; presentBy?: string; hash?: string }[];
    pdfSha256: string;
    jsonSha256: string;
  },
): Promise<Uint8Array> {
  const L = info.language;
  const T = TEXT.online;
  const doc = await PDFDocument.load(original);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(doc, font, bold);
  w.heading(T.title[L]);
  w.text(T.intro[L], { gap: info.signers.some((x) => x.presentBy) ? 4 : 10 });
  if (info.signers.some((x) => x.presentBy)) w.text(T.introFirm[L], { gap: 10 });
  for (const signer of info.signers) {
    w.pair(T.signer[L], signer.name + (signer.function ? `, ${signer.function}` : "") + (signer.setByArk ? T.setByArk[L] : ""));
    w.pair(T.typed[L], signer.typed);
    w.pair((signer.presentBy ? T.emailFirm : T.email)[L], signer.email + (signer.byArk ? T.byArk[L] : ""));
    w.pair(T.at[L], swissDate(signer.at));
    if (signer.ip) w.pair((signer.presentBy ? T.ipFirm : T.ip)[L], signer.ip);
    if (signer.userAgent) w.pair((signer.presentBy ? T.userAgentFirm : T.userAgent)[L], signer.userAgent);
    if (signer.linkRef) w.pair(T.link[L], signer.linkRef);
    if (signer.method) w.pair(T.method[L], T.methods[signer.method][L]);
    if (signer.presentBy) w.text(T.present[L].replace("{name}", signer.presentBy), { bold: true, gap: 4 });
    if (signer.drawnPng) {
      const image = await doc.embedPng(Buffer.from(signer.drawnPng, "base64"));
      const size = image.scaleToFit(300, 90);
      w.ensure(size.height + 24);
      w.text(T.drawn[L], { size: 8.5, color: GREY, gap: 2 });
      w.page.drawImage(image, { x: MARGIN, y: w.y - size.height, width: size.width, height: size.height });
      w.y -= size.height + 4;
      if (signer.hash) {
        w.text(`${T.signatureId[L]} : ${signatureId(signer.hash)}`, { size: 9, gap: 2 });
        w.pair(T.hash[L], signer.hash);
      }
      w.y -= 6;
    } else {
      w.y -= 8;
    }
  }
  w.pair(TEXT.ref[L], info.declarationId);
  w.pair(T.pdf[L], info.pdfSha256);
  w.pair(T.json[L], info.jsonSha256);
  for (const page of w.pages) w.footer(page, `${TEXT.title[L]} · ${TEXT.ref[L]} ${info.declarationId} · ${TEXT.confidential[L]} · ${T.title[L]}`);
  return doc.save();
}
