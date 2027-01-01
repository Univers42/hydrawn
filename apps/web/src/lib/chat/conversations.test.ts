import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "./chat.ts";
import { makePageKeys, type PageKeys } from "./pairKey.ts";
import { ChatSession, ROOM, type ChatState } from "./session.ts";

/**
 * The room's conversation and the private ones side by side, as one session tells the panel
 * and the button of them. Three pages on one room whose frames go to everyone in it, the way
 * the relay's do.
 */

const secret = new Uint8Array(32).fill(5);

interface Page {
  id: string;
  name: string;
  keys: PageKeys | null;
  session: ChatSession;
  state: () => ChatState;
  synced: { to: string; messages: ChatMessage[] }[];
  alarms: string[];
  /** How long each wait there is on this page is. */
  waits: () => number[];
  /** Every wait there is on this page ends now. */
  ring: () => void;
}

async function roomOf(...names: string[]) {
  const pages: Page[] = [];
  const wire: string[] = [];
  let clock = 1_000;
  let ids = 0;
  const everyone = (from: Page, message: unknown): void => {
    wire.push(JSON.stringify(message));
    const sent = JSON.parse(JSON.stringify(message)) as unknown;
    for (const page of pages) if (page !== from) page.session.hear(sent, from.id);
  };
  for (const name of names) {
    const timers = new Map<number, () => void>();
    const lengths = new Map<number, number>();
    let timer = 0;
    const page = {
      id: `user_${name.toLowerCase()}`,
      name,
      keys: await makePageKeys(),
      synced: [],
      alarms: [],
      waits: () => [...timers.keys()].map((handle) => lengths.get(handle)!),
      ring: () => {
        const due = [...timers.values()];
        timers.clear();
        due.forEach((run) => run());
      },
    } as unknown as Page;
    page.session = new ChatSession({
      author: `tab-of-${name}`,
      who: () => ({ name, color: "#1971c2" }),
      now: () => ++clock,
      // Long: a test looks for it in what was sealed, where chance spells two letters.
      newId: () => `message-${++ids}`,
      send: (message) => everyone(page, message),
      sendSync: (to, messages) => page.synced.push({ to, messages }),
      onChange: () => undefined,
      onUnread: () => undefined,
      onKeyAlarm: (who, alarm) => page.alarms.push(`${who}: ${alarm}`),
      later: (ms, run) => {
        timers.set(++timer, run);
        lengths.set(timer, ms);
        return timer;
      },
      cancel: (handle) => void timers.delete(handle as number),
    });
    page.state = () => page.session.current;
    pages.push(page);
  }
  const meet = (): void => {
    for (const page of pages) {
      page.session.setPeople(
        pages
          .filter((other) => other !== page)
          .map(({ id, name, keys }) => ({
            id,
            name,
            color: "#1971c2",
            chatKey: keys?.publicKey ?? null,
            tells: true,
          })),
      );
    }
  };
  for (const page of pages) {
    page.session.setAvailable(true);
    page.session.begin({ id: page.id, keys: page.keys, slug: "b", secret });
    page.session.setLink(true);
  }
  meet();
  // The room has answered, and nothing is owed yet.
  for (const page of pages) page.ring();
  return { pages, wire, meet };
}

const talkWith = async (page: Page, id: string): Promise<void> => {
  page.session.openTalk(id);
  await vi.waitFor(() =>
    expect(page.state().talks.find((talk) => talk.id === id)?.code).toBeTruthy(),
  );
};

