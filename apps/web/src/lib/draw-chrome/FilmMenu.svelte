<script lang="ts">
  import { onMount, tick } from "svelte";
  import { takeFocus } from "./focusHandback.ts";
  import { choiceForKey, initials } from "./choiceRow.ts";
  import { cleanName, matches, type FilmName, type Film } from "./films.ts";
  import { FILMS_WORDS as w } from "./filmsWords.ts";
  let {
    use,
    at,
    phone,
    films,
    current,
    names,
    count,
    onChoose,
    onPut,
    onRename,
    onSelect,
    onSplit,
    onClose,
  }: {
    use: "choose" | "put";
    at: DOMRect | null;
    phone: boolean;
    films: Film[];
    current: FilmName;
    names: FilmName[];
    count: number;
    onChoose: (n: FilmName) => void;
    onPut: (n: FilmName) => void;
    onRename: (from: string, to: FilmName) => number;
    onSelect: () => void;
    onSplit: () => void;
    onClose: () => void;
  } = $props();
  let typed = $state(""),
    from = $state<FilmName>(null),
    message = $state(""),
    confirmed = $state(false);
  let card: HTMLDivElement;
  const found = $derived(matches(films, typed));
  const rows = $derived(use === "choose" ? films : found.rows);
  const name = $derived(cleanName(typed));
  const joins = $derived(films.some((f) => f.name === name && name !== from));
  async function rename() {
    if (!from || !name) {
      message = w.needsName;
      return;
    }
    if (joins && !confirmed) {
      confirmed = true;
      return;
    }
    if (!onRename(from, name)) message = w.said.meanwhile(from);
  }
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.target instanceof HTMLInputElement) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (from) void rename();
        else if (rows[0] || found.create) onPut(rows[0]?.name ?? found.create);
      }
      return;
    }
    const buttons = Array.from(card.querySelectorAll("button"));
    const index = choiceForKey(
      e,
      buttons.indexOf(e.target as HTMLButtonElement),
      initials(buttons.map((b) => b.innerText.trim())),
      1,
    );
    if (index !== null) {
      e.preventDefault();
      buttons[index]?.focus();
    }
  }
  onMount(() => takeFocus(card.querySelector<HTMLElement>("input,button")));
</script>

{#if !(phone && use === "choose")}<button
    class="veil"
    aria-label={w.cancel}
    tabindex="-1"
    onclick={onClose}
  ></button>{/if}
<div
  class="film-menu"
  class:phone
  class:inline={phone && use === "choose"}
  role="dialog"
  aria-label={use === "put" ? w.put.title(count) : w.list}
  tabindex="-1"
  data-own-keys
  bind:this={card}
  onkeydown={keys}
  style:left={at ? `clamp(8px, ${at.left}px, calc(100vw - 15rem - 8px))` : "8px"}
  style:top={at ? `min(${at.bottom}px, calc(100dvh - 336px))` : "8px"}
>
  {#if use === "put" || from}
    <label
      >{from ? w.renameField(from) : w.put.title(count)}<input
        aria-label={from ? w.renameField(from) : w.put.fieldAria}
        placeholder={w.put.field}
        maxlength="64"
        autocapitalize="off"
        autocomplete="off"
        enterkeyhint="done"
        bind:value={typed}
        oninput={() => {
          confirmed = false;
          message = "";
        }}
      /></label
    >
  {/if}
  {#if from}
    <p role="status">{message || (joins ? w.joins(name ?? "") : "")}</p>
    <button onclick={rename}>{confirmed ? w.joinGo : w.renameGo}</button>
  {:else}
    {#each rows as row (row.name)}
      <button onclick={() => (use === "choose" ? onChoose(row.name) : onPut(row.name))}
        ><span
          >{(use === "choose" ? row.name === current : names.includes(row.name))
            ? use === "put" && names.length > 1
              ? "–"
              : "✓"
            : ""}</span
        >{row.name ?? w.rest}<small>{row.scenes.length}</small></button
      >
    {/each}
    {#if use === "put"}
      {#if found.create}<button onclick={() => onPut(found.create)}
          >{w.put.create(found.create)}</button
        >{/if}
      {#if names.some(Boolean)}<button onclick={() => onPut(null)}
          >{names.length === 1 ? w.put.out(names[0]!) : w.put.outSeveral}</button
        >{/if}
      {#if !films.some((f) => f.name)}<p>{w.put.first}</p>
        {#if (films[0]?.scenes.length ?? 0) > 1}<button onclick={onSplit}>{w.put.split}</button
          >{/if}{/if}
    {:else}
      <hr />
      {#if current}<button
          onclick={async () => {
            from = current;
            typed = current ?? "";
            await tick();
            card.querySelector("input")?.select();
          }}>{w.rename}</button
        >{:else}<button onclick={onSplit}>{w.nameRest}</button>{/if}
      <button onclick={onSelect}>{current ? w.select : w.selectRest}</button>
      {#if current}<button onclick={() => current && onRename(current, null)}>{w.apart}</button
        >{/if}
    {/if}{/if}
</div>

<style>
  .veil {
    position: fixed;
    inset: 0;
    background: transparent;
    border: 0;
    z-index: 100;
  }
  .film-menu {
    position: fixed;
    z-index: 101;
    width: 15rem;
    max-width: calc(100vw - 16px);
    box-sizing: border-box;
    padding: 8px;
    max-height: min(320px, 90dvh);
    overflow: auto;
    background: var(--chrome);
    color: var(--fg-strong);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: 0 6px 24px #0002;
  }
  .film-menu button,
  input {
    width: 100%;
    min-height: 30px;
    font: inherit;
    color: inherit;
  }
  .film-menu button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .film-menu button:hover,
  .film-menu button:focus-visible {
    background: var(--hover);
  }
  small {
    margin-left: auto;
    color: var(--muted);
  }
  input {
    box-sizing: border-box;
  }
  .phone {
    top: 8px !important;
    left: 8px !important;
    width: calc(100vw - 16px);
  }
  @media (pointer: coarse) {
    .film-menu button,
    input {
      min-height: 44px;
    }
    input {
      font-size: 16px;
    }
  }
  .film-menu.inline {
    position: static;
    width: 100%;
    max-width: 100%;
    box-shadow: none;
  }
</style>
