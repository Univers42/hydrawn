import { expect, test } from "./fixtures.ts";
import { openBoard, sceneElements } from "./board.ts";
import { aiRelay } from "./public/aiLink.ts";

/**
 * "Connect your AI" in the Docker build: the same dialog and the same link as the public
 * site's (`e2e/public/aiConnect.spec.ts` has every case), over this build's own realtime
 * server instead of the relay.
 *
 * What is this build's own is small, and it is here: that the entry is offered at all,
 * that the code it hands out names *this* origin's `/ws` — a bridge has nowhere else to
 * look — and that a call through it draws. The relay is played by `packages/relay`'s
 * state machine, as in the public specs; that the realtime server routes the link's
 * topic the same way is `packages/ai-link/tests/realServer.test.ts`, run against it.
 */
test("the Docker build offers its board to a person's own AI, through its own server", async ({
  page,
}) => {
  await openBoard(page);
  // After the board's own socket is up: the link's is the next one opened, and this
  // plays the relay for it.
  const relay = await aiRelay(page);

  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Connect your AI/ }).click();
  const dialog = page.getByRole("dialog", { name: "Connect your AI" });
  await expect(dialog).toBeVisible();

  // The bridge comes from this server, and the code it is paired with points back at it.
  const commands = dialog.locator(".cmd code");
  await expect(commands.first()).toContainText(
    `${new URL(page.url()).origin}/connect/hydrawn-mcp.mjs`,
  );
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Waiting for your AI…");
  const code = /hydrawn1-[A-Za-z0-9_-]+/.exec((await commands.nth(1).textContent()) ?? "")?.[0];
  expect(code, "the pairing code, in the line that pairs this computer").toBeTruthy();
  const named = Buffer.from(code!.slice("hydrawn1-".length), "base64url")
    .subarray(48)
    .toString("utf8");
  const here = new URL(page.url());
  expect(named).toBe(`${here.protocol === "https:" ? "wss" : "ws"}://${here.host}/ws`);

  const bridge = relay.bridge(code!, "Spec Client");
  const drawing = bridge.call("add_elements", {
    elements: [{ type: "rectangle", x: 0, y: 0, width: 160, height: 70, label: { text: "Here" } }],
  });
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await drawing).isError).toBe(false);
  expect((await sceneElements(page)).map((element) => element.type).sort()).toEqual([
    "rectangle",
    "text",
  ]);
  bridge.stop();
});
