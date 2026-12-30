import { PageSession, fromBase64Url } from "@hydrawn/ai-link/transport";
import { describe, expect, it } from "vitest";
import { inClear, unsealed } from "../../../test/inClear.ts";
import { channelId, newKeys, pairKey, pairing, readCode } from "./remoteCode.ts";
import { MAX_PHONES } from "./remoteRules.ts";
import { PHONE_KEY } from "./remotePhone.ts";
import { Tab, World, settled, shown, until, type Seen } from "../../../test/remoteWorld.ts";

/** The big screen's end and the phone's, against each other over the real relay. */

describe("pairing", () => {
  it("a phone scans, its number is typed, and it is the remote", async () => {
    const world = new World();
    const phone = world.scan(await world.code());
    const digits = await world.digits(phone);
    expect(digits).toMatch(/^[1-9][0-9]$/);
    expect(world.state.phone).toBeNull();

    expect(world.host.choose(digits)).toBe(true);
    await until("the remote", () => phone.now().at === "remote");
    expect(shown(phone)).toEqual({ slide: "1/3", note: "one", ready: true, link: "on" });
    expect(world.state).toEqual({ code: { at: "chosen" }, phone: "here" });

    phone.phone.press("next");
    await until("the slide to move", () => shown(phone).slide === "2/3");
    expect(shown(phone).note).toBe("two");
    expect(world.ran).toEqual(["next"]);
    expect(phone.buzzes).toEqual(["moved"]);
  });

  const lost: [string, (seen: Seen) => boolean][] = [
    ["the phone's hello", (seen) => seen.from === "phone" && seen.kind === "hello"],
    ["the big screen's ready", (seen) => seen.from === "screen" && seen.kind === "ready"],
    ["the phone's first here", (seen) => seen.from === "phone" && seen.kind === "data"],
    ["the number", (seen) => seen.from === "screen" && seen.kind === "data"],
  ];
  it.each(lost)("comes through when %s is lost", async (_what, which) => {
    const world = new World();
    let gone = 0;
    world.lose = (seen) => which(seen) && gone++ === 0;
    const phone = world.scan(await world.code());
    await world.pass(7_000);
    expect(gone).toBeGreaterThan(0);
    world.host.choose(await world.digits(phone));
    await until("the remote", () => phone.now().at === "remote");
  });

  it("says nobody answers when nobody does, and goes on trying", async () => {
    const world = new World();
    const link = await world.code();
    world.lose = () => true;
    const phone = world.scan(link);
    await world.pass(7_000);
    expect(phone.now()).toEqual({ at: "connecting" });
    await world.pass(2_000);
    expect(phone.now()).toEqual({ at: "nobody", known: false });
    world.lose = () => false;
    await world.pass(6_000);
    expect(phone.now().at).toBe("number");
  });

  it("a wrong number is said, each time, and chooses nobody", async () => {
    const world = new World();
    const phone = world.scan(await world.code());
    const right = await world.digits(phone);
    const wrong = right === "74" ? "75" : "74";
    expect(world.host.choose(wrong)).toBe(false);
    expect(world.state.code).toMatchObject({ at: "open", wrong: { digits: wrong, times: 1 } });
    world.host.choose(wrong);
    expect(world.state.code).toMatchObject({ wrong: { digits: wrong, times: 2 } });
    expect(world.state.phone).toBeNull();
    expect(phone.now().at).toBe("number");
  });
});

