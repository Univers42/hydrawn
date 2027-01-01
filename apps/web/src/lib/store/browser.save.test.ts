import {
  IDBFactory as FakeIDBFactory,
  IDBIndex as FakeIDBIndex,
  IDBObjectStore as FakeIDBObjectStore,
} from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyOrder,
  liveElements,
  reconcileElements,
  sceneBounds,
  type Board,
  type DrawElementDto,
  type OsidrawFile,
  type PatchAck,
  type ScenePatch,
  type StampedElement,
  type WorldBounds,
} from "@drawnosaurus/contract";
import { openDraftDb } from "../autosave/draftDb.ts";
import { indexedDbBackend } from "../autosave/draftStore.ts";
import { fillPictures } from "../autosave/pictures.ts";
import { browserStore, untitled } from "./browser.ts";

/**
 * What a save costs, and that it means what it meant when it cost a read of the whole board.
 */

interface Shape extends StampedElement {
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl?: string;
}

const shape = (id: string, more: Partial<Shape> = {}): Shape => ({
  id,
  type: "rectangle",
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
  ...more,
});

const file = (elements: readonly Shape[]): OsidrawFile => ({
  type: "osidraw",
  version: 1,
  elements: elements as unknown as OsidrawFile["elements"],
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("what a save asks of the database", () => {
  /** A board of `size` shapes in a row, the first of them the tallest. */
  async function stored(size: number) {
    const store = browserStore({ idb: new FakeIDBFactory() });
    const elements = Array.from({ length: size }, (_, i) =>
      shape(`e${i}`, { x: i * 20, ...(i === 0 ? { y: -20, height: 50 } : {}) }),
    );
    await store.patchElements("board1", { elements });
    return store;
  }

  /** The requests `work` makes: single reads, reads of many values or keys, and writes. */
  async function asked(work: () => Promise<unknown>) {
    const spies = {
      gets: [vi.spyOn(FakeIDBObjectStore.prototype, "get")],
      many: [FakeIDBObjectStore, FakeIDBIndex].flatMap(({ prototype }) => [
        vi.spyOn(prototype, "getAll"),
        vi.spyOn(prototype, "getAllKeys"),
        vi.spyOn(prototype, "openCursor"),
        vi.spyOn(prototype, "openKeyCursor"),
      ]),
      puts: [vi.spyOn(FakeIDBObjectStore.prototype, "put")],
    };
    await work();
    const calls = (of: readonly { mock: { calls: unknown[] } }[]) =>
      of.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
    const counted = { gets: calls(spies.gets), many: calls(spies.many), puts: calls(spies.puts) };
    vi.restoreAllMocks();
    return counted;
  }

  it.each([
    ["one drawn", { elements: [shape("new", { x: 30 })] }],
    ["one moved", { elements: [shape("e4", { version: 2, x: 85 })] }],
    ["one deleted", { elements: [shape("e4", { version: 2, isDeleted: true })] }],
  ])("is the patch's size and not the board's: %s", async (_, patch) => {
    const [small, large] = [await stored(20), await stored(500)];

    const cost = await asked(() => large.patchElements("board1", patch));

    expect(cost.many, "reads of every element").toBe(0);
    expect(cost.gets, "the row, the order and the one element").toBe(3);
    expect(cost).toEqual(await asked(() => small.patchElements("board1", patch)));
  });

  it("writes no order where the stack did not move", async () => {
    const store = await stored(20);
    const moved = { elements: [shape("e4", { version: 2, x: 85 })] };
    expect((await asked(() => store.patchElements("board1", moved))).puts).toBe(2);
    const drawn = { elements: [shape("new", { x: 30 })] };
    expect((await asked(() => store.patchElements("board1", drawn))).puts).toBe(3);
  });

  it("is one read of the board, not two, when most of it is moved", async () => {
    const store = await stored(20);
    const all = Array.from({ length: 20 }, (_, i) =>
      shape(`e${i}`, { version: 2, x: i * 20 + 5, ...(i === 0 ? { y: -20, height: 50 } : {}) }),
    );

    const cost = await asked(() => store.patchElements("board1", { elements: all }));

    expect(cost.many, "reads of every element").toBe(1);
    expect(cost.gets, "the row and the order, twice, and no element one by one").toBe(4);
  });

  it("is a read of the board only when what held an edge of its box let go of it", async () => {
    const store = await stored(20);
    const save = (more: Partial<Shape>) =>
      store.patchElements("board1", { elements: [shape("e19", more)] });
    const right = async () => (await store.get("board1")).bounds?.maxX;

    expect((await asked(() => save({ version: 2, x: 900 }))).many, "further out").toBe(0);
    expect(await right()).toBe(910);
    expect((await asked(() => save({ version: 3, x: 900, width: -5 }))).many, "inward").toBe(1);
    expect(await right()).toBe(900);
    expect((await asked(() => save({ version: 4, isDeleted: true }))).many, "deleted").toBe(1);
    expect(await right()).toBe(370);
  });
});

/**
 * Every write to a board as it was while `patchElements` read the whole board for each save,
 * kept word for word: what a write means is what these answer and store. None of it goes
 * through the store or the drafts under test, which would be wrong on both sides at once.
 */
function writesAsBefore(idb: IDBFactory, now: () => Date) {
  interface Row {
    slug: string;
    title: string;
    createdAt: string;
    updatedAt: string;
    rev: number;
    elementCount: number;
    bounds: WorldBounds | null;
    thumbnailAt?: string;
  }
  const newRow = (slug: string, title: string, at: Date): Row => ({
    slug,
    title,
    createdAt: at.toISOString(),
    updatedAt: at.toISOString(),
    rev: 1,
    elementCount: 0,
    bounds: null,
  });
  const savedRow = (row: Row, elements: readonly DrawElementDto[], at: Date): Row => {
    const live = liveElements(elements);
    return {
      ...row,
      updatedAt: at.toISOString(),
      rev: row.rev + 1,
      elementCount: live.length,
      bounds: sceneBounds(live),
    };
  };
  const summary = (row: Row) => ({
    slug: row.slug,
    title: row.title,
    elementCount: row.elementCount,
    bounds: row.bounds,
    rev: row.rev,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    thumbnailAt: row.thumbnailAt ?? null,
  });

  /** Reads the board whole, and hands it to `body` to write in the same transaction. */
  async function over<T>(
    slug: string,
    body: (tx: IDBTransaction, row: Row | undefined, elements: DrawElementDto[]) => T,
  ): Promise<T> {
    const database = await openDraftDb(idb);
    const tx = database.transaction(["elements", "boards", "drawings"], "readwrite");
    const row = tx.objectStore("drawings").get(slug) as IDBRequest<Row | undefined>;
    const rows = tx.objectStore("elements").index("slug").getAll(slug) as IDBRequest<
      { element: DrawElementDto }[]
    >;
    const order = tx.objectStore("boards").get(slug) as IDBRequest<{ order: string[] } | undefined>;
    let answer!: T;
    order.onsuccess = () => {
      try {
        const elements = applyOrder(
          rows.result.map((stored) => stored.element),
          order.result?.order ?? [],
        );
        answer = body(tx, row.result, elements);
      } catch {
        tx.abort();
      }
    };
    try {
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(new Error("aborted"));
      });
    } finally {
      database.close();
    }
    return answer;
  }

  return {
    patchElements: (slug: string, patch: ScenePatch<Shape>): Promise<PatchAck> =>
      over(slug, (tx, row, elements) => {
        const incoming = patch.elements as unknown as DrawElementDto[];
        const before = new Map(elements.map((element) => [element.id, element]));
        const merged = reconcileElements(elements, incoming);
        const kept = fillPictures(merged.elements, (id) => before.get(id));
        const next = patch.order === undefined ? kept : applyOrder(kept, patch.order);
        for (const element of next) {
          if (before.get(element.id) === element) continue;
          tx.objectStore("elements").put({ slug, id: element.id, element });
        }
        tx.objectStore("boards").put({ slug, order: next.map(({ id }) => id) });
        const at = now();
        const saved = savedRow(row ?? newRow(slug, untitled(at), at), next, at);
        tx.objectStore("drawings").put(saved);
        return { ...summary(saved), applied: merged.applied, rejected: merged.rejected };
      }),

    replace: (slug: string, scene: OsidrawFile, rev: number): Promise<Board> =>
      over(slug, (tx, row, elements) => {
        if (row?.rev !== rev) throw new Error("no such board, or it has moved on");
        for (const { id } of elements) tx.objectStore("elements").delete([slug, id]);
        for (const element of scene.elements) {
          tx.objectStore("elements").put({ slug, id: element.id, element });
        }
        tx.objectStore("boards").put({ slug, order: scene.elements.map(({ id }) => id) });
        const saved = savedRow(row, scene.elements, now());
        tx.objectStore("drawings").put(saved);
        const live = liveElements(scene.elements);
        return { ...summary(saved), scene: { type: "osidraw", version: 1, elements: live } };
      }),

    rename: (slug: string, title: string): Promise<void> =>
      over(slug, (tx, row) => {
        tx.objectStore("drawings").put({ ...(row ?? newRow(slug, title, now())), title });
      }),

    /** What the drafts write (`indexedDbBackend`), which knew nothing of the row. */
    draft: (
      slug: string,
      puts: readonly Shape[],
      gone: readonly string[],
      appended: readonly string[] | null,
    ): Promise<void> =>
      over(slug, (tx) => {
        for (const element of puts) {
          tx.objectStore("elements").put({ slug, id: element.id, element });
        }
        for (const id of gone) tx.objectStore("elements").delete([slug, id]);
        if (!appended) return;
        const current = tx.objectStore("boards").get(slug) as IDBRequest<
          { order: string[] } | undefined
        >;
        current.onsuccess = () => {
          const order = current.result?.order ?? [];
          const added = appended.filter((id) => !order.includes(id));
          tx.objectStore("boards").put({ slug, order: [...order, ...added] });
        };
      }),
  };
}