describe("the conversations of one page", () => {
  it("count what is unread one by one, and the button all of it", async () => {
    const { pages, wire } = await roomOf("Ann", "Bea", "Cam");
    const [ann, bea, cam] = pages as [Page, Page, Page];
    ann.session.say("For everyone");
    await talkWith(ann, bea.id);
    expect(ann.state().open).toBe(bea.id);
    expect(ann.session.say("Only for you", bea.id)).toBe(true);
    await vi.waitFor(() => expect(bea.state().unread).toBe(2));
    expect(bea.state().roomUnread).toBe(1);
    expect(bea.state().talks).toMatchObject([{ id: ann.id, unread: 1 }]);
    expect(bea.state().preview).toMatchObject({ talk: ann.id, name: "Ann", words: "Only for you" });

    bea.session.openTalk(ann.id);
    bea.session.setReading(true);
    expect(bea.state().unread, "the room's is still unread").toBe(1);
    bea.session.openTalk(ROOM);
    expect(bea.state().unread).toBe(0);

    // Neither the room's list nor Cam has anything of it, nor the wire a word.
    expect(bea.state().messages.map(({ text }) => text)).toEqual(["For everyone"]);
    expect(cam.state().messages.map(({ text }) => text)).toEqual(["For everyone"]);
    expect(cam.state()).toMatchObject({ talks: [], unread: 1 });
    expect(wire.join("\n")).not.toContain("Only for you");
  });

  it("hear on, each in its own, whichever is on the screen", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    await talkWith(ann, bea.id);
    ann.session.setReading(true);
    bea.session.say("To the room");
    expect(ann.state()).toMatchObject({ roomUnread: 1, open: bea.id });
    expect(ann.state().preview, "the button says it: this is not where it was said").toMatchObject({
      talk: ROOM,
      words: "To the room",
    });
    await talkWith(bea, ann.id);
    bea.session.say("To Ann", ann.id);
    await vi.waitFor(() => expect(ann.state().talks[0]!.messages).toHaveLength(1));
    expect(ann.state().talks[0]!.unread, "it is what she is looking at").toBe(0);
  });

  it("are never in what a newcomer is told", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    await talkWith(ann, bea.id);
    ann.session.say("Private", bea.id);
    ann.session.joined("user_dan", true);
    expect(ann.synced).toEqual([]);
    ann.session.say("Public", ROOM);
    ann.session.joined("user_dan", true);
    expect(ann.synced[0]!.messages.map(({ text }) => text)).toEqual(["Public"]);
  });

  it("send what was written to one there, though another is open by then", async () => {
    const { pages, wire } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    await talkWith(ann, bea.id);
    ann.session.openTalk(ROOM);
    ann.session.say("Meant for Bea", bea.id);
    await vi.waitFor(() => expect(wire).toHaveLength(1));
    await vi.waitFor(() => expect(bea.state().unread).toBe(1));
    expect(ann.state().messages).toEqual([]);
    expect(bea.state().messages).toEqual([]);
  });

  it("are told apart by who can be written to, from the messages too", async () => {
    const { pages, meet } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    bea.session.say("Hello");
    const [heard] = ann.state().messages;
    expect(ann.state().senders.get(heard!.id)).toBe(bea.id);
    expect(ann.state().people).toEqual([
      { id: bea.id, name: "Bea", color: "#1971c2", privately: "yes", tells: true, alarm: null },
    ]);
    bea.keys = null;
    ann.session.setPeople([]);
    meet();
    expect(ann.state().people[0]!.privately, "a key, and then none: one is a lie").toBe("no");
    expect(ann.alarms).toEqual(["Bea: none"]);
  });

  it("open on the newest of what is unread, and where she was when nothing is", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    await talkWith(bea, ann.id);
    bea.session.say("Private", ann.id);
    await vi.waitFor(() => expect(ann.state().unread).toBe(1));
    ann.session.openUnread();
    expect(ann.state().open).toBe(bea.id);
    ann.session.setReading(true);
    ann.session.setReading(false);
    ann.session.openUnread();
    expect(ann.state().open).toBe(bea.id);
    bea.session.say("Public");
    ann.session.openUnread();
    expect(ann.state().open).toBe(ROOM);
  });

  it("are the room's alone while there is an audience", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    await talkWith(ann, bea.id);
    ann.session.setAudience(true);
    expect(ann.state()).toMatchObject({ open: ROOM, audience: true });
    ann.session.openTalk(bea.id);
    expect(ann.state().open).toBe(ROOM);
    ann.session.setAudience(false);
    ann.session.openTalk(bea.id);
    expect(ann.state().open).toBe(bea.id);
  });

  it("say that somebody's key changed, once", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    await talkWith(ann, bea.id);
    const eve = await makePageKeys();
    ann.session.setPeople([{ id: bea.id, name: "Bea", color: "#1971c2", chatKey: eve!.publicKey }]);
    expect(ann.alarms).toEqual(["Bea: another"]);
    expect(ann.state().talks[0]!.alarm).toBe("another");
  });
});

