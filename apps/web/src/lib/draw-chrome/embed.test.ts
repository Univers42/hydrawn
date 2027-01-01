import { describe, expect, it, vi } from "vitest";
import {
  ALLOWED_EMBED_HOSTS,
  EMBED_ALLOW,
  EMBED_REFERRER_POLICY,
  frameInnerStyle,
  frameSrc,
  frameStyle,
  framesToMount,
  isClick,
  isFrameCentre,
  oncePerFrame,
  parseEmbedFrames,
  playMessage,
  sandboxFor,
  viewportScale,
  type EmbedFrame,
  CHAT_PANEL_URL,
  hostPanelOf,
  hostPanelStyle,
  LEAST_PANEL,
} from "./embed.ts";

const frame = (over: Partial<EmbedFrame> = {}): EmbedFrame => ({
  id: "e1",
  url: "https://www.youtube.com/embed/abc",
  kind: "video",
  allowSameOrigin: false,
  x: 10,
  y: 20,
  width: 560,
  height: 315,
  angle: 0,
  scale: 1,
  ...over,
});

describe("the sandbox an embed runs in", () => {
  it("never grants same-origin by default", () => {
    // `allow-scripts` plus `allow-same-origin` lets a frame remove its own sandbox, so
    // the pair is a decision, not a default.
    const sandbox = sandboxFor({ kind: "generic", allowSameOrigin: false });
    expect(sandbox).toContain("allow-scripts");
    expect(sandbox).not.toContain("allow-same-origin");
  });

  it("grants it only when the engine said to", () => {
    expect(sandboxFor({ kind: "generic", allowSameOrigin: true })).toContain("allow-same-origin");
  });

  it("never grants top-level navigation", () => {
    // A framed page that can navigate the top level can replace the whole board with
    // itself, which is the worst thing an embed can do.
    for (const kind of ["video", "generic"] as const) {
      for (const allowSameOrigin of [true, false]) {
        expect(sandboxFor({ kind, allowSameOrigin })).not.toContain("allow-top-navigation");
      }
    }
  });
});

describe("what a frame is loaded with", () => {
  it("sends this site's origin as the referrer, and no more", () => {
    // `no-referrer` made YouTube refuse every video: "Error 153 — video player
    // configuration error". It needs to know which site is embedding it.
    expect(EMBED_REFERRER_POLICY).not.toBe("no-referrer");
    expect(EMBED_REFERRER_POLICY).toBe("strict-origin-when-cross-origin");
  });

  it("lets a player play and go full screen", () => {
    expect(EMBED_ALLOW).toContain("autoplay");
    expect(EMBED_ALLOW).toContain("fullscreen");
    expect(EMBED_ALLOW).toContain("encrypted-media");
  });

  it("lets a page's link out of the frame open as an ordinary tab", () => {
    expect(sandboxFor({ kind: "generic", allowSameOrigin: true })).toContain(
      "allow-popups-to-escape-sandbox",
    );
  });

  it("keeps a player on the board: a click on its title or a suggestion goes nowhere", () => {
    // YouTube's embed sends those to youtube.com and cannot be told otherwise.
    const sandbox = sandboxFor({ kind: "video", allowSameOrigin: true });
    expect(sandbox).not.toContain("allow-popups");
    expect(sandbox).toContain("allow-scripts");
    expect(sandbox).toContain("allow-same-origin");
  });

  it("tells Twitch which site is embedding it, and nobody else", () => {
    // Twitch refuses to play without `parent`, and only the host knows its own name.
    const twitch = frameSrc({ url: "https://player.twitch.tv/?channel=monstercat" }, "board.test");
    expect(new URL(twitch).searchParams.get("parent")).toBe("board.test");
    const clip = frameSrc({ url: "https://clips.twitch.tv/embed?clip=Abc" }, "board.test");
    expect(new URL(clip).searchParams.get("parent")).toBe("board.test");
    const youtube = "https://www.youtube.com/embed/abc?enablejsapi=1";
    expect(frameSrc({ url: youtube }, "board.test")).toBe(youtube);
  });
});

