import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { MAX_HISTORY, type ChatMessage } from "./chat.ts";
import { AUTHOR_KEY, chatAuthor, idbChatStore, type ChatStore } from "./chatStore.ts";
import { ChatSession, type ChatState } from "./session.ts";

const peerMessage = (id: string, at: number, text = `from a peer ${id}`): ChatMessage => ({
  id,
  author: "peer-author",
  name: "Grace",
  color: "#2f9e44",
  text,
  at,
});

function setup(options: { store?: ChatStore; available?: boolean } = {}) {
  const store = options.store ?? idbChatStore(new FakeIDBFactory());
  const states: ChatState[] = [];
  const send = vi.fn();
  const sendSync = vi.fn();
  let now = 1_000;
  let ids = 0;
  const timers = new Map<number, () => void>();
  let timer = 0;
  const session = new ChatSession({
    store,
    slug: () => "board-1",
    author: "me",
    who: () => ({ name: "Ada", color: "#1971c2" }),
    now: () => now,
    newId: () => `id-${++ids}`,
    send,
    sendSync,
    onChange: (state) => states.push(state),
    later: (_ms, run) => {
      timers.set(++timer, run);
      return timer;
    },
    cancel: (handle) => void timers.delete(handle as number),
  });
  if (options.available !== false) session.setAvailable(true);
  return {
    session,
    store,
    send,
    sendSync,
    states,
    last: () => states.at(-1)!,
    /** Every wait there is ends now. */
    ring: () => {
      const due = [...timers.values()];
      timers.clear();
      due.forEach((run) => run());
    },
    waiting: () => timers.size,
    advance: (ms: number) => void (now += ms),
    /** Lets the store's writes land. */
    settle: () => new Promise<void>((done) => setTimeout(done, 20)),
  };
}

