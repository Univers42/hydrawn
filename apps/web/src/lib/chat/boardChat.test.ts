import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserChatSession, browserNotices } from "./boardChat.ts";
import { ROOM } from "./session.ts";

/** What the chat asks of the browser itself: where the one id is kept, and what a press does. */

function storageOf(): Storage {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    get length() {
      return kept.size;
    },
  } as Storage;
}

beforeEach(() => {
  vi.stubGlobal("localStorage", storageOf());
  vi.stubGlobal("sessionStorage", storageOf());
});
afterEach(() => vi.unstubAllGlobals());

const session = () =>
  browserChatSession({
    who: () => ({ name: "Ann", color: "#1971c2" }),
    send: () => undefined,
    sendSync: () => undefined,
    onChange: () => undefined,
    onUnread: () => undefined,
    onKeyAlarm: () => undefined,
  });

describe("the author's id", () => {
  it("goes with the tab: nothing is written where it would outlive it", () => {
    const chat = session();
    chat.setAvailable(true);
    chat.say("Hello");
    const [message] = chat.current.messages;
    expect(sessionStorage.length).toBe(1);
    expect(localStorage.length).toBe(0);
    // The same tab, reloaded, knows it for its own; another tab does not.
    expect(session().isOwn(message!)).toBe(true);
    vi.stubGlobal("sessionStorage", storageOf());
    expect(session().isOwn(message!)).toBe(false);
    chat.dispose();
  });
});

describe("a notification", () => {
  it("pressed, comes back to the tab and opens its own conversation", async () => {
    const made: { title: string; tag: string; onclick: () => void; close: () => void }[] = [];
    class FakeNotification {
      static permission = "granted";
      static requestPermission = () => Promise.resolve("granted");
      onclick = (): void => undefined;
      close = vi.fn();
      tag: string;
      constructor(
        readonly title: string,
        { tag }: { tag: string },
      ) {
        this.tag = tag;
        made.push(this);
      }
    }
    const focus = vi.fn();
    vi.stubGlobal("Notification", FakeNotification);
    vi.stubGlobal("window", { focus });
    const pressed: string[] = [];
    const notices = browserNotices("b", (talk) => pressed.push(talk));
    await notices.turn(true);
    notices.tell(ROOM, { name: "Bea", text: "Hello" }, false);
    notices.tell("user_bea", { name: "Bea", text: "The budget" }, true);
    expect(new Set(made.map(({ tag }) => tag)).size, "one for each conversation").toBe(2);
    made[1]!.onclick();
    expect(pressed).toEqual(["user_bea"]);
    expect(focus).toHaveBeenCalledOnce();
    expect(made[1]!.close).toHaveBeenCalledOnce();
    made[0]!.onclick();
    expect(pressed).toEqual(["user_bea", ROOM]);
  });
});
