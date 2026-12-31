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
    const page = {
      id: `user_${name.toLowerCase()}`,
      name,
      keys: await makePageKeys(),
      synced: [],
      alarms: [],
    } as unknown as Page;
    page.session = new ChatSession({
      author: `tab-of-${name}`,
      who: () => ({ name, color: "#1971c2" }),
      now: () => ++clock,
      newId: () => `m${++ids}`,
      send: (message) => everyone(page, message),
      sendSync: (to, messages) => page.synced.push({ to, messages }),
      onChange: () => undefined,
      onKeyChanged: (who) => page.alarms.push(who),
      later: () => 1,
      cancel: () => undefined,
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
    expect(ann.state().messages).toEqual([]);
    expect(bea.state().messages).toEqual([]);
  });

  it("are told apart by who can be written to, from the messages too", async () => {
    const { pages, meet } = await roomOf("Ann", "Bea");
    const [ann, bea] = pages as [Page, Page];
    bea.session.say("Hello");
    const [heard] = ann.state().messages;
    expect(ann.state().senders[heard!.id]).toBe(bea.id);
    expect(ann.state().people).toEqual([
      { id: bea.id, name: "Bea", color: "#1971c2", privately: "yes" },
    ]);
    bea.keys = null;
    ann.session.setPeople([]);
    meet();
    expect(ann.state().people[0]!.privately, "the first key is kept").toBe("yes");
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
    expect(ann.alarms).toEqual(["Bea"]);
    expect(ann.state().talks[0]!.keyChanged).toBe(true);
  });
});
