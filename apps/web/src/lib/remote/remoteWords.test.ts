import { describe, expect, it } from "vitest";
import type { PhoneState } from "./remotePhone.ts";
import { clockText, phoneSays, remoteLine } from "./remoteSays.ts";
import { REMOTE_WORDS_EN, REMOTE_WORDS_FR, type RemoteWords } from "./remoteWords.ts";

const LANGUAGES: [string, RemoteWords][] = [
  ["English", REMOTE_WORDS_EN],
  ["French", REMOTE_WORDS_FR],
];

type Remote = Extract<PhoneState, { at: "remote" }>;
const remote: Remote = {
  at: "remote",
  show: "on",
  index: 2,
  count: 12,
  blank: null,
  note: "",
  startedAt: 0,
  until: 112_000,
  link: "on",
  ready: true,
  awake: true,
  late: null,
};

const STATES: Exclude<PhoneState, Remote>[] = [
  { at: "connecting" },
  { at: "nobody", known: false },
  { at: "number", digits: "47" },
  ...(["taken", "closed", "replaced", "ended", "update", "silent", "unused"] as const).map(
    (why) => ({ at: "over", why }) as const,
  ),
];

const LINES: Remote[] = [
  { ...remote, link: "gone", ready: false },
  { ...remote, link: "lost", ready: false },
  { ...remote, show: "off", ready: false },
  { ...remote, show: "busy", ready: false },
  { ...remote, late: "late" },
  { ...remote, late: "slow" },
  { ...remote, blank: "black" },
];

describe.each(LANGUAGES)("in %s", (_name, words) => {
  it("every state has a sentence of its own", () => {
    const said = [
      ...STATES.map((state) => phoneSays(state, words)),
      ...LINES.map((state) => remoteLine(state, words, 0)),
    ];
    for (const sentence of said) expect(sentence).toMatch(/\S.*\S/);
    expect(new Set(said).size).toBe(said.length);
  });

  it("says what sharing gives away, before it is done", () => {
    expect(words.card.share).toMatch(/can also change it|peut aussi le modifier/);
    expect(words.card.share).toMatch(/stays online|reste en ligne/);
  });

  it("tells a second phone how it can take the first one's place, in the card's own words", () => {
    expect(words.phone.nobody).toContain(words.open);
    expect(words.phone.nobody).toContain(words.card.another);
  });

  it("calls one thing by one name", () => {
    const all = JSON.stringify(words, (_key, value: unknown) =>
      typeof value === "function" ? String((value as (a: string) => string)("1")) : value,
    );
    expect(all).not.toMatch(/\b[Tt]he show\b|\b[Tt]alk\b|\bcomputer\b|ordinateur/);
    expect(all).not.toMatch(/\b([Ll]e|du|au) téléphone\b/);
  });

  it("says one phone waits, or how many", () => {
    expect(words.card.waiting(1)).not.toMatch(/1/);
    expect(words.card.waiting(3)).toContain("3");
  });

  it("says nothing over a show that is going well", () => {
    expect(remoteLine(remote, words, 0)).toBeNull();
  });
});

it("the two languages do not share a sentence", () => {
  for (const state of STATES) {
    expect(phoneSays(state, REMOTE_WORDS_EN)).not.toBe(phoneSays(state, REMOTE_WORDS_FR));
  }
});

it("a reload that finds no big screen says what a drop that lasts says", () => {
  const known = phoneSays({ at: "nobody", known: true }, REMOTE_WORDS_EN);
  expect(known).toBe(REMOTE_WORDS_EN.phone.gone);
});

it("a phone that is not answered says that before anything else", () => {
  const all: Remote = { ...remote, link: "gone", blank: "black", late: "slow", show: "busy" };
  expect(remoteLine(all, REMOTE_WORDS_EN, 0)).toBe(REMOTE_WORDS_EN.phone.gone);
});

it("after the show, says how long the phone stays connected", () => {
  const off: Remote = { ...remote, show: "off" };
  expect(remoteLine(off, REMOTE_WORDS_EN, 0)).toContain("1:52");
  expect(remoteLine(off, REMOTE_WORDS_EN, 200_000)).toContain("0:00");
});

it("writes a time as a clock does", () => {
  expect(clockText(0)).toBe("0:00");
  expect(clockText(59_999)).toBe("0:59");
  expect(clockText(12 * 60_000 + 5_000)).toBe("12:05");
  expect(clockText(3_725_000)).toBe("1:02:05");
  expect(clockText(-5)).toBe("0:00");
});
