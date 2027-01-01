/**
 * What the room lacks of ours that no frame brings it (`RealtimeChannel.onOwedToCopy`) is in
 * the stored copy, or will be: the room is told to read it once it is.
 *
 * No save is made for this, unlike what `heldBack.ts` is for: an edit lost as the link went is
 * rare, and the board it is on large.
 *
 * The debt can come after the save: drawn while the link was down, the edit is saved, and the
 * saver then says nothing more until the next one. So whoever is told of a debt asks whether
 * it is paid already, as well as listening for the save that pays it.
 */
export interface OwedToCopyDeps {
  /** Whether the stored copy has all that was done here: the last save landed, and no edit since. */
  isSaved: () => boolean;
  /** Tells the room the stored copy has it (`RealtimeChannel.sendStored(EVERYONE)`). */
  announce: () => void;
}

export class OwedToCopy {
  private owed = false;

  constructor(private readonly deps: OwedToCopyDeps) {}

  /**
   * The room is owed what we did. Settled once whoever is calling is done: one send can keep
   * back several elements, and they are one read for everyone.
   */
  note(): void {
    this.owed = true;
    queueMicrotask(() => {
      if (this.deps.isSaved()) this.saved();
    });
  }

  /** Everything done here is in the stored copy. */
  saved(): void {
    if (!this.owed) return;
    this.owed = false;
    this.deps.announce();
  }
}
