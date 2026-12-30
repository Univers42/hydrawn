<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PanelSectionId } from "./panelTabs.ts";

  /**
   * One foldable section of the panel: a heading that is a button, and the rows under it.
   *
   * The panel is one column that has to hold every setting there is, so what keeps it
   * usable is that a section she does not need is one line tall. Folded is the panel's to
   * remember (`panelTabs.ts` › `readCollapsed`), not this component's.
   */
  let {
    id,
    title,
    collapsed,
    onToggle,
    children,
  }: {
    id: PanelSectionId;
    title: string;
    collapsed: boolean;
    onToggle: (id: PanelSectionId) => void;
    children: Snippet;
  } = $props();

  const bodyId = $derived(`panel-section-${id}`);
</script>

<section class="section" class:collapsed>
  <h3>
    <!--
      The press is kept from taking the focus, as every button of the panel's is: the keys
      stay the board's, so a section can be folded mid-drawing.
    -->
    <button
      type="button"
      aria-expanded={!collapsed}
      aria-controls={bodyId}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onToggle(id)}
    >
      <span class="chevron" aria-hidden="true"></span>
      {title}
    </button>
  </h3>
  <div id={bodyId} class="body" hidden={collapsed}>
    {@render children()}
  </div>
</section>

<style>
  .section + :global(.section) {
    border-top: 1px solid var(--line);
    padding-top: 10px;
  }

  h3 {
    margin: 0 0 10px;
  }

  .collapsed h3 {
    margin-bottom: 8px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 22px;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--fg-strong);
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-align: left;
    cursor: pointer;
  }

  button:hover {
    color: var(--accent-text);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  .chevron {
    width: 6px;
    height: 6px;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: rotate(45deg) translate(-1px, -1px);
    transition: transform var(--transition);
  }

  .collapsed .chevron {
    transform: rotate(-45deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
</style>
