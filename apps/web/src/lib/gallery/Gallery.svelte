<script lang="ts">
  import { onMount, tick } from "svelte";
  import { goto } from "$app/navigation";
  import { asset, resolve } from "$app/paths";
  import type { BoardSummary, WorldBounds } from "@drawnosaurus/contract";
  import { forgetLastDrawing } from "$lib/boards/lastDrawing.ts";
  import { forgetKeptView } from "$lib/draw-chrome/keptView.ts";
  import { boards as store } from "$lib/store/index.ts";
  import { recordingStore } from "$lib/recording/boardRecording.ts";
  import { forgetEarlierChats } from "$lib/chat/boardChat.ts";
  import { takeStore } from "$lib/sound/boardVoice.ts";
  import { cardPicture } from "./cardPicture.ts";
  import SkillsSection from "./SkillsSection.svelte";
  import ReloadOffer from "$lib/draw-chrome/ReloadOffer.svelte";
  import { troubleWith, type Trouble } from "$lib/host/feature.ts";
  import { reloadIfAnswered } from "$lib/host/startAgain.ts";
  import { STORIES, type Story } from "$lib/stories/index.ts";
  import { openStory } from "$lib/stories/open.ts";

  let boards = $state<BoardSummary[]>([]);
  let nextCursor = $state<string | null>(null);
  let loading = $state(true);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let title = $state("");
  /** Slugs whose picture failed to load: they fall back to the empty preview. */
  let brokenPictures = $state<ReadonlySet<string>>(new Set());

  const picture = cardPicture((slug, version) => store.thumbnail(slug, version));

  const hidePicture = (slug: string): void => {
    brokenPictures = new Set([...brokenPictures, slug]);
  };

  const describe = (cause: unknown): string =>
    cause instanceof Error ? cause.message : "something went wrong";

  async function load(cursor?: string): Promise<void> {
    try {
      const page = await store.list(24, cursor);
      boards = cursor === undefined ? page.boards : [...boards, ...page.boards];
      nextCursor = page.nextCursor;
      error = null;
    } catch (cause) {
      error = describe(cause);
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    // The boards push what is under them down as they come: an address that names a section
    // (`/gallery#skills`) is gone to once they have.
    void load().then(async () => {
      await tick();
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    });
  });

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const name = title.trim();
    if (name === "" || busy) return;
    busy = true;
    try {
      const board = await store.create(name);
      boards = [board, ...boards];
      title = "";
      error = null;
    } catch (cause) {
      error = describe(cause);
    } finally {
      busy = false;
    }
  }

  async function remove(slug: string, event: MouseEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    if (!confirm("Are you sure you want to delete this board?")) return;
    busy = true;
    try {
      await store.remove(slug);
      // Its recordings go with it. They are this browser's alone, and a failure to clear
      // them must not stand between her and the delete she asked for.
      await recordingStore()
        .removeAll(slug)
        .catch(() => {});
      // What an earlier version kept of a chat goes too, this drawing's and any other's.
      await forgetEarlierChats();
      // And the spare copies of its scenes' voices (`sound/takeStore.ts`).
      await takeStore()
        .removeAll(slug)
        .catch(() => {});
      // Or the public build's `/` would open it again, as a blank under its old id.
      forgetLastDrawing(localStorage, slug);
      forgetKeptView(localStorage, slug);
      boards = boards.filter((b) => b.slug !== slug);
    } catch (cause) {
      error = describe(cause);
    } finally {
      busy = false;
    }
  }

  /** The story being opened, while its file is fetched and its board made. */
  let opening = $state<string | null>(null);
  /** A story's file did not load: said beside the stories, where she pressed. */
  let storyGone = $state.raw<Trouble | null>(null);

  /**
   * Opens a story as a new drawing of its own and goes there. Never into a drawing that
   * exists (`stories/open.ts`): the ones in the list above are not touched.
   */
  async function open(story: Story): Promise<void> {
    if (opening !== null || busy) return;
    opening = story.id;
    storyGone = null;
    try {
      const board = await openStory(store, story);
      error = null;
      await goto(resolve("/boards/[slug]", { slug: board.slug }));
    } catch (cause) {
      const trouble = await troubleWith(cause, true);
      if (trouble.missed) storyGone = trouble;
      else error = `Could not open "${story.name}": ${describe(cause)}`;
    } finally {
      opening = null;
    }
  }

  const extent = (b: WorldBounds | null): string =>
    b === null ? "Empty" : `${Math.round(b.maxX - b.minX)} × ${Math.round(b.maxY - b.minY)} px`;
