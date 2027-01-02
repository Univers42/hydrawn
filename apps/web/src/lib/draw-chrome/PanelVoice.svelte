<script lang="ts">
  import { filmControls } from "./filmUi.ts";
  import { FILMS_WORDS as fw } from "./filmsWords.ts";
  const ui = filmControls();
  import { formatBytes } from "../recording/recorder.ts";
  import { voiceFor, voicesWeight, type SceneVoiceHost } from "../sound/voiceHost.ts";
  import { SOUND_WORDS } from "../sound/words.ts";
  import type { ScriptRow } from "../video/script.ts";
  import SceneVoiceRow from "./SceneVoiceRow.svelte";
  import VoiceNotice from "./VoiceNotice.svelte";

  /**
   * The board tab's Voice section: every scene in the order it is played, with what is
   * said over it and its voice — record it, bring one in, trim it, hear it — and, at the
   * foot, what the voices weigh and what a shared drawing holds.
   *
   * A view. The sentences are the frames' own (`scene.note`), the voices the engine's
   * (`engine.sceneVoices`), and every button is the row's (`SceneVoiceRow.svelte`), which
   * a scene's own rows show too.
   */
  let {
    rows,
    host,
    sharedCap = null,
    sharedOver = false,
    onVisit,
  }: {
    /** The scenes, in the order they are played (`video/script.ts` › `scriptRows`). */
    rows: readonly ScriptRow[];
    host: SceneVoiceHost;
    /**
     * What a shared drawing holds in all, in bytes, where the drawing is one that can be
     * shared with a size limit (the public build); `null` where there is none to speak of.
     */
    sharedCap?: number | null;
    /** The shared copy refused the drawing for its size. */
    sharedOver?: boolean;
    onVisit: (frameId: string) => void;
  } = $props();

  const words = SOUND_WORDS;
  const voiced = $derived(rows.filter((row) => voiceFor(host.voices, row.frameId) !== null).length);
  /**
   * What went wrong is said on the row of the scene it is about (`SceneVoiceRow.svelte`),
   * where she pressed. Of a scene that is not in the list any more — undone while she was
   * recording it — it is said here, over the list.
   */
  const astray = $derived(
    rows.some((row) => row.frameId === host.state.about) ? null : host.state.notice,
  );
  const weight = $derived(voicesWeight(host.voices));
</script>

{#if astray}
  <VoiceNotice notice={astray} onDismiss={host.onDismiss} />
{/if}
{#if rows.length === 0}
  <p class="lead">{words.noScenes}</p>
{:else}
  {#if voiced === 0}
    <p class="lead">{words.lead}</p>
  {/if}
  {#if !host.canRecord}
    <!-- Nothing is offered that cannot be done, and what can be done instead is said. -->
    <p class="lead">{words.cannotRecord}</p>
  {/if}
  <ol>
    {#each rows as row, index (row.frameId)}
      <li>
        <div class="scene">
          <button
            type="button"
            class="step"
            aria-label={words.visit(index + 1, row.name)}
            onmousedown={(event) => event.preventDefault()}
            onclick={() => onVisit(row.frameId)}>{index + 1}</button
          >
          <p class="note" class:unsaid={row.note === ""}>{row.note === "" ? row.name : row.note}</p>
        </div>
        <SceneVoiceRow
          frameId={row.frameId}
          number={index + 1}
          voice={voiceFor(host.voices, row.frameId)}
          {host}
          explain={false}
        />
      </li>
    {/each}
  </ol>
  {#if voiced > 0 || (ui?.chip && weight > 0)}
    <p class="total">
      {ui?.chip
        ? fw.voices(voiced, rows.length, formatBytes(weight))
        : words.weight(voiced, rows.length, formatBytes(weight))}
    </p>
  {/if}
  {#if sharedOver && sharedCap !== null}
    <p class="notice" role="alert">{words.sharedOver(formatBytes(sharedCap))}</p>
  {:else if sharedCap !== null}
    <p class="hint">{words.sharedCap(formatBytes(sharedCap))}</p>
  {/if}
{/if}

<style>
  .lead,
  .hint {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .notice {
    margin: 0 0 8px;
    padding: 6px 8px;
    border: 1px solid var(--danger);
    border-radius: var(--r-sm);
    font-size: 11px;
    line-height: 1.4;
    color: var(--fg-strong);
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }

  li {
    min-width: 0;
    padding-bottom: 2px;
    border-bottom: 1px solid var(--line);
  }

  li:last-child {
    border-bottom: none;
  }

  .scene {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 4px 0 6px;
  }

  .step {
    flex: none;
    width: 20px;
    height: 20px;
    padding: 0;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 50%;
    background: var(--fill);
    color: #fff;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
  }

  /* The sentence she reads, whole: this is the prompter's text before the take. */
  .note {
    flex: 1;
    min-width: 0;
    margin: 2px 0 0;
    font-size: 12px;
    line-height: 1.35;
    color: var(--fg-strong);
    overflow-wrap: anywhere;
  }

  .note.unsaid {
    color: var(--muted);
  }

  .total {
    margin: 0 0 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-strong);
    font-variant-numeric: tabular-nums;
  }

  /* A finger's size, on the screens that are touched. */
  @media (pointer: coarse) {
    .step {
      width: 36px;
      height: 36px;
      font-size: 13px;
    }
  }

  .step:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