describe("somebody else in the room", () => {
  it("scans first, and the presenter's phone is still the one chosen", async () => {
    const world = new World();
    const link = await world.code();
    const stranger = world.scan(link);
    const theirs = await world.digits(stranger);
    const mine = world.scan(link);
    const own = await world.digits(mine);
    expect(own).not.toBe(theirs);

    world.host.choose(own);
    await until("the remote", () => mine.now().at === "remote");
    await until("the stranger told", () => stranger.now().at === "over");
    expect(stranger.now()).toEqual({ at: "over", why: "taken" });
  });

  it("a phone that was not chosen presses nothing, whatever it sends", async () => {
    const world = new World();
    const link = await world.code();
    const his = await world.raw(link);
    await his.say({ t: "here", n: 1 });
    const number = his.heard.at(-1);
    expect(number).toMatchObject({ t: "number", did: 1 });
    // Before the choice: answered with his number again, and that is all.
    await his.say({ t: "do", n: 2, seen: 1, since: 0, act: "next" });
    await his.say({ t: "do", n: 3, seen: 1, since: 0, act: "exit" });
    expect(his.heard.at(-1)).toEqual({ ...number, did: 3 });

    const phone = world.scan(link);
    world.host.choose(await world.digits(phone));
    await until("the remote", () => phone.now().at === "remote");
    await until("him told", () => his.heard.at(-1)?.t === "over");
    const told = his.heard.length;
    await his.say({ t: "do", n: 4, seen: 1, since: 0, act: "next" });
    await his.say({ t: "do", n: 5, seen: 1, since: 0, act: "exit" });
    expect(his.heard.slice(told)).toEqual([
      { t: "over", why: "taken" },
      { t: "over", why: "taken" },
    ]);
    expect(world.ran).toEqual([]);
    expect(shown(phone)).toMatchObject({ slide: "1/3", ready: true });
  });

  it("a phone that was replaced presses nothing any more", async () => {
    const world = new World();
    const old = await world.raw(await world.code());
    await old.say({ t: "here", n: 1 });
    const number = old.heard.at(-1);
    world.host.choose(number?.t === "number" ? number.digits : "");
    await until("it is the remote", () => old.heard.at(-1)?.t === "at");
    const press = async (n: number, act: "next" | "exit"): Promise<void> => {
      const at = old.heard.filter((each) => each.t === "at").at(-1);
      await old.say({ t: "do", n, seen: at?.t === "at" ? at.s : 0, since: 0, act });
    };
    // The same press, while it is the remote, is one that counts.
    await press(2, "next");
    expect(world.ran).toEqual(["next"]);

    const phone = world.scan(await world.code());
    world.host.choose(await world.digits(phone));
    await until("the remote", () => phone.now().at === "remote");
    await until("the old one told", () => old.heard.at(-1)?.t === "over");
    expect(old.heard.at(-1)).toEqual({ t: "over", why: "replaced" });
    await press(3, "next");
    await press(4, "exit");
    expect(world.ran).toEqual(["next"]);
  });

  it("a phone that never proved itself has no number to be typed", async () => {
    const world = new World();
    const his = await world.raw(await world.code());
    expect(his.heard).toEqual([]);
    expect(world.state.code).toMatchObject({ at: "open", waiting: 0 });
    for (let at = 10; at < 100; at += 1) expect(world.host.choose(String(at))).toBe(false);
    await his.say({ t: "here", n: 1 });
    expect(world.state.code).toMatchObject({ at: "open", waiting: 1 });
  });

  it("the card is told how many phones wait", async () => {
    const world = new World();
    const link = await world.code();
    await world.digits(world.scan(link));
    await settled(world.wire);
    expect(world.state.code).toMatchObject({ waiting: 1 });
    await world.digits(world.scan(link));
    await settled(world.wire);
    expect(world.state.code).toMatchObject({ waiting: 2 });
  });

  it("a hello copied under made-up names takes no phone's place", async () => {
    const world = new World();
    const link = await world.code();
    const first = world.scan(link);
    await world.digits(first);
    const { frame } = world.wire.published.find(
      (each) => (each.frame.payload as { f: { k: string } }).f.k === "hello",
    )!;
    const stranger = world.wire.stranger();
    for (let i = 0; i < MAX_PHONES; i += 1) {
      const payload = { ...(frame.payload as object), p: (await newKeys()).point };
      stranger.send(JSON.stringify({ ...frame, payload }));
      await world.pass(1_000, 1_000);
    }
    await world.digits(world.scan(link));
    expect(world.state.code).toMatchObject({ at: "open", crowded: false });
  });

  it("four new phones a second are looked at, and the fifth when it asks again", async () => {
    const world = new World();
    const link = await world.code();
    const phones = Array.from({ length: 5 }, () => world.scan(link));
    const waiting = (): number => phones.filter((each) => each.now().at === "number").length;
    await until("four numbers", () => waiting() === 4);
    await settled(world.wire);
    expect(waiting()).toBe(4);
    await world.pass(3_000);
    expect(waiting()).toBe(5);
  });

  it("who knows the code and hears every frame reads nothing, and presses nothing", async () => {
    const world = new World();
    world.notes = ["a secret sentence", "two", "three"];
    world.show = { ...world.show, note: world.notes[0]! };
    const stranger = world.wire.stranger();
    const heard: string[] = [];
    stranger.onmessage = ({ data }) => heard.push(String(data));
    const link = await world.code();
    const phone = world.scan(link);
    world.host.choose(await world.digits(phone));
    await until("the remote", () => shown(phone).ready);
    phone.phone.press("next");
    await until("the slide to move", () => shown(phone).slide === "2/3");
    await settled(world.wire);

    const all = world.wire.published.map(({ frame }) => inClear(JSON.stringify(frame))).join("\n");
    expect(heard.length).toBeGreaterThan(5);
    const words = ["secret", "digits", '"next"', '"index"', '"note"'];
    for (const word of words) expect(all, word).not.toContain(word);
    // They would be found, were they there: the same frames with nothing sealed.
    const open = [
      { t: "note", text: world.notes[0] },
      { t: "number", did: 1, digits: "42" },
      { t: "do", act: "next" },
      { t: "at", index: 0 },
    ].map((message) => inClear(unsealed(message)));
    for (const word of words) expect(open.join("\n"), word).toContain(word);

    // With keys of his own, the code, and the name the phone goes by: no hello of its opens,
    // and what opens a hello is what every other key is made from.
    const [his, theirs] = [await newKeys(), world.seen[0]!.phone];
    const screen = readCode(new URL(link).hash)!;
    const key = await pairKey(his.privateKey, screen, { screen, phone: theirs });
    const id = await channelId(screen);
    const hellos = world.wire.published
      .map(({ frame }) => (frame.payload as { f: { k: string } }).f)
      .filter(({ k }) => k === "hello");
    expect(hellos.length).toBeGreaterThan(0);
    const kept = JSON.parse(phone.tab.getItem(PHONE_KEY)!) as { key: string };
    const own = pairing("", id, fromBase64Url(kept.key)!);
    for (const hello of hellos) {
      expect(await new PageSession(pairing("", id, key)).receive(hello, 0)).toBeNull();
      expect(await new PageSession(own).receive(hello, 0)).toMatchObject({ kind: "hello" });
    }

    // Every frame there was, again, from him.
    const before = { ran: [...world.ran], slide: shown(phone).slide };
    for (const { frame } of [...world.wire.published]) stranger.send(JSON.stringify(frame));
    await settled(world.wire);
    expect(world.ran).toEqual(before.ran);
    await world.pass(6_000);
    phone.phone.press("next");
    await until("the remote to go on", () => shown(phone).slide === "3/3");
    expect(world.ran).toEqual(["next", "next"]);
  });

  it("comes with the code after it was used, and is answered nothing", async () => {
    const world = new World();
    const link = await world.code();
    const phone = world.scan(link);
    world.host.choose(await world.digits(phone));
    await until("the remote", () => phone.now().at === "remote");
    const later = world.scan(link);
    await world.pass(9_000);
    expect(later.now()).toEqual({ at: "nobody", known: false });
    expect(shown(phone).ready).toBe(true);
  });

  it("eight phones are answered and no more, and the card says so", async () => {
    const world = new World();
    const link = await world.code();
    const phones = [];
    expect(MAX_PHONES).toBe(8);
    for (let i = 0; i < MAX_PHONES + 1; i += 1) {
      phones.push(world.scan(link));
      if (i % 4 === 3) await world.pass(1_000, 1_000);
    }
    await world.pass(12_000);
    const numbers = phones.map((each) => {
      const now = each.now();
      return now.at === "number" ? now.digits : null;
    });
    const given = numbers.filter((each) => each !== null);
    expect(given).toHaveLength(MAX_PHONES);
    expect(new Set(given).size).toBe(MAX_PHONES);
    expect(world.state.code).toMatchObject({ at: "open", crowded: true, waiting: MAX_PHONES });
  }, 30_000);
});

