/**
 * Replay protection for lead submissions: a retry of the same submission (timeout, lost
 * answer, second click after an error) returns the first answer instead of creating a
 * second Odoo lead. In memory, like the rate limits of src/lib/form-guard.ts (one Node
 * process). Only successful answers are kept; a failure lets the next retry try again.
 * Dependency-free for `node --test`.
 */

export type IdempotentResult<T> = { value: T; keep: boolean };

export function createIdempotencyCache<T>({ ttlMs = 15 * 60_000, max = 2_000 }: { ttlMs?: number; max?: number } = {}) {
  type Entry = { at: number; settled: boolean; promise: Promise<IdempotentResult<T>> };
  const entries = new Map<string, Entry>();

  // Drops expired answers, then the oldest settled ones down to `max`. A request still in
  // flight is never dropped: its retry must wait for it, not create a second lead.
  const prune = (now: number, room: number) => {
    for (const [key, entry] of entries) {
      if (entry.settled && now - entry.at > ttlMs) entries.delete(key);
    }
    for (const [key, entry] of entries) {
      if (entries.size + room <= max) break;
      if (entry.settled) entries.delete(key);
    }
  };

  const forget = (key: string, entry: Entry) => {
    // Only the entry this call created (a newer one may have replaced it).
    if (entries.get(key) === entry) entries.delete(key);
  };

  return {
    /** Runs `fn` once per key; concurrent and later calls with the same key share its kept result. */
    async run(key: string | undefined, fn: () => Promise<IdempotentResult<T>>, now = Date.now()): Promise<T> {
      if (!key) return (await fn()).value;
      prune(now, 0);
      const existing = entries.get(key);
      if (existing && (!existing.settled || now - existing.at <= ttlMs)) return (await existing.promise).value;
      prune(now, 1);
      const entry: Entry = { at: now, settled: false, promise: Promise.resolve(undefined as never) };
      entry.promise = fn().then(
        (result) => {
          entry.settled = true;
          if (!result.keep) forget(key, entry);
          // Requests that were in flight together may have gone past `max`: trim now.
          prune(now, 0);
          return result;
        },
        (error) => {
          entry.settled = true;
          forget(key, entry);
          throw error;
        },
      );
      entries.set(key, entry);
      return (await entry.promise).value;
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
