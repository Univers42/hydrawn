import { describe, expect, it, vi } from "vitest";
import { AwayNotices, noticeOf, titleWhileAway } from "./away.ts";

describe("the tab's title", () => {
  it("carries the count of what she has not read, and nothing when there is none", () => {
    expect(titleWhileAway("Plan", 2)).toBe("(2) Plan");
    expect(titleWhileAway("Plan", 0)).toBe("Plan");
    expect(titleWhileAway("Plan", 250)).toBe("(99+) Plan");
  });
});

describe("what a notification says", () => {
  it("is who, and the first words of what was said to everyone", () => {
    const message = { name: "Bea", text: `Is it blue?\n${"x".repeat(200)}` };
    const { title, body } = noticeOf(message, false);
    expect(title).toBe("Bea");
    expect(body).toMatch(/^Is it blue\? x+…$/);
  });

  it("is never a word of a private message: it shows on a locked screen", () => {
    const said = noticeOf({ name: "Bea", text: "the budget is 300" }, true);
    expect(said).toEqual({ title: "Private message from Bea", body: "" });
  });
});

function setup(options: { permission?: string; answer?: string; kept?: string | null } = {}) {
  const store = new Map<string, string>();
  if (options.kept) store.set("drawnosaurus:chatNotify", options.kept);
  const system = {
    permission: options.permission ?? "default",
    ask: vi.fn(() => {
      system.permission = options.answer ?? "granted";
      return Promise.resolve();
    }),
    show: vi.fn(),
  };
  const make = () =>
    new AwayNotices({
      system: {
        permission: () => system.permission,
        ask: system.ask,
        show: system.show,
      },
      storage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => void store.set(key, value),
      },
    });
  return { system, notices: make(), make };
}
const message = { name: "Bea", text: "Hello" };

describe("notify me when I am away", () => {
  it("is off, and asks the browser for nothing, until she turns it on", async () => {
    const { system, notices, make } = setup();
    expect(notices.state).toBe("off");
    notices.tell("*", message, false);
    expect(system.ask).not.toHaveBeenCalled();
    expect(system.show).not.toHaveBeenCalled();

    const turning = notices.turn(true);
    expect(system.ask, "in the click itself, or a browser refuses to ask").toHaveBeenCalledOnce();
    await turning;
    expect(notices.state).toBe("on");
    notices.tell("*", message, false);
    expect(system.show).toHaveBeenCalledWith({ title: "Bea", body: "Hello" }, "*");
    expect(make().state, "kept, like any preference").toBe("on");

    await notices.turn(false);
    await notices.turn(true);
    await notices.turn(false);
    expect(system.ask, "she has answered it").toHaveBeenCalledOnce();
    expect(notices.state).toBe("off");
    notices.tell("*", message, false);
    expect(system.show).toHaveBeenCalledOnce();
  });

  it("says when the browser refused, and shows nothing", async () => {
    const { system, notices } = setup({ answer: "denied" });
    await notices.turn(true);
    expect(notices.state).toBe("refused");
    notices.tell("*", message, false);
    expect(system.show).not.toHaveBeenCalled();
  });

  it("is off again where the permission was taken back, and does not ask on its own", () => {
    const { system, notices } = setup({ permission: "default", kept: "true" });
    expect(notices.state).toBe("off");
    expect(system.ask).not.toHaveBeenCalled();
  });

  it("is impossible where there are none, or where making one fails", async () => {
    const none = new AwayNotices({ system: null, storage: null });
    expect(none.state).toBe("impossible");
    await none.turn(true);
    expect(none.state).toBe("impossible");
    // Chrome on a phone grants it and then throws at the making of one.
    const { system, notices } = setup({ permission: "granted" });
    await notices.turn(true);
    system.show.mockImplementation(() => {
      throw new TypeError("Illegal constructor");
    });
    expect(() => notices.tell("*", message, true)).not.toThrow();
    expect(notices.state).toBe("impossible");
  });
});