describe("when things close", () => {
  it("an unused code after three minutes: no socket, no answer, and the card says so", async () => {
    const world = new World();
    const link = await world.code();
    await world.pass(179_000, 10_000);
    expect(world.open).toBe(1);
    await world.pass(2_000);
    expect(world.state.code).toEqual({ at: "expired" });
    expect(world.open).toBe(0);
    const phone = world.scan(link);
    await world.pass(9_000);
    expect(phone.now().at).toBe("nobody");
  });

  it("an unused code with its card, or with its show", async () => {
    const world = new World();
    const waiting = world.scan(await world.code());
    await world.digits(waiting);
    world.host.closeCode();
    await until("the phone told", () => waiting.now().at === "over");
    // It never was the remote: it is not told that it was disconnected.
    expect(waiting.now()).toEqual({ at: "over", why: "unused" });
    await settled(world.wire);
    expect(world.state.code).toBeNull();
    expect(world.open).toBe(0);

    await world.code();
    world.end();
    await settled(world.wire);
    expect(world.state.code).toBeNull();
    expect(world.open).toBe(0);
  });

  it("a card closed while its code was still being made leaves no socket behind", async () => {
    const world = new World();
    const making = world.host.newCode();
    world.host.closeCode();
    await making;
    await settled(world.wire);
    expect(world.state.code).toBeNull();
    expect(world.open).toBe(0);
  });

  it("a pairing two minutes after its show, and not during it", async () => {
    const world = new World();
    const phone = await world.paired();
    await world.pass(10 * 60_000, 20_000);
    expect(shown(phone).slide).toBe("1/3");
    world.end();
    await until("the end", () => (phone.now() as { show?: string }).show === "off");
    expect(phone.now()).toMatchObject({ at: "remote", show: "off", ready: false });
    await world.pass(115_000, 5_000);
    expect(phone.now().at).toBe("remote");
    await world.pass(10_000);
    expect(phone.now()).toEqual({ at: "over", why: "ended" });
    expect(world.state.phone).toBeNull();
    expect(world.open).toBe(0);
  });

  it("a video made after the show gives the pairing no more time", async () => {
    const world = new World();
    const phone = await world.paired();
    world.end();
    await world.pass(60_000, 5_000);
    world.film(true);
    await world.pass(50_000, 5_000);
    expect(world.state.phone).toBe("here");
    await world.pass(15_000, 5_000);
    expect(phone.now()).toEqual({ at: "over", why: "ended" });
    expect(world.state.phone).toBeNull();
    world.film(false);
    expect(world.state.phone).toBeNull();
  });

  it("a second show within the two minutes needs no scan", async () => {
    const world = new World();
    const phone = await world.paired();
    world.end();
    await world.pass(60_000, 5_000);
    world.present();
    await world.pass(5 * 60_000, 10_000);
    expect(shown(phone)).toMatchObject({ slide: "1/3", ready: true });
    phone.phone.press("next");
    await until("the slide to move", () => shown(phone).slide === "2/3");
  });

  it("a pairing whose phone has said nothing for thirty minutes", async () => {
    const world = new World();
    const phone = await world.paired();
    phone.see(false);
    await world.pass(29 * 60_000, 30_000);
    expect(world.state.phone).toBe("quiet");
    await world.pass(2 * 60_000, 30_000);
    expect(world.state.phone).toBeNull();
    expect(phone.now()).toEqual({ at: "over", why: "ended" });
  });

  it("by hand, and by the phone that takes its place", async () => {
    const world = new World();
    const first = await world.paired();
    const second = world.scan(await world.code());
    const digits = await world.digits(second);
    // The first works until the second is chosen.
    first.phone.press("next");
    await until("the slide to move", () => shown(first).slide === "2/3");
    world.host.choose(digits);
    await until("the first told", () => first.now().at === "over");
    expect(first.now()).toEqual({ at: "over", why: "replaced" });
    await until("the second", () => second.now().at === "remote");

    world.host.disconnect();
    await until("the second told", () => second.now().at === "over");
    expect(second.now()).toEqual({ at: "over", why: "closed" });
    await settled(world.wire);
    expect(world.open).toBe(0);
    expect(world.state.phone).toBeNull();
  });
});

