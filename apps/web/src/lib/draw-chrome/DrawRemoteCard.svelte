<script lang="ts">
  import type { CardState } from "../remote/remoteDesk.ts";
  import { REMOTE_WORDS } from "../remote/remoteSays.ts";
  import { qrSource } from "./qr.ts";

  /**
   * "Present from your phone", over the slide: the code to scan and the box for the number
   * the phone shows. It draws the step it is given (`remote/remoteDesk.ts`) and says what
   * was pressed. Whose its keys are is `presentRun.ts` › `remoteKey`; with no show on,
   * Escape is its own. It takes the focus; the board gives it back, to the bar or to itself.
   */
  let {
    card,
    quiet,
    onShare,
    onDigits,
    onNewCode,
    onDisconnect,
    onPresent,
    onClose,
  }: {
    card: CardState;
    /** The connected phone has not been heard from lately. */
    quiet: boolean;
    onShare: () => void;
    onDigits: (digits: string) => void;
    onNewCode: () => void;
    onDisconnect: () => void;
    onPresent: () => void;
    onClose: () => void;
  } = $props();

  const words = REMOTE_WORDS.card;

  let root: HTMLDivElement | undefined = $state();
  let digits = $state("");

  // Each step is worked from its own first control: the box, or the first button.
  $effect(() => {
    void card.at;
    digits = "";
    const first = root?.querySelector<HTMLInputElement | HTMLButtonElement>(
      "input, .actions button",
    );
    // A button that is off hears no key, Escape among them.
    (first && !first.disabled ? first : root)?.focus();
  });

  function enter(box: HTMLInputElement, text: string): void {
    digits = box.value = text.replace(/[^0-9]/g, "").slice(0, 2);
    if (digits.length < 2) return;
    onDigits(digits);
    // Wrong, it is typed again from nothing; right, the box goes.
    digits = box.value = "";
  }

  /** A key for the box that was pressed with the focus elsewhere: it brings the focus too. */
  export function type(key: string): void {
    const box = root?.querySelector("input");
    if (!box) return;
    box.focus();
    enter(box, /^[0-9]$/.test(key) ? digits + key : digits.slice(0, -1));
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onClose();
  }
</script>

<div
  class="remote-card pop-in"
  class:wide={card.at === "open"}
  data-remote-card
  role="dialog"
  aria-label={REMOTE_WORDS.open}
  tabindex="-1"
  bind:this={root}
  onkeydown={onKeydown}
