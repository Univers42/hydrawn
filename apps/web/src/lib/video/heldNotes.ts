/**
 * Sentences typed in the Script section for a scene someone else in the room holds.
 *
 * Nobody else may write on it until they let go (`engine/peers.rs`), and having a scene
 * selected is holding it: the engine refuses the sentence, and the field would go on
 * showing words that are on no scene. So they are kept here, and written once the scene is
 * let go — unless its sentence was changed meanwhile by whoever had it, when theirs stays
 * and the field shows it.
 */
export class HeldNotes {
  private readonly waiting = new Map<string, { note: string; over: string }>();

  /** Keeps `note` for scene `frameId`, whose sentence is `over` now. */
  keep(frameId: string, note: string, over: string): void {
    const first = this.waiting.get(frameId)?.over ?? over;
    if (note === over) this.waiting.delete(frameId);
    else this.waiting.set(frameId, { note, over: first });
  }

  /** What waits to be written on `frameId`, if anything does. */
  waitingFor(frameId: string): string | undefined {
    return this.waiting.get(frameId)?.note;
  }

  /** A sentence was written on `frameId`: nothing older is to be. */
  drop(frameId: string): void {
    this.waiting.delete(frameId);
  }

  /** Lets go of what is still waiting, which nothing will write. Whether there was any. */
  forget(): boolean {
    const any = this.waiting.size > 0;
    this.waiting.clear();
    return any;
  }

  /**
   * The words that waited for a scene that is no more, taken out: nothing will ever write
   * them, and whoever wrote them is to be told. `noteOf` as for {@link due}.
   */
  lost(noteOf: (frameId: string) => string | undefined): string[] {
    const gone = [...this.waiting].filter(([frameId]) => noteOf(frameId) === undefined);
    for (const [frameId] of gone) this.waiting.delete(frameId);
    return gone.map(([, { note }]) => note);
  }

  /**
   * The sentences to write now, taken out: those whose scene nobody holds any more and
   * still says what it said. `noteOf` is a scene's sentence, `undefined` for no such scene.
   */
  due(
    held: (frameId: string) => boolean,
    noteOf: (frameId: string) => string | undefined,
  ): { frameId: string; note: string }[] {
    const ready: { frameId: string; note: string }[] = [];
    for (const [frameId, { note, over }] of this.waiting) {
      if (held(frameId)) continue;
      this.waiting.delete(frameId);
      if (noteOf(frameId) === over) ready.push({ frameId, note });
    }
    return ready;
  }
}
