import { IDBFactory as FakeIDBFactory, IDBObjectStore as FakeIDBObjectStore } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDraftDb } from "../autosave/draftDb.ts";
import { DraftStore, indexedDbBackend } from "../autosave/draftStore.ts";
import { SlugDbError, slugDb } from "./slugDb.ts";

/**
 * What a caller is handed when the browser's database refuses. The error of a request and
 * of a transaction is a `DOMException`, or `null`: the transaction was aborted by hand, or
 * the browser does not say why. A rejection with `null` tells nobody anything.
 */

const refused = new DOMException("the disk is gone", "UnknownError");
const full = new DOMException("no room", "QuotaExceededError");

type Reason = DOMException | null;

/** A browser whose database does not open. */
const willNotOpen = (error: Reason): IDBFactory =>
  ({
    open() {
      const request = { error, onerror: () => {} };
      queueMicrotask(() => request.onerror());
      return request;
    },
  }) as unknown as IDBFactory;

/** A browser whose database opens, and whose every transaction is aborted. */
const willNotCommit = (error: Reason): IDBFactory =>
  ({
    open() {
      const rows = { put: () => ({}), delete: () => ({}), get: () => ({}) };
      const transaction = () => {
        const tx = { error, onabort: () => {}, objectStore: () => rows };
        queueMicrotask(() => tx.onabort());
        return tx;
      };
      const request = { result: { transaction }, onsuccess: () => {} };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  }) as unknown as IDBFactory;

/** What `promise` was rejected with. */
const rejection = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => "it did not reject",
    (error: unknown) => error,
  );

const draftsOver = (idb: IDBFactory) => {
  vi.stubGlobal("indexedDB", idb);
  return indexedDbBackend();
};

const rowsOver = (idb: IDBFactory) => slugDb(idb, { name: "hydrawn-test", store: "rows" });

/**
 * Makes a row that is there already a refusal. The request fails first, and its error is
 * not the transaction's until that is aborted, a moment later.
 */
const refuseASecondRow = () =>
  vi.spyOn(FakeIDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    row: unknown,
  ) {
    return this.add(row);
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the drawings' database", () => {
  it("that does not open hands over the browser's own error, as it came", async () => {
    expect(await rejection(openDraftDb(willNotOpen(refused)))).toBe(refused);
  });

  it("that does not open and does not say why is an error all the same", async () => {
    const error = await rejection(openDraftDb(willNotOpen(null)));
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("the drawings' database did not open");
  });

  it("that refuses a draft hands over the browser's own error, as it came", async () => {
    const drafts = draftsOver(willNotCommit(refused));
    expect(await rejection(drafts.write("s", [{ id: "a" }], [], null))).toBe(refused);
  });

  it("that refuses one and does not say why is an error all the same", async () => {
    const drafts = draftsOver(willNotCommit(null));
    const error = await rejection(drafts.write("s", [{ id: "a" }], [], null));
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("a draft's transaction was aborted");
  });

  it("that refuses one row of a draft says which refusal it was", async () => {
    refuseASecondRow();
    const drafts = draftsOver(new FakeIDBFactory());
    const twice = drafts.write("s", [{ id: "a" }, { id: "a" }], [], null);
    expect(await rejection(twice)).toMatchObject({ name: "ConstraintError" });
  });

  it("that refuses costs a draft and no more: nothing is thrown at the page", async () => {
    for (const error of [refused, full, null]) {
      const store = new DraftStore(draftsOver(willNotCommit(error)), (run) => run());
      store.record("s", [{ id: "a" }], [], { order: ["a"] });
      await expect(store.flush()).resolves.toBeUndefined();
      await expect(store.load("s")).resolves.toBeNull();
    }
  });
});

describe("a database of rows beside a drawing", () => {
  const row = { slug: "s", id: "a" };
  const COULD_NOT = "the browser could not store it: ";

  const reasons = [
    [full, "full", "this browser has no room left"],
    [refused, "failed", `${COULD_NOT}the disk is gone`],
  ] as const;

  it.each(reasons)("says why it did not open: %s", async (error, reason, message) => {
    const said = await rejection(rowsOver(willNotOpen(error)).put([row]));
    expect(said).toBeInstanceOf(SlugDbError);
    expect(said).toMatchObject({ reason, message });
  });

  it.each(reasons)("says why it did not store: %s", async (error, reason, message) => {
    const said = await rejection(rowsOver(willNotCommit(error)).put([row]));
    expect(said).toBeInstanceOf(SlugDbError);
    expect(said).toMatchObject({ reason, message });
  });

  it("says what failed where the browser does not say why", async () => {
    expect(await rejection(rowsOver(willNotOpen(null)).put([row]))).toMatchObject({
      reason: "failed",
      message: `${COULD_NOT}hydrawn-test did not open`,
    });
    expect(await rejection(rowsOver(willNotCommit(null)).put([row]))).toMatchObject({
      reason: "failed",
      message: `${COULD_NOT}a transaction of hydrawn-test was aborted`,
    });
  });

  it("hands on the refusal of one row, and not that the reason is null", async () => {
    refuseASecondRow();
    const said = await rejection(rowsOver(new FakeIDBFactory()).put([row, row]));
    // The browser's own words, and the stand-in's refusal has none.
    expect(said).toMatchObject({ reason: "failed", message: COULD_NOT });
  });
});
