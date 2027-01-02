<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import { tick } from "svelte";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { formatBytes, formatElapsed, type RecordingFormat } from "../recording/recorder.ts";
  import { totalBytes } from "../recording/recordingStore.ts";
  import { UNSAVED, type RecordingState } from "../recording/session.ts";
  import type { DownloadHost } from "../export/filmChoice.ts";
  import { FILM_WORDS } from "../export/words.ts";
  import PanelDownload from "./PanelDownload.svelte";

  /**
   * The board tab's Video section: download the video (`PanelDownload.svelte`), or record
   * the board; and keep, download or delete what was made. A view of `RecordingSession`'s state and nothing more — every decision
   * (which format, what a refused microphone means, where a take goes when the disk is
   * full) is the session's, so it is a unit test (`recording/session.test.ts`).
   */
  let {
    recording,
    onToggle,
    onFormat,
    onMicrophone,
    onDownload,
    onRemove,
    onSeen = () => {},
    onRecordVideo,
    download = null,
  }: {
    recording: RecordingState;
    onToggle: () => void;
    onFormat: (format: RecordingFormat) => void;
    onMicrophone: (on: boolean) => void;
    onDownload: (id: string) => void;
    onRemove: (id: string) => void;
    /** The take just kept has been brought into view. */
    onSeen?: () => void;
    /**
     * Plays the board scene by scene and records it, stopping when the last scene has
     * been held. Unset on a board with no scenes: there is nothing to play.
     */
    onRecordVideo?: (() => void) | undefined;
    /** The Download rows; `null` on a board with no scenes: there is no video to make. */
    download?: DownloadHost | null;
  } = $props();

  const FORMAT_LABEL: Record<RecordingFormat, string> = { mp4: "MP4", webm: "WebM" };

  const supported = $derived(recording.formats.length > 0);
  const active = $derived(recording.status === "recording");
  const busy = $derived(recording.status === "starting" || recording.status === "saving");
  const formatOptions = $derived(
    recording.formats.map((format) => ({ label: FORMAT_LABEL[format], value: format })),
  );
  const used = $derived(totalBytes(recording.recordings));

  /**
   * The take just recorded, brought into view: its file was in a list a screen further
   * down with nothing to say so. A video made by Download is not: it is said under its button.
   */
  let unkept = $state<HTMLElement>();
  let takes = $state<HTMLElement>();
  $effect(() => {
    if (recording.fresh === null) return;
    // Newest first: the one just kept is the first of the list.
    const made = recording.fresh === UNSAVED ? unkept : takes?.firstElementChild;
    if (!made) return;
    // Once the panel is whole: as it opens it takes the focus on its first scene
    // (`DrawInspector.svelte` › `boardFocus`), and the browser scrolls back up to that.
    void tick().then(() => {
      made.scrollIntoView({ block: "nearest" });
      onSeen();
    });
  });

  const recordLabel = $derived.by(() => {
    if (recording.status === "starting") return "Starting…";
    if (recording.status === "saving") return "Saving…";
    return active ? `Stop · ${formatElapsed(recording.elapsedMs)}` : "Record the board";
  });
</script>

