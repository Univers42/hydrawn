<script lang="ts">
  import { onMount } from "svelte";
  import {
    FILM_RATES,
    FILM_SHAPES,
    type FilmRate,
    type FilmShape,
  } from "@osionos/draw-engine/types";
  import type { FilmFormat } from "../export/boardExport.ts";
  import { FILM_SIDES, filmOffer, type DownloadHost, type FilmSide } from "../export/filmChoice.ts";
  import { FILM_WORDS } from "../export/words.ts";
  import { clock } from "../video/script.ts";
  import InspectorRow from "./InspectorRow.svelte";
  import InspectorSegmented from "./InspectorSegmented.svelte";
  import { colorSaid } from "./colorWords.ts";
  import { CANVAS_BACKGROUNDS } from "./inspector.ts";

  /**
   * The Download step: what the file is, what is in it, and the button that makes it.
   *
   * A view. What this browser can make and what she is told is `export/filmChoice.ts`; the
   * size and how many scenes have bars are the engine's (`filmSize`); the rate and the
   * paper are the board's (`filmFacts`), written on every scene by one call. The same
   * rows on a laptop, a tablet and a phone, whose panel this is too.
   */
  let { host, disabled }: { host: DownloadHost; disabled: boolean } = $props();

  const words = FILM_WORDS;
  const { film, facts, size, lengthMs, board } = $derived(host);
  const { onPick, onFilm, onMake } = $derived(host);
  // The rows are shown: the browser may be asked what it makes.
  onMount(() => host.onAsk());

  const offer = $derived(filmOffer(film.can, film.picks, board, host.canRecord, words));
  const papers = $derived([null, ...CANVAS_BACKGROUNDS]);
  const line = $derived.by(() => {
    if (!offer || !size) return "";
    const voice =
      board.voices === 0 || offer.format === "gif" ? null : offer.voiced ? "with" : "without";
    return words.facts(size.width, size.height, clock(lengthMs), voice);
  });

  function hold(event: MouseEvent): void {
    event.preventDefault();
  }
</script>

<div class="download">
  <!-- What is made and the button first: the rows under them are for changing it. -->
  {#if offer}
    <p class="facts">{line}</p>
    {#each offer.says as sentence (sentence)}
      <p class="says">{sentence}</p>
    {/each}
    {#if offer.record}
      <button type="button" class="go" {disabled} onmousedown={hold} onclick={host.onRecord}>
        {words.record}
      </button>
    {/if}
    <button
      type="button"
      class="go"
      class:quiet={offer.silent}
      data-film="download"
      disabled={disabled || film.making !== null}
      onmousedown={hold}
      onclick={() => onMake(offer.format, offer.voiced, false)}
    >
      {offer.silent ? words.downloadSilent : words.download}
    </button>
    <!-- Said aloud as it changes: what this browser would not do, before the first picture. -->
    <p class="says" role="status" aria-live="polite" hidden={!film.notice}>{film.notice ?? ""}</p>
    {#if film.unheard}
      <button
        type="button"
        class="go quiet"
        {disabled}
        onmousedown={hold}
        onclick={() => onMake(offer.format, true, true)}
      >
        {words.downloadWithout}
      </button>
    {/if}
    <p class="hint">{words.hint}</p>
  {:else}
    <p class="hint">{words.asking}</p>
  {/if}
  {#if offer}
    <InspectorRow label={words.format}>
      <InspectorSegmented
        ariaLabel={words.format}
        options={offer.formats.map((format) => ({ label: words.formats[format], value: format }))}
        value={offer.format}
        onPick={(format) => onPick({ format: format as FilmFormat })}
      />
    </InspectorRow>
  {/if}
  <InspectorRow label={words.shape}>
    <InspectorSegmented
      ariaLabel={words.shape}
      options={FILM_SHAPES.map((shape) => ({ label: words.shapes[shape], value: shape }))}
      columns={2}
      value={film.picks.shape}
      onPick={(shape) => onPick({ shape: shape as FilmShape })}
    />
  </InspectorRow>
  <InspectorRow label={words.size}>
    <InspectorSegmented
      ariaLabel={words.size}
      options={FILM_SIDES.map((side) => ({ label: words.side(side), value: side }))}
      value={film.picks.side}
      onPick={(side) => onPick({ side: side as FilmSide })}
    />
  </InspectorRow>
  <InspectorRow label={words.rate}>
    <InspectorSegmented
      ariaLabel={words.rate}
      options={FILM_RATES.map((rate) => ({ label: String(rate), value: rate }))}
      value={facts.rate}
      onPick={(rate) => onFilm({ rate: rate as FilmRate })}
    />
  </InspectorRow>
  <InspectorRow label={words.paper}>
    <div class="papers" role="group" aria-label={words.paper}>
      {#each papers as paper, index (paper)}
        <button
          type="button"
          class="paper"
          class:own={paper === null}
          class:on={facts.paper === paper}
          aria-pressed={facts.paper === paper}
          aria-label={paper === null ? words.paperOwn : words.paperNamed(index, colorSaid(paper))}
          title={paper === null ? words.paperOwn : paper}
          style:background={paper}
          onmousedown={hold}
          onclick={() => onFilm({ paper })}>{paper === null ? words.paperOwn : ""}</button
        >
      {/each}
    </div>
  </InspectorRow>
</div>

<style>
  .download {
    margin-bottom: 12px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--line);
  }

  .papers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .paper {
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: var(--fg-strong);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .paper.own {
    flex: 1 0 100%;
    padding: 0 8px;
    background: var(--surface);
  }

  .paper.on {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .paper:not(.own) {
    forced-color-adjust: none;
  }

  @media (forced-colors: active) {
    .paper.on {
      outline: 3px solid Highlight;
      outline-offset: 2px;
    }
  }

  .facts,
  .says,
  .hint {
    margin: 0 0 8px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .facts {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }

  .says:not([hidden]) {
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--fg-strong);
  }

  .go {
    width: 100%;
    min-height: 34px;
    margin-bottom: 8px;
    padding: 4px 8px;
    border: 1px solid var(--fill);
    border-radius: 6px;
    background: var(--fill);
    color: #fff;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .go.quiet {
    border-color: var(--line);
    background: var(--surface);
    color: var(--fg-strong);
  }

  .go:hover:not(:disabled) {
    filter: brightness(0.96);
  }

  .go:disabled {
    opacity: 0.6;
    cursor: default;
  }

  /* A finger's size, on the screens that are touched. */
  @media (pointer: coarse) {
    .go,
    .paper {
      min-height: 40px;
    }

    .paper:not(.own) {
      width: 40px;
    }
  }

  .go:focus-visible,
  .paper:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
</style>
