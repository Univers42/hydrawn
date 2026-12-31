/**
 * The chat's two switches, kept beside the app's other preferences. They are no part of any
 * conversation: nothing in them says that there was one.
 */
type Kept = Pick<Storage, "getItem" | "setItem"> | null;

const TELL_SEEN_KEY = "drawnosaurus:chatTellSeen";
const NOTIFY_KEY = "drawnosaurus:chatNotify";

function read(storage: Kept, key: string, otherwise: boolean): boolean {
  try {
    const kept = storage?.getItem(key) ?? null;
    return kept === null ? otherwise : kept === "true";
  } catch {
    return otherwise;
  }
}

function keep(storage: Kept, key: string, on: boolean): void {
  try {
    storage?.setItem(key, String(on));
  } catch {
    // Not kept is survivable: this page still honours the choice.
  }
}

/** Whether the others are told when she has seen their messages: yes, unless she says no. */
export const readTellSeen = (storage: Kept): boolean => read(storage, TELL_SEEN_KEY, true);
export const keepTellSeen = (storage: Kept, on: boolean): void => keep(storage, TELL_SEEN_KEY, on);

/** Whether a message is a system notification while she is away: no, unless she says yes. */
export const readNotify = (storage: Kept): boolean => read(storage, NOTIFY_KEY, false);
export const keepNotify = (storage: Kept, on: boolean): void => keep(storage, NOTIFY_KEY, on);
