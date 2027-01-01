<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import { troubleWith, type Trouble } from "../host/feature.ts";
  import { find, groupsOf, look, suggestions, type Look } from "../templates/find.ts";
  import type { Group, Template } from "../templates/index.ts";
  import { choiceForKey } from "./choiceRow.ts";
  import ReloadOffer from "./ReloadOffer.svelte";
  import { TEMPLATE_WORDS as words } from "./templateWords.ts";

  /**
   * The templates to look through: cards by category, a search, and each one large with what
   * is on it (`docs/reference/templates.md`). Looking makes nothing and fetches no scene.
   *
   * It knows no window. `looking` is the one that is large, and whoever shows the gallery may
   * take it back to the cards by clearing it: the focus then goes to that one's card.
   */
  let {
    templates,
    pictures,
    reload,
    looking = $bindable(null),
    onOpenNew,
    onAdd,
  }: {
    templates: readonly Template[];
    /** The address of the folder their pictures are in. Unset, no picture is asked for. */
    pictures: string | undefined;
    /** Loads the page again, when a scene's file is gone from the site (`BoardHost.reload`). */
    reload: (() => Promise<boolean>) | undefined;
    looking?: Look | null;
    /**
     * The two choices, each with a template whose scene has come. What they answer is said
     * under the buttons. Unset, there is no other drawing to open here. Making one takes a
     * while: `stands` is false once she has gone elsewhere, and nothing more is to be done.
     */
    onOpenNew?: ((template: Template, stands: () => boolean) => Promise<string | void>) | undefined;
    onAdd: (template: Template, stands: () => boolean) => Promise<string | void>;
  } = $props();

  let root: HTMLElement | undefined;
  let view = $state<HTMLElement>();
  let box = $state<HTMLElement>();
  let about = $state<HTMLElement>();

  let asked = $state("");
  let group = $state<Group | null>(null);

  const matching = $derived(find(templates, asked));
  const groups = $derived(groupsOf(matching));
  /** The category that was pressed, while something in it matches: a search is never empty for it. */
  const chosen = $derived(group !== null && groups.includes(group) ? group : null);
  const found = $derived(
    chosen === null ? matching : matching.filter((each) => each.group === chosen),
  );
  const shown = $derived(templates.find(({ id }) => id === looking?.id));

  let busy = $state<string | null>(null);
  let said = $state<string | null>(null);
  let trouble = $state.raw<Trouble | null>(null);
  /** The press that is being answered; another look, or the end of the gallery, drops it. */
  let press: symbol | null = null;
  const drop = (): void => {
    press = null;
    busy = null;
    said = null;
    trouble = null;
  };
  onDestroy(() => (press = null));

  /** The large pictures that have come, by address: until then the card's stands for one. */
  let come = $state<Record<string, boolean>>({});
  let full = $state(false);

  const small = $derived(shown && pictures && `${pictures}/${shown.id}.webp`);
  const large = $derived(
    shown &&
      pictures &&
      `${pictures}/${shown.id}-${shown.steps ? (looking?.step ?? 0) + 1 : "large"}.webp`,
  );
  const atFullSize = $derived(full && large !== undefined && come[large] === true);

  async function go(to: Look): Promise<void> {
    looking = to;
    full = false;
    drop();
    await tick();
    // One box scrolls the cards and what is looked at: each is looked at from its top, and not
    // from as far down as the cards, or the last one, were.
    for (const each of [root, about]) each?.scrollTo(0, 0);
  }

  async function open(template: Template): Promise<void> {
    await go({ id: template.id, step: 0 });
    takeKeys();
  }

  /** The keys to the one that is large, for whoever showed the gallery on it from the start. */
  export function takeKeys(): void {
    view?.focus({ preventScroll: true });
  }

  // Back to the cards, whoever cleared `looking`: the focus goes to the card it was on.
  let last: string | null = null;
  /** The one she was on last, whose card is edged: the ring shows only for who came by key. */
  let was = $state<string | null>(null);
  $effect(() => {
    const id = looking?.id ?? null;
    const from = last;
    last = id;
    if (id !== null || from === null) return;
    was = from;
    drop();
    const card =
      root?.querySelector<HTMLElement>(`[data-template="${from}"]`) ??
      root?.querySelector<HTMLElement>("input");
    card?.focus();
  });

  /** What previous and next go through: what was found, unless it was a suggestion. */
  const round = $derived.by(() => {
    const all = found.some(({ id }) => id === looking?.id) ? found : templates;
    return pictures ? all : all.map(({ id }) => ({ id }));
  });

  function turn(by: 1 | -1): void {
    if (looking) void go(look(round, looking, by));
  }

  function onKeydown(event: KeyboardEvent): void {
    // At full size the arrows move the picture under the window, as in any page.
    if (atFullSize || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    turn(event.key === "ArrowRight" ? 1 : -1);
  }

  /** The arrows, Home and End go from card to card, as they lie. Each is a stop of Tab as well. */
  function onCardsKeydown(event: KeyboardEvent & { currentTarget: HTMLElement }): void {
    if (event.shiftKey || !/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(event.key)) return;
    const cards = [...event.currentTarget.querySelectorAll<HTMLElement>(".card")];
    const at = cards.findIndex((card) => card === event.target);
    if (at < 0) return;
    const top = cards[0]!.offsetTop;
    const columns = cards.filter((card) => card.offsetTop === top).length;
    const next = choiceForKey(event, at, "-".repeat(cards.length), columns);
    if (next === null) return;
    event.preventDefault();
    cards[next]?.focus();
  }

  /** Full size about where it was pressed; from the corner when it was a key. */
  async function resize(event: MouseEvent): Promise<void> {
    const picture = (event.currentTarget as HTMLElement).querySelector<HTMLImageElement>(".large");
    const place = picture?.getBoundingClientRect();
    full = !full;
    if (!atFullSize || !box || !picture || !place || event.detail === 0) return;
    // The picture is whole in its place, with white on two sides of it.
    const { naturalWidth: width, naturalHeight: height } = picture;
    const scale = Math.min(place.width / width, place.height / height);
    const across = (event.clientX - place.left - place.width / 2) / (width * scale) + 0.5;
    const down = (event.clientY - place.top - place.height / 2) / (height * scale) + 0.5;
    await tick();
    box.scrollTo({
      left: across * box.scrollWidth - box.clientWidth / 2,
      top: down * box.scrollHeight - box.clientHeight / 2,
    });
  }

  /** One of the two choices, dropped when she has gone elsewhere before the scene came. */
  async function choose(
    template: Template,
    act: (template: Template, stands: () => boolean) => Promise<string | void>,
  ): Promise<void> {
    if (busy !== null) return;
    drop();
    busy = template.id;
    const mine = (press = Symbol());
    try {
      await template.load();
      if (press !== mine) return;
      const answer = await act(template, () => press === mine);
      if (press === mine) said = answer ?? null;
    } catch (cause) {
      const what = await troubleWith(cause, reload !== undefined);
      if (press === mine) trouble = what;
    } finally {
      if (press === mine) busy = null;
    }
  }

  async function clear(): Promise<void> {
    asked = "";
    await tick();
    root?.querySelector("input")?.focus();
  }
</script>

{#snippet card(template: Template)}
  <li>
    <button
      type="button"
      class="card"
      class:was={was === template.id}
      data-template={template.id}
      onclick={() => void open(template)}
    >
      {#if pictures}
        <img src={`${pictures}/${template.id}.webp`} alt="" loading="lazy" />
      {/if}
      <span class="words">
        <span class="name">{template.name}</span>
        <span class="category">{words.groups[template.group]}</span>
        <span class="description">{template.description}</span>
      </span>
    </button>
  </li>
{/snippet}

<div class="gallery" class:one={shown} bind:this={root}>
  {#if shown && looking}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <section
      class="view"
      class:wordy={!pictures}
      aria-labelledby="template-name"
      tabindex="-1"
      bind:this={view}
      onkeydown={onKeydown}
    >
      <div class="bar">
        <button type="button" onclick={() => (looking = null)}>
          <span aria-hidden="true">‹</span>
          {words.back}
        </button>
        <span class="turns">
          <!-- The name as well, for who hears it: Next leaves the focus where it is. -->
          <span class="step" role="status">
            <span class="unseen">{shown.name}</span>
            {#if pictures && shown.steps}{words.step(looking.step + 1, shown.steps)}{/if}
          </span>
          <button type="button" onclick={() => turn(-1)}>{words.previous}</button>
          <button type="button" onclick={() => turn(1)}>{words.next}</button>
        </span>
      </div>

      {#if small && large}
        <div class="paper" class:full={atFullSize} bind:this={box}>
          <button
            type="button"
            class="picture"
            aria-label={atFullSize ? words.fitted : words.fullSize}
            onclick={resize}
          >
            {#key large}
              {#if !come[large]}<img src={small} alt="" />{/if}
              <img
                class="large"
                class:coming={!come[large]}
                src={large}
                alt=""
                onload={() => (come[large] = true)}
              />
            {/key}
          </button>
        </div>
      {/if}

      <div class="about" bind:this={about}>
        <h4 id="template-name">{shown.name}</h4>
        <p class="category">{words.groups[shown.group]}</p>
        <p>{shown.description}</p>
        <h5>{words.onIt}</h5>
        <p class="board">{shown.board}</p>
        <h5>{words.shows}</h5>
        <ul class="shows">
          {#each shown.shows as thing (thing)}<li>{thing}</li>{/each}
        </ul>
      </div>

      <div class="choices">
        {#if trouble}
          <p class="trouble" role="alert"><ReloadOffer {trouble} {reload} /></p>
        {/if}
        <p class="said" role="status">{busy === null ? (said ?? "") : words.busy}</p>
        {#if onOpenNew}
          <button
            type="button"
            class="first"
            aria-disabled={busy !== null}
            onclick={() => void choose(shown, onOpenNew)}>{words.openNew}</button
          >
        {/if}
        <button
          type="button"
          class:first={!onOpenNew}
          aria-disabled={busy !== null}
          onclick={() => void choose(shown, onAdd)}>{words.add}</button
        >
      </div>
    </section>
  {:else}
    <div class="ask">
      <input
        type="search"
        placeholder={words.search}
        aria-label={words.search}
        autocomplete="off"
        spellcheck="false"
        bind:value={asked}
      />
      {#if groups.length > 0}
        <div class="groups" role="group" aria-label={words.categories}>
          <button type="button" aria-pressed={chosen === null} onclick={() => (group = null)}>
            {words.all}
          </button>
          {#each groups as each (each)}
            <button type="button" aria-pressed={chosen === each} onclick={() => (group = each)}>
              {words.groups[each]}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <p class={found.length > 0 ? "unseen" : "nothing"} role="status">
      {found.length > 0 ? words.found(found.length) : words.nothing(asked.trim())}
    </p>
    {#if found.length === 0}
      <button type="button" class="clear" onclick={() => void clear()}>{words.clear}</button>
      <h4 class="instead">{words.instead}</h4>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ul class="cards" onkeydown={onCardsKeydown}>
      {#each found.length > 0 ? found : suggestions(templates) as template (template.id)}
        {@render card(template)}
      {/each}
    </ul>
  {/if}
</div>

<style>
  .gallery {
    container-type: inline-size;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    color: var(--ink);
    font-size: 14px;
    line-height: 1.45;
  }

  .gallery p,
  .gallery h4,
  .gallery h5,
  .gallery ul {
    margin: 0;
    padding: 0;
  }

  .gallery ul {
    list-style: none;
  }

  /* Read out, and not shown. */
  .unseen {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /*
    A quiet button: a sunk track and no outline. The edge is there all the same, clear, so
    that one with an edge — a card, a category that is chosen — is not a pixel larger.
  */
  button {
    padding: 7px 14px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: var(--track);
    font-size: 13px;
    font-weight: 500;
  }

  /* Light on purpose (`:where`): a card, the picture and the filled one say their own. */
  .gallery button:where(:hover:not([aria-disabled="true"])) {
    background: var(--bg-hover);
  }

  /* The box scrolls, and would cut a ring that stands off its buttons. */
  .gallery button:focus-visible,
  .gallery input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }

  /* ---- the cards ---- */

  .ask {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 14px;
  }

  .ask input {
    width: 100%;
    max-width: 420px;
    min-height: 40px;
  }

  .groups {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .groups button {
    padding: 5px 12px;
    border-radius: var(--r-full);
    font-size: 12px;
    color: var(--ink);
  }

  /* The one in force: its own ink on its tint, with an edge. Under the pointer too. */
  .gallery .groups button[aria-pressed="true"] {
    background: var(--accent-subtle);
    border-color: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
  }

  .nothing {
    overflow-wrap: anywhere;
    font-weight: 600;
  }

  .gallery .clear {
    margin: 8px 0 18px;
    color: var(--ink);
  }

  .gallery .instead {
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }

  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  @container (min-width: 460px) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (min-width: 680px) {
    .cards {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @container (min-width: 920px) {
    .cards {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  /* A card: the picture on its paper, and under it a quiet caption on the track. */
  .card {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: hidden;
    border-color: var(--line);
    border-radius: var(--r-md);
    color: var(--ink);
    font-weight: 400;
    text-align: left;
  }

  /* Its edge says it is under the pointer: the caption's ground stays as it is. */
  .gallery .card:hover {
    border-color: var(--accent);
    background: var(--track);
  }

  /*
    The one she came back from: where she was, among fourteen that look alike. Inside the
    card, as the ring of the focus is: the box scrolls, and would cut what stands off it.
  */
  .card.was {
    border-color: var(--accent);
    outline: 1px solid var(--accent);
    outline-offset: -2px;
  }

  /* A template is drawn on white paper, and is shown on it under either theme. */
  .card img {
    display: block;
    width: 100%;
    aspect-ratio: 3 / 2;
    padding: 8px;
    object-fit: contain;
    background: #fff;
    border-bottom: 1px solid var(--line);
  }

  .card .words {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px 12px;
    overflow-wrap: anywhere;
  }

  .card .name {
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  /* Said quietly: it is the categories' row that says which one is in force. */
  .category {
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
  }

  .card .description {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--muted);
  }

  /* ---- one of them, large ---- */

  .view {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 100%;
  }

  /* It has the focus so that it is read out and Tab starts here: it is not a control. */
  .view:focus {
    outline: none;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .turns {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .step {
    font-size: 13px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .bar button,
  .choices button {
    color: var(--ink);
  }

  .paper {
    flex: 0 0 auto;
    aspect-ratio: 4 / 3;
    max-height: 46dvh;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: #fff;
    overflow: hidden;
  }

  .paper.full {
    overflow: auto;
    overscroll-behavior: contain;
  }

  .gallery .picture {
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: #fff;
    cursor: zoom-in;
  }

  /* The paper is white under both themes, and so is what its ring is seen on. */
  .gallery .picture:focus-visible {
    outline-color: #1e1e1e;
  }

  .picture img {
    display: block;
    width: 100%;
    height: 100%;
    padding: 8px;
    object-fit: contain;
  }

  .picture img.coming {
    display: none;
  }

  .full .picture {
    width: max-content;
    height: max-content;
    min-width: 100%;
    min-height: 100%;
    cursor: zoom-out;
  }

  .full .picture img {
    width: auto;
    max-width: none;
    height: auto;
    margin: auto;
  }

  .about {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow-wrap: anywhere;
  }

  .about h4 {
    font-size: 18px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: -0.01em;
    color: var(--fg-strong);
  }

  .gallery .about h5 {
    margin-top: 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-strong);
  }

  .about .board {
    font-size: 13px;
    color: var(--muted);
  }

  .shows {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .shows li {
    padding: 3px 10px;
    border-radius: var(--r-full);
    background: var(--track);
    font-size: 12px;
  }

  /*
    The window's own ground, whatever it is, down to the row that stays: the words scroll
    under that row, and are not to be read through it.
  */
  .gallery,
  .view,
  .choices {
    background-color: inherit;
  }

  /* In reach however long the words are: the rest scrolls under it. */
  .choices {
    position: sticky;
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }

  .choices p {
    flex: 1 0 100%;
    font-size: 13px;
  }

  .choices .said:empty {
    display: none;
  }

  .choices .trouble {
    color: var(--danger);
  }

  .choices button {
    flex: 1 1 auto;
    font-weight: 600;
  }

  /* The one filled button of the window. */
  .gallery .choices button.first {
    background: var(--fill);
    color: #fff;
  }

  /* Cannot be pressed now: a track and the grey at full strength, never a faded ink. */
  .gallery .choices button[aria-disabled="true"] {
    background: var(--track);
    color: var(--muted);
    cursor: default;
  }

  /* Side by side where there is room: the picture has the height, the words are beside it. */
  @container (min-width: 720px) {
    .view:not(.wordy) {
      display: grid;
      grid-template:
        "bar bar" auto "paper about" minmax(0, 1fr) "paper choices" auto / minmax(0, 1fr)
        280px;
      gap: 12px 18px;
      height: 100%;
    }

    .view:not(.wordy) .bar {
      grid-area: bar;
    }

    .view:not(.wordy) .paper {
      grid-area: paper;
      aspect-ratio: auto;
      max-height: none;
      min-height: 0;
    }

    .view:not(.wordy) .about {
      grid-area: about;
      overflow-y: auto;
    }

    .view:not(.wordy) .choices {
      grid-area: choices;
      position: static;
      flex-direction: column;
    }

    .view:not(.wordy) .choices p {
      flex: none;
    }
  }

  @media (pointer: coarse) {
    .gallery button,
    .ask input {
      min-height: 44px;
    }

    /* Smaller, and an iPhone zooms the page in on the box. */
    .ask input {
      font-size: 16px;
    }
  }
</style>
