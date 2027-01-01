import type { ChatMessage } from "./chat.ts";

/**
 * How long after a line its author's next one is still the same remark, and is shown under it
 * without her name and the time being said again.
 */
export const SAME_BREATH_MS = 5 * 60_000;

/**
 * Whether `message` goes on what `before`, the line over it, began: the list shows such lines as
 * one group under one name.
 *
 * The same author is not enough. Her name or her colour may have changed, and that is to be
 * seen; and who reloads keeps her author while she becomes another page of the room (`senders`),
 * which is who the name over a group writes to privately.
 */
export function goesOn(
  before: ChatMessage | undefined,
  message: ChatMessage,
  senders: ReadonlyMap<string, string>,
): boolean {
  if (before === undefined) return false;
  return (
    before.author === message.author &&
    before.name === message.name &&
    before.color === message.color &&
    senders.get(before.id) === senders.get(message.id) &&
    // By the sender's clock, and a line heard late may be behind the one over it.
    Math.abs(message.at - before.at) < SAME_BREATH_MS
  );
}