>
  {#if card.at === "open"}
    <img class="qr" src={qrSource(card.link)} alt={words.qr} />
    <div class="side">
      <h2>{REMOTE_WORDS.open}</h2>
      <ol>
        <li>{words.scan}</li>
        <li>{words.type}</li>
      </ol>
      <input
        type="text"
        inputmode="numeric"
        autocomplete="off"
        maxlength="2"
        aria-label={words.box}
        value={digits}
        oninput={(event) => enter(event.currentTarget, event.currentTarget.value)}
      />
      <p class="said" class:wrong={card.reached && card.wrong !== null} role="status">
        {#if !card.reached}
          {words.unreached}
        {:else if card.wrong}
          {#key card.wrong.times}<span>{words.wrong(card.wrong.digits)}</span>{/key}
        {:else if card.crowded}
          {words.crowded}
        {:else if card.waiting > 0}
          {words.waiting(card.waiting)}
        {/if}
      </p>
      <p class="what">{words.what}</p>
      <div class="actions">
        {#if card.crowded}
          <button type="button" class="main" onclick={onNewCode}>{words.newCode}</button>
        {/if}
        <button type="button" onclick={onClose}>{words.close}</button>
      </div>
    </div>
  {:else}
    <h2>{REMOTE_WORDS.open}</h2>
    {#if card.at === "share" || card.at === "sharing"}
      <p>{words.share}</p>
      {#if card.at === "share" && card.failed}
        <p class="said wrong" role="alert">{words.shareFailed}</p>
      {/if}
      <div class="actions">
        <button type="button" class="main" disabled={card.at === "sharing"} onclick={onShare}>
          {card.at === "sharing" ? words.sharing : card.failed ? words.tryAgain : words.shareNow}
        </button>
        <button type="button" onclick={onClose}>{words.notNow}</button>
      </div>
    {:else if card.at === "making"}
      <p role="status">{words.making}</p>
      <div class="actions"><button type="button" onclick={onClose}>{words.close}</button></div>
    {:else if card.at === "chosen"}
      <p class="done" role="status">{words.chosen}</p>
    {:else if card.at === "expired"}
      <p role="status">{words.expired}</p>
      <div class="actions">
        <button type="button" class="main" onclick={onNewCode}>{words.newCode}</button>
        <button type="button" onclick={onClose}>{words.close}</button>
      </div>
    {:else}
      <p role="status">
        {card.at === "after" ? words.after : quiet ? words.quiet : words.connected}
      </p>
      <div class="actions">
        {#if card.at === "after"}
          <button type="button" class="main" onclick={onPresent}>{words.present}</button>
        {:else}
          <button type="button" class="main" onclick={onNewCode}>{words.another}</button>
        {/if}
        <button type="button" onclick={onDisconnect}>{words.disconnect}</button>
        <button type="button" onclick={onClose}>{words.close}</button>
      </div>
    {/if}
  {/if}
</div>

<style>
  /* A sheet of the chrome like the windows' (`DrawShortcutsDialog.svelte`), with no scrim: it
     lies over the show, and the show goes on behind it. */
  .remote-card {
    position: absolute;
    inset: 0;
    margin: auto;
    height: fit-content;
    /* Over a blanked screen (`.present-blank`, 95): the code can be scanned from there. */
    z-index: 96;
    box-sizing: border-box;
    width: min(440px, calc(100% - 32px));
    max-height: calc(100% - 32px);
    overflow-y: auto;
    padding: 24px;
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-xl);
    background: var(--chrome);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
    color: var(--ink);
    font-size: 15px;
    line-height: 1.45;
    cursor: default;
  }

  .remote-card:focus {
    outline: none;
  }

  .wide {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 24px;
    width: min(780px, calc(100% - 32px));
  }

  /* White behind it in both themes: a camera reads dark on light. */
  .qr {
    width: min(340px, 60vh, 100%);
    aspect-ratio: 1;
    border-radius: var(--r-md);
    background: #ffffff;
  }

  .side {
    flex: 1 1 280px;
    min-width: 0;
  }

  h2 {
    margin: 0 0 12px;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  p {
    margin: 0 0 14px;
  }

  ol {
    margin: 0 0 14px;
    padding-left: 1.3em;
  }

  input {
    width: 3.2em;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--chrome);
    color: var(--fg-strong);
    text-align: center;
    font-family: var(--font-mono);
    font-size: 30px;
    font-weight: 600;
    letter-spacing: 0.12em;
    font-variant-numeric: tabular-nums;
  }

  /* Room kept for the line, so nothing under it moves when it comes. */
  .said {
    min-height: 1.45em;
    margin: 8px 0;
    color: var(--muted);
  }

  .wrong {
    color: var(--danger);
  }

  .what {
    font-size: 13px;
    color: var(--muted);
  }

  .done {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  /* A quiet button; they are a finger tall, for the card is as often pressed as clicked. */
  .remote-card .actions button {
    min-height: 40px;
    padding: 0 18px;
    border: none;
    border-radius: var(--r-full);
    background: var(--track);
    color: var(--ink);
    font-size: 14px;
    font-weight: 600;
  }

  .remote-card .actions button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  /* The one filled button of the sheet. */
  .remote-card .actions .main {
    background: var(--fill);
    color: #ffffff;
  }

  .remote-card .actions .main:hover:not(:disabled) {
    background: var(--fill);
    filter: brightness(0.94);
  }

  @media (prefers-reduced-motion: reduce) {
    .remote-card {
      animation: none;
    }
  }
</style>
