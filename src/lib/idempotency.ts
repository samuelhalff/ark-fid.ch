/**
 * Replay protection for lead submissions: a retry of the same submission (timeout, lost
 * answer, second click after an error) returns the first answer instead of creating a
 * second Odoo lead. In memory, like the rate limits of src/lib/form-guard.ts (one Node
 * process). Only successful answers are kept; a failure lets the next retry try again.
 * Dependency-free for `node --test`.
 */

export type IdempotentResult<T> = { value: T; keep: boolean };

export function createIdempotencyCache<T>({
  ttlMs = 15 * 60_000,
  max = 2_000,
}: { ttlMs?: number; max?: number } = {}) {
  const entries = new Map<
    string,
    { at: number; promise: Promise<IdempotentResult<T>> }
  >();

  const prune = (now: number) => {
    for (const [key, entry] of entries) {
      if (now - entry.at > ttlMs) entries.delete(key);
    }
    while (entries.size > max) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  };

  return {
    /** Runs `fn` once per key; concurrent and later calls with the same key share its kept result. */
    async run(
      key: string | undefined,
      fn: () => Promise<IdempotentResult<T>>,
      now = Date.now(),
    ): Promise<T> {
      if (!key) return (await fn()).value;
      prune(now);
      const existing = entries.get(key);
      if (existing) return (await existing.promise).value;
      const promise = fn().then(
        (result) => {
          if (!result.keep) entries.delete(key);
          return result;
        },
        (error) => {
          entries.delete(key);
          throw error;
        },
      );
      entries.set(key, { at: now, promise });
      return (await promise).value;
    },
    size: () => entries.size,
  };
}

/** A new submission id (browser): 32 hex characters, accepted by SUBMISSION_ID_PATTERN. */
export function newSubmissionId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