describe("a frame that is lost", () => {
  it.each([
    ["the `at` of a key pressed on the computer", "screen"],
    ["the press", "phone"],
  ])("%s: the phone is right again without a scan", async (_what, from) => {
    const world = new World();
    const phone = await world.paired();
    let gone = 0;
    world.lose = (seen) => seen.from === from && seen.kind === "data" && gone++ === 0;
    if (from === "screen") world.go(1);
    else phone.phone.press("next");
    await settled(world.wire);
    expect(gone).toBeGreaterThan(0);
    expect(shown(phone).slide).toBe("1/3");
    await world.pass(12_000);
    expect(shown(phone)).toMatchObject({
      slide: from === "screen" ? "2/3" : "1/3",
      ready: true,
    });
    phone.phone.press("next");
    await until("the next press", () => world.ran.length > 0);
    // Never the lost one as well.
    expect(world.ran).toEqual(["next"]);
  });

  it("the longest notes there can be arrive whole, whatever they are made of", async () => {
    const world = new World();
    world.notes = ["one", "\u0001".repeat(10_000), "three"];
    const phone = await world.paired();
    phone.phone.press("next");
    await until("the slide to move", () => shown(phone).slide === "2/3");
    expect(shown(phone).note).toBe(world.notes[1]);
  });
});

