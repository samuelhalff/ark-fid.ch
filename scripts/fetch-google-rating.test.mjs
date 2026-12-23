import { test } from "node:test";
import assert from "node:assert/strict";
import { extractReviews } from "./fetch-google-rating.mjs";

const api = {
  rating: 5,
  publishTime: "2026-10-02T08:00:00Z",
  relativePublishTimeDescription: "2 months ago",
  text: { text: "Very good follow-up.", languageCode: "en" },
  originalText: { text: "Très bon suivi.", languageCode: "fr" },
  authorAttribution: { displayName: "A. Client", uri: "https://www.google.com/maps/contrib/1/reviews", photoUri: "https://lh3.googleusercontent.com/x" },
  googleMapsUri: "https://www.google.com/maps/reviews/data=abc",
};

test("stores the original text and language, never the photo", () => {
  const [r] = extractReviews([api]);
  assert.equal(r.text, "Très bon suivi.");
  assert.equal(r.lang, "fr");
  assert.equal(r.author, "A. Client");
  assert.equal(r.url, api.googleMapsUri);
  assert.ok(!JSON.stringify(r).includes("googleusercontent"));
});
test("never stores Google's translation in place of the original", () => {
  assert.deepEqual(extractReviews([{ ...api, originalText: undefined }]), []);
});
test("skips incomplete reviews and non-Google links", () => {
  assert.deepEqual(extractReviews(undefined), []);
  assert.equal(extractReviews([{ ...api, rating: 0 }, { ...api, authorAttribution: {} }, { ...api, originalText: { text: " " }, text: undefined }]).length, 0);
  const [r] = extractReviews([{ ...api, googleMapsUri: "javascript:alert(1)", authorAttribution: { displayName: "B", uri: "http://www.google.com/x" } }]);
  assert.equal(r.url, null);
  assert.equal(r.authorUrl, null);
});
test("keeps at most five", () => {
  assert.equal(extractReviews(Array(7).fill(api)).length, 5);
});