</script>

<div class="gallery-container">
  <div class="gallery-header">
    <div class="header-text">
      <h1>Your Boards</h1>
      <p class="subtitle">Create and collaborate on virtual whiteboards in real time.</p>
    </div>

    <form onsubmit={add} class="create-form">
      <input
        bind:value={title}
        name="title"
        aria-label="New board title"
        placeholder="New board title…"
        maxlength="200"
      />
      <button type="submit" class="create-btn" disabled={busy || title.trim() === ""}
        >+ New Board</button
      >
    </form>
  </div>

  {#if error !== null}
    <div class="alert error" role="alert">{error}</div>
  {/if}

  {#if loading}
    <div class="empty-state"><p>Loading your boards…</p></div>
  {:else if boards.length === 0}
    <div class="empty-state">
      <div class="empty-icon">🎨</div>
      <h2>No drawings yet</h2>
      <p>Type a name above to create your first collaborative drawing board.</p>
    </div>
  {:else}
    <div class="grid">
      {#each boards as board (board.slug)}
        <a class="board-card" href={resolve("/boards/[slug]", { slug: board.slug })}>
          <div class="card-preview">
            {#if board.thumbnailAt && board.elementCount > 0 && !brokenPictures.has(board.slug)}
              <img
                class="preview-image"
                use:picture={{ slug: board.slug, version: board.thumbnailAt }}
                loading="lazy"
                decoding="async"
                alt=""
                onerror={() => hidePicture(board.slug)}
              />
            {/if}
            <span class="preview-badge"
              >{board.elementCount} {board.elementCount === 1 ? "element" : "elements"}</span
            >
          </div>
          <div class="card-body">
            <div class="card-title-row">
              <strong class="title">{board.title}</strong>
              <button
                type="button"
                class="del-btn"
                title="Delete board"
                onclick={(e) => remove(board.slug, e)}>✕</button
              >
            </div>
            <div class="meta-row">
              <span>{extent(board.bounds)}</span>
              <span>·</span>
              <span>{new Date(board.updatedAt).toLocaleDateString()}</span>
            </div>
          </div>
        </a>
      {/each}
    </div>

    {#if nextCursor !== null}
      <div class="load-more-row">
        <button type="button" onclick={() => load(nextCursor ?? undefined)} disabled={busy}
          >Load more boards</button
        >
      </div>
    {/if}
  {/if}

  <!--
    A collection of its own, under her drawings and never among them: a story is opened
    as a new drawing, and what is listed above is hers.
  -->
  <section class="stories" aria-labelledby="stories-title">
    <div class="stories-header">
      <h2 id="stories-title">Stories</h2>
      <p class="subtitle">
        Drawn in front of you, scene by scene. Opening one makes a new drawing of your own to play
        and to change: nothing above is touched.
      </p>
    </div>
    {#if storyGone}
      <div class="alert error" role="alert">
        <ReloadOffer trouble={storyGone} reload={() => reloadIfAnswered()} />
      </div>
    {/if}
    <div class="grid">
      {#each STORIES as story (story.id)}
        <button
          type="button"
          class="board-card story-card"
          disabled={opening !== null}
          aria-busy={opening === story.id}
          onclick={() => open(story)}
        >
          <span class="story-preview">
            <img
              class="story-image"
              src={asset(`/stories/${story.id}.png`)}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <span class="preview-badge">{opening === story.id ? "Opening…" : story.length}</span>
          </span>
          <span class="card-body">
            <strong class="title">{story.name}</strong>
            <span class="story-description">{story.description}</span>
          </span>
        </button>
      {/each}
    </div>
  </section>

  <SkillsSection />
</div>

<style>
  .gallery-container {
    max-width: 68rem;
    margin: 0 auto;
    padding: 2.5rem 1.5rem;
  }
  .gallery-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 1.5rem;
    margin-bottom: 2rem;
    flex-wrap: wrap;
  }
  h1 {
    font-size: 1.85rem;
    font-weight: 700;
    color: var(--fg-strong);
    margin: 0 0 0.35rem;
    letter-spacing: -0.02em;
  }
  .subtitle {
    font-size: 0.95rem;
    color: var(--muted);
    margin: 0;
  }
  /* Both may be narrower than the field's own twenty letters: on a phone it pushed the button off. */
  .create-form {
    display: flex;
    gap: 0.5rem;
    flex-grow: 1;
    min-width: 0;
    max-width: 26rem;
  }
  .create-form input {
    flex: 1;
    min-width: 0;
  }
  .create-btn {
    background: var(--fill);
    color: #ffffff;
    border: none;
    font-weight: 600;
    white-space: nowrap;
  }
  .create-btn:hover:not(:disabled) {
    filter: brightness(0.92);
  }
  .alert.error {
    background: rgba(224, 49, 49, 0.1);
    color: var(--danger);
    border: 1px solid var(--danger);
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    margin-bottom: 1.5rem;
  }
  .empty-state {
    text-align: center;
    padding: 4rem 1rem;
    color: var(--muted);
  }
  .empty-icon {
    font-size: 3rem;
    margin-bottom: 0.5rem;
  }
  .empty-state h2 {
    color: var(--fg-strong);
    font-size: 1.25rem;
    margin: 0.5rem 0;
  }
  .stories {
    margin-top: 3rem;
    padding-top: 2rem;
    border-top: 1px solid var(--line);
  }
  .stories-header {
    margin-bottom: 1.25rem;
  }
  .stories-header h2 {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--fg-strong);
    margin: 0 0 0.35rem;
    letter-spacing: -0.01em;
  }
  .stories-header .subtitle {
    max-width: 44rem;
  }
  .story-card {
    /* A button, not a link: it makes a drawing before there is anywhere to go. */
    padding: 0;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .story-card:disabled {
    cursor: progress;
    opacity: 0.7;
  }
  .story-card:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  /*
   * Its own classes, not the drawing card's: `.card-preview` and `.preview-image` are a
   * drawing's own picture, one a card, and a story is not one of her drawings.
   */
  .story-preview {
    height: 150px;
    background: #ffffff;
    display: flex;
    align-items: flex-end;
    justify-content: flex-end;
    padding: 8px;
    border-bottom: 1px solid var(--line);
    position: relative;
  }
  .story-image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .story-description {
    font-size: 0.82rem;
    line-height: 1.4;
    color: var(--muted);
    white-space: normal;
  }
  .story-card .title {
    white-space: normal;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 1.25rem;
  }
  .board-card {
    display: flex;
    flex-direction: column;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 14px;
    overflow: hidden;
    text-decoration: none;
    color: inherit;
    box-shadow: var(--shadow-sm);
    transition:
      transform var(--transition),
      box-shadow var(--transition),
      border-color var(--transition);
  }
  .board-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
    border-color: var(--accent);
  }
  .card-preview {
    height: 110px;
    background: var(--bg);
    display: flex;
    align-items: flex-end;
    justify-content: flex-end;
    padding: 8px;
    border-bottom: 1px solid var(--line);
    position: relative;
  }
  .preview-image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .preview-badge {
    position: relative;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--muted);
    background: var(--surface);
    padding: 2px 6px;
    border-radius: 4px;
  }
  .card-body {
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .card-title-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--fg-strong);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .del-btn {
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 2px 6px;
    font-size: 0.8rem;
    border-radius: 4px;
    opacity: 0.6;
    cursor: pointer;
    transition:
      opacity var(--transition),
      color var(--transition);
  }
  .del-btn:hover {
    opacity: 1;
    color: var(--danger);
    background: rgba(224, 49, 49, 0.1);
  }
  .meta-row {
    display: flex;
    gap: 0.35rem;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .load-more-row {
    display: flex;
    justify-content: center;
    margin-top: 2rem;
  }
</style>
