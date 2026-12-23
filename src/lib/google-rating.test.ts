import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resolveGoogleRating,
  resolveGoogleReviews,
  formatRating,
  formatReviewDate,
  pluralCategory,
  reviewFingerprint,
  safeGoogleUrl,
} from "./google-rating.ts";

const now = Date.parse("2026-11-23T12:00:00Z");
const ok = { rating: 5, count: 5, fetchedAt: "2026-11-23T10:00:00Z", url: "https://maps.google.com/?cid=1" };

test("fresh value is shown", () => {
  assert.deepEqual(resolveGoogleRating(ok, now)?.count, 5);
});
test("older than 60 days is hidden", () => {
  assert.equal(resolveGoogleRating({ ...ok, fetchedAt: "2026-09-20T10:00:00Z" }, now), null);
  assert.ok(resolveGoogleRating({ ...ok, fetchedAt: "2026-09-25T10:00:00Z" }, now));
});
test("malformed values are hidden", () => {
  for (const bad of [null, {}, { ...ok, rating: 0 }, { ...ok, rating: 6 }, { ...ok, count: 0 }, { ...ok, count: 2.5 }, { ...ok, fetchedAt: "x" }]) {
    assert.equal(resolveGoogleRating(bad, now), null);
  }
});
test("non-https url falls back to the profile", () => {
  assert.match(resolveGoogleRating({ ...ok, url: "javascript:alert(1)" }, now)!.url, /^https:\/\/maps\.google\.com/);
  assert.match(resolveGoogleRating({ ...ok, url: "https://evil.example/" }, now)!.url, /^https:\/\/maps\.google\.com/);
});
test("locale formatting", () => {
  assert.equal(formatRating(5, "fr"), "5,0");
  assert.equal(formatRating(4.7, "en"), "4.7");
});
test("review count plural category", () => {
  assert.equal(pluralCategory(1, "en"), "One");
  assert.equal(pluralCategory(12, "en"), "Other");
  assert.equal(pluralCategory(1, "fr"), "One");
  assert.equal(pluralCategory(12, "de"), "Other");
});

const review = {
  author: "A. Client",
  authorUrl: "https://www.google.com/maps/contrib/123/reviews",
  rating: 5,
  text: "  Très bon suivi.\nMerci !  ",
  lang: "fr",
  publishTime: "2026-10-02T08:00:00Z",
  url: "https://www.google.com/maps/reviews/data=abc",
};
const withReviews = (reviews: unknown, extra: Record<string, unknown> = {}) => ({ ...ok, ...extra, reviews });

test("no reviews data renders nothing", () => {
  assert.deepEqual(resolveGoogleReviews(ok, now), []);
  assert.deepEqual(resolveGoogleReviews(withReviews([]), now), []);
  assert.deepEqual(resolveGoogleReviews(withReviews("x"), now), []);
  assert.deepEqual(resolveGoogleReviews(null, now), []);
});
test("reviews follow the rating's 60-day guard", () => {
  assert.equal(resolveGoogleReviews(withReviews([review]), now).length, 1);
  assert.deepEqual(resolveGoogleReviews(withReviews([review], { fetchedAt: "2026-09-20T10:00:00Z" }), now), []);
  assert.deepEqual(resolveGoogleReviews(withReviews([review], { rating: 0 }), now), []);
});
test("review text is kept verbatim (ends trimmed only)", () => {
  const [r] = resolveGoogleReviews(withReviews([review]), now);
  assert.equal(r.text, "Très bon suivi.\nMerci !");
  assert.equal(r.author, "A. Client");
  assert.equal(r.lang, "fr");
});
test("malformed reviews are dropped one by one", () => {
  const bad = [
    { ...review, rating: 0 },
    { ...review, rating: 4.5 },
    { ...review, rating: 6 },
    { ...review, text: "   " },
    { ...review, author: "" },
    { ...review, publishTime: "nope" },
    { ...review, publishTime: "2027-01-01T00:00:00Z" },
    null,
    "x",
  ];
  const out = resolveGoogleReviews(withReviews([...bad, review]), now);
  assert.equal(out.length, 1);
});
test("at most five reviews", () => {
  assert.equal(resolveGoogleReviews(withReviews(Array(8).fill(review)), now).length, 5);
});
test("review and author URLs must be https Google URLs", () => {
  const [r] = resolveGoogleReviews(
    withReviews([{ ...review, authorUrl: "javascript:alert(1)", url: "https://evil.example/maps" }]),
    now,
  );
  assert.equal(r.authorUrl, null);
  assert.equal(r.url, ok.url);
  const [r2] = resolveGoogleReviews(withReviews([{ ...review, url: "nope" }], { url: "https://evil.example/" }), now);
  assert.match(r2.url, /^https:\/\/maps\.google\.com\/\?cid=/);
  assert.equal(safeGoogleUrl("http://www.google.com/maps"), null);
  assert.equal(safeGoogleUrl("https://user:pw@www.google.com/maps"), null);
  assert.equal(safeGoogleUrl("https://www.google.com.evil.example/"), null);
  assert.equal(safeGoogleUrl("https://maps.google.com/?cid=1"), "https://maps.google.com/?cid=1");
});
test("unknown language tag is dropped, not guessed", () => {
  const [r] = resolveGoogleReviews(withReviews([{ ...review, lang: "<script>" }]), now);
  assert.equal(r.lang, null);
});
test("fingerprint matches the same review despite quotes and spacing", () => {
  assert.equal(reviewFingerprint("L\u2019équipe   est\nsuper"), reviewFingerprint("l'équipe est super"));
  assert.notEqual(reviewFingerprint("bon"), reviewFingerprint("très bon"));
});
test("review date is localised month and year", () => {
  assert.equal(formatReviewDate("2026-10-02T08:00:00Z", "fr"), "octobre 2026");
  assert.equal(formatReviewDate("2026-10-02T08:00:00Z", "en"), "October 2026");
});
