import assert from "node:assert/strict";
import test from "node:test";

import { buildFoundViaStrings, normalizeFoundVia } from "./found-via.ts";

test("normalizeFoundVia keeps a known value and drops unknown ones", () => {
  assert.deepEqual(normalizeFoundVia("google", undefined), { foundVia: "google" });
  assert.deepEqual(normalizeFoundVia("tiktok", "x"), {});
  assert.deepEqual(normalizeFoundVia(undefined, "x"), {});
  assert.deepEqual(normalizeFoundVia("", ""), {});
  assert.deepEqual(normalizeFoundVia(42, null), {});
});

test("normalizeFoundVia keeps the detail only for ai_assistant and other", () => {
  assert.deepEqual(normalizeFoundVia("ai_assistant", "  fiduciaire Genève  "), {
    foundVia: "ai_assistant",
    foundViaDetail: "fiduciaire Genève",
  });
  assert.deepEqual(normalizeFoundVia("other", "salon"), {
    foundVia: "other",
    foundViaDetail: "salon",
  });
  assert.deepEqual(normalizeFoundVia("linkedin", "stale detail"), { foundVia: "linkedin" });
  assert.deepEqual(normalizeFoundVia("other", "   "), { foundVia: "other" });
});

test("normalizeFoundVia truncates and flattens the detail instead of rejecting", () => {
  const out = normalizeFoundVia("other", `line1\nline2${"a".repeat(500)}`);
  assert.equal(out.foundVia, "other");
  assert.ok(out.foundViaDetail);
  assert.ok(out.foundViaDetail.length <= 200);
  assert.ok(!out.foundViaDetail.includes("\n"));
});

test("buildFoundViaStrings maps every option to its translation key", () => {
  const strings = buildFoundViaStrings((key) => `T:${key}`);
  assert.equal(strings.label, "T:Form.FoundVia.Label");
  assert.deepEqual(
    strings.options.map((o) => o.value),
    ["google", "ai_assistant", "linkedin", "recommendation", "other"],
  );
  assert.equal(strings.options[1].label, "T:Form.FoundVia.Options.AiAssistant");
  assert.equal(buildFoundViaStrings(() => undefined).label, "");
});
