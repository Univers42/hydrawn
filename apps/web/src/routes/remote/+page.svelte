<script lang="ts">
  import { relayWsUrl } from "$lib/config.ts";
  import RemoteScreen from "$lib/remote/RemoteScreen.svelte";
  import { readCode } from "$lib/remote/remoteCode.ts";
  import { REMOTE_WORDS } from "$lib/remote/remoteSays.ts";
  import { liveSocketUrl } from "$lib/realtime/realtimeProtocol.ts";

  // The code is in the `#…`, which no server is sent. Another code may be opened in the
  // same tab, which changes the `#…` and loads nothing.
  let hash = $state(window.location.hash);
  const screen = $derived(readCode(hash));
</script>

<svelte:window onhashchange={() => (hash = window.location.hash)} />
<svelte:head><title>{REMOTE_WORDS.phone.title} · Hydrawn</title></svelte:head>

{#key screen}
  <RemoteScreen {screen} relay={liveSocketUrl(relayWsUrl(), window.location.href)} />
{/key}