/** Repeatable random numbers (mulberry32), so a seed that fails fails again. */
function dice(seed: number) {
  let state = seed;
  const roll = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n: number) => Math.floor(roll() * n);
  return {
    upTo,
    chance: (p: number) => roll() < p,
    pick: <T>(from: readonly T[]): T => from[upTo(from.length)] as T,
    shuffled: <T>(from: readonly T[]): T[] =>
      from
        .map((value) => [roll(), value] as const)
        .sort(([a], [b]) => a - b)
        .map(([, value]) => value),
  };
}

describe("a save means what it meant when it read the whole board", () => {
  const SLUGS = ["board1", "board2"];

  /** All the database holds, as stored; `exact` is the one thing a row did not say before. */
  async function raw(idb: IDBFactory) {
    const database = await openDraftDb(idb);
    const tx = database.transaction(["elements", "boards", "drawings"], "readonly");
    const elements = tx.objectStore("elements").getAll();
    const orders = tx.objectStore("boards").getAll();
    const rows = tx.objectStore("drawings").getAll() as IDBRequest<{ exact?: boolean }[]>;
    await new Promise((resolve) => (tx.oncomplete = resolve));
    database.close();
    return {
      elements: elements.result as unknown[],
      orders: orders.result as unknown[],
      rows: rows.result.map(({ exact: _, ...row }) => row),
    };
  }

  const said = (promise: Promise<unknown>) =>
    promise.then(
      (value) => ({ value }),
      () => "refused",
    );

  it("over a board saved before rows said they were exact, once read whole", async () => {
    const [ours, before] = [new FakeIDBFactory(), new FakeIDBFactory()];
    const now = () => new Date(2026, 9, 20);
    const first = { elements: [shape("z"), shape("a", { x: 50 }), shape("m", { x: 90 })] };
    for (const idb of [ours, before]) {
      await writesAsBefore(idb, now).patchElements("board1", first);
    }
    const store = browserStore({ idb: ours, now });
    const reads = vi.spyOn(FakeIDBIndex.prototype, "getAll");

    for (const [version, whole] of [1, 0].entries()) {
      const patch = { elements: [shape("new", { version: version + 1, x: 20 })] };
      reads.mockClear();
      const ack = await store.patchElements("board1", patch);
      expect(reads).toHaveBeenCalledTimes(whole);
      expect(ack).toEqual(await writesAsBefore(before, now).patchElements("board1", patch));
      expect(await raw(ours)).toEqual(await raw(before));
    }
  });

  it("over any sequence of patches: the answer, every load, the gallery and what is stored", async () => {
    let saves = 0;
    let whole = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const { upTo, chance, pick, shuffled } = dice(seed);
      let clock = new Date(2026, 9, 20, 12, 0, 0).getTime();
      const now = () => new Date(clock);
      const side = () => {
        const idb = new FakeIDBFactory();
        vi.stubGlobal("indexedDB", idb);
        // Two tabs on the same boards, and the drafts another build would write under them.
        const tabs = [browserStore({ idb, now }), browserStore({ idb, now })] as const;
        return { idb, tabs, store: tabs[0], drafts: indexedDbBackend() };
      };
      const ours = side();
      const before = side();
      const reference = writesAsBefore(before.idb, now);

      /** What the page last knew of each board's elements: what the next edit starts from. */
      const known = new Map(SLUGS.map((slug) => [slug, new Map<string, Shape>()]));
      let made = 0;
      const place = (): Partial<Shape> => ({
        // Few values, so that several shapes share an edge of the board and boxes touch.
        x: upTo(7) * 10 - 30,
        y: upTo(7) * 10 - 30,
        width: (upTo(5) - 2) * 10,
        height: (upTo(5) - 2) * 10,
      });
      const element = (slug: string): Shape => {
        const board = known.get(slug)!;
        const old = board.size > 0 && chance(0.7) ? pick([...board.values()]) : null;
        if (!old) {
          made += 1;
          const image = chance(0.2) ? { type: "image", dataUrl: `data:${made}` } : {};
          // Ids that do not sort in the order they were made.
          return shape(`${pick(["a", "m", "z"])}${made}`, { ...place(), ...image });
        }
        const next: Shape = { ...old, version: old.version + 1, versionNonce: upTo(100) };
        if (chance(0.15)) next.version = Math.max(1, old.version - upTo(2));
        if (chance(0.3)) next.isDeleted = !old.isDeleted;
        if (chance(0.6)) Object.assign(next, place());
        if (chance(0.7)) delete next.dataUrl;
        return next;
      };
      const patchFor = (slug: string): ScenePatch<Shape> => {
        const board = known.get(slug)!;
        const size = chance(0.1) ? 0 : chance(0.1) ? 30 : 1 + upTo(3);
        // The same id twice in one patch happens here too, and is the merge's to settle.
        const elements = Array.from({ length: size }, () => element(slug));
        for (const each of elements) {
          const held = board.get(each.id);
          if (!held || each.version > held.version) {
            board.set(each.id, {
              ...each,
              ...(held?.dataUrl === undefined ? {} : { dataUrl: held.dataUrl }),
            });
          }
        }
        if (!chance(0.25)) return { elements };
        // Some ids missing, and one the board does not hold.
        const order = shuffled([...board.keys(), "nobody"]).filter(() => chance(0.9));
        return { elements, order };
      };

      for (let turn = 0; turn < 40; turn += 1) {
        const slug = pick(SLUGS);
        const where = `seed ${seed}, turn ${turn}`;
        if (chance(0.8)) clock += 1000;
        const kind = upTo(20);
        if (kind === 0) {
          // The drafts of another build: elements put and dropped with no word to the order.
          const puts = [element(slug), element(slug)];
          const gone = known.get(slug)!.size > 0 ? [pick([...known.get(slug)!.keys()])] : [];
          const appended = chance(0.5) ? puts.map(({ id }) => id) : null;
          await ours.drafts.write(slug, puts, gone, appended && { appended });
          await reference.draft(slug, puts, gone, appended);
        } else if (kind === 1) {
          const title = `Named ${turn}`;
          await ours.store.rename!(slug, title);
          await reference.rename(slug, title);
        } else if (kind === 2) {
          // The last one twice: a file may say so, and the board then holds it once.
          const scene = [shape("r1", place()), shape("r2", place()), shape("r2", place())];
          const swap = async (replace: typeof reference.replace) =>
            replace(slug, file(scene), (await before.store.get(slug)).rev);
          const swapped = await said(swap(ours.store.replace));
          expect(swapped, where).toEqual(await said(swap(reference.replace)));
        } else if (kind === 3) {
          // One that cannot be stored, after one that can: refused, and nothing half written.
          const broken = { ...element(slug), x: (() => 0) as unknown as number, version: 999 };
          const patch = { elements: [shape(`half${turn}`), broken] };
          expect(await said(ours.store.patchElements(slug, patch)), where).toBe("refused");
          expect(await said(reference.patchElements(slug, patch)), where).toBe("refused");
        } else if (kind === 4) {
          // Both tabs at once.
          const [one, two] = [patchFor(slug), patchFor(slug)];
          const acks = await Promise.all([
            ours.tabs[0].patchElements(slug, one),
            ours.tabs[1].patchElements(slug, two),
          ]);
          expect(acks, where).toEqual([
            await reference.patchElements(slug, one),
            await reference.patchElements(slug, two),
          ]);
        } else {
          const patch = patchFor(slug);
          const reads = vi.spyOn(FakeIDBIndex.prototype, "getAll");
          const ack = await ours.store.patchElements(slug, patch);
          saves += 1;
          whole += Math.min(1, reads.mock.calls.length);
          reads.mockRestore();
          expect(ack, where).toEqual(await reference.patchElements(slug, patch));
        }

        expect(await ours.store.list(), where).toEqual(await before.store.list());
        for (const each of SLUGS) {
          for (const tombstones of [false, true]) {
            const load = ({ store }: typeof ours) => said(store.get(each, { tombstones }));
            expect(await load(ours), where).toEqual(await load(before));
          }
        }
        expect(await raw(ours.idb), where).toEqual(await raw(before.idb));
      }
    }
    // Both ways to save were walked: most saves without the whole board, and many with it.
    expect(whole).toBeGreaterThan(100);
    expect(saves - whole).toBeGreaterThan(saves / 3);
  }, 120_000);
});
