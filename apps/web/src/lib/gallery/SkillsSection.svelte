<script lang="ts">
  /**
   * Skills from Hydrawn, under the Stories (`docs/reference/skills.md`): choose one, say what
   * you want, and copy the prompt for the AI you already use. Nothing typed here leaves the
   * browser: it goes to the clipboard.
   */
  import { asset } from "$app/paths";
  import { INSTALLS, LIBRARY_URL, SKILLS, skillPage, skillPrompt } from "$lib/skills/index.ts";

  let chosen = $state(SKILLS[0]!);
  let wish = $state("");
  let promptBox: HTMLTextAreaElement | undefined = $state();
  /** What the button last did: nothing yet, copied, or could not and showed the text. */
  let copied = $state<"idle" | "copied" | "manual">("idle");
  const prompt = $derived(skillPrompt(chosen, wish));

  function choose(skill: (typeof SKILLS)[number]): void {
    chosen = skill;
    copied = "idle";
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(prompt);
      copied = "copied";
    } catch {
      // No permission, or plain http: the prompt is shown, selected, to copy by hand.
      copied = "manual";
      queueMicrotask(() => promptBox?.select());
    }
  }
</script>

<section class="skills" id="skills" aria-labelledby="skills-title">
  <h2 id="skills-title">Skills from Hydrawn</h2>
  <p class="subtitle">
    Teach the AI you already use to work like an animation studio. Choose a skill, say what you
    want, and give your AI the prompt.
  </p>

  <div class="cards" role="group" aria-label="The skills">
    {#each SKILLS as skill (skill.id)}
      <button
        type="button"
        class="card"
        aria-pressed={chosen.id === skill.id}
        onclick={() => choose(skill)}
      >
        <img
          src={asset(`/skills/${skill.id}.webp`)}
          alt=""
          width="480"
          height="270"
          loading="lazy"
          decoding="async"
        />
        <span class="words">
          <strong>{skill.name}</strong>
          <span>{skill.description}</span>
        </span>
      </button>
    {/each}
  </div>

  <div class="ask">
    <label for="skill-wish">What do you want to make?</label>
    <textarea
      id="skill-wish"
      rows="3"
      placeholder={chosen.example}
      bind:value={wish}
      oninput={() => (copied = "idle")}
    ></textarea>
    <div class="row">
      <button type="button" class="copy" onclick={copy}>
        {copied === "copied" ? "Copied ✓" : "Copy the prompt"}
      </button>
      <!-- Spread: an address outside the app, as `GitHubLink.svelte`'s is. -->
      <a {...{ href: skillPage(chosen) }} target="_blank" rel="noopener noreferrer"
        >Read the skill</a
      >
      <span class="said" role="status" aria-live="polite">
        {#if copied === "copied"}
          Paste it into your AI. Then put its answer on a board: main menu, Draw with your AI.
        {:else if copied === "manual"}
          Your browser kept the clipboard closed. Copy the text below by hand.
        {/if}
      </span>
    </div>
    {#if copied === "manual"}
      <textarea class="prompt" bind:this={promptBox} readonly aria-label="The prompt to copy"
        >{prompt}</textarea
      >
    {/if}
    <details>
      <summary>Install all five in your AI</summary>
      <dl>
        {#each INSTALLS as { name, lines } (name)}
          <dt>{name}</dt>
          <dd><pre>{lines}</pre></dd>
        {/each}
      </dl>
      <p>
        They are free and open: <a
          {...{ href: LIBRARY_URL }}
          target="_blank"
          rel="noopener noreferrer">the library on GitHub</a
        >.
      </p>
    </details>
  </div>
</section>

<style>
  .skills {
    margin-top: 3rem;
    padding-top: 2rem;
    border-top: 1px solid var(--line);
    scroll-margin-top: 1rem;
  }
  h2 {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--fg-strong);
    margin: 0 0 0.35rem;
    letter-spacing: -0.01em;
  }
  .subtitle {
    font-size: 0.95rem;
    color: var(--muted);
    margin: 0 0 1.25rem;
    max-width: 44rem;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 1rem;
  }
  .card {
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
    font: inherit;
    text-align: left;
    color: inherit;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: var(--shadow-sm);
    cursor: pointer;
    transition: border-color var(--transition);
  }
  .card:hover {
    border-color: var(--accent);
  }
  .card[aria-pressed="true"] {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .card:focus-visible,
  .copy:focus-visible,
  textarea:focus-visible,
  summary:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .card img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-bottom: 1px solid var(--line);
  }
  .words {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0.8rem 0.9rem 1rem;
    font-size: 0.82rem;
    line-height: 1.4;
    color: var(--muted);
    white-space: normal;
  }
  .words strong {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--fg-strong);
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-top: 1.25rem;
    max-width: 44rem;
  }
  label {
    font-weight: 600;
    color: var(--fg-strong);
  }
  /* 16px at least, or a phone zooms the page in when the field is tapped. */
  textarea {
    box-sizing: border-box;
    width: 100%;
    font: inherit;
    font-size: 1rem;
    line-height: 1.45;
    padding: 0.7rem 0.85rem;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    resize: vertical;
  }
  .prompt {
    min-height: 9rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }
  .copy {
    min-height: 44px;
    padding: 0 1.1rem;
    font-weight: 600;
    color: #ffffff;
    background: var(--fill);
    border: none;
    border-radius: var(--radius);
  }
  .said,
  details {
    font-size: 0.88rem;
    color: var(--muted);
  }
  summary {
    min-height: 44px;
    display: list-item;
    align-content: center;
    cursor: pointer;
  }
  dl,
  dd {
    margin: 0;
  }
  dt {
    margin-top: 0.6rem;
    font-weight: 600;
    color: var(--fg-strong);
  }
  pre {
    margin: 0.3rem 0 0;
    padding: 0.7rem 0.85rem;
    overflow-x: auto;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
</style>
