import assert from "node:assert/strict";
import test from "node:test";

import { writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { localizeCountries } from "../questionnaire/countries.ts";
import { holderLines } from "./holders.ts";
import { STEPS } from "./schema.ts";
import { buildKycPdf, documentStatus, formatPhone, keepPunctuation, pdfValue } from "./server/pdf.ts";
import type { SubmissionRecord } from "./server/service.ts";
import type { Answers, FieldDef } from "./types.ts";

/** A company form signed online, French, as West Bay SA's (17.12): retired answers of an old draft included. */
const PM_ONLINE: SubmissionRecord = {
  caseId: "case-pm",
  revision: 1,
  revisionId: "rev-pm",
  route: "pm-op",
  language: "fr",
  submittedAt: "2026-12-16T10:00:00Z",
  clientName: "Exemple SA",
  answers: {
    route: "pm-op",
    "a.name": "Exemple SA",
    "a.uid": "CHE-107.892.984",
    "a.legalForm": "Société anonyme",
    "a.seat": "Chemin du Pré-Roset 19, 1294 Genthod",
    "a.incorporationDate": "2000-01-01",
    "a.incorporationCountry": "Switzerland",
    "a.companyTaxCountry": "Suisse",
    "a.contactName": "Jean Exemple",
    "a.contactEmail": "jean@example.test",
    "a.contactPhone": "+41786020879",
    "a.activityKind": "operates",
    "a.listed": "no",
    "a.ownPremises": "no",
    "a.ownStaff": "yes",
    "a.directors": [{ _id: "adirectors0001", lastName: "Exemple", firstName: "Jean", function: "administrateur", signing: "individual", nationality: "Switzerland, France", country: "Suisse" }],
    "b.forThird": "no",
    "b.persons": [{ _id: "pers0000000p", lastName: "Exemple", firstName: "Jean", birthDate: "01.01.1985", nationality: "Suisse", address: "7 rue de l'Exemple, 1204 Genève", country: "Switzerland" }],
    "b.holders": [{ _id: "hold0000000h", kind: "person", person: "pers0000000p", percent: "100" }],
    "b.q25": "yes",
    "b.controllers25": [{ _id: "pers0000000", lastName: "Exemple", firstName: "Jean", birthDate: "1985-01-01", country: "Switzerland", percent: "100", holding: ["direct"] }],
    "b.transparency": "notYet",
    "c.pep": "none",
    "c.sanctions": "no",
    "c.criminal": "no",
    "d.activity": "Conseil IT et juridique",
    "d.countries": "Suisse",
    "d.counterparties": "Partenaires suisses",
    "d.servicesPm": ["tax", "accounting", "payroll"],
    "d.licence": "no",
    "e.companyAssetSources": ["activity"],
    "e.ownersWealth": "Salaire passé",
    "f.funds": "no",
    "g.turnover": "200'000.00",
    "g.typesPm": ["domestic", "international", "salaries"],
    "g.operations": "100",
    "g.paymentsPerYear": "50",
    "g.paymentsTotal": "100'000.00",
    "i.signers": [{ _id: "isigners0001", lastName: "Exemple", firstName: "Jean", function: "administrateur" }],
    "i.place": "Genthod",
    "i.accept": "yes",
  },
  documents: [
    { key: "id", label: "Copie certifiée de la pièce d'identité de Jean Exemple", status: "uploaded", files: ["[aaefb36150fc] Copie certifiée - passport (2) (1).pdf"] },
    { key: "rc", label: "Extrait du registre du commerce", status: "later", files: [] },
  ],
  flags: [],
};

/** A natural person, English, signed on paper. */
const PP_PAPER: SubmissionRecord = {
  caseId: "case-pp",
  revision: 1,
  revisionId: "rev-pp",
  route: "pp",
  language: "en",
  submittedAt: "2026-12-16T10:00:00Z",
  clientName: "SAMPLE Anna",
  answers: {
    route: "pp",
    "a.lastName": "Sample",
    "a.firstName": "Anna",
    "a.email": "anna@example.test",
    "a.phone": "078 602 08 79",
    "a.birthDate": "1979-03-04",
    "a.nationality": "Suisse, Royaume-Uni",
    "a.address": "1 Example Street, 1204 Geneva",
    "a.country": "Suisse",
    "c.pep": "none",
    "c.sanctions": "no",
    "c.criminal": "no",
    "i.place": "Geneva",
    "i.accept": "yes",
  },
  documents: [{ key: "id", label: "Copy of the identity document", status: "uploaded", files: ["a.pdf", "b.pdf"] }],
  flags: [],
};

const field = (id: string): FieldDef => {
  for (const step of STEPS) for (const block of step.blocks) if (block.kind === "field" && block.id === id) return block;
  throw new Error(id);
};

test("dates print dd.mm.yyyy whatever way they were stored; what is not a date stays as given", () => {
  const birth: FieldDef = { kind: "field", id: "birthDate", type: "date", label: { fr: "Date de naissance", en: "Date of birth" } };
  assert.equal(pdfValue(birth, "1985-01-01", "fr"), "01.01.1985");
  assert.equal(pdfValue(birth, "1.1.1985", "fr"), "01.01.1985");
  assert.equal(pdfValue(birth, "01.01.1985", "fr"), "01.01.1985");
  assert.equal(pdfValue(birth, "01", "fr"), "01");
});

test("countries print in the form's language, several in their order, an unknown name as typed", () => {
  assert.equal(localizeCountries("Switzerland", "fr"), "Suisse");
  assert.equal(localizeCountries("Suisse", "en"), "Switzerland");
  assert.equal(localizeCountries("Switzerland, Germany", "fr"), "Suisse, Allemagne");
  assert.equal(localizeCountries("Atlantis", "fr"), "Atlantis");
  assert.equal(localizeCountries("Suisse, Atlantis", "en"), "Switzerland, Atlantis");
  assert.equal(pdfValue(field("a.incorporationCountry"), "Switzerland", "fr"), "Suisse");
  assert.equal(pdfValue(field("a.nationality"), "Suisse, Royaume-Uni", "en"), "Switzerland, United Kingdom");
  // A text field that only looks like a country is not touched.
  assert.equal(pdfValue(field("d.activity"), "France", "en"), "France");
});

test("a holder's country is in the form's language", () => {
  const a: Answers = { route: "pm-op", "b.holders": [{ _id: "holder000001", kind: "company", name: "Holding SA", country: "Switzerland", percent: "100" }] };
  assert.match(holderLines(a)[0].text.fr, /Suisse/);
  assert.match(holderLines(a)[0].text.en, /Switzerland/);
});

test("Swiss phone numbers are spaced; others stay as typed", () => {
  assert.equal(formatPhone("+41786020879"), "+41 78 602 08 79");
  assert.equal(formatPhone("0041 78 602 08 79"), "+41 78 602 08 79");
  assert.equal(formatPhone("+41 (0)22 512 50 50"), "+41 22 512 50 50");
  assert.equal(formatPhone("0786020879"), "078 602 08 79");
  assert.equal(formatPhone("+33 6 12 34 56 78"), "+33 6 12 34 56 78");
  assert.equal(pdfValue(field("a.contactPhone"), "+41786020879", "fr"), "+41 78 602 08 79");
});

test("a question mark or a colon never starts a line alone", () => {
  assert.equal(keepPunctuation("Quelqu'un contrôle-t-il la société autrement ?"), "Quelqu'un contrôle-t-il la société autrement ?");
  assert.equal(keepPunctuation("Lieu : Genthod"), "Lieu : Genthod");
  assert.equal(keepPunctuation("Who signs?"), "Who signs?");
});

test("documents show their state and how many files, never a stored file's name", () => {
  assert.equal(documentStatus("uploaded", 1, "fr"), "joint (1 fichier)");
  assert.equal(documentStatus("uploaded", 2, "en"), "attached (2 files)");
  assert.equal(documentStatus("later", 0, "fr"), "transmis séparément");
});

test("the form builds online (company, French) and on paper (person, English), with the logo", async () => {
  for (const [record, online] of [[PM_ONLINE, true], [PP_PAPER, false]] as const) {
    const bytes = await buildKycPdf(record, "KYC-TEST-1-abcdef", { online });
    const doc = await PDFDocument.load(bytes);
    assert.ok(doc.getPageCount() >= 2);
    assert.ok(Buffer.from(bytes).includes("/Subtype /Image"));
    // KYC_PDF_OUT=/some/dir keeps the samples, to look at them.
    if (process.env.KYC_PDF_OUT) writeFileSync(`${process.env.KYC_PDF_OUT}/${record.route}-${online ? "online" : "paper"}.pdf`, bytes);
  }
});
