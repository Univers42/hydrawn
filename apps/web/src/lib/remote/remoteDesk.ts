/**
 * The remote as the big screen shows it: which card is up, and the phone's standing.
 *
 * The card's steps are here and not in the board: sharing first where the rule asks for it
 * (`remoteRules.ts` › `firstStep`), the code, the phone chosen, and what to do with a phone
 * that is connected already. `DrawRemoteCard.svelte` draws `card`; nothing else decides.
 */
import { systemTimers, type Timers } from "@hydrawn/ai-link/transport";
import { RemoteHost, type CodeState, type RemoteHostOptions } from "./remoteHost.ts";
import { CHOSEN_SHOWN_MS, firstStep } from "./remoteRules.ts";

export type CardState =
  /** The drawing is not shared: asked about first. `failed`: the last try did not work. */
  | { at: "share"; failed: boolean }
  | { at: "sharing" }
  | CodeState
  /** A phone is the remote: another one, or none. */
  | { at: "connected" }
  /** The same with the show over, for as long as the pairing lasts. */
  | { at: "after" };

export interface DeskState {
  card: CardState | null;
  phone: "here" | "quiet" | null;
}

export interface RemoteDeskOptions extends Omit<RemoteHostOptions, "onState"> {
  /** Whether the drawing is shared now. */
  shared(): boolean;
  shareLive(): Promise<unknown>;
  onState(state: DeskState): void;
}

export class RemoteDesk {
  private readonly options: RemoteDeskOptions;
  private readonly timers: Timers;
  private readonly host: RemoteHost;
  /** The card's own step, or null while it shows the host's code or nothing. */
  private step: Extract<CardState, { at: "share" | "sharing" | "connected" }> | null = null;
  private code: CodeState | null = null;
  private phone: DeskState["phone"] = null;
  private shutting: unknown = null;
  private said = "";

  constructor(options: RemoteDeskOptions) {
    this.options = options;
    this.timers = options.timers ?? systemTimers;
    this.host = new RemoteHost({
      ...options,
      onState: ({ code, phone }) => {
        this.code = code;
        this.phone = phone;
        // The pairing ended with its card up: there is nothing left to choose about it.
        if (phone === null && this.step?.at === "connected") this.step = null;
        if (code?.at === "chosen") {
          this.shutting ??= this.timers.set(() => this.close(), CHOSEN_SHOWN_MS);
        }
        this.tell();
      },
    });
  }

  /** The menu's row or the bar's button. */
  open(): void {
    if (this.phone !== null) {
      this.host.closeCode();
      this.step = { at: "connected" };
      this.tell();
    } else this.newCode();
  }

  /** A first code, or another: shared first where the rule asks for it. */
  newCode(): void {
    if (firstStep(this.options.shared()) === "share") {
      this.step = { at: "share", failed: false };
      this.tell();
      return;
    }
    this.step = null;
    this.stopShutting();
    void this.host.newCode();
  }

  /** "Share live", on the card. */
  async share(): Promise<void> {
    if (this.step?.at !== "share") return;
    const mine: CardState = { at: "sharing" };
    this.step = mine;
    this.tell();
    let failed = false;
    try {
      await this.options.shareLive();
    } catch {
      failed = true;
    }
    // Shut meanwhile, or gone with its show: the drawing is shared, and no code is wanted.
    if (this.step !== mine) return;
    if (failed) {
      this.step = { at: "share", failed: true };
      this.tell();
      return;
    }
    this.step = null;
    void this.host.newCode();
  }

  choose(digits: string): void {
    this.host.choose(digits);
  }

  close(): void {
    this.step = null;
    this.stopShutting();
    this.host.closeCode();
    this.tell();
  }

  disconnect(): void {
    this.host.disconnect();
    this.close();
  }

  /** The show moved, began or ended. A card goes with the show it was over. */
  changed(): void {
    this.host.changed();
    const over = this.options.view().show === "off";
    if (over && !this.wasOff) this.close();
    this.wasOff = over;
  }

  private wasOff = false;

  dispose(): void {
    this.stopShutting();
    this.step = null;
    this.host.dispose();
  }

  private stopShutting(): void {
    this.timers.clear(this.shutting);
    this.shutting = null;
  }

  private card(): CardState | null {
    if (this.step?.at === "connected" && this.options.view().show === "off") {
      return { at: "after" };
    }
    return this.step ?? this.code;
  }

  private tell(): void {
    const state: DeskState = { card: this.card(), phone: this.phone };
    const said = JSON.stringify(state);
    if (said === this.said) return;
    this.said = said;
    this.options.onState(state);
  }
}