describe("how far her messages got", () => {
  const newest = (page: Page, talk = ROOM) => {
    const list =
      talk === ROOM
        ? page.state().messages
        : page.state().talks.find(({ id }) => id === talk)!.messages;
    return page.state().deliveries.get(list.at(-1)!.id);
  };

  it("is received by each, then seen by who has the chat on the screen", async () => {
    const { pages, wire } = await roomOf("Ann", "Bea", "Cam");
    const [ann, bea, cam] = pages as [Page, Page, Page];
    ann.session.say("Hello both");
    expect(newest(ann)).toMatchObject({ stage: "sent", total: 2 });
    bea.ring();
    expect(newest(ann)).toMatchObject({ stage: "received", got: ["Bea"], missing: ["Cam"] });
    cam.ring();
    expect(newest(ann)).toMatchObject({ got: ["Bea", "Cam"] });
    cam.session.setReading(true);
    cam.ring();
    expect(newest(ann)).toMatchObject({ stage: "seen", seen: ["Cam"], got: ["Bea"] });
    expect(newest(bea), "not hers, and nothing is said of it").toBeUndefined();
    expect(wire.join("\n")).not.toContain("Bea");
  });

  it("costs one frame for ten messages, and none for a history", async () => {
    const { pages, wire } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    bea.session.setReading(true);
    for (let i = 0; i < 10; i++) ann.session.say(`word ${i}`);
    expect(wire).toHaveLength(10);
    expect(bea.waits(), "one wait of a second, for all of them").toEqual([1_000]);
    bea.ring();
    bea.ring();
    expect(wire).toHaveLength(11);
    expect(newest(ann)).toMatchObject({ stage: "seen" });
    bea.session.hearSync([
      { id: "past", author: "x", name: "Dan", color: "#000000", text: "Before", at: 1 },
    ]);
    bea.ring();
    expect(wire).toHaveLength(11);
  });

  it("says received and never seen when she tells it not to", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    bea.session.setTellSeen(false);
    expect(bea.state().tellSeen).toBe(false);
    bea.session.setReading(true);
    ann.session.say("Seen, and not said");
    bea.ring();
    expect(newest(ann)).toMatchObject({ stage: "received", seen: [] });
    // Turned back on, it is of what she sees from then: not of what she had kept to herself.
    bea.session.setTellSeen(true);
    bea.ring();
    expect(newest(ann)!.seen).toEqual([]);
    ann.session.say("Seen, and said");
    bea.ring();
    expect(newest(ann)!.seen).toEqual(["Bea"]);
  });

  it("is between the two for a private message: the third cannot open the receipt", async () => {
    const { pages, wire } = await roomOf("Ann", "Bea", "Cam");
    const [ann, bea, cam] = pages as [Page, Page, Page];
    await talkWith(ann, bea.id);
    ann.session.say("Only for you", bea.id);
    expect(newest(ann, bea.id)).toMatchObject({ stage: "sent", total: 1 });
    await vi.waitFor(() => expect(bea.state().unread).toBe(1));
    const before = wire.length;
    bea.ring();
    await vi.waitFor(() => expect(newest(ann, bea.id)).toMatchObject({ stage: "received" }));
    const receipt = JSON.parse(wire[before]!) as Record<string, unknown>;
    expect(Object.keys(receipt).sort()).toEqual(["ct", "n", "to", "v"]);
    expect(wire[before]).not.toContain(ann.state().talks[0]!.messages[0]!.id);
    expect(cam.state()).toMatchObject({ talks: [], unread: 0 });
    bea.session.openTalk(ann.id);
    bea.session.setReading(true);
    bea.ring();
    await vi.waitFor(() => expect(newest(ann, bea.id)).toMatchObject({ stage: "seen" }));
    // A receipt is no message: it opened no conversation, and made nothing unread.
    expect(ann.state().talks).toHaveLength(1);
    expect(ann.state().unread).toBe(0);
  });

  it("waits with the message for a link that is down, and goes when it is back", async () => {
    const { pages, wire, meet } = await roomOf("Ann", "Bea");
    const [ann] = pages as [Page, Page];
    ann.session.setLink(false);
    ann.session.setPeople([]);
    ann.session.say("One");
    ann.session.say("Two");
    expect(wire).toEqual([]);
    expect(newest(ann)).toMatchObject({ stage: "waiting" });
    ann.session.setLink(true);
    expect(wire.map((frame) => (JSON.parse(frame) as ChatMessage).text)).toEqual(["One", "Two"]);
    expect(newest(ann)).toMatchObject({ stage: "sent" });
    ann.session.setLink(true);
    expect(wire, "sent once").toHaveLength(2);
    meet();
    expect(newest(ann)).toMatchObject({ total: 1, missing: ["Bea"] });
  });

  it("is for those met just after it, when she wrote before the room had answered", async () => {
    const { pages, meet } = await roomOf("Ann", "Bea");
    const [ann] = pages as [Page, Page];
    ann.session.setLink(false);
    ann.session.setPeople([]);
    ann.session.setLink(true);
    ann.session.say("Anyone?");
    meet();
    expect(newest(ann)).toMatchObject({ total: 1, missing: ["Bea"] });
  });

  it("is not for who joined after it, nor for who is met once the room has answered", async () => {
    const { pages, meet } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    ann.session.setLink(false);
    ann.session.setPeople([]);
    ann.session.setLink(true);
    ann.session.say("Anyone?");
    // Bea comes in only now, and is told of it as of the past.
    meet();
    ann.session.joined(bea.id, true);
    expect(newest(ann)).toMatchObject({ total: 0, later: true });
    ann.ring();
    ann.session.setPeople([
      { id: bea.id, name: "Bea", color: "#1971c2", tells: true },
      { id: "user_dan", name: "Dan", color: "#1971c2", tells: true },
    ]);
    expect(newest(ann)).toMatchObject({ total: 0 });
  });

  it("is said more seldom in a crowded room", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    const crowd = Array.from({ length: 39 }, (_, i) => ({
      id: `user_${i}`,
      name: `P${i}`,
      color: "#1971c2",
      tells: true,
    }));
    bea.session.setPeople([{ id: ann.id, name: "Ann", color: "#1971c2", tells: true }, ...crowd]);
    bea.session.setReading(true);
    ann.session.say("Hello, all forty");
    expect(bea.waits()).toEqual([5_000]);
  });

  it("is not said to a page that would not know what it is", async () => {
    const { pages, wire } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    bea.session.setPeople([{ id: ann.id, name: "Ann", color: "#1971c2", tells: false }]);
    ann.session.say("From an older page");
    bea.ring();
    expect(wire).toHaveLength(1);
  });

  it("is nothing for a message she did not send, whatever its id and whoever signs it", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    for (const id of ["toString", "constructor", "__proto__"]) {
      expect(ann.state().senders.get(id)).toBeUndefined();
      ann.session.hear(
        { id, author: "tab-of-Ann", name: "Ann", color: "#000000", text: id, at: 1 },
        bea.id,
      );
      expect(ann.state().messages.some((message) => message.id === id)).toBe(true);
      expect(ann.state().deliveries.get(id)).toBeUndefined();
      expect(ann.state().senders.get(id)).toBe(bea.id);
    }
  });

  it("drops a receipt that is junk, and what is told of others' messages", async () => {
    const { pages } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    ann.session.say("Hello");
    const before = ann.state();
    for (const raw of [
      { got: 1, seen: [] },
      { got: ["nothing"], seen: ["nothing"] },
    ]) {
      ann.session.hear(raw, bea.id);
    }
    expect(ann.state().messages).toBe(before.messages);
    expect(newest(ann)).toMatchObject({ stage: "sent" });
  });
});
