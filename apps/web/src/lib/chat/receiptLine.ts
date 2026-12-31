import type { Delivery } from "./receipts.ts";
import { CHAT_WORDS } from "./words.ts";

/** How many are named before they are only counted. */
const NAMED = 3;

/**
 * How far a message got, in words: the one quiet line under it, and who, for whoever looks
 * closer. "Not received" is never said: silence is a page that has not answered, or one from
 * before there were receipts, and nobody here can tell a message that was lost.
 */
export function receiptLine(
  { stage, total, seen, got, missing, silent, later }: Delivery,
  { isPrivate, crowded }: { isPrivate: boolean; crowded: boolean },
): { line: string; detail: string } {
  const words = CHAT_WORDS.receipts;
  if (stage === "waiting") return { line: words.waiting, detail: "" };
  if (isPrivate) return { line: words[stage], detail: "" };

  const by = (names: readonly string[], of: { all: (later: boolean) => string; some: string }) => {
    if (names.length === total && total > 0) return of.all(later);
    if (crowded || names.length > NAMED) return words.count(of.some, names.length, total);
    return `${of.some} ${words.names(names)}`;
  };
  let line = words.sent;
  if (stage === "seen") {
    // One person alone is called by name: "everyone" would be a crowd of one.
    line =
      total === 1 && !crowded && !later
        ? `${words.seenBy} ${words.names(seen)}`
        : by(seen, { all: words.allSeen, some: words.seenBy });
  } else if (stage === "received") {
    line = got.length === total ? words.allGot(later) : words.count(words.gotBy, got.length, total);
  }

  if (crowded) return { line, detail: words.crowded };
  if (total === 0) return { line, detail: words.nobody };
  const detail = [
    seen.length > 0 ? `${words.seenBy} ${words.names(seen)}.` : "",
    got.length > 0 ? `${words.gotBy} ${words.names(got)}.` : "",
    missing.length > 0 ? words.noWord(words.names(missing)) : "",
    silent.length > 0 ? words.silent(words.names(silent), silent.length) : "",
  ];
  return { line, detail: detail.filter((part) => part !== "").join(" ") };
}
