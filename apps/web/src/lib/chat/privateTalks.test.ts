import { afterEach, describe, expect, it, vi } from "vitest";
import { makePageKeys, pairKeyWith, type PageKeys, type PrivateBody } from "./pairKey.ts";
import { PrivateTalks, type Person, type PrivateSelf } from "./privateTalks.ts";

/** Two pages, or three, whose private messages go from hand to hand. */

const secret = new Uint8Array(32).fill(3);

async function self(id: string, keys?: PageKeys | null): Promise<PrivateSelf> {
  return { id, keys: keys === undefined ? await makePageKeys() : keys, slug: "b", secret };
}

function talksOf(me: PrivateSelf, name: string, hearing: (text: string) => void = () => undefined) {
  const sent: { from: string; body: PrivateBody }[] = [];
  const heard: string[] = [];
  const alarms: string[] = [];
  let count = 0;
  const talks = new PrivateTalks({
    author: `author-of-${me.id}`,
    who: () => ({ name, color: "#2f9e44" }),
    now: () => 1_000 + ++count,
    newId: () => `${me.id}-${++count}`,
    send: (body) => sent.push({ from: me.id, body }),
    onChange: () => undefined,
    onSaid: () => undefined,
    onReceipt: () => undefined,
    onHeard: (id, message) => {
      hearing(message.text);
      heard.push(`${id}: ${message.text}`);
    },
    onKeyAlarm: (who, alarm) => alarms.push(`${who}: ${alarm}`),
  });
  talks.begin(me);
  talks.setRoom("up");
  return { talks, sent, heard, alarms, me };
}

const person = (me: PrivateSelf, name: string): Person => ({
  id: me.id,
  name,
  color: "#1971c2",
  chatKey: me.keys?.publicKey ?? null,
});

async function annAndBea() {
  const ann = talksOf(await self("user_ann"), "Ann");
  const bea = talksOf(await self("user_bea"), "Bea");
  ann.talks.setPeople([person(bea.me, "Bea")]);
  bea.talks.setPeople([person(ann.me, "Ann")]);
  const deliver = async (): Promise<void> => {
    await vi.waitFor(() => expect(ann.sent.length + bea.sent.length).toBeGreaterThan(0));
    for (const { from, body } of ann.sent.splice(0)) await bea.talks.hear(from, body);
    for (const { from, body } of bea.sent.splice(0)) await ann.talks.hear(from, body);
  };
  return { ann, bea, deliver };
}

const ready = async (talks: PrivateTalks, id: string): Promise<void> => {
  await vi.waitFor(() => expect(talks.rows().find((row) => row.id === id)?.code).toBeTruthy());
};

afterEach(() => vi.restoreAllMocks());

