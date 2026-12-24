import assert from "node:assert/strict";
import test from "node:test";

import { createIdempotencyCache, newSubmissionId } from "./idempotency.ts";
import { SUBMISSION_ID_PATTERN } from "./agent/request-validation.ts";

test("same key: one run, shared answer; failures and unkept results are retried", async () => {
  const cache = createIdempotencyCache<number>({ ttlMs: 1000 });
  let runs = 0;
  const ok = async () => ({ value: ++runs, keep: true });
  assert.deepEqual(await Promise.all([cache.run("k", ok, 0), cache.run("k", ok, 0)]), [1, 1]);
  assert.equal(await cache.run("k", ok, 500), 1);
  assert.equal(await cache.run("k", ok, 2000), 2, "expired after the ttl");
  assert.equal(await cache.run(undefined, ok), 3, "no key: always runs");
  await assert.rejects(cache.run("x", async () => { throw new Error("down"); }, 0));
  assert.equal(await cache.run("x", ok, 0), 4, "a failure is not kept");
  assert.equal(await cache.run("y", async () => ({ value: -1, keep: false }), 0), -1);
  assert.equal(await cache.run("y", ok, 0), 5, "an unkept result is not kept");
});

test("bounded size: settled answers are dropped first, a request in flight never", async () => {
  const cache = createIdempotencyCache<number>({ ttlMs: 60_000, max: 3 });
  for (let i = 0; i < 10; i++) await cache.run(`k${i}`, async () => ({ value: i, keep: true }), 0);
  assert.ok(cache.size() <= 3);

  const small = createIdempotencyCache<number>({ ttlMs: 60_000, max: 1 });
  let release: (v: { value: number; keep: boolean }) => void = () => {};
  let runs = 0;
  const slow = () => { runs++; return new Promise<{ value: number; keep: boolean }>((ok) => { release = ok; }); };
  const first = small.run("a", slow, 0);
  await small.run("b", async () => ({ value: 2, keep: true }), 0); // would evict "a" if it were settled
  const retry = small.run("a", slow, 0); // shares the request in flight
  release({ value: 1, keep: true });
  assert.deepEqual(await Promise.all([first, retry]), [1, 1]);
  assert.equal(runs, 1, "the retry did not start a second creation");
});

test("concurrent requests past the bound are trimmed once they settle", async () => {
  const cache = createIdempotencyCache<number>({ ttlMs: 60_000, max: 1 });
  await Promise.all([
    cache.run("a", async () => ({ value: 1, keep: true }), 0),
    cache.run("b", async () => ({ value: 2, keep: true }), 0),
  ]);
  assert.equal(cache.size(), 1);
});

test("a failure removes only its own entry, never a newer one for the same key", async () => {
  const cache = createIdempotencyCache<number>({ ttlMs: 10, max: 10 });
  // An expired kept answer is replaced while the old request is still being awaited.
  let release: (v: { value: number; keep: boolean }) => void = () => {};
  const first = cache.run("k", () => new Promise((ok) => { release = ok; }), 0);
  release({ value: 1, keep: true });
  assert.equal(await first, 1);
  let fail: (e: Error) => void = () => {};
  const failing = cache.run("k", () => new Promise((_, ko) => { fail = ko; }), 100); // expired: new run
  const overlapping = cache.run("k", async () => ({ value: 99, keep: true }), 100); // shares the failing one
  fail(new Error("down"));
  await assert.rejects(failing);
  await assert.rejects(overlapping, "a retry during the failing request shares its outcome");
  assert.equal(await cache.run("k", async () => ({ value: 7, keep: true }), 101), 7, "the failure was not kept");
  assert.equal(await cache.run("k", async () => ({ value: 8, keep: true }), 102), 7, "the newer answer is kept");
});

test("submission ids match the accepted pattern", () => {
  const id = newSubmissionId();
  assert.match(id, SUBMISSION_ID_PATTERN);
  assert.notEqual(id, newSubmissionId());
});
