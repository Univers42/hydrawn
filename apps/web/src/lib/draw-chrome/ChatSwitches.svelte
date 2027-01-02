<script lang="ts">
  import type { NoticeSwitch } from "../chat/away.ts";
  import { CHAT_WORDS } from "../chat/words.ts";

  /**
   * The chat's two switches: what she tells the others, and what tells her. Each is a row of
   * the panel's foot, its words first and the switch at the trailing edge — drawn as a switch,
   * which is what it says it is (`role="switch"`), and a checkbox to the browser all the same.
   */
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
    margin-top: 6px;
  }

  /* The words where words begin, the switch at the far edge: the row is all of it to a press. */
  label {
    display: flex;
    flex-direction: row-reverse;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 28px;
    padding: 3px 0;
    font-size: 12px;
    font-weight: 500;
    line-height: 1.35;
    color: var(--ink);
    cursor: pointer;
  }

  label.impossible {
    color: var(--muted);
    cursor: default;
  }

  /*
    A track and a knob in it. Off, the track is the grey of what is not chosen, and dark enough
    to be told from the sheet it is on and from the white knob in it: three to one at the least,
    which the edge of a control needs.
  */
  input {
    appearance: none;
    position: relative;
    flex: none;
    width: 30px;
    height: 18px;
    margin: 0;
    border-radius: var(--r-full);
    background: var(--muted);
    cursor: pointer;
  }

  /*
    Thinned where the browser can mix a colour. Asked of it, and not written as a second
    `background` under the first: a value with a `var()` in it is never refused as it is read,
    so a browser that cannot mix would be left with no track at all, and not with the grey above.
  */
  @supports (background: color-mix(in srgb, red 50%, transparent)) {
    input {
      background: color-mix(in srgb, var(--muted) 68%, transparent);
    }
  }

  input::before {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
    transition: transform 150ms ease;
  }

  input:checked {
    background: var(--fill);
  }

  input:checked::before {
    transform: translateX(12px);
  }

  input:disabled {
    opacity: 0.5;
    cursor: default;
  }

  input:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }

  p {
    margin: 0;
    /* Under the words, and not under the switch. */
    padding-right: 40px;
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  @media (prefers-reduced-motion: reduce) {
    input::before {
      transition: none;
    }
  }

  /* Where the system draws the colours, it draws the switch: a tick box it knows how to show. */
  @media (forced-colors: active) {
    input {
      appearance: auto;
      width: 16px;
      height: 16px;
    }

    input::before {
      content: none;
    }
  }

  @media (pointer: coarse) {
    label {
      min-height: 40px;
    }
  }
</style>