describe("a press", () => {
  it("while disconnected is never sent, then or later", async () => {
    const world = new World();
    const phone = await world.paired();
    world.lose = () => true;
    world.wire.live.forEach((socket) => world.wire.drop(socket));
    await settled(world.wire);
    expect(shown(phone)).toMatchObject({ slide: "1/3", ready: false });
    phone.phone.press("next");
    phone.phone.press("next");
    world.lose = () => false;
    await world.pass(12_000);
    expect(shown(phone)).toMatchObject({ slide: "1/3", ready: true, link: "on" });
    expect(world.ran).toEqual([]);
  });

  it("with the buttons off sends nothing at all", async () => {
    const world = new World();
    const phone = await world.paired();
    const sent = (): number =>
      world.seen.filter((each) => each.from === "phone" && each.kind === "data").length;
    // Not answered for a second and a half, its session still up.
    world.hold = (seen) => seen.from === "phone";
    phone.phone.press("next");
    await world.pass(2_000);
    expect(shown(phone)).toMatchObject({ link: "lost", ready: false });
    let before = sent();
    phone.phone.press("next");
    await settled(world.wire);
    expect(sent()).toBe(before);
    world.release();
    await settled(world.wire);

    // And with the show over.
    world.end();
    await until("the end", () => (phone.now() as { show?: string }).show === "off");
    before = sent();
    phone.phone.press("next");
    await settled(world.wire);
    expect(sent()).toBe(before);
  });

  it("is dropped, and said to be, when it was twenty seconds on its way", async () => {
    const world = new World();
    const phone = await world.paired();
    world.hold = (seen) => seen.from === "phone";
    phone.phone.press("next");
    phone.phone.press("next");
    await settled(world.wire);
    // The network alone is slow here: the phone's own clock is let past with nothing on it.
    world.clock.advance(3_900);
    await settled(world.wire);
    world.release();
    await settled(world.wire);
    expect(world.ran).toEqual([]);
    expect(phone.now()).toMatchObject({ at: "remote", index: 0, late: "slow" });

    world.hold = (seen) => seen.from === "phone";
    await world.pass(6_000);
    phone.phone.press("next");
    await world.pass(20_000);
    world.release();
    await world.pass(12_000);
    expect(world.ran).toEqual([]);
    phone.phone.press("next");
    await until("one in time", () => world.ran.length === 1);
  });

  it("on the last slide is answered, and buzzes that nothing moved", async () => {
    const world = new World();
    const phone = await world.paired();
    world.go(2);
    await until("the last slide", () => shown(phone).slide === "3/3");
    phone.phone.press("next");
    await until("the answer", () => phone.buzzes.includes("stayed"));
    expect(shown(phone).slide).toBe("3/3");
  });

  it("runs nothing while a video is being made", async () => {
    const world = new World();
    const phone = await world.paired();
    world.show = { ...world.show, show: "busy" };
    // The press is on its way when the video starts: the phone does not know yet.
    phone.phone.press("next");
    await settled(world.wire);
    expect(world.ran).toEqual([]);
    expect(phone.now()).toMatchObject({ at: "remote", show: "busy", ready: false });
  });

  it("of `End` ends the show", async () => {
    const world = new World();
    const phone = await world.paired();
    phone.phone.press("exit");
    await until("the end", () => (phone.now() as { show?: string }).show === "off");
    expect(world.ran).toEqual(["exit"]);
  });
});

