/**
 * The page's side of "Connect your AI": the pairing this browser hands out, and the link
 * that is on or off.
 *
 * Off is the state a board opens in, and off opens no socket — an unshared drawing
 * connects to nothing until its owner asks (`e2e/public/nothingLeaves.spec.ts`). The
 * pairing is the browser's, not a drawing's: an AI client is set up once, and from then
 * on turning the link on is all a board needs.
 */
import {
  PageLink,
  formatCode,
  newPairing,
  parseCode,
  systemSocket,
  systemTimers,
  type OpenSocket,
  type Pairing,
  type PageState,
  type Timers,
  type ToolResult,
} from "@hydrawn/ai-link";

export type AiLinkState = { status: "off" } | PageState;

/** Where the pairing code is kept, in localStorage. */
export const PAIRING_KEY = "hydrawn:ai-pairing";

export interface AiLinkOptions {
  /** The relay to meet on, as an absolute `ws://` or `wss://` URL. */
  relay: string;
  /** Where the pairing is kept between visits; null keeps it for this page only. */
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  /** Runs one tool on the board that is open. */
  run(tool: string, args: unknown): Promise<ToolResult>;
  onState(state: AiLinkState): void;
  open?: OpenSocket;
  timers?: Timers;
}

export class AiLink {
  private readonly options: AiLinkOptions;
  private pairing: Pairing;
  private link: PageLink | null = null;
  private current: AiLinkState = { status: "off" };

  constructor(options: AiLinkOptions) {
    this.options = options;
    this.pairing = this.kept() ?? this.mint();
  }

  /** The pairing as the one word an AI client is given. */
  get code(): string {
    return formatCode(this.pairing);
  }

  get state(): AiLinkState {
    return this.current;
  }

  turnOn(): void {
    if (this.link) return;
    this.link = new PageLink({
      pairing: this.pairing,
      open: this.options.open ?? systemSocket,
      timers: this.options.timers ?? systemTimers,
      run: this.options.run,
      onState: (state) => this.enter(state),
    });
    this.link.start();
  }

  turnOff(): void {
    if (!this.link) return;
    this.link.stop();
    this.link = null;
    this.enter({ status: "off" });
  }

  /** The owner's yes, or no, to the AI client now asking. */
  allow(): void {
    this.link?.allow();
  }

  deny(): void {
    this.link?.deny();
  }

  /**
   * A new pairing, at once: the old code reaches nothing from here on, and every AI client
   * set up with it has to be set up again. A link that was on comes back on the new one.
   */
  newCode(): string {
    const wasOn = this.link !== null;
    // Without a word to anyone: the link coming straight back is not the link going off.
    this.link?.stop();
    this.link = null;
    this.pairing = this.mint();
    if (wasOn) this.turnOn();
    return this.code;
  }

  private enter(state: AiLinkState): void {
    this.current = state;
    this.options.onState(state);
  }

  /** The pairing this browser already has, if it is one and is for this relay. */
  private kept(): Pairing | null {
    try {
      const code = this.options.storage?.getItem(PAIRING_KEY);
      if (!code) return null;
      const pairing = parseCode(code);
      return pairing.relay === this.options.relay ? pairing : null;
    } catch {
      // A code that is not one, or a store that will not be read: make another.
      return null;
    }
  }

  private mint(): Pairing {
    const pairing = newPairing(this.options.relay);
    try {
      this.options.storage?.setItem(PAIRING_KEY, formatCode(pairing));
    } catch {
      // Private browsing, or a full store: the pairing lasts as long as the page does.
    }
    return pairing;
  }
}
