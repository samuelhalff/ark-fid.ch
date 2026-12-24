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

test("bounded size", async () => {
  const cache = createIdempotencyCache<number>({ ttlMs: 60_000, max: 3 });
  for (let i = 0; i < 10; i++) await cache.run(`k${i}`, async () => ({ value: i, keep: true }), 0);
  assert.ok(cache.size() <= 4);
});

test("submission ids match the accepted pattern", () => {
  const id = newSubmissionId();
  assert.match(id, SUBMISSION_ID_PATTERN);
  assert.notEqual(id, newSubmissionId());
});