describe("placing a frame", () => {
  it("puts the box where the engine said, at the embed's size on the board", () => {
    // The engine owns the camera: the box starts at its screen position and is the
    // embed's size on the board, scaled by the zoom it reports.
    const style = frameStyle(frame({ x: 10, y: 20, width: 280, height: 157.5, scale: 0.5 }));
    expect(style).toContain("left:10px");
    expect(style).toContain("top:20px");
    expect(style).toContain("width:560px");
    expect(style).toContain("height:315px");
    expect(style).toContain("transform-origin:0 0");
    expect(style).toContain("transform:scale(0.5)");
  });

  it("turns about the centre, and only when there is an angle", () => {
    expect(frameStyle(frame())).not.toContain("rotate");
    const turned = frameStyle(frame({ angle: 0.5 }));
    expect(turned).toContain(
      "translate(280px, 157.5px) rotate(0.5rad) translate(-280px, -157.5px)",
    );
  });

  it("lays a page out at its size on the board, whatever the zoom", () => {
    // So it zooms with the drawing instead of reflowing into a box that shrinks.
    const page = frame({ kind: "generic", width: 84, height: 126, scale: 0.15 });
    expect(viewportScale(page)).toBe(1);
    expect(frameInnerStyle(page)).toContain("width:560px");
  });

  it("keeps a player usable when zoomed out, and sharp when zoomed in", () => {
    // Laid out at 560px and shown at 15%, a player is too small to use; at 300% it is a
    // small stream stretched across the screen. Its viewport follows the zoom, within
    // bounds, and is scaled back by the same amount.
    expect(viewportScale(frame({ scale: 0.15 }))).toBe(0.75);
    expect(viewportScale(frame({ scale: 2 }))).toBe(2);
    expect(viewportScale(frame({ scale: 9 }))).toBe(4);
    const zoomed = frameInnerStyle(frame({ width: 1120, height: 630, scale: 2 }));
    expect(zoomed).toContain("width:1120px");
    expect(zoomed).toContain("transform:scale(0.5)");
  });
});

describe("handing the pointer to the page", () => {
  it("only from the middle third, so the rest still grabs the embed", () => {
    const f = frame({ x: 0, y: 0, width: 600, height: 300 });
    expect(isFrameCentre(f, 300, 150)).toBe(true);
    expect(isFrameCentre(f, 390, 190)).toBe(true);
    expect(isFrameCentre(f, 420, 150)).toBe(false);
    expect(isFrameCentre(f, 300, 40)).toBe(false);
  });

  it("measures the middle of a turned frame along its own axes", () => {
    // Turned a quarter: the long side now runs down the screen.
    const f = frame({ x: 0, y: 0, width: 600, height: 300, angle: Math.PI / 2 });
    expect(isFrameCentre(f, 300, 150 + 90)).toBe(true);
    expect(isFrameCentre(f, 300 + 90, 150)).toBe(false);
  });

  it("on a click, not at the end of a drag", () => {
    const down = { x: 100, y: 100, at: 0 };
    expect(isClick(down, { x: 102, y: 101, at: 120 })).toBe(true);
    expect(isClick(down, { x: 140, y: 100, at: 120 })).toBe(false);
    expect(isClick(down, { x: 100, y: 100, at: 900 })).toBe(false);
  });

  it("starts the players that take a command, and leaves the rest alone", () => {
    expect(playMessage("https://www.youtube.com/embed/abc?enablejsapi=1")).toContain("playVideo");
    expect(playMessage("https://player.vimeo.com/video/1?api=1")).toContain("play");
    expect(playMessage("https://open.spotify.com/embed/track/abc")).toBeNull();
  });
});

describe("reading the engine's frame list", () => {
  it("returns the frames", () => {
    expect(parseEmbedFrames(JSON.stringify([frame()]))).toHaveLength(1);
  });

  it("survives anything that is not a frame list", () => {
    for (const json of ["", "null", "{}", "[1,2,3]", "not json"]) {
      expect(parseEmbedFrames(json), json).toEqual([]);
    }
  });

  it("drops a frame with no URL", () => {
    // An `<iframe>` with an empty `src` loads the embedding page itself, so the board
    // would render inside the board.
    expect(parseEmbedFrames(JSON.stringify([frame({ url: "" })]))).toEqual([]);
  });
});

describe("the list shown when a link is refused", () => {
  it("names hosts rather than URLs", () => {
    // It is read aloud in a dialog; a list of full URLs is unreadable there.
    for (const host of ALLOWED_EMBED_HOSTS) {
      expect(host, host).not.toContain("/");
      expect(host, host).not.toContain(":");
    }
  });
});

