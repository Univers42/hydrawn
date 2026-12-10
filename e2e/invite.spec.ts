import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { acceptInvite, invitation, openBoard, relay } from "./board.ts";

/**
 * Being invited: what someone sees when they open a shared link, and what the people
 * already on the board see of them.
 *
 * Reported: guests were never greeted — a small card sat in a corner, took no focus and
 * never came back once dismissed — so almost nobody chose a name and a room was a list of
 * "Dino 417"s. The rule now (`CollabInvite.svelte`, `realtime/invite.ts`): a shared link
 * opens on a dialog that says they were invited and asks for a name, a colour and a
 * cursor, and the room is joined when it is answered, under that name.
 *
 * Two people are two browser contexts on one relay, as in `e2e/peers.spec.ts`.
 */

const VIEWPORT = { width: 1280, height: 800 } as const;

async function hosting(page: Page) {
  const live = relay();
  const board = await openBoard(page, "e2e", { live: live.join });
  return { live, board, hash: new URL(page.url()).hash };
}

async function guestPage(browser: Browser) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  const thrown: string[] = [];
  page.on("pageerror", (error) => thrown.push(error.message.split("\n")[0] ?? String(error)));
  return { context, page, thrown };
}

test("a shared link opens on an invitation, and the room is joined under the name given", async ({
  page,
  browser,
}) => {
  const { live, board, hash } = await hosting(page);
  const guest = await guestPage(browser);
  try {
    const theirs = await openBoard(guest.page, "e2e", { live: live.join, hash, joinAs: false });
    const invite = invitation(guest.page);
    await expect(invite, "a guest was not greeted").toBeVisible();
    await expect(invite, "the invitation does not say what they were invited to").toContainText(
      "E2E",
    );
    await expect(
      invite.getByRole("textbox", { name: "Name" }),
      "the name is not where the first key goes",
    ).toBeFocused();

    // Not on the board yet: pointing at it shows the host nobody.
    await guest.page.mouse.move(theirs.box.x + 400, theirs.box.y + 300, { steps: 3 });
    await expect(
      board.page.locator(".cursor-wrapper"),
      "the guest was in the room before they said who they are",
    ).toHaveCount(0);

    // No name, no joining: Enter is the key everybody tries first.
    await guest.page.keyboard.press("Enter");
    await expect(invite, "joined without a name").toBeVisible();

    await guest.page.keyboard.type("Ruth Okonkwo");
    await invite.getByRole("radio", { name: "Rocket" }).click();
    // From a cursor button, where Enter would otherwise press that button again.
    await guest.page.keyboard.press("Enter");
    await expect(invite, "Enter did not join").toBeHidden();

    await guest.page.mouse.move(theirs.box.x + 420, theirs.box.y + 320, { steps: 3 });
    await expect(
      board.page.locator(".cursor-tag"),
      "the host does not see the guest under the name they gave",
    ).toHaveText(["Ruth Okonkwo"]);
    await expect(
      board.page.locator(".cursor-wrapper .cursor-glyph"),
      "the host does not draw the cursor the guest chose",
    ).toHaveAttribute("data-shape", "rocket");
    await expect(
      guest.page.getByRole("button", { name: "Your name and cursor: Ruth Okonkwo" }),
      "the guest has no chip to change their mind from",
    ).toBeVisible();
    expect(guest.thrown, "the guest's page threw").toEqual([]);
  } finally {
    await guest.context.close();
  }
});

test("the invitation is asked once in a tab: not on a reload, and never of whoever shared", async ({
  page,
  browser,
}) => {
  const { live, board, hash } = await hosting(page);
  await expect(invitation(board.page), "the sharer was greeted as a guest").toHaveCount(0);

  // The address has the room key in it by now, and a reload arrives with it.
  expect(new URL(board.page.url()).hash).toMatch(/^#room=/);
  await openBoard(board.page, "e2e", { live: live.join, hash, joinAs: false });
  await expect(
    invitation(board.page),
    "the sharer was greeted as a guest on reloading their own board",
  ).toHaveCount(0);

  const guest = await guestPage(browser);
  try {
    await openBoard(guest.page, "e2e", { live: live.join, hash, joinAs: false });
    await acceptInvite(guest.page, "Sam Ferreira");
    await openBoard(guest.page, "e2e", { live: live.join, hash, joinAs: false });
    await expect(invitation(guest.page), "a guest was greeted twice in one tab").toHaveCount(0);
    await expect(
      guest.page.getByRole("button", { name: "Your name and cursor: Sam Ferreira" }),
      "the name they gave did not survive the reload",
    ).toBeVisible();
  } finally {
    await guest.context.close();
  }
});

/**
 * A peer's cursor is a point on the board, so moving the board moves it — at once, by
 * exactly as much.
 *
 * It was a CSS transition on the cursor's *screen* position, so a pan sent every cursor
 * gliding after the drawing it was pointing at. Read from the computed transform, in the
 * frame after the pan: a transition under way is a position in between.
 */
test("a peer's cursor stays on the board when the viewer pans", async ({ page, browser }) => {
  const { live, board, hash } = await hosting(page);
  const guest = await guestPage(browser);
  try {
    const theirs = await openBoard(guest.page, "e2e", { live: live.join, hash, joinAs: "Ruth" });
    await guest.page.mouse.move(theirs.box.x + 500, theirs.box.y + 400, { steps: 4 });
    const cursor = board.page.locator(".cursor-wrapper");
    await expect(cursor).toHaveCount(1);
    const drawnAt = () =>
      cursor.evaluate((element) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
        return { x: Math.round(matrix.m41), y: Math.round(matrix.m42) };
      });
    await expect.poll(drawnAt, { message: "the cursor never arrived" }).toEqual({ x: 500, y: 400 });

    await board.page.mouse.move(board.box.x + 640, board.box.y + 400);
    await board.page.mouse.wheel(120, 80);
    // The pan, and one frame for the page to have drawn it.
    await expect
      .poll(() => board.page.evaluate(() => window.__drawEngine!.camera.x), {
        message: "the wheel did not pan",
      })
      .toBe(-120);
    await board.page.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => done())),
    );
    expect(await drawnAt(), "the cursor is sliding after the board instead of on it").toEqual({
      x: 380,
      y: 320,
    });
  } finally {
    await guest.context.close();
  }
});
