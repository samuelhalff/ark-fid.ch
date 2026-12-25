#!/usr/bin/env node
/* Word files of the free templates: public/assets/modeles/<locale>/<file>.docx, built from
   src/data/modeles/<locale>.json (the same text as the pages /<locale>/modeles/<slug>/).
   The "docx" package is not a site dependency: `npm i --no-save docx@9`, then
   `node scripts/modeles-docx.mjs` (or DOCX_MODULE=<node_modules path>). Commit the output. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const require = createRequire(process.env.DOCX_MODULE ? join(process.env.DOCX_MODULE, "x.js") : import.meta.url);
const { Document, Packer, Paragraph, TextRun } = require("docx");

const runs = (line) => line.split(/(\*\*[^*]+\*\*)/).filter(Boolean)
  .map((p) => (p.startsWith("**") ? new TextRun({ text: p.slice(2, -2), bold: true }) : new TextRun(p)));

for (const locale of ["fr", "en", "de"]) {
  const data = JSON.parse(readFileSync(join(ROOT, "src", "data", "modeles", `${locale}.json`), "utf8"));
  const out = join(ROOT, "public", "assets", "modeles", locale);
  mkdirSync(out, { recursive: true });
  for (const t of data.templates) {
    for (const v of t.variants) {
      const children = [];
      for (const block of v.blocks) {
        const lines = block.split("\n");
        lines.forEach((l, i) => children.push(new Paragraph({ children: runs(l), spacing: { after: i === lines.length - 1 ? 200 : 0 } })));
      }
      children.push(new Paragraph({
        children: [new TextRun({ text: `${data.labels.disclaimer} https://ark-fid.ch/${locale}/modeles/${t.slug}/`, italics: true, size: 16 })],
        spacing: { before: 400 },
      }));
      const doc = new Document({
        creator: "ark-fid.ch",
        title: t.h1,
        styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
        sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1417, right: 1417 } } }, children }],
      });
      writeFileSync(join(out, `${v.file}.docx`), await Packer.toBuffer(doc));
      console.log(`public/assets/modeles/${locale}/${v.file}.docx`);
    }
  }
}
