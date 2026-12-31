import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "./chat.ts";
import { ChatSession, ROOM, type ChatDeps, type ChatState } from "./session.ts";

const peerMessage = (id: string, at: number, text = `from a peer ${id}`): ChatMessage => ({
  id,
  author: "peer-author",
  name: "Grace",
  color: "#2f9e44",
  text,
  at,
});

function setup(
  options: { available?: boolean; up?: boolean; onUnread?: ChatDeps["onUnread"] } = {},
) {
  const states: ChatState[] = [];
  const send = vi.fn();
  const sendSync = vi.fn();
  let now = 1_000;
  let ids = 0;
  const timers = new Map<number, () => void>();
  let timer = 0;
  const session = new ChatSession({
    author: "me",
    who: () => ({ name: "Ada", color: "#1971c2" }),
    now: () => now,
    newId: () => `id-${++ids}`,
    send,
    sendSync,
    onChange: (state) => states.push(state),
    onUnread: options.onUnread ?? (() => undefined),
    onKeyAlarm: () => undefined,
    later: (_ms, run) => {
      timers.set(++timer, run);
      return timer;
    },
    cancel: (handle) => void timers.delete(handle as number),
  });
  if (options.available !== false) session.setAvailable(true);
  if (options.up) {
    session.setLink(true);
    timers.clear();
  }
  return {
    session,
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
  };
}

