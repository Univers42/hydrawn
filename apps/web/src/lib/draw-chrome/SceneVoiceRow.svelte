<script lang="ts">
  import type { VoiceFacts } from "@osionos/draw-engine/types";
  import { formatElapsed } from "../recording/recorder.ts";
  import { bars, decodeEnv } from "../sound/envelope.ts";
  import { SOUND_FILE_TYPES, trimEnds, type SceneVoiceHost } from "../sound/voiceHost.ts";
  import { SOUND_WORDS } from "../sound/words.ts";
  import { rootOf } from "./shadowRoot.ts";
  import VoiceNotice from "./VoiceNotice.svelte";

  /**
   * One scene's voice: a microphone, a sound brought in, a thin waveform with its two
   * trimmed ends, and the take while it is being recorded.
   *
   * One component, so the desktop's Scene section, the Voice step of the board tab, a
   * phone's sheet and a tablet's popover are the same row. It shows and forwards: the
   * take is the session's (`sound/voiceSession.ts`), the voice is the engine's
   * (`engine.sceneVoices`), and a trim is written by the engine as one step.
   */
  let {
    frameId,
    number = null,
    voice,
    host,
    explain = true,
  }: {
    frameId: string;
    /** The scene's place in the film, for a screen reader; `null` where the row needs none. */
    number?: number | null;
    /** This scene's voice, or `null` when it has none. */
    voice: VoiceFacts | null;
    host: SceneVoiceHost;
    /**
     * Whether this row says, where the browser cannot record, that it cannot and what to
     * do instead. A list of rows says it once, above them, and turns it off here.
     */
    explain?: boolean;
  } = $props();

  const words = SOUND_WORDS;
  /** How many bars the waveform is drawn with: as many as a narrow panel has room for. */
  const BARS = 64;

  /** What just went wrong with this scene's voice, said here: it is where she pressed. */
  const notice = $derived(host.state.about === frameId ? host.state.notice : null);
  const mine = $derived(host.state.frameId === frameId ? host.state.status : "idle");
  const busy = $derived(host.state.status !== "idle");
  const shape = $derived(voice ? bars(decodeEnv(voice.env ?? ""), BARS) : []);
  const from = $derived(voice?.from ?? 0);
  const to = $derived(voice?.to ?? voice?.ms ?? 0);
  const seconds = (ms: number): string => words.seconds(ms / 1000);

  let picker = $state<HTMLInputElement | null>(null);

  /**
   * A take started from the keyboard is ended and heard from it: the focus goes with the
   * take — to the row itself while there is no button to press, to "Stop and keep", then to
   * "Listen". Started with the mouse, the row never had the focus, and takes none.
   */
  let row = $state<HTMLElement>();
  let followed = false;
  /** The take was ended to be kept: it is being read, and is there next. */
  let kept = false;

  function record(event: MouseEvent): void {
    // A click with no press under it is Enter's, or Space's.
    followed = event.detail === 0;
    host.onRecord(frameId);
  }

  $effect(() => {
    const now = mine;
    if (!followed || !row) return;
    const has = rootOf(row).activeElement;
    // She has gone on to something else: the focus is hers.
    if (has !== null && has !== document.body && !row.contains(has)) {
      followed = false;
      return;
    }
    const find = (name: string): HTMLElement | null =>
      row?.querySelector<HTMLElement>(`[data-take="${name}"]`) ?? null;
    if (now === "recording") find("stop")?.focus();
    else if (now === "idle") {
      // Thrown away, there is nothing new to hear.
      ((kept ? find("listen") : null) ?? find("record"))?.focus();
      followed = false;
    } else row.focus();
    kept = now === "reading" || now === "waiting";
  });

  /** Held down, the Enter that started a take would end it, and start the next. */
  function onceEach(event: KeyboardEvent): void {
    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
  }

  function trim(start: number, end: number): void {
    if (!voice) return;
    const ends = trimEnds(start, end, voice.ms);
    host.onTrim(frameId, ends.from, ends.to);
  }

  function picked(input: HTMLInputElement): void {
    const file = input.files?.[0];
    // Emptied, so the same file picked again is a change again.
    input.value = "";
    if (file) host.onBringIn(frameId, file);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="voice"
  role="group"
  aria-label={number === null ? words.title : words.ofScene(number)}
  tabindex="-1"
  data-scene={frameId}
  bind:this={row}
  onkeydown={onceEach}
>
  {#if mine === "recording" || mine === "asking"}
    <p class="status" role="status">
      {mine === "asking" ? words.asking : words.recording(formatElapsed(host.state.ms))}
    </p>
    {#if mine === "recording"}
      <div
        class="level"
        role="meter"
        aria-label={words.level}
        aria-valuenow={host.state.level}
        aria-valuemin="0"
        aria-valuemax="1"
      >
        <span style:width={`${Math.round(host.state.level * 100)}%`}></span>
      </div>
    {/if}
    <div class="buttons">
      {#if mine === "recording"}
        <button
          type="button"
          class="primary"
          data-take="stop"
          onmousedown={(event) => event.preventDefault()}
          onclick={host.onStop}>{words.stopKeep}</button
        >
      {/if}
      <button type="button" onmousedown={(event) => event.preventDefault()} onclick={host.onCancel}
        >{words.cancel}</button
      >
    </div>
  {:else if mine === "reading"}
    <p class="status" role="status">{words.reading}</p>
  {:else if mine === "waiting"}
    <p class="status" role="status">{words.waiting}</p>
    <div class="buttons">
      <button type="button" onmousedown={(event) => event.preventDefault()} onclick={host.onCancel}
        >{words.cancel}</button
      >
    </div>
  {:else}
    {#if voice}
      <div class="wave" class:away={!voice.hasSound}>
        <svg
          viewBox={`0 0 ${Math.max(1, shape.length)} 10`}
          preserveAspectRatio="none"
          role="img"
          aria-label={words.waveform(seconds(voice.playedMs))}
        >
          {#each shape as level, at (at)}
            {@const cut = ((at + 0.5) / shape.length) * voice.ms}
            <rect
              class:cut={cut < from || cut > to}
              x={at + 0.15}
              y={5 - Math.max(0.3, level * 4.7)}
              width="0.7"
              height={Math.max(0.6, level * 9.4)}
            />
          {/each}
        </svg>
        <span class="length">{seconds(voice.playedMs)}</span>
      </div>
      {#if voice.hasSound}
        <div class="trim">
          <input
            type="range"
            min="0"
            max={voice.ms}
            step="20"
            value={from}
            aria-label={words.trimStart}
            aria-valuetext={seconds(from)}
            onchange={(event) => trim(Number(event.currentTarget.value), to)}
          />
          <input
            type="range"
            min="0"
            max={voice.ms}
            step="20"
            value={to}
            aria-label={words.trimEnd}
            aria-valuetext={seconds(to)}
            onchange={(event) => trim(from, Number(event.currentTarget.value))}
          />
        </div>
        {#if voice.from !== undefined || voice.to !== undefined}
          <p class="hint">{words.trimmed(seconds(from), seconds(to))}</p>
        {/if}
      {:else}
        <p class="hint">{words.onItsWay}</p>
      {/if}
    {:else}
      <p class="hint">{words.none}</p>
    {/if}
    <!-- Over the buttons and not under them: under the last one it was off a phone's screen. -->
    {#if notice}
      <VoiceNotice {notice} onDismiss={host.onDismiss} />
    {/if}
    <div class="buttons">
      {#if host.canRecord}
        <button
          type="button"
          class:primary={!voice}
          data-take="record"
          disabled={busy}
          onmousedown={(event) => event.preventDefault()}
          onclick={record}
        >
          <span class="dot" aria-hidden="true"></span>
          {voice ? words.recordAgain : words.record}
        </button>
      {/if}
      <button
        type="button"
        data-take="bring"
        disabled={busy}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => {
          host.onWake();
          picker?.click();
        }}>{words.bringIn}</button
      >
      {#if voice?.hasSound}
        <button
          type="button"
          class:on={host.listening === frameId}
          data-take="listen"
          aria-pressed={host.listening === frameId}
          disabled={busy}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => host.onListen(frameId)}
          >{host.listening === frameId ? words.stopListening : words.listen}</button
        >
      {/if}
      {#if voice}
        <button
          type="button"
          disabled={busy}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => host.onRemove(frameId)}>{words.remove}</button
        >
      {/if}
      {#if !voice && host.offers.includes(frameId)}
        <button
          type="button"
          disabled={busy}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => host.onPutBack(frameId)}>{words.putBack}</button
        >
      {/if}
    </div>
    {#if explain && !host.canRecord}
      <p class="hint">{words.cannotRecord}</p>
    {/if}
    <input
      bind:this={picker}
      class="picker"
      type="file"
      accept={SOUND_FILE_TYPES}
      tabindex="-1"
      aria-hidden="true"
      onchange={(event) => picked(event.currentTarget)}
    />
  {/if}
</div>

<style>
  .voice {
    display: grid;
    gap: 6px;
    margin-bottom: 12px;
    min-width: 0;
  }

  .status {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-strong);
    font-variant-numeric: tabular-nums;
  }

  .hint {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .wave {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  svg {
    flex: 1;
    min-width: 0;
    height: 22px;
    border-radius: 4px;
    background: var(--bg-hover);
  }

  rect {
    fill: var(--accent);
  }

  /* What is trimmed away is still there, and can be brought back: dimmed, not gone. */
  rect.cut,
  .away rect {
    fill: var(--muted);
    opacity: 0.45;
  }

  .length {
    flex: none;
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  /* The two ends, one slider each over the same track: the start above, the end below. */
  .trim {
    display: grid;
    gap: 0;
  }

  .trim input {
    width: 100%;
    height: 16px;
    margin: 0;
    accent-color: var(--accent);
  }

  .level {
    height: 6px;
    border-radius: 3px;
    background: var(--bg-hover);
    overflow: hidden;
  }

  .level span {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    flex: 1 1 auto;
    min-height: 28px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  button.primary {
    border-color: var(--fill);
    background: var(--fill);
    color: #fff;
  }

  /* Still the one filled button under the pointer: darker, not emptied. */
  button.primary:hover:not(:disabled) {
    background: var(--fill);
    filter: brightness(0.92);
  }

  button.on {
    border-color: var(--accent);
    color: var(--accent-text);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #e03131;
  }

  button.primary .dot {
    background: #fff;
  }

  /* The file picker is the button's: it is never seen, and never in the tab order. */
  .picker {
    display: none;
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  /* A finger needs more than a pointer does. */
  @media (pointer: coarse) {
    button {
      min-height: 36px;
    }

    .trim input {
      height: 36px;
    }
  }

  /* Reduced motion: nothing of this row eases, as nothing of the panel's does. */
  @media (prefers-reduced-motion: reduce) {
    button,
    input,
    .level span {
      transition: none;
    }
  }
</style>
