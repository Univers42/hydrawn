/**
 * What to reject with when a request or a transaction of the browser's database fails.
 *
 * `error` is the browser's own, and is handed over as it came: callers go by its name (a
 * `QuotaExceededError` is a browser with no room left). It is `null` on a transaction
 * aborted by hand, and wherever a browser gives no reason: then `what` says what failed.
 */
export function idbFailure(error: unknown, what: string): Error {
  if (error instanceof Error) return error;
  return new Error(error === null || error === undefined ? what : `${what}: ${String(error)}`);
}