describe("one end gone", () => {
  it("either socket dropped: the phone shows the true slide again", async () => {
    const world = new World();
    const phone = await world.paired();
    for (const at of [0, 1]) {
      world.wire.drop(world.wire.live[at]!);
      world.go(at + 1);
      await world.pass(12_000);
      expect(shown(phone)).toMatchObject({ slide: `${at + 2}/3`, ready: true });
    }
  });

  it("the big screen gone for good: said after ten seconds, still tried, given up at last", async () => {
    const world = new World();
    const phone = await world.paired();
    world.lose = (seen) => seen.from === "screen";
    await world.pass(7_000);
    expect(shown(phone)).toMatchObject({ ready: false, link: "lost" });
    await world.pass(11_000);
    expect(shown(phone)).toMatchObject({ slide: "1/3", ready: false, link: "gone" });
    const before = world.seen.length;
    await world.pass(15_000);
    expect(world.seen.length).toBeGreaterThan(before);
    // Its screen is let sleep after two minutes of that, and not before.
    expect(phone.now()).toMatchObject({ awake: true });
    await world.pass(100_000, 5_000);
    expect(phone.now()).toMatchObject({ awake: false });
    await world.pass(31 * 60_000, 30_000);
    expect(phone.now()).toEqual({ at: "over", why: "silent" });
  }, 30_000);

  it("the phone's page reloaded: the same number while it waits, the remote once chosen", async () => {
    const world = new World();
    const link = await world.code();
    const tab = new Tab();
    const first = world.scan(link, tab);
    const digits = await world.digits(first);
    first.phone.stop();
    const second = world.scan(link, tab);
    await world.pass(3_000);
    expect(await world.digits(second)).toBe(digits);
    world.host.choose(digits);
    await until("the remote", () => second.now().at === "remote");

    second.phone.stop();
    const third = world.scan(link, tab);
    await world.pass(3_000);
    expect(shown(third)).toMatchObject({ slide: "1/3", ready: true });
    third.phone.press("next");
    await until("the slide to move", () => shown(third).slide === "2/3");

    world.host.disconnect();
    await until("the end", () => third.now().at === "over");
    expect(tab.kept.size).toBe(0);
  });

  it("a reloaded phone whose big screen has gone is told that, not that the code is dead", async () => {
    const world = new World();
    const link = await world.code();
    const tab = new Tab();
    const first = world.scan(link, tab);
    world.host.choose(await world.digits(first));
    await until("the remote", () => first.now().at === "remote");
    first.phone.stop();
    world.lose = () => true;
    const second = world.scan(link, tab);
    await world.pass(9_000);
    expect(second.now()).toEqual({ at: "nobody", known: true });
  });

  it("a phone that was locked asks again before its buttons work", async () => {
    const world = new World();
    const phone = await world.paired();
    phone.see(false);
    await world.pass(60_000, 5_000);
    expect(world.state.phone).toBe("quiet");
    world.go(2);
    await settled(world.wire);
    world.hold = (seen) => seen.from === "phone";
    phone.see(true);
    await settled(world.wire);
    expect(shown(phone).ready).toBe(false);
    world.release();
    await until("the answer", () => shown(phone).ready);
    expect(shown(phone).slide).toBe("3/3");
    expect(world.state.phone).toBe("here");
  });

  it("a phone of another version is told to reload, and drives nothing", async () => {
    const world = new World();
    const link = await world.code();
    const phone = world.scan(link);
    Object.assign(phone.phone, { proto: 2 });
    await until("the word", () => phone.now().at === "over");
    expect(phone.now()).toEqual({ at: "over", why: "update" });
  });
});