describe("ChatSession", () => {
  it("sends what she types to the room, shows it at once, and keeps it", async () => {
    const { session, store, send, last, settle } = setup();
    expect(session.say("  hello  ")).toBe(true);
    expect(send).toHaveBeenCalledWith({
      id: "id-1",
      author: "me",
      name: "Ada",
      color: "#1971c2",
      text: "hello",
      at: 1_000,
    });
    expect(last().messages.map((m) => m.text)).toEqual(["hello"]);
    expect(session.isOwn(last().messages[0]!)).toBe(true);
    expect(last().unread, "her own message is not unread").toBe(0);
    await settle();
    expect((await store.list("board-1")).map((m) => m.id)).toEqual(["id-1"]);
  });

  it("sends nothing empty, and nothing at all where there is no room to talk in", () => {
    const here = setup();
    expect(here.session.say("   ")).toBe(false);
    expect(here.send).not.toHaveBeenCalled();

    const alone = setup({ available: false });
    expect(alone.session.say("anyone?")).toBe(false);
    expect(alone.send).not.toHaveBeenCalled();
    expect(alone.session.current.messages).toEqual([]);
  });

  it("hears a peer's message once, counts it unread, and keeps it", async () => {
    const { session, store, last, settle } = setup();
    session.hear(peerMessage("p1", 900));
    session.hear(peerMessage("p1", 900));
    expect(last().messages.map((m) => m.id)).toEqual(["p1"]);
    expect(last().unread).toBe(1);
    expect(session.isOwn(last().messages[0]!)).toBe(false);
    await settle();
    expect(await store.list("board-1")).toHaveLength(1);
  });

  it("counts nothing unread while the chat is on screen, and clears the count when it comes on", () => {
    const { session, last } = setup();
    session.hear(peerMessage("p1", 900));
    session.hear(peerMessage("p2", 950));
    expect(last().unread).toBe(2);

    session.setReading(true);
    expect(last().unread).toBe(0);
    session.hear(peerMessage("p3", 990));
    expect(last().unread).toBe(0);

    session.setReading(false);
    session.hear(peerMessage("p4", 995));
    expect(last().unread).toBe(1);
  });

  it("shows a word of what arrives while the chat is not on screen, for a while", () => {
    const { session, last, ring, waiting } = setup();
    session.hear(peerMessage("p1", 900, "one\n  two"));
    expect(last().preview).toEqual({ id: "p1", name: "Grace", color: "#2f9e44", words: "one two" });

    // The next takes its place, and its own time.
    session.hear(peerMessage("p2", 950, "three"));
    expect(last().preview?.words).toBe("three");
    expect(waiting(), "one wait, not two").toBe(1);
    ring();
    expect(last().preview).toBeNull();
    expect(last().unread, "gone from sight is not read").toBe(2);
  });

  it("shows no word of what is read as it arrives, and lets go of one once she reads", () => {
    const { session, last, waiting } = setup();
    session.setReading(true);
    session.hear(peerMessage("p1", 900));
    expect(last().preview).toBeNull();

    session.setReading(false);
    session.hear(peerMessage("p2", 950));
    expect(last().preview).not.toBeNull();
    session.setReading(true);
    expect(last().preview).toBeNull();
    expect(waiting()).toBe(0);
  });

  it("shows no word of the past, nor of what she said herself", () => {
    const { session } = setup();
    session.hearSync([peerMessage("p1", 100)]);
    session.say("mine");
    expect(session.current.preview).toBeNull();
  });

  it("drops what is not a message, without a word", () => {
    const { session, states } = setup();
    const before = states.length;
    session.hear("<script>");
    session.hear({ id: "x", text: 5, at: 1 });
    session.hear(null);
    expect(states.length).toBe(before);
  });

  it("puts a late message where it belongs, by when it was said", () => {
    const { session, last } = setup();
    session.hear(peerMessage("late", 800));
    session.hear(peerMessage("early", 500));
    expect(last().messages.map((m) => m.id)).toEqual(["early", "late"]);
  });

  it("takes a history from someone already there, as the past and not as unread", async () => {
    const { session, store, last, settle } = setup();
    session.hear(peerMessage("p2", 900));
    session.hearSync([
      peerMessage("p1", 100),
      peerMessage("p2", 900),
      "junk",
      peerMessage("p3", 950),
    ]);
    expect(last().messages.map((m) => m.id)).toEqual(["p1", "p2", "p3"]);
    expect(last().unread, "only the one that arrived live").toBe(1);
    await settle();
    expect(await store.list("board-1")).toHaveLength(3);

    session.hearSync("not a list");
    expect(last().messages).toHaveLength(3);
  });

  it("brings a newcomer up to date when it is one of those who answer, and only then", () => {
    const { session, sendSync } = setup();
    session.joined("newcomer", true);
    expect(sendSync, "nothing has been said yet").not.toHaveBeenCalled();

    session.say("first");
    session.hear(peerMessage("p1", 2_000));
    session.joined("someone-else", false);
    expect(sendSync).not.toHaveBeenCalled();

    session.joined("newcomer", true);
    expect(sendSync).toHaveBeenCalledOnce();
    const [to, messages] = sendSync.mock.calls[0]!;
    expect(to).toBe("newcomer");
    expect((messages as ChatMessage[]).map((m) => m.text)).toEqual(["first", "from a peer p1"]);
  });

  it("opens with what this browser kept, and prunes what is past what it keeps", async () => {
    const idb = new FakeIDBFactory();
    const store = idbChatStore(idb);
    const many = Array.from({ length: MAX_HISTORY + 5 }, (_, i) => peerMessage(`m${i}`, i));
    await store.add("board-1", many);
    await store.add("board-2", [peerMessage("other", 1)]);

    const { session, last } = setup({ store });
    await session.load();
    expect(last().messages).toHaveLength(MAX_HISTORY);
    expect(last().messages[0]!.id).toBe("m5");
    expect(await store.list("board-1")).toHaveLength(MAX_HISTORY);
    expect(await store.list("board-2"), "another drawing's chat is untouched").toHaveLength(1);
  });

  it("goes on talking, and says once that nothing is kept, when the browser is full", async () => {
    const store: ChatStore = {
      list: async () => [],
      add: async () => {
        throw new DOMException("no room", "QuotaExceededError");
      },
      remove: async () => {},
      removeAll: async () => {},
    };
    const { session, send, last, settle } = setup({ store });
    expect(session.say("one")).toBe(true);
    await settle();
    expect(last().notice).toMatch(/could not keep the chat/i);

    expect(session.say("two")).toBe(true);
    await settle();
    expect(send).toHaveBeenCalledTimes(2);
    expect(last().messages.map((m) => m.text)).toEqual(["one", "two"]);
  });

  it("works with no database at all: the chat is the page's, and is lost with it", async () => {
    const { session, last, send } = setup({ store: idbChatStore(undefined) });
    await session.load();
    expect(session.say("hello")).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    expect(last().messages).toHaveLength(1);
  });
});

describe("idbChatStore", () => {
  it("removes a drawing's whole chat, and no other's", async () => {
    const store = idbChatStore(new FakeIDBFactory());
    await store.add("a", [peerMessage("1", 1), peerMessage("2", 2)]);
    await store.add("b", [peerMessage("3", 3)]);
    await store.removeAll("a");
    expect(await store.list("a")).toEqual([]);
    expect((await store.list("b")).map((m) => m.id)).toEqual(["3"]);
  });

  it("gives back a message as it was kept, without the drawing it was filed under", async () => {
    const store = idbChatStore(new FakeIDBFactory());
    const said = peerMessage("1", 1, "exactly this");
    await store.add("a", [said]);
    expect(await store.list("a")).toEqual([said]);
  });
});

describe("chatAuthor", () => {
  function memory(seed: Record<string, string> = {}) {
    const map = new Map(Object.entries(seed));
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      map,
    };
  }

  it("is made once and kept, so her messages are still hers after a reload", () => {
    const storage = memory();
    const first = chatAuthor(storage, () => "made-1");
    expect(first).toBe("made-1");
    expect(storage.map.get(AUTHOR_KEY)).toBe("made-1");
    expect(chatAuthor(storage, () => "made-2")).toBe("made-1");
  });

  it("is the page's own where the browser keeps nothing", () => {
    expect(chatAuthor(null, () => "page-only")).toBe("page-only");
    const refusing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
    };
    expect(chatAuthor(refusing, () => "page-only")).toBe("page-only");
  });
});
