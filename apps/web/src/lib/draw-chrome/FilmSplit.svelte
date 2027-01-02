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
      if (e.key === "Escape") onClose();
    }}
  >
    <h2>{w.split.title}</h2>
    <p>{w.split.how}</p>
    <div class="runs">
      {#each scenes as scene, i (scene.id)}
        {#if names[i] !== undefined}<input
            bind:value={names[i]}
            aria-label={w.split.name(starts.indexOf(i) + 1)}
            maxlength="64"
            autocapitalize="off"
            onkeydown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                card.querySelectorAll("input")[starts.indexOf(i) + 1]?.focus();
              }
            }}
          />{/if}
        {#if i > 0 && names[i] !== undefined}<button
            class="join"
            aria-label={w.split.join}
            onclick={() => cut(i)}>×</button
          >{/if}
        {#if names[i] !== undefined && !names[i]?.trim()}<small>{w.split.noName}</small>{/if}
        <button
          aria-pressed={names[i] !== undefined}
          aria-label={w.split.start(i + 1, scene.name)}
          onclick={() => cut(i)}>{i + 1}. {scene.name}</button
        >
      {/each}
    </div>
    <p role="status">
      {trouble ||
        w.split.sum(
          parts.length,
          parts.reduce((n, p) => n + p.ids.length, 0),
        )}
    </p>
    <footer>
      <button onclick={onClose}>{w.cancel}</button><button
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
    box-shadow: var(--shadow-lg);
    border: 1px solid var(--glass-ring);
    color: var(--ink);
    display: flex;
    flex-direction: column;
    max-height: 85dvh;
    width: min(28rem, calc(100vw - 24px));
    box-sizing: border-box;
    background: var(--chrome);
    padding: 16px;
  }
  .runs .join {
    width: 44px;
    text-align: center;
  }
  .runs {
    overflow: auto;
    min-height: 0;
  }
  .runs button,
  input {
    display: block;
    width: 100%;
    box-sizing: border-box;
    text-align: left;
  }
  button,
  input {
    min-height: 32px;
    font: inherit;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  @media (pointer: coarse) {
    button,
    input {
      min-height: 44px;
    }
    input {
      font-size: 16px;
    }
  }
</style>
