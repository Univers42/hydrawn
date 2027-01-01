<script lang="ts">
  import type { NoticeSwitch } from "../chat/away.ts";
  import { CHAT_WORDS } from "../chat/words.ts";

  /** The chat's two switches: what she tells the others, and what tells her. */
  let {
    tellSeen,
    notify,
    onTellSeen,
    onNotify,
  }: {
    tellSeen: boolean;
    notify: NoticeSwitch;
    onTellSeen: (on: boolean) => void;
    /** Pressed: the first time, the browser asks her for the permission. */
    onNotify: (on: boolean) => void;
  } = $props();

  const uid = $props.id();
  const possible = $derived(notify === "on" || notify === "off");
</script>

<div class="switches">
  <label>
    <input
      type="checkbox"
      role="switch"
      checked={tellSeen}
      onchange={(event) => onTellSeen(event.currentTarget.checked)}
    />
    <span>{CHAT_WORDS.tellSeen}</span>
  </label>
  <label class:impossible={!possible}>
    <!-- What it shows is what is so: pressed, it waits for the browser's answer. -->
    <input
      type="checkbox"
      role="switch"
      checked={notify === "on"}
      disabled={!possible}
      aria-describedby={`${uid}-hint`}
      onchange={(event) => {
        const wanted = event.currentTarget.checked;
        event.currentTarget.checked = notify === "on";
        onNotify(wanted);
      }}
    />
    <span>{CHAT_WORDS.notify}</span>
  </label>
  <p id={`${uid}-hint`}>{CHAT_WORDS.notifyHint[notify]}</p>
</div>

<style>
  .switches {
    margin: 10px 0 0;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }

  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 24px;
    font-size: 12px;
    color: var(--fg-strong);
    cursor: pointer;
  }

  label.impossible {
    color: var(--muted);
    cursor: default;
  }

  input {
    flex: none;
    width: 14px;
    height: 14px;
    margin: 0;
    accent-color: var(--accent);
  }

  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  p {
    margin: 0 0 0 22px;
    font-size: 10px;
    color: var(--muted);
  }

  @media (pointer: coarse) {
    label {
      min-height: 40px;
    }
  }
</style>
