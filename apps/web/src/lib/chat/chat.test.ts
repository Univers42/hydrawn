import { describe, expect, it } from "vitest";
import {
  MAX_CHAT_TEXT,
  MAX_HISTORY,
  SYNC_BYTES,
  SYNC_MESSAGES,
  cleanChatMessage,
  composeChatMessage,
  draftFacts,
  firstWords,
  mergeChat,
  syncSlice,
  type ChatMessage,
} from "./chat.ts";

const message = (id: string, at: number, more: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  author: "author-1",
  name: "Ada",
  color: "#e03131",
  text: `message ${id}`,
  at,
  ...more,
});

describe("composeChatMessage", () => {
  const who = { author: "me", name: "Ada", color: "#1971c2" };

  it("makes a message of what was typed, trimmed", () => {
    expect(composeChatMessage("  hello there \n", who, 1_000, "id-1")).toEqual({
      id: "id-1",
      author: "me",
      name: "Ada",
      color: "#1971c2",
      text: "hello there",
      at: 1_000,
    });
  });

  it("keeps the lines of a message that has several", () => {
    expect(composeChatMessage("one\ntwo", who, 0, "x")?.text).toBe("one\ntwo");
  });

  it("is nothing to send when nothing was typed", () => {
    expect(composeChatMessage("", who, 0, "x")).toBeNull();
    expect(composeChatMessage("  \n\t ", who, 0, "x")).toBeNull();
  });

  it("cuts a message at the length a room can carry", () => {
    const long = "é".repeat(MAX_CHAT_TEXT + 50);
    expect(Array.from(composeChatMessage(long, who, 0, "x")!.text)).toHaveLength(MAX_CHAT_TEXT);
  });
});

describe("firstWords", () => {
  it("is one line of the message, cut on whole characters", () => {
    expect(firstWords("  a\n\tb  ")).toBe("a b");
    const cut = firstWords("👩‍🎨 ".repeat(80));
    expect(Array.from(cut).length).toBeLessThanOrEqual(81);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut, "half a character").not.toMatch(/[\ud800-\udbff]$|[\ud800-\udbff]…/);
  });
});

describe("draftFacts", () => {
  it("says what can be sent, and how much of a draft is too much", () => {
    expect(draftFacts("  \n ")).toEqual({ sendable: false, over: 0 });
    expect(draftFacts("hello")).toEqual({ sendable: true, over: 0 });
    expect(draftFacts(`  ${"é".repeat(MAX_CHAT_TEXT)} `)).toEqual({ sendable: true, over: 0 });
    expect(draftFacts("👍".repeat(MAX_CHAT_TEXT + 7))).toEqual({ sendable: false, over: 7 });
  });
});

describe("cleanChatMessage", () => {
  it("accepts what `composeChatMessage` makes", () => {
    const made = message("a", 5);
    expect(cleanChatMessage(made, 10)).toEqual(made);
  });

  it("refuses anything that is not a message", () => {
    for (const junk of [null, 7, "hi", [], {}, { id: "a" }, { ...message("a", 1), text: 3 }]) {
      expect(cleanChatMessage(junk, 10)).toBeNull();
    }
    expect(cleanChatMessage({ ...message("a", 1), text: "   " }, 10)).toBeNull();
    expect(cleanChatMessage({ ...message("a", 1), id: "" }, 10)).toBeNull();
    expect(cleanChatMessage({ ...message("a", 1), at: Number.NaN }, 10)).toBeNull();
  });

  it("makes safe what a peer sent: a name, a colour, a length, a time", () => {
    const cleaned = cleanChatMessage(
      {
        id: "x".repeat(500),
        author: "y".repeat(500),
        name: "  A very very very very long name indeed  ",
        color: "javascript:alert(1)",
        text: "z".repeat(MAX_CHAT_TEXT * 2),
        at: 9_999_999,
        extra: "ignored",
      },
      1_000,
    )!;
    expect(cleaned.id.length).toBeLessThanOrEqual(64);
    expect(cleaned.author.length).toBeLessThanOrEqual(64);
    expect(cleaned.name.length).toBeLessThanOrEqual(24);
    expect(cleaned.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(Array.from(cleaned.text)).toHaveLength(MAX_CHAT_TEXT);
    expect(cleaned.at, "a clock ahead of ours cannot post from the future").toBe(1_000);
    expect(cleaned).not.toHaveProperty("extra");
  });

  it("gives a nameless peer a name to be shown under", () => {
    expect(cleanChatMessage({ ...message("a", 1), name: "" }, 10)?.name).toBe("Someone");
  });
});

describe("mergeChat", () => {
  it("adds what is new, once, in the order it was said", () => {
    const history = [message("a", 10), message("c", 30)];
    const merged = mergeChat(history, [message("b", 20), message("c", 30), message("d", 40)]);
    expect(merged.map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("breaks a tie on the id, the same way on every side", () => {
    const one = mergeChat([message("b", 10)], [message("a", 10)]);
    const other = mergeChat([message("a", 10)], [message("b", 10)]);
    expect(one.map((m) => m.id)).toEqual(["a", "b"]);
    expect(other).toEqual(one);
  });

  it("returns the same list when nothing was new, so nothing is redrawn or stored", () => {
    const history = [message("a", 10)];
    expect(mergeChat(history, [message("a", 10)])).toBe(history);
    expect(mergeChat(history, [])).toBe(history);
  });

  it("keeps the newest when a room has talked more than a browser keeps", () => {
    const many = Array.from({ length: MAX_HISTORY + 20 }, (_, i) => message(`m${i}`, i));
    const merged = mergeChat([], many);
    expect(merged).toHaveLength(MAX_HISTORY);
    expect(merged[0]!.id).toBe("m20");
    expect(merged.at(-1)!.id).toBe(`m${MAX_HISTORY + 19}`);
  });
});

describe("syncSlice", () => {
  it("is the newest messages, oldest first, as many as one frame carries", () => {
    const history = Array.from({ length: SYNC_MESSAGES + 30 }, (_, i) => message(`m${i}`, i));
    const slice = syncSlice(history);
    expect(slice).toHaveLength(SYNC_MESSAGES);
    expect(slice[0]!.id).toBe("m30");
    expect(slice.at(-1)!.id).toBe(`m${SYNC_MESSAGES + 29}`);
  });

  it("stays under the bytes a sealed frame has room for, whatever the messages", () => {
    const heavy = Array.from({ length: 80 }, (_, i) =>
      message(`m${i}`, i, { text: "é".repeat(MAX_CHAT_TEXT) }),
    );
    const slice = syncSlice(heavy);
    const bytes = new TextEncoder().encode(JSON.stringify(slice)).length;
    expect(bytes).toBeLessThanOrEqual(SYNC_BYTES);
    expect(slice.length).toBeGreaterThan(0);
    expect(slice.at(-1)!.id, "the newest is what a newcomer needs most").toBe("m79");
  });

  it("is empty for a room that has said nothing", () => {
    expect(syncSlice([])).toEqual([]);
  });
});