describe("writing to one person", () => {
  it("is read by that person, under the name the room knows her by", async () => {
    const { ann, bea, deliver } = await annAndBea();
    expect(ann.talks.start("user_bea")).toBe(true);
    await ready(ann.talks, "user_bea");
    expect(ann.talks.say("user_bea", "  The budget is 300. ")).toBe(true);
    await deliver();
    expect(bea.heard).toEqual(["user_ann: The budget is 300."]);
    const [row] = bea.talks.rows();
    expect(row).toMatchObject({ id: "user_ann", name: "Ann", unread: 1, presence: "here" });
    expect(row!.messages).toMatchObject([
      { text: "The budget is 300.", name: "Ann", author: "user_ann", color: "#1971c2" },
    ]);
    // Hers is hers in her own list.
    expect(ann.talks.rows()[0]!.messages).toMatchObject([{ author: "author-of-user_ann" }]);
    expect(ann.talks.rows()[0]!.unread).toBe(0);
    bea.talks.read("user_ann");
    expect(bea.talks.rows()[0]!.unread).toBe(0);
    await ready(bea.talks, "user_ann");
    expect(bea.talks.rows()[0]!.code).toBe(ann.talks.rows()[0]!.code);
  });

  it("keeps the order she wrote in", async () => {
    const { ann, bea, deliver } = await annAndBea();
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    for (const word of ["one", "two", "three"]) ann.talks.say("user_bea", word);
    await vi.waitFor(() => expect(ann.sent).toHaveLength(3));
    expect(ann.sent.map(({ body }) => body.n)).toEqual([0, 1, 2]);
    await deliver();
    expect(bea.heard).toEqual(["user_ann: one", "user_ann: two", "user_ann: three"]);
  });

  it("keeps it though one of them takes longer to seal than the next", async () => {
    const keys = (await makePageKeys())!;
    const slow = {
      ...keys,
      subtle: new Proxy(keys.subtle, {
        get: (subtle, name) => {
          if (name !== "encrypt") {
            const own = subtle[name as keyof SubtleCrypto] as unknown as () => unknown;
            return own.bind(subtle);
          }
          return async (how: AesGcmParams, key: CryptoKey, data: BufferSource) => {
            const first = new Uint8Array(how.iv as ArrayBuffer)[11] === 0;
            if (first) await new Promise((resolve) => setTimeout(resolve, 20));
            return subtle.encrypt(how, key, data);
          };
        },
      }),
    };
    const ann = talksOf(await self("user_ann", slow), "Ann");
    ann.talks.setPeople([person(await self("user_bea"), "Bea")]);
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    for (const word of ["one", "two"]) ann.talks.say("user_bea", word);
    await vi.waitFor(() => expect(ann.sent).toHaveLength(2));
    expect(ann.sent.map(({ body }) => body.n)).toEqual([0, 1]);
  });

  it("sends nothing empty, nothing too long, and nothing to someone it does not know", async () => {
    const { ann } = await annAndBea();
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    expect(ann.talks.say("user_bea", "   ")).toBe(false);
    expect(ann.talks.say("user_bea", "x".repeat(2_001))).toBe(false);
    expect(ann.talks.say("user_nobody", "Hello")).toBe(false);
    expect(ann.talks.start("user_nobody")).toBe(false);
    expect(ann.sent).toEqual([]);
  });

  it("is not for whoever it was not sent to", async () => {
    const { ann, bea } = await annAndBea();
    const cam = talksOf(await self("user_cam"), "Cam");
    cam.talks.setPeople([person(ann.me, "Ann"), person(bea.me, "Bea")]);
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    ann.talks.say("user_bea", "Only for Bea");
    await vi.waitFor(() => expect(ann.sent).toHaveLength(1));
    const { from, body } = ann.sent[0]!;
    await cam.talks.hear(from, body);
    // Nor with the address rewritten to hers.
    await cam.talks.hear(from, { ...body, to: "user_cam" });
    expect(cam.heard).toEqual([]);
    expect(cam.talks.rows()).toEqual([]);
  });

  it("drops what it cannot open, and hears the next one", async () => {
    const { ann, bea, deliver } = await annAndBea();
    await bea.talks.hear("user_ann", {
      v: 1,
      to: "user_bea",
      n: 0,
      ct: "AAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    });
    for (const junk of [null, 3, {}, { v: 1, to: "user_bea" }]) {
      await bea.talks.hear("user_ann", junk);
    }
    expect(bea.talks.rows()).toEqual([]);
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    ann.talks.say("user_bea", "Still here");
    await deliver();
    expect(bea.heard).toEqual(["user_ann: Still here"]);
  });

  it("cleans what was sealed like anything else from outside, and believes no name in it", async () => {
    const bea = talksOf(await self("user_bea"), "Bea");
    const ann = await self("user_ann");
    bea.talks.setPeople([person(ann, "Ann")]);
    const pair = await pairKeyWith(
      { id: ann.id, keys: ann.keys! },
      { id: "user_bea", publicKey: bea.me.keys!.publicKey },
      { slug: "b", secret },
    );
    const forged = {
      id: "m1",
      author: "author-of-user_bea",
      name: "Bea",
      color: "red;background:url(x)",
      text: "x".repeat(5_000),
      at: 9e15,
    };
    await bea.talks.hear("user_ann", await pair!.seal(JSON.stringify(forged)));
    await bea.talks.hear("user_ann", await pair!.seal("not json"));
    await bea.talks.hear("user_ann", await pair!.seal(JSON.stringify({ id: "m2", at: 1 })));
    const [message, ...more] = bea.talks.rows()[0]!.messages;
    expect(more).toEqual([]);
    expect(message).toMatchObject({ author: "user_ann", name: "Ann", color: "#1971c2" });
    expect(message!.text).toHaveLength(2_000);
    expect(message!.at).toBeLessThan(2_000);
  });

  it("waits for the key of someone heard before she was met", async () => {
    // In a crowded room the answer to a join is a moment late, and a message is not.
    const { ann, bea } = await annAndBea();
    const late = talksOf(bea.me, "Bea");
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    ann.talks.say("user_bea", "Welcome");
    await vi.waitFor(() => expect(ann.sent).toHaveLength(1));
    await late.talks.hear("user_ann", ann.sent[0]!.body);
    // What two others say to each other meanwhile takes no place of hers.
    for (let n = 0; n < 100; n++) {
      await late.talks.hear("user_cam", { v: 1, to: "user_dan", n, ct: "AAAA" });
    }
    expect(late.heard).toEqual([]);
    late.talks.setPeople([person(ann.me, "Ann")]);
    await vi.waitFor(() => expect(late.heard).toEqual(["user_ann: Welcome"]));
  });
});

describe("what is held to", () => {
  it("one key for each person, made once: made again, its count would start again", async () => {
    const keys = (await makePageKeys())!;
    let derived = 0;
    const subtle = new Proxy(keys.subtle, {
      get: (real, name) => {
        if (name === "deriveKey") derived += 1;
        return (real[name as keyof SubtleCrypto] as unknown as () => unknown).bind(real);
      },
    });
    const ann = talksOf(await self("user_ann"), "Ann");
    const bea = talksOf(await self("user_bea", { ...keys, subtle }), "Bea");
    ann.talks.setPeople([person(bea.me, "Bea")]);
    bea.talks.setPeople([person(ann.me, "Ann")]);
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    for (const word of ["one", "two"]) ann.talks.say("user_bea", word);
    await vi.waitFor(() => expect(ann.sent).toHaveLength(2));
    // Heard, written to, heard again, and the first said again by somebody.
    await bea.talks.hear("user_ann", ann.sent[0]!.body);
    await ready(bea.talks, "user_ann");
    bea.talks.say("user_ann", "back");
    await bea.talks.hear("user_ann", ann.sent[1]!.body);
    await bea.talks.hear("user_ann", ann.sent[0]!.body);
    expect(bea.heard).toEqual(["user_ann: one", "user_ann: two"]);
    expect(derived).toBe(1);
  });

  it("the last 32 of what comes from somebody not met yet, and no more", async () => {
    const { ann, bea } = await annAndBea();
    const late = talksOf(bea.me, "Bea");
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    for (let i = 0; i < 40; i += 1) ann.talks.say("user_bea", `word ${i}`);
    await vi.waitFor(() => expect(ann.sent).toHaveLength(40));
    for (const { from, body } of ann.sent) await late.talks.hear(from, body);
    late.talks.setPeople([person(ann.me, "Ann")]);
    await vi.waitFor(() => expect(late.heard.at(-1)).toBe("user_ann: word 39"));
    expect(late.heard).toHaveLength(32);
    expect(late.heard[0]).toBe("user_ann: word 8");
  });

  it("the conversation, though something failed over one of its messages", async () => {
    const { ann, bea } = await annAndBea();
    const failing = talksOf(bea.me, "Bea", (text) => {
      if (text === "one") throw new Error("the page could not show it");
    });
    failing.talks.setPeople([person(ann.me, "Ann")]);
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    for (const word of ["one", "two"]) ann.talks.say("user_bea", word);
    await vi.waitFor(() => expect(ann.sent).toHaveLength(2));
    for (const { from, body } of ann.sent) await failing.talks.hear(from, body);
    expect(failing.heard).toEqual(["user_ann: two"]);
  });
});

describe("who can be written to", () => {
  it("is whoever announced a key, and says why the others cannot be", async () => {
    const ann = talksOf(await self("user_ann"), "Ann");
    const bea = await self("user_bea");
    const old: Person = { id: "user_old", name: "Old", color: "#000000", chatKey: null };
    const met: Person = { id: "user_met", name: "Met", color: "#000000" };
    const echo: Person = { ...old, id: "user_echo", chatKey: ann.me.keys!.publicKey };
    ann.talks.setPeople([person(bea, "Bea"), old, met, echo]);
    expect(ann.talks.people().map(({ id, privately }) => [id, privately])).toEqual([
      ["user_bea", "yes"],
      ["user_old", "no"],
      ["user_met", "asking"],
      ["user_echo", "no"],
    ]);
    expect(ann.talks.start("user_old")).toBe(false);
    expect(ann.talks.start("user_met")).toBe(false);
  });

  it("is nobody from a page that has no key itself", async () => {
    const ann = talksOf(await self("user_ann", null), "Ann");
    ann.talks.setPeople([person(await self("user_bea"), "Bea")]);
    expect(ann.talks.able).toBe(false);
    expect(ann.talks.start("user_bea")).toBe(false);
    expect(ann.talks.people()[0]!.privately).toBe("no");
  });

  it("finds a key that is no point of the curve out, and says she cannot be written to", async () => {
    const ann = talksOf(await self("user_ann"), "Ann");
    const bad = (await self("user_bea")).keys!.publicKey;
    // The last byte of y: the characters are right and the point is nowhere.
    const flipped = bad.slice(0, -2) + (bad.at(-2) === "A" ? "B" : "A") + bad.slice(-1);
    ann.talks.setPeople([{ id: "user_bea", name: "Bea", color: "#000000", chatKey: flipped }]);
    ann.talks.start("user_bea");
    await vi.waitFor(() => expect(ann.talks.rows()[0]!.presence).toBe("cannot"));
    expect(ann.talks.say("user_bea", "Hello")).toBe(false);
    expect(ann.talks.people()[0]!.privately).toBe("no");
  });
});

describe("a key that changes", () => {
  it("is not believed: the first is kept, and it is said once and stays said", async () => {
    const { ann, bea, deliver } = await annAndBea();
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    const eve = await self("user_eve");
    const forged = { ...person(bea.me, "Bea"), chatKey: eve.keys!.publicKey };
    ann.talks.setPeople([forged]);
    ann.talks.setPeople([person(bea.me, "Bea")]);
    ann.talks.setPeople([forged]);
    expect(ann.alarms).toEqual(["Bea: another"]);
    expect(ann.talks.rows()[0]!.alarm).toBe("another");
    ann.talks.say("user_bea", "Sealed for the first key");
    await deliver();
    expect(bea.heard).toEqual(["user_ann: Sealed for the first key"]);
  });

  it("is not believed either when nothing was said to her yet", async () => {
    const { ann, bea, deliver } = await annAndBea();
    const eve = await self("user_eve");
    ann.talks.setPeople([{ ...person(bea.me, "Bea"), chatKey: eve.keys!.publicKey }]);
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    ann.talks.say("user_bea", "For the first");
    await deliver();
    expect(bea.heard).toEqual(["user_ann: For the first"]);
  });

  it("is not a change when she comes back with the same, or is known from a cursor alone", async () => {
    const { ann, bea } = await annAndBea();
    ann.talks.setPeople([{ ...person(bea.me, "Bea"), chatKey: undefined }]);
    expect(ann.talks.people()[0]!.privately).toBe("yes");
    ann.talks.setPeople([]);
    ann.talks.setPeople([person(bea.me, "Bea")]);
    expect(ann.alarms).toEqual([]);
  });

  it("is one when a page with a key is said to have none: nothing more is written to it", async () => {
    // Eve spoke for Dan before Dan, whose page has no key, could say so.
    const ann = talksOf(await self("user_ann"), "Ann");
    const eve = await self("user_eve");
    const forged = { ...person(eve, "Dan"), id: "user_dan" };
    ann.talks.setPeople([forged]);
    ann.talks.start("user_dan");
    await ready(ann.talks, "user_dan");
    ann.talks.setPeople([{ ...forged, chatKey: null }]);
    expect(ann.alarms).toEqual(["Dan: none"]);
    expect(ann.talks.people()[0]).toMatchObject({ privately: "no", alarm: "none" });
    expect(ann.talks.rows()[0]).toMatchObject({ presence: "cannot", alarm: "none" });
    expect(ann.talks.say("user_dan", "For Dan only")).toBe(false);
    // Saying the first again takes nothing back, and is not said again.
    ann.talks.setPeople([forged]);
    expect(ann.talks.say("user_dan", "For Dan only")).toBe(false);
    expect(ann.alarms).toHaveLength(1);
    expect(ann.sent).toEqual([]);
  });

  it("is one when a page said to have none is given a key, or is handed her own", async () => {
    const ann = talksOf(await self("user_ann"), "Ann");
    const eve = await self("user_eve");
    const dan: Person = { id: "user_dan", name: "Dan", color: "#000000", chatKey: null };
    const cam: Person = { ...person(await self("user_cam"), "Cam") };
    ann.talks.setPeople([dan, cam]);
    ann.talks.setPeople([
      { ...dan, chatKey: eve.keys!.publicKey },
      { ...cam, chatKey: ann.me.keys!.publicKey },
    ]);
    expect(ann.alarms).toEqual(["Dan: none", "Cam: none"]);
    expect(ann.talks.start("user_dan")).toBe(false);
    expect(ann.talks.start("user_cam")).toBe(false);
  });

  it("is worse when after another key there is none: said again, and nothing more is written", async () => {
    const { ann, bea } = await annAndBea();
    const eve = await self("user_eve");
    ann.talks.setPeople([{ ...person(bea.me, "Bea"), chatKey: eve.keys!.publicKey }]);
    expect(ann.talks.people()[0]!.privately).toBe("yes");
    ann.talks.setPeople([{ ...person(bea.me, "Bea"), chatKey: null }]);
    expect(ann.alarms).toEqual(["Bea: another", "Bea: none"]);
    expect(ann.talks.people()[0]).toMatchObject({ privately: "no", alarm: "none" });
  });

  it("is said under the name she was known by, and not the forger's word for her", async () => {
    const { ann, bea } = await annAndBea();
    const eve = await self("user_eve");
    ann.talks.setPeople([{ ...person(bea.me, "Mum"), chatKey: eve.keys!.publicKey }]);
    expect(ann.alarms).toEqual(["Bea: another"]);
  });
});

it("says what somebody was called when the conversation began, once they are called otherwise", async () => {
  const { ann, bea } = await annAndBea();
  ann.talks.start("user_bea");
  expect(ann.talks.rows()[0]).toMatchObject({ name: "Bea", was: null });
  // Bea herself, or anybody who sends a presence in her place.
  ann.talks.setPeople([person(bea.me, "Mum")]);
  expect(ann.talks.rows()[0]).toMatchObject({ name: "Mum", was: "Bea", alarm: null });
  ann.talks.setPeople([person(bea.me, "Bea")]);
  expect(ann.talks.rows()[0]!.was).toBeNull();
});

describe("someone leaving", () => {
  it("leaves the conversation to be read, and nothing to be sent", async () => {
    const { ann } = await annAndBea();
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    ann.talks.say("user_bea", "Before you go");
    ann.talks.setPeople([]);
    expect(ann.talks.rows()[0]).toMatchObject({ name: "Bea", presence: "left" });
    expect(ann.talks.rows()[0]!.messages).toHaveLength(1);
    expect(ann.talks.say("user_bea", "Gone?")).toBe(false);
    await vi.waitFor(() => expect(ann.sent).toHaveLength(1));
    ann.talks.tell("user_bea", { got: ["m"], seen: [] });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ann.sent, "nor what was received").toHaveLength(1);
  });

  it("is not what a lost link means, nor a link that has only just come back", async () => {
    const { ann, bea } = await annAndBea();
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    // The live link forgets everybody the moment it is lost.
    ann.talks.setRoom("down");
    ann.talks.setPeople([]);
    expect(ann.talks.rows()[0]!.presence).toBe("link-down");
    expect(ann.talks.say("user_bea", "Into the void")).toBe(false);
    ann.talks.setRoom("settling");
    expect(ann.talks.rows()[0]!.presence).toBe("looking");
    ann.talks.setPeople([person(bea.me, "Bea")]);
    expect(ann.talks.rows()[0]!.presence).toBe("here");
    ann.talks.setPeople([]);
    ann.talks.setRoom("up");
    expect(ann.talks.rows()[0]!.presence).toBe("left");
  });

  it("and coming back in a new page is a new conversation, said to be one", async () => {
    const { ann } = await annAndBea();
    ann.talks.start("user_bea");
    await ready(ann.talks, "user_bea");
    ann.talks.say("user_bea", "Before you go");
    ann.talks.setPeople([]);
    ann.talks.setPeople([person(await self("user_bea2"), "Bea")]);
    ann.talks.start("user_bea2");
    expect(
      ann.talks.rows().map(({ id, messages, presence, renewed }) => ({
        id,
        messages: messages.length,
        presence,
        renewed,
      })),
    ).toEqual([
      { id: "user_bea", messages: 1, presence: "left", renewed: false },
      { id: "user_bea2", messages: 0, presence: "here", renewed: true },
    ]);
  });
});

it("logs nothing, whatever goes wrong", async () => {
  const said = (["log", "warn", "error", "info", "debug"] as const).map((how) =>
    vi.spyOn(console, how).mockImplementation(() => undefined),
  );
  const { ann, bea, deliver } = await annAndBea();
  ann.talks.start("user_bea");
  await ready(ann.talks, "user_bea");
  ann.talks.say("user_bea", "Quiet");
  await deliver();
  await bea.talks.hear("user_ann", { v: 1, to: "user_bea", n: 9, ct: "AAAAAAAAAAAAAAAAAAAAAAAA" });
  for (const spy of said) expect(spy).not.toHaveBeenCalled();
});
