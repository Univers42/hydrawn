import { describe, expect, it } from "vitest";
import { live } from "./live/index.ts";
import { bends, selectBackend } from "./select.ts";
import { frost } from "./snapshot/index.ts";

// Ported from meniscus@3a23ac0, tests/select.test.ts.
describe("the backend a user agent gets", () => {
  it.each(["Chrome/154.0", "Chromium/132.0", "HeadlessChrome/124", "Edg/120"])(
    "uses live for %s",
    (ua) => expect(selectBackend(ua)).toBe(live),
  );

  it.each(["Firefox/125", "iPhone CriOS/105", "Version/18 Safari/605.1", ""])(
    "uses frost for %s",
    (ua) => expect(selectBackend(ua)).toBe(frost),
  );
});

// This copy's own: `bends` is the question on its own, for a host that has to know
// whether there will be liquid glass before it mounts any (`glass/liquid.ts`).
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)";
const BLINK = "AppleWebKit/537.36 (KHTML, like Gecko)";
const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";

const AGENTS = {
  chrome: `${MAC} ${BLINK} Chrome/143.0.0.0 Safari/537.36`,
  edge: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${BLINK} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`,
  safari: `${MAC} ${WEBKIT} Version/18.5 Safari/605.1.15`,
  firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
  // Chrome on an iPhone is WebKit, and says `CriOS`, never `Chrome`.
  iphoneChrome: `${IPHONE} ${WEBKIT} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`,
  // The same phone calling itself Chrome outright, as a changed user agent does.
  iphoneNamedChrome: `${IPHONE} ${BLINK} Chrome/143.0.0.0 Mobile Safari/537.36`,
};

describe("whether a browser bends what is under the glass", () => {
  it.each([
    ["Chrome", AGENTS.chrome],
    ["Edge", AGENTS.edge],
  ])("%s does", (_name, ua) => {
    expect(bends(ua)).toBe(true);
  });

  it.each([
    ["Safari", AGENTS.safari],
    ["Firefox", AGENTS.firefox],
    ["Chrome on an iPhone", AGENTS.iphoneChrome],
    ["an iPhone that names itself Chrome", AGENTS.iphoneNamedChrome],
  ])("%s does not", (_name, ua) => {
    expect(bends(ua)).toBe(false);
  });

  it("is what picks the backend: live where it bends, frost where it does not", () => {
    for (const ua of Object.values(AGENTS)) {
      expect(selectBackend(ua), ua).toBe(bends(ua) ? live : frost);
    }
  });
});
