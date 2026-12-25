import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the floating WhatsApp link is inside a landmark labelled with the localized CTA", () => {
  const markup = readFileSync(new URL("./whatsapp-link.tsx", import.meta.url), "utf8");
  const aside = markup.match(/<aside\s+aria-label=\{ctaLabel\}>([\s\S]*?)<\/aside>/);
  assert.ok(aside, "missing labelled WhatsApp landmark");
  assert.match(aside[1], /^\s*<a\b[\s\S]*\bwhatsapp-float-entry\b[\s\S]*<\/a>\s*$/);
});