{#if ui && ui.list.length > 1}<p class="hint">{fw.shared}</p>{/if}

<!-- First: not filmed as it plays, but made a picture at a time (`export/`). -->
{#if download}
  <PanelDownload host={download} disabled={recording.status !== "idle"} />
  <p class="or">{FILM_WORDS.orRecord}</p>
{/if}

{#if !supported}
  <p class="note">This browser cannot record the board. Chrome, Edge, Firefox and Safari can.</p>
{:else}
  <!-- A choice only where there is one: most browsers record a single format. -->
  {#if formatOptions.length > 1}
    <div class="format">
      <InspectorRow label="Format">
        <InspectorSegmented
          ariaLabel="Video format"
          options={formatOptions}
          value={recording.format}
          onPick={(value) => onFormat(value as RecordingFormat)}
        />
      </InspectorRow>
    </div>
  {/if}

  <label class="check">
    <input
      type="checkbox"
      checked={recording.microphone}
      disabled={recording.status !== "idle"}
      onchange={(event) => onMicrophone(event.currentTarget.checked)}
    />
    <span>Record my microphone</span>
  </label>

  <button
    type="button"
    class="record"
    class:active
    disabled={busy}
    aria-pressed={active}
    onclick={onToggle}
  >
    <span class="dot" aria-hidden="true"></span>
    {recordLabel}
  </button>
  {#if onRecordVideo}
    <button
      type="button"
      class="record"
      disabled={recording.status !== "idle"}
      onclick={onRecordVideo}
    >
      <span class="dot" aria-hidden="true"></span>
      Record the video
    </button>
    <p class="hint">
      "The video" plays every scene, drawn in and held, and stops by itself. "The board" records
      whatever it shows until you stop it.
    </p>
  {:else}
    <p class="hint">Records what the board shows, without the buttons around it.</p>
  {/if}
{/if}

<!-- Said aloud as it changes: a refused microphone and a full disk both arrive here. -->
<p class="notice" role="status" aria-live="polite" hidden={!recording.notice}>
  {recording.notice ?? ""}
</p>

{#if recording.unsaved}
  <div class="take unsaved" bind:this={unkept}>
    <div class="about">
      <span class="name" title={recording.unsaved.name}>{recording.unsaved.name}</span>
      <span class="meta"
        >{formatElapsed(recording.unsaved.ms)} · {formatBytes(recording.unsaved.bytes)} · not kept</span
      >
    </div>
    <button
      type="button"
      class="act"
      aria-label={`Download ${recording.unsaved.name}`}
      title="Download"
      onclick={() => onDownload(UNSAVED)}>↓</button
    >
    <button
      type="button"
      class="act"
      aria-label={`Discard ${recording.unsaved.name}`}
      title="Discard"
      onclick={() => onRemove(UNSAVED)}>✕</button
    >
  </div>
{/if}

{#if recording.recordings.length > 0}
  <ul class="takes" aria-label="Recordings" bind:this={takes}>
    {#each recording.recordings as take (take.id)}
      <li class="take">
        <div class="about">
          <span class="name" title={take.name}>{take.name}</span>
          <span class="meta">{formatElapsed(take.ms)} · {formatBytes(take.bytes)}</span>
        </div>
        <button
          type="button"
          class="act"
          aria-label={`Download ${take.name}`}
          title="Download"
          onclick={() => onDownload(take.id)}>↓</button
        >
        <button
          type="button"
          class="act"
          aria-label={`Delete ${take.name}`}
          title="Delete"
          onclick={() => onRemove(take.id)}>✕</button
        >
      </li>
    {/each}
  </ul>
  <p class="hint">Kept in this browser only · {formatBytes(used)} used.</p>
{:else if supported && !recording.unsaved}
  <p class="hint">Nothing recorded yet. Recordings stay in this browser until you delete them.</p>
{/if}

<style>
  .or {
    margin: 0 0 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }

  .note,
  .hint,
  .notice {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .notice {
    padding: 6px 8px;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--fg-strong);
  }

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
    font-size: 12px;
    color: var(--ink);
    cursor: pointer;
  }

  .check input {
    width: 14px;
    height: 14px;
    margin: 0;
    accent-color: var(--accent);
  }

  .record {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    height: 32px;
    margin-bottom: 6px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--fg-strong);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .record:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .record:disabled {
    opacity: 0.6;
    cursor: default;
  }

  /* On the sheet and not on a track: the red of a recording is read at 4.5 to 1 on the
     one and at 4 to 1 on the other. */
  .record.active {
    border-color: var(--danger);
    background: var(--chrome);
    color: var(--danger);
  }

  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--danger);
  }

  .record.active .dot {
    border-radius: 2px;
    animation: pulse 1.2s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .record.active .dot {
      animation: none;
    }
  }

  .takes {
    display: grid;
    gap: 2px;
    margin: 4px 0 8px;
    padding: 0;
    list-style: none;
  }

  .take {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 0 4px 6px;
    border-radius: var(--r-sm);
  }

  .take:hover {
    background: var(--bg);
  }

  .take.unsaved {
    margin-bottom: 8px;
    border: 1px dashed var(--danger);
  }

  .about {
    flex: 1;
    min-width: 0;
    display: grid;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--ink);
  }

  .meta {
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .act {
    flex: none;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  .act:hover {
    background: var(--bg-hover);
    color: var(--fg-strong);
  }

  /* A finger's size, on the screens that are touched: two small buttons side by side, one
     of which deletes, are where a finger does what it did not mean to. */
  @media (pointer: coarse) {
    .record {
      height: 40px;
    }

    .check {
      min-height: 40px;
    }

    .format :global(.seg button) {
      height: 40px;
    }

    .act {
      width: 40px;
      height: 40px;
      font-size: 16px;
    }

    .take {
      gap: 6px;
    }
  }

  .record:focus-visible,
  .act:focus-visible,
  .check input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
