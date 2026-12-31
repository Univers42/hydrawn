import { describe, expect, it } from "vitest";
import { cleanColor, cleanName } from "../realtime/collabProfile.ts";
import { RealtimeChannel, type RealtimeMessage } from "../realtime/realtimeClient.ts";
import type { StampedElement } from "../autosave/sceneDiff.ts";
import { makePageKeys, pairKeyWith } from "./pairKey.ts";

/**
 * A room can hold a page opened before there were private messages. It reads every frame of
 * kind `chat` with the function below, copied as it was at 61fe1247, and shows what comes
 * out of it. A private message has to come out as nothing.
 */
function cleanChatMessageBefore(raw: unknown, now: number): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { id, author, name, color, text, at } = raw as Record<string, unknown>;
  if (typeof id !== "string" || id === "") return null;
  if (typeof text !== "string" || typeof at !== "number" || !Number.isFinite(at)) return null;
  const said = Array.from(text.trim()).slice(0, 2_000).join("");
  if (!said) return null;
  return {
    id: id.slice(0, 64),
    author: typeof author === "string" ? author.slice(0, 64) : "",
    name: cleanName(name) || "Someone",
    color: cleanColor(color, "#868e96"),
    text: said,
    at: Math.min(at, now),
  };
}

describe("a page from before private messages", () => {
  it("reads one as no message, and an ordinary one as it always did", async () => {
    const [ann, bea] = [(await makePageKeys())!, (await makePageKeys())!];
    const pair = await pairKeyWith(
      { id: "user_ann", keys: ann },
      { id: "user_bea", publicKey: bea.publicKey },
      { slug: "b", secret: new Uint8Array(32) },
    );
    expect(cleanChatMessageBefore(await pair!.seal("Not for them"), 1)).toBeNull();
    const plain = { id: "m", author: "a", name: "Ann", color: "#1971c2", text: "Hi", at: 1 };
    expect(cleanChatMessageBefore(plain, 2)).toEqual(plain);
  });

  it("is sent the same frames as before by a page that announces nothing of its chat", async () => {
    const channel = new RealtimeChannel<StampedElement>("b");
    const queued = () =>
      (channel as unknown as { pendingOutbound: RealtimeMessage<StampedElement>[] })
        .pendingOutbound;
    channel.setClaims({});
    // What is held is said once the caller is done (`RealtimeChannel.setClaims`).
    await Promise.resolve();
    expect(queued()[0]).not.toHaveProperty("chat");
    const keys = (await makePageKeys())!;
    channel.announceChat(keys.publicKey);
    channel.setClaims({});
    await Promise.resolve();
    expect(queued()).toMatchObject([{ type: "presence", chat: { key: keys.publicKey } }]);
  });
});