describe("framesToMount", () => {
  it("keeps a frame that has been seen once it scrolls out of view", () => {
    const seen = new Set<string>();
    expect(framesToMount([frame({ visible: true })], seen)).toHaveLength(1);
    // Unmounting it here is what stopped a playing video on a pan.
    expect(framesToMount([frame({ visible: false })], seen)).toHaveLength(1);
  });

  it("never mounts a frame nobody has seen", () => {
    expect(framesToMount([frame({ visible: false })], new Set())).toEqual([]);
  });

  it("forgets a frame that left the board", () => {
    const seen = new Set<string>();
    framesToMount([frame({ visible: true })], seen);
    framesToMount([], seen);
    expect(framesToMount([frame({ visible: false })], seen)).toEqual([]);
  });

  it("mounts every frame from an engine that does not say", () => {
    expect(framesToMount([frame()], new Set())).toHaveLength(1);
  });
});

describe("oncePerFrame", () => {
  /** A page's frames, run by hand: `paint` is one, once every microtask is done. */
  function frames() {
    const queued: (() => void)[] = [];
    return {
      nextFrame: (run: () => void) => void queued.push(run),
      paint: async () => {
        await new Promise((done) => setTimeout(done));
        for (const run of queued.splice(0)) run();
      },
    };
  }

  it("reads the board the canvas takes some microtasks after the engine is up", async () => {
    const { nextFrame, paint } = frames();
    let board: string[] = [];
    const read: string[][] = [];
    oncePerFrame(() => read.push(board), nextFrame)();
    // `DrawCanvas`: the bound canvas awaited, `ready` set, and an effect that sets the scene.
    void Promise.resolve()
      .then(() => undefined)
      .then(() => undefined)
      .then(() => (board = ["video"]));
    await paint();
    expect(read).toEqual([["video"]]);
  });

  it("reads once for all that is asked in a frame, and again in the next", async () => {
    const { nextFrame, paint } = frames();
    let reads = 0;
    const ask = oncePerFrame(() => (reads += 1), nextFrame);
    ask();
    ask();
    await paint();
    expect(reads).toBe(1);
    ask();
    await paint();
    expect(reads).toBe(2);
  });

  it("reads after a frame callback its caller asks for later in the same handler", async () => {
    const { nextFrame, paint } = frames();
    const order: string[] = [];
    oncePerFrame(() => order.push("read"), nextFrame)();
    nextFrame(() => order.push("move"));
    await paint();
    expect(order).toEqual(["move", "read"]);
  });

  it("waits for the browser's own next frame when it is given no other", async () => {
    const { nextFrame, paint } = frames();
    vi.stubGlobal("requestAnimationFrame", nextFrame);
    try {
      let reads = 0;
      oncePerFrame(() => (reads += 1))();
      await new Promise((done) => setTimeout(done));
      expect(reads, "read before the frame").toBe(0);
      await paint();
      expect(reads).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a host panel", () => {
  it("is named by its address, and a page is not one", () => {
    expect(hostPanelOf({ kind: "host", url: "hydrawn:chat" })).toBe("chat");
    expect(hostPanelOf({ kind: "host", url: CHAT_PANEL_URL })).toBe("chat");
    expect(hostPanelOf({ kind: "generic", url: "https://example.test/" })).toBeNull();
    // Only the engine's word makes a panel: a page whose address merely looks like one is a page.
    expect(hostPanelOf({ kind: "generic", url: "hydrawn:chat" })).toBeNull();
    expect(hostPanelOf({ kind: "host", url: "https://example.test/" })).toBeNull();
  });
});

describe("what a host panel is laid out at", () => {
  const panel = (width: number, height: number, scale = 1) =>
    frame({ kind: "host", width: width * scale, height: height * scale, scale });
  const at = (style: string) =>
    ["width", "height", "scale"].map((name) =>
      Number(new RegExp(`(?:^|;|:)${name}[:(]([\\d.]+)`).exec(style)?.[1]),
    );

  it("is its box's size on the board, whatever the zoom", () => {
    expect(at(hostPanelStyle(panel(320, 380)))).toEqual([320, 380, 1]);
    expect(at(hostPanelStyle(panel(320, 380, 0.25)))).toEqual([320, 380, 1]);
  });

  it.each([
    [1, 1],
    [90, 400],
    [600, 50],
  ])("is never under the least, and fills a box of %d by %d all the same", (width, height) => {
    const [w, h, shown] = at(hostPanelStyle(panel(width, height))) as [number, number, number];
    expect(w).toBeGreaterThanOrEqual(LEAST_PANEL.width - 1e-6);
    expect(h).toBeGreaterThanOrEqual(LEAST_PANEL.height - 1e-6);
    expect(shown).toBeLessThan(1);
    expect(w * shown).toBeCloseTo(width);
    expect(h * shown).toBeCloseTo(height);
  });
});
