import assert from "node:assert/strict";
import test from "node:test";

import { MAX_WIDOW_PAIR_LENGTH, preventWidow, tidyTitle } from "./typography.ts";

test("short last pairs are still joined against a widow", () => {
  assert.equal(preventWidow("Fiduciaire digitale à Genève"), "Fiduciaire digitale à Genève");
  assert.equal(preventWidow("Création de société en Suisse"), "Création de société en Suisse");
});

test("a long last pair stays free to wrap, so a large mobile title never cuts a word", () => {
  const title = "Fiduciaire pour PME en Suisse romande";
  assert.ok("Suisse romande".length > MAX_WIDOW_PAIR_LENGTH);
  assert.equal(preventWidow(title), title);
  assert.doesNotMatch(tidyTitle(title), / /);
});

test("short titles are left alone", () => {
  assert.equal(preventWidow("Contactez-nous"), "Contactez-nous");
  assert.equal(preventWidow("Nos services"), "Nos services");
});
