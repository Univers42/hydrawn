import { describe, expect, it } from "vitest";
import {
  CURSOR_INTERVAL_MAX_MS,
  JOIN_RESPONDERS,
  SMALL_ROOM,
  answersJoin,
  cursorInterval,
  presenceReplyDelay,
  previewPace,
  receiptPace,
} from "./roomPacing.ts";

const ids = (count: number): string[] => Array.from({ length: count }, (_, i) => `user_${i}`);

describe("roomPacing", () => {
  it("leaves a small room exactly as it was", () => {
    for (let peers = 0; peers <= SMALL_ROOM; peers += 1) {
      expect(cursorInterval(peers)).toBe(0);
      expect(previewPace(peers)).toBe(0);
      expect(presenceReplyDelay(peers, () => 0.99)).toBe(0);
    }
  });

  it("slows cursors as the room fills, and never past the cap", () => {
    expect(cursorInterval(20)).toBe(160);
    expect(cursorInterval(50)).toBe(400);
    expect(cursorInterval(100)).toBe(CURSOR_INTERVAL_MAX_MS);
    expect(cursorInterval(5_000)).toBe(CURSOR_INTERVAL_MAX_MS);
  });

  it("keeps a room's cursors under two hundred frames a second in all, whatever its size", () => {
    for (const peers of [9, 20, 50, 100, 150]) {
      const framesPerSecond = (peers + 1) * (1_000 / cursorInterval(peers));
      expect(framesPerSecond).toBeLessThanOrEqual(200);
    }
  });

  it("spreads the answers to a join over a window that grows with the room", () => {
    expect(presenceReplyDelay(20, () => 0)).toBe(0);
    expect(presenceReplyDelay(20, () => 0.5)).toBe(300);
    expect(presenceReplyDelay(100, () => 0.999)).toBeLessThan(3_000);
    expect(presenceReplyDelay(1_000, () => 0.999)).toBeLessThan(3_000);
  });

  it("has everyone answer a join in a small room", () => {
    const room = ids(SMALL_ROOM + 1);
    for (const self of room) {
      expect(
        answersJoin(
          self,
          "newcomer",
          room.filter((id) => id !== self),
        ),
      ).toBe(true);
    }
  });

  it("has the same few answer a join in a crowded room, whoever is asked", () => {
    const room = ids(100);
    for (const newcomer of ["newcomer", "user_x1", "user_x2"]) {
      const answering = room.filter((self) =>
        answersJoin(
          self,
          newcomer,
          room.filter((id) => id !== self),
        ),
      );
      expect(answering).toHaveLength(JOIN_RESPONDERS);
    }
  });

  it("does not count the newcomer, already met, among those ahead", () => {
    const room = ids(100);
    const answering = room.filter((self) =>
      answersJoin(self, "newcomer", [...room.filter((id) => id !== self), "newcomer"]),
    );
    expect(answering).toHaveLength(JOIN_RESPONDERS);
  });
});

describe("how often a browser says what it has received", () => {
  it("is once a second in a small room, and more seldom the more there are", () => {
    expect(receiptPace(1)).toBe(1_000);
    expect(receiptPace(SMALL_ROOM)).toBe(1_000);
    expect(receiptPace(40)).toBe(5_000);
    expect(receiptPace(500), "and never so seldom that it seems lost").toBe(10_000);
  });
});
