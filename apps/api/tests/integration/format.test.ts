import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBoard, element, startTestApp, type TestApp } from "./support/harness.ts";

/**
 * A save from an older build of the web app is refused, and the board keeps what it had.
 *
 * The schema strips what it does not know, and so does an older tab: it opens a board,
 * drops the fields newer than itself, and its next save of the element writes it back
 * without them, under a newer stamp, which wins the merge. So a save says which format its
 * build writes, a board keeps the highest it has been saved at, and a lower one, or none,
 * is turned away. A real database: the rule sits in the write that `rev` guards.
 */

let harness: TestApp;
let app: FastifyInstance;

beforeAll(async () => {
  harness = await startTestApp();
  app = harness.app;
});

afterAll(async () => {
  await harness.close();
});

const patch = async (slug: string, payload: object) =>
  await app.inject({ method: "PATCH", url: `/v1/boards/${slug}/elements`, payload });

const put = async (slug: string, payload: object) =>
  await app.inject({
    method: "PUT",
    url: `/v1/boards/${slug}`,
    headers: { "if-match": "*" },
    payload: { type: "osidraw", version: 1, ...payload },
  });

const read = async (slug: string) => {
  const board = (await app.inject({ method: "GET", url: `/v1/boards/${slug}` })).json() as {
    rev: number;
    scene: { elements: Record<string, unknown>[] };
  };
  return { rev: board.rev, elements: board.scene.elements };
};

/** A field an older build does not know: here one that exists, for a rule about any. */
const whole = element({ id: "a", version: 2, name: "kept" });
/** The same element after an older build moved it: the field gone, the stamp newer. */
const stripped = element({ id: "a", version: 3, x: 40 });

describe("a save from an older build", () => {
  it.each([
    ["a lower number", { format: 1 }],
    ["none at all", {}],
  ])("is refused when it carries %s, and the board is unchanged", async (_what, sent) => {
    const slug = await createBoard(app);
    expect((await patch(slug, { elements: [whole], format: 2 })).statusCode).toBe(200);
    const before = await read(slug);

    const refused = await patch(slug, { elements: [stripped], ...sent });

    // 422, which a tab from before this rule reads as final and says so; a 409 it retried
    // every thirty seconds (`Board.svelte`, `classify`).
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ error: { code: "older_app" } });
    expect(await read(slug)).toEqual(before);
    expect(before.elements[0]).toMatchObject({ name: "kept", x: 0 });
  });

  it("is refused as a full replace too", async () => {
    const slug = await createBoard(app);
    expect((await put(slug, { elements: [whole], format: 2 })).statusCode).toBe(200);
    const before = await read(slug);

    expect((await put(slug, { elements: [stripped] })).statusCode).toBe(422);
    expect((await patch(slug, { elements: [stripped], format: 1 })).statusCode).toBe(422);
    expect(await read(slug)).toEqual(before);
  });

  it("is refused even when only the order moved", async () => {
    const slug = await createBoard(app);
    await patch(slug, { elements: [element({ id: "a" }), element({ id: "b" })], format: 2 });
    expect((await patch(slug, { elements: [], order: ["b", "a"] })).statusCode).toBe(422);
  });
});

describe("a save from the same build or a newer one", () => {
  it("is taken, and the board keeps the highest number it has seen", async () => {
    const slug = await createBoard(app);
    // A tab from before the number keeps all that a build at 1 keeps, so it saves the same
    // boards: before one at 1 has saved, and after.
    expect((await patch(slug, { elements: [element({ id: "a" })] })).statusCode).toBe(200);
    expect((await patch(slug, { elements: [], format: 1 })).statusCode).toBe(200);
    expect((await patch(slug, { elements: [stripped] })).statusCode).toBe(200);
    expect((await patch(slug, { elements: [whole], format: 3 })).statusCode).toBe(200);
    expect(
      (await patch(slug, { elements: [{ ...stripped, version: 4 }], format: 3 })).statusCode,
    ).toBe(200);
    expect((await patch(slug, { elements: [stripped], format: 2 })).statusCode).toBe(422);
  });

  it("wins against an older one written at the same moment, whichever lands first", async () => {
    const slug = await createBoard(app);
    // The loser of the rev race reads again and is judged against what won.
    await Promise.all([
      patch(slug, { elements: [whole], format: 2 }),
      patch(slug, { elements: [element({ id: "b" })], format: 2 }),
      patch(slug, { elements: [element({ id: "c" })] }),
    ]);
    expect((await patch(slug, { elements: [stripped] })).statusCode).toBe(422);
    expect((await read(slug)).elements.find(({ id }) => id === "a")).toMatchObject({
      name: "kept",
    });
  });

  it("refuses a number that is not one", async () => {
    const slug = await createBoard(app);
    for (const format of ["2", 1.5, 0, -1, null]) {
      expect((await patch(slug, { elements: [], format })).statusCode, String(format)).toBe(400);
    }
  });
});
