/**
 * The Google badge shows the score only, never the review count (owner,
 * 25.12.2026). Run with the tsx loader: see "test:faq" in package.json.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import ratingData from "../data/google-rating.json";
import { resolveGoogleRating } from "./google-rating.ts";

test("the Google badge never shows the review count", async (t) => {
  if (!resolveGoogleRating(ratingData)) return t.skip("rating older than 60 days: badge hidden");
  const { default: GoogleRating } = await import("../components/ui/google-rating.tsx");
  const count = String(ratingData.count);
  for (const locale of ["fr", "en", "de", "es", "pt"]) {
    const el = await GoogleRating({ locale });
    const html = await new Response(await renderToReadableStream(createElement(() => el))).text();
    assert.match(html, /data-google-rating/);
    const text = html.replace(/<[^>]+>/g, " ").replace(/\d[.,]\d/g, " "); // drop the score (5,0)
    assert.doesNotMatch(text, new RegExp(`(^|\\D)${count}(\\D|$)`), `${locale}: count ${count} visible`);
    assert.doesNotMatch(html, new RegExp(`aria-label="[^"]*(^|\\D)${count}\\D`), `${locale}: count in aria-label`);
  }
});
