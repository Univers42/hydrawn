/**
 * How often a client speaks, as a function of how many are listening.
 *
 * The relay copies every frame to everyone in the room, so what one room costs grows with
 * the square of the people in it: a hundred people each sending their cursor sixty times a
 * second is 6,000 frames a second in and 600,000 out, every one of them unsealed by every
 * browser. Nothing here changes a room of up to `SMALL_ROOM` others — every figure is what
 * it was — and past that each client slows what is superseded anyway (cursors, previews)
 * and staggers what everyone would otherwise say at the same instant (the answer to a join).
 * Edits are never paced: a patch goes out when it is made.
 */

/** Up to this many others, a room behaves exactly as it did before pacing existed. */
export const SMALL_ROOM = 8;

/** The slowest a cursor is repeated, in a room of any size. */
export const CURSOR_INTERVAL_MAX_MS = 800;

/**
 * The least time between two of this client's cursor frames, with `peers` others here.
 * 0 is unpaced. 8 ms a head keeps the room's cursors near 125 frames a second in total —
 * what two people moving freely send — however many are in it, up to the cap. Every one of
 * those frames is unsealed and parsed by every browser in the room, the slowest included,
 * and the receiving side glides each cursor over the same interval (`PeerCursors.svelte`).
 */
export function cursorInterval(peers: number): number {
  if (peers <= SMALL_ROOM) return 0;
  return Math.min(CURSOR_INTERVAL_MAX_MS, peers * 8);
}

/**
 * The least time between two previews of a gesture in progress, beside the limit their
 * size already sets (`previewInterval`, `peerClaims.ts`). Gentler than cursors: a shape
 * being dragged is what people are watching.
 */
export function previewPace(peers: number): number {
  if (peers <= SMALL_ROOM) return 0;
  return Math.min(250, peers * 3);
}

/**
 * How long to wait before answering a join with presence. 0 in a small room. In a crowded
 * one, a random moment inside a window that grows with the room, so a hundred answers to
 * one join are spread over seconds — and several joins inside one wait share one answer.
 */
export function presenceReplyDelay(peers: number, random: () => number = Math.random): number {
  if (peers <= SMALL_ROOM) return 0;
  return Math.floor(random() * Math.min(3_000, peers * 30));
}

/**
 * How often a browser says which chat messages it has received (`chat/receipts.ts`), at
 * most: once a second, and in a crowded room more seldom the more there are — every one of
 * them says it, to every one — up to ten seconds, past which it would look lost.
 */
export function receiptPace(peers: number): number {
  if (peers <= SMALL_ROOM) return 1_000;
  return Math.min(10_000, peers * 125);
}

/** How many of those already here bring a newcomer up to date, in a crowded room. */
export const JOIN_RESPONDERS = 3;

/** FNV-1a, 32 bits: every client computes the same rank from the same two ids. */
function rank(clientId: string, newcomer: string): number {
  let hash = 0x811c9dc5;
  const text = `${clientId}|${newcomer}`;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Whether this client is one of the few that bring `newcomer` up to date.
 *
 * In a small room everyone does, as before. In a crowded one every client ranks itself
 * and the others it knows against the newcomer's id, and only the `JOIN_RESPONDERS` lowest
 * answer: nobody is asked, and — as far as they know the same people — all agree. Where
 * their lists differ for a moment, one too many or one too few answers; the newcomer has
 * the online copy either way.
 */
export function answersJoin(self: string, newcomer: string, others: Iterable<string>): boolean {
  const mine = rank(self, newcomer);
  let ahead = 0;
  let known = 0;
  for (const id of others) {
    if (id === newcomer || id === self) continue;
    known += 1;
    const theirs = rank(id, newcomer);
    if (theirs < mine || (theirs === mine && id < self)) ahead += 1;
  }
  if (known <= SMALL_ROOM) return true;
  return ahead < JOIN_RESPONDERS;
}
