import { describe, expect, it } from "vitest";
import type { DrawNotice } from "@osionos/draw-engine/types";
import {
  heldNotice,
  NOTICE_OFFERS,
  NOTICE_TEXT,
  NOTICE_WORDS,
  RELOAD_WORDS,
  reloadWords,
} from "./notices.ts";

/**
 * Every code the motor can emit has words.
 *
 * The bucket used to discard its failures entirely: a click that found no region did
 * nothing — no element, no cursor change, no message — which for anyone who does not
 * already know a region must be enclosed by *visible* strokes is indistinguishable from
 * a broken tool.
 */
describe("notice text", () => {
  const CODES: DrawNotice[] = [
    "fill-region-not-closed",
    "fill-region-too-complex",
    "fill-closed-a-gap",
    "fill-region-open",
    "fill-held",
    "pen-follows-pressure",
    "piece-taken-back",
    "piece-asked-again",
    "erase-takes-no-part",
  ];

  it("says something for every code", () => {
    for (const code of CODES) {
      expect(NOTICE_TEXT[code], code).toBeTruthy();
    }
  });

  it("has no code without words and no words without a code", () => {
    // The `Record<DrawNotice, string>` type catches a missing entry at compile time;
    // this catches a stale one left behind after a code is removed, which the type
    // cannot see.
    expect(Object.keys(NOTICE_TEXT).sort()).toEqual([...CODES].sort());
  });

  it("tells the person what to do about it, not what the algorithm did", () => {
    // "open_region", "too_small" and "invalid_polygon" are three facts about the
    // arrangement and one fact about the board, and it is the latter that is useful.
    expect(NOTICE_TEXT["fill-region-not-closed"]).toBe(
      "Couldn't find an enclosed region to fill here.",
    );
    expect(NOTICE_TEXT["fill-region-too-complex"]).toBe("This region is too complex to fill.");
  });
});

describe("the eraser's words", () => {
  it("send her to the kind that takes it, by the name the menu gives it", () => {
    expect(NOTICE_WORDS.en["erase-takes-no-part"]).toContain("Whole things");
    expect(NOTICE_WORDS.fr["erase-takes-no-part"]).toContain("Des objets entiers");
  });
});

describe("the bucket's words in two languages", () => {
  it("says a gap was closed, and how to take it back", () => {
    expect(NOTICE_WORDS.en["fill-closed-a-gap"]).toBe(
      "Closed a gap to fill here. Undo if that is not what you meant.",
    );
    expect(NOTICE_WORDS.fr["fill-closed-a-gap"]).toBe(
      "Un écart a été fermé pour remplir ici. Annulez si ce n'est pas voulu.",
    );
  });

  it("says an area is open, and what to do about it", () => {
    expect(NOTICE_WORDS.en["fill-region-open"]).toBe("This area is open. Close the gap.");
    expect(NOTICE_WORDS.fr["fill-region-open"]).toBe("Cette zone est ouverte. Fermez l'écart.");
  });

  it("says someone else has it, and that it can be filled later", () => {
    expect(NOTICE_WORDS.en["fill-held"]).toBe(
      "Someone else is working on this. Fill it once they let go.",
    );
    expect(NOTICE_WORDS.fr["fill-held"]).toBe(
      "Quelqu'un travaille dessus. Remplissez quand la place est libre.",
    );
  });

  it("says what a pen changed, and offers to change it back", () => {
    expect(NOTICE_WORDS.en["pen-follows-pressure"]).toBe(
      "Pen found: the line now follows pressure.",
    );
    expect(NOTICE_WORDS.fr["pen-follows-pressure"]).toBe(
      "Stylet détecté : le trait suit la pression.",
    );
  });

  it("offers the same things in both", () => {
    expect(NOTICE_OFFERS.en).toEqual({ "pen-follows-pressure": "Change it" });
    expect(Object.keys(NOTICE_OFFERS.fr)).toEqual(Object.keys(NOTICE_OFFERS.en));
  });

  it("has a French sentence of its own for every code", () => {
    for (const code of Object.keys(NOTICE_WORDS.en) as DrawNotice[]) {
      expect(NOTICE_WORDS.fr[code], code).toBeTruthy();
      expect(NOTICE_WORDS.fr[code], code).not.toBe(NOTICE_WORDS.en[code]);
    }
  });
});

describe("the words of a tab older than the site", () => {
  it("are in the browser's language", () => {
    const [english, french] = [RELOAD_WORDS.en, RELOAD_WORDS.fr];
    expect(english).toMatchObject({
      sentence: "This tab is older than the app. Reload to edit.",
      button: "Reload",
    });
    expect(french).toMatchObject({
      sentence: "Cet onglet est plus ancien que l'application. Rechargez la page pour modifier.",
      button: "Recharger",
    });
    for (const language of ["fr", "fr-FR", "fr-CA", "FR"]) {
      expect(reloadWords(language), language).toEqual(french);
    }
    // Frisian is not French, and a language there are no words for reads the English.
    for (const language of ["en-GB", "fy", "frr", "de", "", undefined]) {
      expect(reloadWords(language), String(language)).toEqual(english);
    }
  });
});

describe("what is said of someone whose version is ahead of the site", () => {
  it("is that neither sees what the other draws live, and asks nothing of anyone", () => {
    expect(RELOAD_WORDS.en.newerPeer).toBe(
      "Someone here is using a version of the app that is not out yet. What they draw does not reach you live, and what you draw does not reach them live.",
    );
    expect(RELOAD_WORDS.fr.newerPeer).toBe(
      "Quelqu'un ici utilise une version de l'application qui n'est pas encore sortie. Ce qu'il dessine ne vous parvient pas en direct, et ce que vous dessinez ne lui parvient pas en direct.",
    );
  });
});

describe("held notice", () => {
  it("names who has it, and says it is not for good", () => {
    expect(heldNotice("Dino 412")).toMatch(/^Dino 412 is working on this/);
    expect(heldNotice("Dino 412")).toMatch(/until they let go/);
  });

  it("still makes sense without a name", () => {
    expect(heldNotice(undefined)).toMatch(/^Someone /);
    expect(heldNotice("  ")).toMatch(/^Someone /);
  });
});
