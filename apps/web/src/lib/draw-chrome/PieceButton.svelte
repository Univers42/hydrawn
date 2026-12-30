<script lang="ts">
  /**
   * The next piece of the scene, in one press: a button of a tablet's column and of a
   * phone's strip while a drawing tool is held (`docs/reference/pieces.md`). A hand on glass
   * has no Enter key, and this is what it does most between two lines.
   */
  import { getContext } from "svelte";
  import Icon from "./Icon.svelte";
  import { BOARD_ASKS, type BoardAsks } from "./boardAsks.ts";
  import { PIECE_WORDS as words } from "./pieces.ts";

  let { afterPause = false }: { afterPause?: boolean } = $props();

  const asks = getContext<BoardAsks | undefined>(BOARD_ASKS);
  const name = $derived(afterPause ? words.nextAfterPause : words.next);
</script>

<button
  type="button"
  aria-label={name}
  title={name}
  onmousedown={(event) => event.preventDefault()}
  onclick={() => asks?.nextPiece(afterPause)}
>
  <Icon name={afterPause ? "nextPiecePaused" : "nextPiece"} size={16} />
</button>

<style>
  button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    color: var(--ink);
  }

  button:active {
    background: var(--accent-subtle);
  }
</style>
