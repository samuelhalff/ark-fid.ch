// Free templates (src/data/modeles/<locale>.json, pages /<locale>/modeles/): same templates in fr/en/de,
// Word file present for each variant, legal basis linked to an article on Fedlex, metadata lengths,
// placeholders only (no real UID number).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const LOCALES = ["fr", "en", "de"];
const load = (l) => JSON.parse(fs.readFileSync(path.join(ROOT, "src", "data", "modeles", `${l}.json`), "utf8"));
const FEDLEX = /^https:\/\/www\.fedlex\.admin\.ch\/eli\/cc\/(27\/317_321_377|2007\/686)\/(fr|en|de)#art_[0-9]+[a-z]?$/;

test("same templates and variant files in every language", () => {
  const ref = load("fr").templates.map((t) => [t.slug, t.variants.map((v) => v.file)]);
  for (const l of LOCALES) assert.deepEqual(load(l).templates.map((t) => [t.slug, t.variants.map((v) => v.file)]), ref, l);
});

for (const l of LOCALES) {
  test(`templates (${l}): docx, Fedlex, metadata, placeholders`, () => {
    const d = load(l);
    assert.ok(d.labels.disclaimer.length > 10);
    for (const page of [d.hub, ...d.templates]) {
      assert.ok(page.title.length <= 60, `${l} title too long: ${page.title}`);
      assert.ok(page.description.length >= 70 && page.description.length <= 165, `${l} description length: ${page.description}`);
    }
    for (const t of d.templates) {
      assert.ok(t.when && t.where, `${t.slug}: when/where missing`);
      assert.ok(t.legal.length > 0, `${t.slug}: no legal basis`);
      for (const ref of t.legal) {
        assert.match(ref.url, FEDLEX, `${t.slug}: ${ref.url}`);
        assert.ok(ref.url.includes(`/${l}#`), `${t.slug}: Fedlex link not in ${l}: ${ref.url}`);
        assert.equal(ref.url.split("#art_")[1], ref.label.match(/Art\. (\S+)/i)[1], `${t.slug}: label ${ref.label} ≠ anchor ${ref.url}`);
      }
      for (const v of t.variants) {
        assert.ok(fs.existsSync(path.join(ROOT, "public", "assets", "modeles", l, `${v.file}.docx`)), `${l}/${v.file}.docx missing (node scripts/modeles-docx.mjs)`);
        const text = v.blocks.join("\n");
        assert.ok(!/CHE-\d/.test(text), `${t.slug}: real-looking UID`);
        assert.ok(/\[[^\]]+\]/.test(text), `${t.slug}: no placeholder`);
      }
    }
  });
}
