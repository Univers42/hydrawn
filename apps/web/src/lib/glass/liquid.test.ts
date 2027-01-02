import { describe, expect, it } from "vitest";
import { leanMachine, liquidOn, seesThrough, type LiquidFacts } from "./liquid.ts";

/**
 * Whether the chrome's glass is liquid (`docs/reference/glass.md` › "Where it is").
 *
 * The rule has an order, and the order is what is tested: what a person asked their system
 * for comes before what this browser was told, and that before what the machine is guessed
 * to be.
 */
describe("liquidOn", () => {
  const able: LiquidFacts = { sees: true, lean: false, givesWay: false, stored: null };

  it("is liquid on a browser that can, on a machine that can, with nothing said", () => {
    expect(liquidOn(able)).toBe(true);
  });

  it("is not where the browser cannot show what is under an element", () => {
    expect(liquidOn({ ...able, sees: false })).toBe(false);
    expect(liquidOn({ ...able, sees: false, stored: "on" })).toBe(false);
  });

  it("gives way to a person who asked for less, whatever this browser was told", () => {
    expect(liquidOn({ ...able, givesWay: true })).toBe(false);
    expect(liquidOn({ ...able, givesWay: true, stored: "on" })).toBe(false);
  });

  it("is off where this browser was told so", () => {
    expect(liquidOn({ ...able, stored: "off" })).toBe(false);
  });

  it("spares a lean machine, unless this browser was told to have it", () => {
    expect(liquidOn({ ...able, lean: true })).toBe(false);
    expect(liquidOn({ ...able, lean: true, stored: "on" })).toBe(true);
  });

  it("reads any other stored word as nothing said", () => {
    expect(liquidOn({ ...able, stored: "yes" })).toBe(true);
    expect(liquidOn({ ...able, lean: true, stored: "yes" })).toBe(false);
  });
});

describe("leanMachine", () => {
  it("names two cores or fewer, or two gigabytes or less", () => {
    expect(leanMachine({ cores: 2, gigabytes: 8 })).toBe(true);
    expect(leanMachine({ cores: 8, gigabytes: 2 })).toBe(true);
    expect(leanMachine({ cores: 4, gigabytes: 1 })).toBe(true);
  });

  it("leaves an ordinary phone and a laptop alone", () => {
    expect(leanMachine({ cores: 8, gigabytes: 4 })).toBe(false);
    expect(leanMachine({ cores: 4, gigabytes: 4 })).toBe(false);
    expect(leanMachine({ cores: 10, gigabytes: 8 })).toBe(false);
  });

  it("takes a machine that tells nothing for an able one", () => {
    expect(leanMachine({})).toBe(false);
    expect(leanMachine({ cores: undefined, gigabytes: undefined })).toBe(false);
    // Safari and Firefox tell their cores and not their memory.
    expect(leanMachine({ cores: 8 })).toBe(false);
    expect(leanMachine({ cores: 2 })).toBe(true);
  });
});

describe("seesThrough", () => {
  it("looks through on a desktop, and not on a phone", () => {
    expect(seesThrough({ phone: false, stored: null })).toBe(true);
    expect(seesThrough({ phone: true, stored: null })).toBe(false);
  });

  it("does on a phone whose browser was told to", () => {
    expect(seesThrough({ phone: true, stored: "on" })).toBe(true);
  });
});
