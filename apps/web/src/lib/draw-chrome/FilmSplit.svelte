<script lang="ts">
  import { untrack, onMount } from "svelte";
  import { takeFocus } from "./focusHandback.ts";
  import { freeName, splitParts, sameName } from "./films.ts";
  import { FILMS_WORDS as w } from "./filmsWords.ts";
  let {
    scenes,
    taken,
    onMake,
    onClose,
  }: {
    scenes: { id: string; name: string }[];
    taken: string[];
    onMake: (parts: { film: string; ids: string[] }[]) => void;
    onClose: () => void;
  } = $props();
  let names = $state<Record<number, string>>(
    untrack(() => ({ 0: freeName(scenes[0]?.name.slice(0, 30) ?? "", taken) })),
  );
  let card: HTMLDivElement;
  const starts = $derived(Object.keys(names).map(Number));
  const parts = $derived(
    splitParts(scenes, new Set(starts), new Map(starts.map((i) => [i, names[i] ?? ""]))),
  );
  const trouble = $derived(
    parts.some((p, i) => parts.slice(i + 1).some((q) => sameName(p.film, q.film)))
      ? w.split.same
      : parts.some((p) => taken.some((n) => sameName(p.film, n)))
        ? w.split.taken(parts.find((p) => taken.some((n) => sameName(p.film, n)))!.film)
        : "",
  );
  const assigned = $derived(parts.reduce((n, p) => n + p.ids.length, 0));
  const leftOut = $derived(scenes.length - assigned);
  const summary = $derived(
    trouble ||
      (parts.length
        ? w.split.sum(parts.length, assigned) + (leftOut > 0 ? " " + w.split.out(leftOut) : "")
        : leftOut > 0
          ? w.split.out(leftOut)
          : ""),
  );
  function cut(i: number) {
    if (!i) return;
    if (names[i] !== undefined) delete names[i];
    else names[i] = freeName(scenes[i]!.name.slice(0, 30), [...taken, ...Object.values(names)]);
  }
  onMount(() => takeFocus(card.querySelector("input")));
</script>

<div class="modal-backdrop">
  <div
    class="modal-card"
    bind:this={card}
    role="dialog"
    aria-modal="true"
    aria-label={w.split.title}
    data-own-keys
    tabindex="-1"
    onkeydown={(e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }}
  >
    <h2>{w.split.title}</h2>
    <p class="how">{w.split.how}</p>
    <div class="runs" role="group" aria-label={w.split.list}>
      {#each scenes as scene, i (scene.id)}
        {#if names[i] !== undefined}
          <div class="cut-head">
            <input
              type="text"
              bind:value={names[i]}
              aria-label={w.split.name(starts.indexOf(i) + 1)}
              maxlength="64"
              autocapitalize="off"
              autocorrect="off"
              autocomplete="off"
              spellcheck="false"
              enterkeyhint="done"
              onkeydown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  card.querySelectorAll("input")[starts.indexOf(i) + 1]?.focus();
                }
              }}
            />
            {#if i > 0}
              <button type="button" class="join" aria-label={w.split.join} onclick={() => cut(i)}
                >×</button
              >
            {/if}
          </div>
          {#if !names[i]?.trim()}<small class="no-name">{w.split.noName}</small>{/if}
        {/if}
        <button
          type="button"
          class="scene-row"
          aria-pressed={names[i] !== undefined}
          aria-label={w.split.start(i + 1, scene.name)}
          onclick={() => cut(i)}>{i + 1}. {scene.name}</button
        >
      {/each}
    </div>
    <p class="status" role="status">{summary}</p>
    <footer>
      <button type="button" class="btn-secondary" onclick={onClose}>{w.cancel}</button><button
        type="button"
        class="btn-primary"
        disabled={!!trouble || !parts.length}
        onclick={() => onMake(parts)}>{w.split.go(parts.length)}</button
      >
    </footer>
  </div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    z-index: 101;
    background: var(--scrim);
  }
  .modal-card {
    border-radius: var(--r-xl);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--shadow-lg);
    border: 1px solid var(--glass-ring);
    color: var(--ink);
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 85dvh;
    width: min(28rem, calc(100vw - 24px));
    box-sizing: border-box;
    background: var(--chrome);
    padding: 16px 20px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--fg-strong);
  }
  .how,
  .status,
  .no-name {
    margin: 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--muted);
  }
  .cut-head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
  }
  .cut-head:first-child {
    margin-top: 0;
  }
  .runs {
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow: auto;
    overscroll-behavior: contain;
    min-height: 0;
    padding: 2px;
  }
  .runs .join {
    flex: none;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border: none;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--ink);
    cursor: pointer;
  }
  .runs .join:hover {
    background: var(--bg-hover);
  }
  .scene-row {
    display: block;
    width: 100%;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .scene-row:hover {
    background: var(--bg-hover);
  }
  .scene-row[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-subtle);
    color: var(--accent-text);
    font-weight: 600;
  }
  input {
    flex: 1 1 auto;
    min-width: 0;
    width: 100%;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
    box-sizing: border-box;
  }
  button,
  input {
    min-height: 32px;
    font: inherit;
    font-size: 13px;
  }
  footer {
    flex: none;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 4px;
  }
  .btn-primary,
  .btn-secondary {
    height: 36px;
    padding: 0 16px;
    border: none;
    border-radius: var(--r-full);
    font-weight: 600;
    cursor: pointer;
  }
  .btn-primary {
    background: var(--fill);
    color: #fff;
  }
  .btn-secondary {
    background: var(--track);
    color: var(--ink);
  }
  .btn-secondary:hover {
    background: var(--bg-hover);
  }
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  :global(.draw-chrome.phone) button,
  :global(.draw-chrome.phone) input {
    min-height: 44px;
  }
  :global(.draw-chrome.phone) .runs .join {
    width: 44px;
    height: 44px;
  }
  :global(.draw-chrome.phone) input {
    font-size: 16px;
  }
  @media (pointer: coarse) {
    button,
    input {
      min-height: 44px;
    }
    .runs .join {
      width: 44px;
      height: 44px;
    }
    input {
      font-size: 16px;
    }
  }
</style>
