import assert from "node:assert/strict";
import test from "node:test";

import { getGroup, isQuestionVisible, isRowFieldVisible } from "./logic.ts";
import type { FieldDef } from "./types.ts";

// Sam, 08.12: every « Autre » asks « Précisez », « Autre période » asks the dates, and a bank
// whose tax statement is unknown asks the balance like one without a statement.
test("an « Autre » answer opens its « Précisez »", () => {
  assert.equal(isQuestionVisible("work.selfFormOther", { "router.items": ["selfEmployed"], "work.selfForm": "sole" }), false);
  for (const [id, answers] of [
    ["work.selfFormOther", { "work.selfForm": "other" }],
    ["work.selfFiscalYearStart", { "work.selfFiscalYear": "other" }],
    ["work.selfFiscalYearEnd", { "work.selfFiscalYear": "other" }],
    ["other.trustRoleOther", { "other.trustRole": ["beneficiary", "other"] }],
  ] as const) {
    assert.equal(isQuestionVisible(id, { "router.items": ["selfEmployed", "trust"], ...answers }), true, id);
  }
});

test("the capital reason « Autre » and the bank balance when the statement is unknown", () => {
  const field = (group: string, id: string) => getGroup(group)!.fields.find((f) => f.id === id) as FieldDef;
  assert.equal(isRowFieldVisible(field("work.capital", "reasonOther"), {}, { _id: "a", type: "lpp", reason: "other" }), true);
  assert.equal(isRowFieldVisible(field("work.capital", "reasonOther"), {}, { _id: "a", type: "lpp", reason: "home" }), false);
  for (const statement of ["no", "unknown"]) {
    assert.equal(isRowFieldVisible(field("assets.banks", "balance"), {}, { _id: "b", country: "other", statement }), true, statement);
  }
  assert.equal(isRowFieldVisible(field("assets.banks", "balance"), {}, { _id: "b", country: "other", statement: "yes" }), false);
});
