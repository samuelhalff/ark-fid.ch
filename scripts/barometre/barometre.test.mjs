import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { nameFlags, companyKey, parseHr01, parseKk, monthsBetween, FIRST_MONTH, KK_FIRST_MONTH, LEGAL_FORM_KEYS } from "./lib.mjs";
import { renderSvg } from "./svg.mjs";

test("name flags match whole words only", () => {
  assert.deepEqual(nameFlags("Swiss AI Solutions Sàrl"), { ai: true, tech: false });
  assert.deepEqual(nameFlags("IA-Conseil SA"), { ai: true, tech: false });
  assert.deepEqual(nameFlags("Aitken FinTech SA"), { ai: false, tech: false });
  assert.deepEqual(nameFlags("Léman Tech Sàrl"), { ai: false, tech: true });
  assert.deepEqual(nameFlags("Maison Via SA"), { ai: false, tech: false });
});

test("company key prefers the UID and ignores the liquidation suffix", () => {
  assert.equal(companyKey({ uid: "CHE-456.543.036", name: "A" }), companyKey({ uid: "CHE-456.543.036", name: "B" }));
  assert.equal(companyKey({ uid: null, name: "Diet Swiss SA, en liquidation" }), companyKey({ uid: "", name: "DIET SWISS SA" }));
  assert.notEqual(companyKey({ uid: null, name: "Alpha SA" }), companyKey({ uid: null, name: "Beta SA" }));
});

const hr01 = (legalForm, name) => `<?xml version="1.0"?><x><meta><subRubric>HR01</subRubric></meta><content><publicationText>Nouvelle inscription</publicationText><commonsNew><company><name>${name}</name><uid>CHE-1</uid><seat>Genève</seat><legalForm>${legalForm}</legalForm></company></commonsNew></content></x>`;

test("HR01 parser returns legal form and flags, never flags sole proprietorships", () => {
  const sa = parseHr01(hr01("0106", "Geneva AI SA"));
  assert.equal(sa.legalForm, "0106");
  assert.equal(sa.ai, true);
  const ei = parseHr01(hr01("0101", "Tech Jean Dupont"));
  assert.equal(ei.tech, false);
});

test("KK parser keeps only company debtors", () => {
  const person = `<x><meta><subRubric>KK02</subRubric></meta><content><debtor><selectType>person</selectType><person><name>X</name></person></debtor></content></x>`;
  assert.deepEqual(parseKk(person).keys, []);
  const company = `<x><meta><subRubric>KK01</subRubric></meta><content><debtor><selectType>company</selectType><companies><company><name>Nautilum SA, en liquidation</name><uid>CHE-384.622.025</uid></company></companies></debtor></content></x>`;
  const p = parseKk(company);
  assert.equal(p.type, "company");
  assert.equal(p.keys.length, 1);
});

const file = new URL("../../public/assets/data/barometre/barometre-ge-vd.json", import.meta.url);
test("published data: continuous series, consistent breakdowns", { skip: !fs.existsSync(file) }, () => {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual(
    data.months.map((m) => m.month),
    monthsBetween(FIRST_MONTH, data.lastMonth)
  );
  for (const m of data.months) {
    for (const c of ["GE", "VD"]) {
      const r = m[c];
      const forms = LEGAL_FORM_KEYS.reduce((s, k) => s + r.legalForms[k], 0);
      assert.equal(forms, r.creations, `${m.month} ${c}: legal forms do not add up`);
      assert.ok(r.aiNames <= r.namedEntities && r.techNames <= r.namedEntities);
      if (m.month < KK_FIRST_MONTH) assert.equal(r.bankruptcies, null);
      else assert.ok(Number.isInteger(r.bankruptcies));
    }
  }
  assert.match(renderSvg(data, "fr"), /^<svg/);
});
