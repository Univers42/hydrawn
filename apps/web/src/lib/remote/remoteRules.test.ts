import { MAX_TEXT_LENGTH } from "@drawnosaurus/contract";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_NOTE_CHARS,
  REMOTE_NEEDS_SHARING,
  firstStep,
  remoteNeedsSharing,
  remoteOffered,
  remoteShow,
} from "./remoteRules.ts";

afterEach(() => vi.unstubAllGlobals());

describe("a drawing never shared", () => {
  // The pin. The owner's yes turns the constant and this test together, and nothing else.
  it("an unshared drawing is shared first: the owner has not said otherwise", () => {
    expect(REMOTE_NEEDS_SHARING).toBe(true);
    expect(remoteNeedsSharing()).toBe(true);
    expect(firstStep(false)).toBe("share");
  });

  it("goes straight to the code once he says it may", () => {
    expect(firstStep(false, false)).toBe("code");
  });

  it("is not asked about again when it is shared already", () => {
    expect(firstStep(true, true)).toBe("code");
    expect(firstStep(true, false)).toBe("code");
  });

  it("a browser test may ask for the other answer, with a yes or a no and nothing else", () => {
    vi.stubGlobal("window", { __remoteNeedsSharing: false });
    expect(remoteNeedsSharing()).toBe(false);
    vi.stubGlobal("window", { __remoteNeedsSharing: "false" });
    expect(remoteNeedsSharing()).toBe(REMOTE_NEEDS_SHARING);
  });
});

describe("where it is offered", () => {
  const all = { browser: true, collaboration: true, canSeal: true, phone: false };

  it("on the public site, where a drawing can be shared and a page can seal", () => {
    expect(remoteOffered(all)).toBe(true);
  });

  it.each([
    ["the Docker build", { browser: false }],
    ["a board with no sharing", { collaboration: false }],
    ["a page that cannot seal", { canSeal: false }],
    ["a phone, which would be shown a code to scan with itself", { phone: true }],
  ])("not in %s", (_where, missing) => {
    expect(remoteOffered({ ...all, ...missing })).toBe(false);
  });
});

describe("whether there is a show to drive", () => {
  const idle = { presenting: false, quietly: false, filming: false, recordingThePlay: false };

  it("on while presenting, off when not", () => {
    expect(remoteShow(idle)).toBe("off");
    expect(remoteShow({ ...idle, presenting: true })).toBe("on");
  });

  it("busy while a video is exported, from before its first picture", () => {
    expect(remoteShow({ ...idle, presenting: true, quietly: true })).toBe("busy");
    expect(remoteShow({ ...idle, presenting: true, quietly: true, filming: true })).toBe("busy");
  });

  it("busy while the play itself is recorded: a step would leave the take running", () => {
    expect(remoteShow({ ...idle, presenting: true, recordingThePlay: true })).toBe("busy");
  });
});

it("reads notes as long as a scene's sentence may be", () => {
  expect(MAX_NOTE_CHARS).toBe(MAX_TEXT_LENGTH);
});
