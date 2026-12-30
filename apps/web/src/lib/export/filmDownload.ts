import type { Filmed, FilmFormat, FilmJob } from "./boardExport.ts";
import type { FilmCan } from "./encoders.ts";
import { keepPicks, readPicks, type FilmPicks } from "./filmChoice.ts";
import type { FilmWords } from "./words.ts";

/**
 * Download, from the button to the file: what the panel's rows show and the only thing
 * that starts a film.
 *
 * A plain class that says its state through one callback, as the recording's is
 * (`recording/session.ts`), so that what a person is told when this browser will not — no
 * encoder, a voice it cannot read, a disk that is full — is a unit test. The board, the
 * encoders and the disk are handed in.
 */

export interface FilmState {
  /** What this browser makes; `null` until it has been asked. */
  can: FilmCan | null;
  picks: FilmPicks;
  /** The film being made, and how far it is, 0 to 1. */
  making: { format: FilmFormat; fraction: number } | null;
  /** The last thing worth telling her, until the next thing she does. */
  notice: string | null;
  /** Voices this browser cannot read: it made nothing, and asks before it does without. */
  unheard: boolean;
  /**
   * The file that was just made, until the next thing she does: nothing else in view says
   * that it is done — its row in the list is under everything, off a phone's screen.
   */
  made: { name: string; bytes: number; ms: number } | null;
}

/** What the board hands over to be filmed, once it is ready to be. */
export type FilmReady = Omit<FilmJob, "format" | "onProgress" | "cancelled" | "withoutUnheard">;

export interface FilmDeps {
  can: () => Promise<FilmCan>;
  /**
   * Gets the board ready — nothing on it but the drawing, its pictures' plans read, its
   * faces loaded — and hands it over, or `null` when there is nothing to film. Without
   * `voiced`, the film has no sound.
   */
  ready: (format: FilmFormat, picks: FilmPicks, voiced: boolean) => Promise<FilmReady | null>;
  /** Gives the board back to her, whatever came of it. */
  release: () => Promise<void>;
  film: (job: FilmJob) => Promise<Filmed>;
  /**
   * Keeps the file with the recordings, and hands it to the browser to be downloaded. Its
   * name, or `null` when there was nowhere to hand it to.
   */
  save: (blob: Blob, ext: FilmFormat, durationMs: number) => Promise<string | null>;
  storage: Pick<Storage, "getItem" | "setItem"> | undefined;
  onChange: (state: FilmState) => void;
  words: FilmWords;
}

const NOTHING_SAID = { notice: null, unheard: false, made: null } as const;

export class FilmDownload {
  private state: FilmState;
  private asked = false;
  private stopped = false;
  private busy = false;

  constructor(private readonly deps: FilmDeps) {
    this.state = {
      can: null,
      picks: readPicks(deps.storage),
      making: null,
      notice: null,
      unheard: false,
      made: null,
    };
  }

  get current(): FilmState {
    return this.state;
  }

  private set(patch: Partial<FilmState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.state);
  }

  /**
   * Asks the browser what it can make, once. When the rows are first shown and not before:
   * the answer takes a little encoding, and most boards are never downloaded.
   */
  ask(): void {
    if (this.asked) return;
    this.asked = true;
    void this.deps.can().then((can) => this.set({ can }));
  }

  pick(patch: Partial<FilmPicks>): void {
    if (this.busy) return;
    const picks = { ...this.state.picks, ...patch };
    keepPicks(this.deps.storage, picks);
    // What was said was about what was picked before.
    this.set({ picks, ...NOTHING_SAID });
  }

  /**
   * Makes the film as `format` and saves it. `voiced`: with her voice in it.
   * `withoutUnheard`: she has been told which voices cannot be read, and goes on.
   */
  async make(format: FilmFormat, voiced: boolean, withoutUnheard = false): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.stopped = false;
    this.set(NOTHING_SAID);
    const { words } = this.deps;
    const name = words.formats[format];
    try {
      const ready = await this.deps.ready(format, this.state.picks, voiced);
      if (!ready) return;
      this.set({ making: { format, fraction: 0 } });
      const made = await this.deps.film({
        ...ready,
        format,
        withoutUnheard,
        onProgress: (fraction) => this.set({ making: { format, fraction } }),
        cancelled: () => this.stopped,
      });
      if (made.kind === "made") {
        const saved = await this.deps.save(made.blob, made.ext, made.durationMs);
        const { size: bytes } = made.blob;
        if (saved !== null) this.set({ made: { name: saved, bytes, ms: made.durationMs } });
      } else if (made.kind === "no-encoder") this.set({ notice: words.refused(name, made.of) });
      else if (made.kind === "unheard") {
        this.set({ notice: words.unheard(made.scenes.map((at) => at + 1)), unheard: true });
      }
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      this.set({ notice: words.failed(why) });
    } finally {
      this.set({ making: null });
      this.busy = false;
      await this.deps.release();
    }
  }

  cancel(): void {
    this.stopped = true;
  }
}
