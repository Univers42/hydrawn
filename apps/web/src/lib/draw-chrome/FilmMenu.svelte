<script lang="ts">
  import { onMount, tick } from "svelte";
  import { pressThatCloses } from "./closingPress.ts";
  import { takeFocus } from "./focusHandback.ts";
  import { choiceForKey, initials } from "./choiceRow.ts";
  import { cleanName, matches, type FilmName, type Film } from "./films.ts";
  import { FILMS_WORDS as w } from "./filmsWords.ts";
  import { eventOrigin } from "./shadowRoot.ts";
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
  const pressCloses = pressThatCloses();
  const inline = $derived(phone && use === "choose");
  const found = $derived(matches(films, typed));
  const rows = $derived(use === "choose" ? films : found.rows);
  const name = $derived(cleanName(typed));
  const joins = $derived(films.some((f) => f.name === name && name !== from));
  const namedMeant = $derived(names.filter((n): n is string => Boolean(n)));
  function onOutside(event: PointerEvent): void {
    if (inline) return;
    const target = eventOrigin(event) as Node | null;
    if (target && card?.contains(target)) return;
    const el = target instanceof Element ? target : target?.parentElement;
    if (use === "choose" && el?.closest(".film-chip")) return;
    pressCloses(true);
    onClose();
  }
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
      e.stopPropagation();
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
  onMount(() => {
    const floating = !inline;
    if (floating) {
      try {
        card.showPopover();
      } catch {
        /* Fallback to fixed positioning when the Popover API is unavailable. */
      }
    }
    const handBack = takeFocus(card.querySelector<HTMLElement>("input,button"));
    return () => {
      if (floating) {
        try {
          if (card.matches(":popover-open")) card.hidePopover();
        } catch {
          /* Already detached or unsupported. */
        }
      }
      handBack();
    };
  });
</script>

<svelte:window onpointerdown={onOutside} />

<div
  class="film-menu"
  class:phone
  class:inline
  popover={inline ? undefined : "manual"}
  role="dialog"
  aria-label={use === "put" ? w.put.title(count) : w.list}
  tabindex="-1"
  data-own-keys
  bind:this={card}
  onkeydown={keys}
  style:left={at ? `clamp(8px, ${at.left}px, calc(100vw - 15rem - 8px))` : "8px"}
  style:top={at ? `clamp(8px, ${at.bottom}px, calc(100dvh - 336px))` : "8px"}
>
  {#if use === "put" || from}
    <label class="field-label"
      ><span class="heading">{from ? w.renameField(from) : w.put.title(count)}</span><input
        type="text"
        aria-label={from ? w.renameField(from) : w.put.fieldAria}
        placeholder={w.put.field}
        maxlength="64"
        autocapitalize="off"
        autocorrect="off"
        autocomplete="off"
        spellcheck="false"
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
    <p class="status" role="status">{message || (joins ? w.joins(name ?? "") : "")}</p>
    <button type="button" class="confirm" onclick={rename}
      >{confirmed ? w.joinGo : w.renameGo}</button
    >
  {:else}
    <div class="list">
      {#each rows as row, index (row.name)}
        {#if use === "choose" && row.name === null && index > 0}<hr />{/if}
        <button
          type="button"
          onclick={() => (use === "choose" ? onChoose(row.name) : onPut(row.name))}
          ><span class="mark" aria-hidden="true"
            >{(use === "choose" ? row.name === current : names.includes(row.name))
              ? use === "put" && names.length > 1
                ? "–"
                : "✓"
              : ""}</span
          ><span class="name" title={row.name ?? w.rest}>{row.name ?? w.rest}</span><small
            >{row.scenes.length}</small
          ></button
        >
      {/each}
      {#if use === "put" && found.create}
        <button type="button" onclick={() => onPut(found.create)}
          ><span class="name" title={found.create}>{w.put.create(found.create)}</span></button
        >
      {/if}
    </div>
    {#if use === "put"}
      {#if namedMeant.length > 0}
        {#if rows.length > 0 || found.create}<hr />{/if}
        <button type="button" onclick={() => onPut(null)}
          ><span class="name"
            >{namedMeant.length === 1 ? w.put.out(namedMeant[0]!) : w.put.outSeveral}</span
          ></button
        >
      {/if}
      {#if !films.some((f) => f.name)}
        <p class="hint">{w.put.first}</p>
        {#if (films[0]?.scenes.length ?? 0) > 1}
          <button type="button" onclick={onSplit}><span class="name">{w.put.split}</span></button>
        {/if}
      {/if}
    {:else}
      <hr />
      <div class="foot">
        {#if current}<button
            type="button"
            onclick={async () => {
              from = current;
              typed = current ?? "";
              await tick();
              card.querySelector("input")?.select();
            }}>{w.rename}</button
          >{:else}<button type="button" onclick={onSplit}>{w.nameRest}</button>{/if}
        <button type="button" onclick={onSelect}>{current ? w.select : w.selectRest}</button>
        {#if current}<button type="button" onclick={() => current && onRename(current, null)}
            >{w.apart}</button
          >{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .film-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    z-index: 101;
    display: flex;
    flex-direction: column;
    width: 15rem;
    max-width: calc(100vw - 16px);
    box-sizing: border-box;
    padding: 8px;
    max-height: min(320px, 90dvh);
    overflow: hidden;
    background: var(--chrome);
    color: var(--fg-strong);
    border: 1px solid var(--glass-ring);
    border-radius: var(--r-lg);
    box-shadow:
      inset 0 1px 0 var(--glass-rim),
      var(--glass-shadow-float);
    font-size: 13px;
  }
  .list {
    overflow-y: auto;
    overscroll-behavior: contain;
    flex: 1 1 auto;
    min-height: 0;
    scrollbar-width: thin;
  }
  .foot {
    flex: none;
  }
  .field-label {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 4px;
  }
  .heading {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }
  hr {
    margin: 4px 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .status,
  .hint {
    margin: 4px 2px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }
  .status:empty {
    display: none;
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
    border-radius: var(--r-sm);
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .film-menu button.confirm {
    justify-content: center;
    margin-top: 4px;
    background: var(--fill);
    color: #fff;
    font-weight: 600;
  }
  .film-menu button:hover:not(.confirm),
  .film-menu button:focus-visible:not(.confirm) {
    background: var(--bg-hover);
  }
  .film-menu button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  .mark {
    flex: none;
    width: 12px;
    text-align: center;
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    flex: none;
    margin-left: auto;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  input {
    box-sizing: border-box;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--fg-strong);
  }
  .phone {
    top: 8px !important;
    left: 8px !important;
    width: calc(100vw - 16px);
  }
  .phone button,
  .phone input {
    min-height: 44px;
  }
  .phone input {
    font-size: 16px;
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
    margin: 4px 0 8px;
    box-shadow: none;
  }
</style>
