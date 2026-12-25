"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const { FORMER_NAME, scanText, run } = require("./check-former-name");

const former = (sep) => ["A", "X", sep, "Fiduciaire"].join("");

test("pattern catches every spelling of the former name", () => {
  for (const s of [former("-"), former(" "), former(""), ["a", "x", "fid"].join(""), ["www.a", "x-fiduciaire.ch"].join("")]) {
    assert.ok(FORMER_NAME.test(s), s);
  }
  assert.equal(scanText(`{"alternateName":["${former("-")}"]}`).length, 1);
});

test("pattern ignores unrelated words", () => {
  for (const s of ["Ark Fiduciaire SA", "tax fiduciary", "max", "fax", "AX (Åland)", "relax fid"]) {
    assert.equal(FORMER_NAME.test(s), false, s);
  }
});

test("tracked sources never contain the former name", () => {
  assert.equal(run("source"), 0);
});

test("build output never contains the former name", { skip: !fs.existsSync(path.join(__dirname, "..", ".next", "server")) }, () => {
  assert.equal(run("built"), 0);
});

const { scan: scanReviews } = require("./check-review-count");

test("review-count guard catches counts and rating markup, not the bare rating", () => {
  for (const bad of ['"aggregateRating":{"ratingValue":5}', '"reviewCount":12', "5,0 12 avis Google", "4.9 37 Google reviews", "12 reviews on Google"]) {
    assert.ok(scanReviews(bad), bad);
  }
  for (const ok of ["5,0 note Google", "5.0 Google rating", "Avis Google", "deux avis de droit"]) {
    assert.equal(scanReviews(ok), null, ok);
  }
});