describe("ChatSession", () => {
  it("sends what she types to the room, and shows it at once", () => {
    const { session, send, last } = setup({ up: true });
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

  it("hears a peer's message once, and counts it unread", () => {
    const { session, last } = setup();
    session.hear(peerMessage("p1", 900), "user_grace");
    session.hear(peerMessage("p1", 900), "user_grace");
    expect(last().messages.map((m) => m.id)).toEqual(["p1"]);
    expect(last().unread).toBe(1);
    expect(session.isOwn(last().messages[0]!)).toBe(false);
  });

  it("counts nothing unread while the chat is on screen, and clears the count when it comes on", () => {
    const { session, last } = setup();
    session.hear(peerMessage("p1", 900), "user_grace");
    session.hear(peerMessage("p2", 950), "user_grace");
    expect(last().unread).toBe(2);

    session.setReading(true);
    expect(last().unread).toBe(0);
    session.hear(peerMessage("p3", 990), "user_grace");
    expect(last().unread).toBe(0);

    session.setReading(false);
    session.hear(peerMessage("p4", 995), "user_grace");
    expect(last().unread).toBe(1);
  });

  it("shows a word of what arrives while the chat is not on screen, for a while", () => {
    const { session, last, ring, waiting } = setup();
    session.hear(peerMessage("p1", 900, "one\n  two"), "user_grace");
    expect(last().preview).toEqual({
      id: "p1",
      talk: ROOM,
      name: "Grace",
      color: "#2f9e44",
      words: "one two",
    });

    // The next takes its place, and its own time.
    session.hear(peerMessage("p2", 950, "three"), "user_grace");
    expect(last().preview?.words).toBe("three");
    expect(waiting(), "one wait, not two").toBe(1);
    ring();
    expect(last().preview).toBeNull();
    expect(last().unread, "gone from sight is not read").toBe(2);
  });

  it("shows no word of what is read as it arrives, and lets go of one once she reads", () => {
    const { session, last, waiting } = setup();
    session.setReading(true);
    session.hear(peerMessage("p1", 900), "user_grace");
    expect(last().preview).toBeNull();

    session.setReading(false);
    session.hear(peerMessage("p2", 950), "user_grace");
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
    session.hear("<script>", "user_grace");
    session.hear({ id: "x", text: 5, at: 1 }, "user_grace");
    session.hear(null, "user_grace");
    expect(states.length).toBe(before);
  });

  it("puts a late message where it belongs, by when it was said", () => {
    const { session, last } = setup();
    session.hear(peerMessage("late", 800), "user_grace");
    session.hear(peerMessage("early", 500), "user_grace");
    expect(last().messages.map((m) => m.id)).toEqual(["early", "late"]);
  });

  it("takes a history from someone already there, as the past and not as unread", () => {
    const { session, last } = setup();
    session.hear(peerMessage("p2", 900), "user_grace");
    session.hearSync([
      peerMessage("p1", 100),
      peerMessage("p2", 900),
      "junk",
      peerMessage("p3", 950),
    ]);
    expect(last().messages.map((m) => m.id)).toEqual(["p1", "p2", "p3"]);
    expect(last().unread, "only the one that arrived live").toBe(1);

    session.hearSync("not a list");
    expect(last().messages).toHaveLength(3);
  });

  describe("back after her link was lost", () => {
    /** Here since 1,000, with "p1" heard; the link drops at 2,000 and is back at 5,000. */
    const back = (told: ReturnType<typeof vi.fn> = vi.fn()) => {
      const at = setup({ up: true, onUnread: told });
      at.session.hear(peerMessage("p1", 1_000), "user_grace");
      at.session.setReading(true);
      at.session.setReading(false);
      at.advance(1_000);
      at.session.setLink(false);
      at.advance(3_000);
      at.session.setLink(true);
      told.mockClear();
      return { ...at, told };
    };

    it("counts what the room said meanwhile, and says the last of it by the button", () => {
      const { session, last, told, send } = back();
      const history = [
        peerMessage("p0", 500, "Before she came"),
        peerMessage("p1", 1_000),
        peerMessage("gap1", 2_500, "One"),
        { ...peerMessage("mine", 2_600, "From her other tab"), author: "me" },
        peerMessage("gap2", 3_000, "Two"),
      ];
      session.hearSync(history);
      expect(last()).toMatchObject({ unread: 2, roomUnread: 2 });
      expect(last().preview).toMatchObject({ id: "gap2", talk: ROOM, words: "Two" });
      expect(told).toHaveBeenCalledOnce();
      expect(told).toHaveBeenCalledWith(ROOM, expect.objectContaining({ id: "gap2" }));
      // Everybody there tells her the same.
      session.hearSync(history);
      expect(last().unread).toBe(2);
      expect(send, "it was not sent to her: no receipt of it").not.toHaveBeenCalled();
      session.setReading(true);
      expect(last()).toMatchObject({ unread: 0, preview: null });
    });

    it("counts what was said while the link was dead and not known to be", () => {
      const { session, last } = back();
      session.hearSync([peerMessage("silent", 1_500)]);
      expect(last().unread).toBe(1);
    });

    it("counts nothing she is looking at", () => {
      const { session, last, told } = back();
      session.setReading(true);
      session.hearSync([peerMessage("gap1", 2_500)]);
      expect(last()).toMatchObject({ unread: 0, preview: null });
      expect(told).not.toHaveBeenCalled();
    });
  });

  it("brings a newcomer up to date when it is one of those who answer, and only then", () => {
    const { session, sendSync } = setup();
    session.joined("newcomer", true);
    expect(sendSync, "nothing has been said yet").not.toHaveBeenCalled();

    session.say("first");
    session.hear(peerMessage("p1", 2_000), "user_grace");
    session.joined("someone-else", false);
    expect(sendSync).not.toHaveBeenCalled();

    session.joined("newcomer", true);
    expect(sendSync).toHaveBeenCalledOnce();
    const [to, messages] = sendSync.mock.calls[0]!;
    expect(to).toBe("newcomer");
    expect((messages as ChatMessage[]).map((m) => m.text)).toEqual(["first", "from a peer p1"]);
  });

  it("says she is alone once the room has had time to answer, and not before", () => {
    const { session, last, ring } = setup();
    session.setLink(true);
    expect(last().alone, "nobody has had time to answer").toBe(false);
    ring();
    expect(last().alone).toBe(true);
    session.setPeople([{ id: "user_bea", name: "Bea", color: "#2f9e44" }]);
    expect(last().alone).toBe(false);
    session.setPeople([]);
    expect(last().alone).toBe(true);
  });

  it("says the link is down, and not that everyone has left", () => {
    const { session, last, ring } = setup();
    session.setLink(true);
    ring();
    session.setLink(false);
    expect(last()).toMatchObject({ link: "down", alone: false });
    // Back, and the room has its time to answer again.
    session.setLink(true);
    expect(last()).toMatchObject({ link: "up", alone: false });
    ring();
    expect(last().alone).toBe(true);
  });

  it("does not call a link lost that has never been up", () => {
    const { session } = setup();
    session.setLink(false);
    expect(session.current.link).toBe("opening");
  });

  it("says nothing again when somebody only moves a shape", () => {
    const { session, states } = setup();
    session.setPeople([{ id: "user_bea", name: "Bea", color: "#2f9e44" }]);
    const told = states.length;
    session.setPeople([{ id: "user_bea", name: "Bea", color: "#2f9e44" }]);
    expect(states.length).toBe(told);
    session.setPeople([{ id: "user_bea", name: "Béa", color: "#2f9e44" }]);
    expect(states.length).toBe(told + 1);
  });

  it("leaves no timer behind when the page goes", () => {
    const { session, waiting } = setup();
    session.setLink(true);
    session.hear(peerMessage("p1", 900), "user_grace");
    expect(waiting(), "the preview, the room's answers, a receipt").toBe(3);
    session.dispose();
    expect(waiting()).toBe(0);
  });
});
