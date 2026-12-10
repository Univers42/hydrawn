import { describe, expect, it } from "vitest";
import { welcomeVisible, type WelcomeState } from "./welcomeHints.ts";

const empty: WelcomeState = {
  ready: true,
  touched: false,
  emptyScene: true,
  tool: "select",
  zenMode: false,
  presenting: false,
};

describe("welcomeVisible — `App.tsx@1118751f:2511-2518`", () => {
  it("greets an empty board with the selection tool in hand", () => {
    expect(welcomeVisible(empty)).toBe(true);
  });

  it("is not shown before the board has loaded", () => {
    expect(welcomeVisible({ ...empty, ready: false })).toBe(false);
  });

  it("goes as soon as a tool is picked, and comes back with the selection tool", () => {
    expect(welcomeVisible({ ...empty, tool: "rectangle" })).toBe(false);
    expect(welcomeVisible({ ...empty, tool: "select" })).toBe(true);
  });

  it("goes for good once anything is drawn, even if it is erased again", () => {
    expect(welcomeVisible({ ...empty, touched: true })).toBe(false);
  });

  it("is never shown on a board that already has a drawing", () => {
    expect(welcomeVisible({ ...empty, emptyScene: false })).toBe(false);
  });

  it("is not shown in zen mode, nor while presenting", () => {
    expect(welcomeVisible({ ...empty, zenMode: true })).toBe(false);
    expect(welcomeVisible({ ...empty, presenting: true })).toBe(false);
  });
});
