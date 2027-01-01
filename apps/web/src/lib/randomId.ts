/**
 * An id for something this browser keeps: a recording, the tab's name in a chat.
 *
 * `randomUUID` needs a secure context; a board opened over plain http on a LAN has none.
 * There the id is 96 bits from `getRandomValues`, which needs no such context, and which
 * is enough to be unique in one room or among one drawing's own recordings. Never
 * `Math.random`: its next values can be worked out from a few it has given.
 */
export function randomId(source: Crypto = crypto): string {
  if (typeof source.randomUUID === "function") return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
