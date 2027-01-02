# Connect your AI

Markers: **OBSERVED** (measured in the running app), **VERIFIED** (read and measured),
**IMPLEMENTATION DETAIL**, **OPEN**.

A person's own AI — in their terminal, their editor or a desktop app — reads the board
they have open and draws on it. The app stays a static site: nothing was added to the
relay, and no server can read what passes.

```
AI client ──stdio MCP──▶ hydrawn-mcp.mjs ──wss, sealed──▶ relay (unchanged) ──▶ the open tab
(Claude Code…)           one file, on their machine        topic ai/<id>/rpc      tools → engine
```

| part                     | where                                             | what it owns                                                        |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------------------------- |
| the link                 | `packages/ai-link`                                | pairing code, handshake and counters, chunking, the relay socket    |
| the bridge               | `packages/mcp`                                    | MCP over stdio, the guide, what to say when it cannot reach a board |
| the tools                | `apps/web/src/lib/ai/aiTools.ts`                  | argument checks, and each tool as a few engine calls                |
| the board the tools see  | `apps/web/src/lib/ai/aiBoard.ts`                  | the engine calls a tool may make, and no others                     |
| on and off, and the code | `apps/web/src/lib/ai/aiLink.ts`                   | this browser's pairing; off until turned on                         |
| what a person is told    | `apps/web/src/lib/draw-chrome/aiConnect.ts`       | each client's command, the status words                             |
| the dialog               | `apps/web/src/lib/draw-chrome/DrawAiConnectModal` | shows and asks; decides nothing                                     |

In both builds, wherever Share is offered — a framed board and the board library have no
link of their own — and only where the page can seal what it sends
(`aiConnect.ts` › `aiConnectOffered`). The link is WebCrypto, which a browser withholds
off `https://` and `localhost`: on a plain `http://` address of the local network the
entry is not there. See [The Docker build](#the-docker-build).

It is the second of two ways to draw with an AI. The first, "Draw with your AI…"
(`docs/reference/ai.md`), needs nothing set up: a prompt to copy and an answer to paste.
This one is for an AI that can run tools — it reads the board, draws, looks at what it
drew and fixes it, without the person carrying text between the two. Both speak the same
element skeleton (`mermaid/skeleton.ts`), so what an AI learns for one holds for the other.

get_board reports scene.film on named frames. add_scenes takes film once for the call. animate_elements accepts scene.film and an empty string removes membership. Presentation names are user data. See [Several presentations on one board](videos.md).

## The ruling it stands on

The public build's spec had as an anti-goal "a drawing connects to nothing until it has
been shared". The owner amended it on 2026-12-28: _or its owner has connected their AI to
it_. The other anti-goals hold and are what the design is shaped by — no server reads a
drawing, nothing connects until the person asks, no bill.

**VERIFIED** — a board opens with the link off and no socket for it. The link's code is
loaded when the dialog is first opened (`DrawSurface.svelte`, `openAiConnect`) and its
socket when the person presses "Turn on". `e2e/public/aiConnect.spec.ts` › "connects to
nothing until the link is turned on"; `e2e/public/nothingLeaves.spec.ts` is unchanged.

What the AI reads goes to whoever runs that AI. The dialog says so.

## The link

**VERIFIED** — the relay needed no change. It routes by topic and never reads a payload,
so a page and a bridge meet on `ai/<channel id>/rpc`, a topic that is no drawing's
(`packages/relay/tests/relay.test.ts` › "a topic that is no drawing's", a pin).

**IMPLEMENTATION DETAIL** — the pairing is one word, `hydrawn1-…`: the relay's URL, a
16-byte channel id and a 32-byte key. It is the browser's, kept in localStorage, and its
key is its own — not the drawing's share secret, which also opens the online copy for
writing (`roomCrypto.ts`, `deriveWriteToken`).

The relay is trusted with delivery only. It hands every frame back to its sender, anyone
may subscribe to `**`, and anyone may publish to a topic, so the channel id is not a
secret and the session does the work (`packages/ai-link/src/session.ts`):

- `hello` and `ready` carry a nonce each, sealed under a key derived from the pairing's;
- two session keys, one per direction, by HKDF over both nonces;
- AES-256-GCM, a frame's number as its nonce, the channel and direction as associated
  data. The receiver reads only the number it expects, and a frame that does not open
  leaves that number where it was;
- the page keeps its live session until a frame opens under a new one's keys, so a
  `hello` played again resets nothing, and it answers one `hello` a second.

A message of any size crosses as parts of 24,000 bytes, each under the relay's 64 KiB
payload cap once sealed (`chunks.ts`).

**VERIFIED** — a stranger who replays every frame published on the channel changes
nothing, and the link carries on (`link.test.ts` › "a stranger on the relay", and the
browser spec of the same name).

**IMPLEMENTATION DETAIL** — the page asks its owner once per bridge process it has not
seen ("Allow"), remembers the answer while the link is on, and forgets it when the link is
turned off. "New code" replaces the pairing at once.

**IMPLEMENTATION DETAIL** — the bridge leaves the relay after five minutes with nothing to
say and comes back for the next call (`IDLE_MS`). The relay's free plan counts every
incoming message, pings included, so an AI client left open all day must cost it nothing.

## The bridge

One dependency-free file, `apps/web/static/connect/hydrawn-mcp.mjs`, built from
`packages/mcp` by `make mcp-bridge` and served by the site. It is gitignored: every public
build makes its own (`make build-public`, `.github/workflows/deploy.yml`), and
`scripts/check-public-build.sh` fails a build without it — the SPA fallback would
otherwise answer that address with `index.html` and a 200.

**VERIFIED** — it serves both eras of MCP, as revision 2026-07-28's versioning page
defines a dual-era server: `initialize` for the handshake revisions up to 2025-11-25, and
`server/discover` with a version in `_meta` on every request for the stateless one
(`packages/mcp/tests/stdio.test.ts`).

**IMPLEMENTATION DETAIL** — the tool list and the guide are in the bridge, not asked of
the page. An AI client starts at once with no tab open, and nothing from a board can
become a tool description. The cost is a version to agree on: `LINK_PROTO`
(`packages/ai-link/src/tools.ts`). A bridge with another number is told to download the
current one and runs nothing.

**IMPLEMENTATION DETAIL** — a bridge that cannot work (no code, a bad code, a Node with no
WebSocket) still starts and lists its tools, and answers its first call with what to do.

Not `npx`: npm 12 refuses a remote tarball by default, and a cold install can outlast an
AI client's start-up timeout. The dialog gives a `curl` line and each client's own
command, for the person's account and never a project (a project-scoped server is written
into a file people commit).

### The code is kept on the machine, not in the AI client's settings

The code is a key: whoever holds it can read and draw on the board it pairs with. It was
given to the bridge on its command line, which is to say written into each client's
settings — `claude mcp add … <code>`, a block in `mcp.json`. Those files are synced
between machines, pasted into bug reports, and for some clients committed.

So the dialog has three steps where it had two:

1. **Get the bridge** — the `curl` line, once.
2. **Pair this computer** — `node ~/.hydrawn-mcp.mjs pair <code>`, once and after a new
   code. The bridge saves it to `~/.config/hydrawn/link` (`$XDG_CONFIG_HOME` where set,
   `%APPDATA%\hydrawn\link` on Windows), mode `0600` in a folder of `0700`
   (`packages/mcp/src/store.ts`). A code that is not one is refused there, at the
   terminal.
3. **Tell your AI about it** — `claude mcp add --scope user hydrawn -- node
~/.hydrawn-mcp.mjs`, the same line for everyone, with no secret in it.

**VERIFIED** — the built file, run by hand: no code yet answers the first call with how to
pair; a bad code exits 1 and saves nothing; `pair` writes `-rw-------` in `drwx------`;
a new code is written beside the old and moved over it, so a failed write loses nothing;
`unpair` removes it, and says so and exits 1 when it could not (a folder it cannot write
to) rather than "there was none". A bad code given in the client's own configuration —
an argument, or `HYDRAWN_LINK` — is answered with "change it there and restart", since
`pair` writes a file such a bridge never reads. `packages/mcp/tests/store.test.ts`,
`bridge.test.ts`.

**IMPLEMENTATION DETAIL** — the bridge reads the file again before every call
(`backend.ts` › `pairedBackend`). An AI client starts its bridge once and keeps it, so a
bridge that read the file at start-up would be deaf to both things a person does next:
pairing after the client was already open, and "New code". When the file says something
else, the link made with the old code is dropped and one made with the new; the client's
name and the bridge's instance id are kept, so the owner is asked about the same program.
Neither needs a restart. `bridge.test.ts` › "a bridge whose code is saved on the machine".

The code as the one argument, or as `HYDRAWN_LINK`, still works, and is then fixed for the
life of the process.

## The tools

| tool               | engine calls                                                                    |
| ------------------ | ------------------------------------------------------------------------------- |
| `read_guide`       | none — the bridge answers                                                       |
| `get_board`        | `exportJson`, `getSelection`, `screenToWorld` for the view's corners            |
| `add_elements`     | `skeletonToElements` → `insertJson` (centred), or → `insertPlaced` with `exact` |
| `add_mermaid`      | `mermaidToElements` → `insertJson` → `zoomToFitSelectionInViewport`             |
| `edit_elements`    | `editElements`: every edit in one call                                          |
| `add_scenes`       | `insertScenes` (centred) → `zoomToFitSelectionInViewport`                       |
| `animate_elements` | `editElements`, with an `enter` or a `scene` for each id                        |
| `screenshot`       | `exportPng`, at the first scale whose file is small enough                      |
| `delete_elements`  | `editElements`, a delete for each id                                            |

`add_elements` draws rectangles, ellipses, diamonds, texts, arrows, lines and **freehand
strokes** (`freedraw`: a pen line through up to 5,000 points, which is how an AI sketches a
thing rather than a diagram). The stroke is the Mermaid import's skeleton with one more
case (`mermaid/skeleton.ts`), so a pasted sketch takes it too (`docs/reference/ai.md`). A
stroke may carry `pressures`, one number from 0 to 1 for each point: it is then as wide at
each point as it was pressed, with round ends (`docs/reference/drawing.md` › "A stroke
carries its own width"). Not one for each point, out of range, or on anything that is not
a stroke: refused, with the field named.

**What moves has two tools of its own** (2026-12-30; before them an AI connected to a board
could write no entrance, no rhythm and no hand, only hand its owner a document to paste).

- `add_scenes` takes the `elements` of a whole document, frames included, exactly as the
  "Draw with your AI" dialog does. Each is held to the contract (`drawElementSchema`), and a
  field the contract would drop is refused by name and not dropped: a misspelt `enter` would
  otherwise be a thing that is not animated and nobody told. Refused too: a picture's bytes,
  a voice, a page to embed and a `drawPlan`, a `frameId` or a pin that names nothing in the
  call, and one id used twice. A thing that enters or moves in no frame is drawn and warned of.
  Since 2027-01-01 refused too, where they went without a word: a field the board keeps on
  another kind only (`pressures` on a frame), a binding or a label that names nothing in the
  call, and a thing said to be deleted. `e2e/public/aiScenes.spec.ts` sends a scene with every
  field of the contract, one at a time, and each is kept or refused by its name; the list is
  the schema's, so a new field fails it until it has a value there. **Limit:** it asks that of
  a frame, and not of the other kinds.
- **Where a scene plays** is the frame's `pathStep`, and `add_scenes` keeps it
  (`engine.insertScenes`, `present_path.rs` › `take_steps`). It used to be lost: the tool
  placed through `insertJson`, which is a paste, and a paste's frames start off the path
  (`edit/clipboard.rs` › `materialize`) — right for Ctrl+V, where a copy at its original's
  step would be two scenes in one place, and wrong for a scene that says where it goes. The
  rule for a step that is taken is the path editor's for a stop dropped on another's place:
  it is the newcomer's, and what was there moves on by one, with what is then in the way and
  nothing else. Scenes of one call keep their order. The path editor numbers from 0 and an AI
  may number from 1: only the order is read, so either works, and "the step of the scene it
  is to play before" is right in both. `ci_scene_places.rs`, `aiScenes.spec.ts`.
  - **On a board nobody ordered there is no step to give.** The scenes there play in the order
    they were made and none has a `pathStep`, so a new one that says any step plays before
    them all. The guide and the tool's own text say what to do instead: add the scene without
    a step, then give it its `place`.
  - **A `pathStep` on anything but a frame is refused by name**, as the other fields of one
    kind only are (`aiTools.ts` › `ONLY_ON`): the board would drop it in silence.
- `animate_elements` says, by id, how things already there come in and leave (`enter`, with
  `stay`) and how a frame is played (`scene`: `place`, `step`, `enter`, `hold`, `transition`
  and `pen`, which is the whole film's whichever frame it is said on). The engine does each as
  the Enter and Scene rows do, in `editElements`' one step.
  - **`place` is where the scene plays, from 1; `step` is its rhythm**, how many pictures of
    the video one step lasts. `{"scene":{"place":1}}` plays it first, `{"scene":{"step":2}}`
    moves it two pictures at a time. The word is the one this project's pages have for it ("a
    frame's place on the path"), and the number is the one the Scenes list and the frame's
    corner show. It is the list's move, by the list's call (`setPresentationPath`). Several in
    one call are made one after the other. Out of the board's count of scenes: refused.
- `get_board` says both back — `enter`, `leave` and `scene` — as they are stored, and for
  every scene its `place`, on a board nobody ordered too, where it is the order of making. A
  frame that has a `pathStep` shows that as well: what a new scene gives to play before it.

`aiTools.test.ts` › "add_scenes", "animate_elements"; `ci_edit_elements.rs` ›
`says_how_a_thing_enters_and_how_its_scene_is_played`.

**The engine law holds.** A tool places nothing and measures nothing: a batch is centred
on a point by `insertJson` or put where it says by `insertPlaced`, a label is laid out by
it, an arrow's ends are attached by it, a move carries its label and re-routes its arrows
in `editElements`, and the view is read through `screenToWorld`. The picture's scale is
chosen by the file's size, not by the scene's bounds.

### Two engine methods made for this

`insertJson` is a paste and every other edit works on the selection, one undo step a
call. Both are right for a hand and wrong for a program that read ids and coordinates off
the board a moment ago, so the engine has two calls for that caller
(`engine/crates/draw-engine/src/engine/clipboard.rs`, `edit_by_id.rs`; no oracle —
Excalidraw has neither):

- **`insertPlaced(json)`** — the paste's insert, three things the other way: nothing is
  offset, a reference that leaves the payload is kept when it names an element on the
  board (an arrow's end; a text's container, which then becomes that shape's label), and
  the selection and the tool stay the person's. It answers with the id each authored
  element was given. `ci_insert_placed.rs`.
- **`editElements(json)`** — edits by id as **one** step of undo. Nothing is done a second
  way: each edit is the selection's own (`nudge_selection`, `apply_style`,
  `set_element_text`, `delete_selection`) run with that one element selected, the steps
  held until the last and committed once, the next style and the selection put back. It
  refuses while a gesture, a path, a line's points or a text is in hand, and says which ids
  it skipped: not there, locked, held by someone else. `ci_edit_elements.rs`.
  - A **`width`** is the drag of the right side's handle and a **`height`** the drag of the
    bottom one (`drag_side_to`), an **`angle`** the turn of the handle above the box
    (`turn_to`) — the press's own setup (`resize_start`) and the rotate arm's body, shared
    with the gesture rather than copied. So a size by id is decided where a hand's is: the
    label laid out again and the shape no smaller than it, a path's points scaled, an arrow
    letting go, a text wrapped by its width and its font scaled by its height, the corner a
    turned shape is seen by kept where it is. One test drags the corner by hand on one
    board and sizes by id on another, and compares the two.
  - The angle is **degrees, clockwise**, on the way in and in `get_board` on the way out;
    the scene keeps radians. An elbow arrow is skipped for both, as the oracle gives it no
    handle to turn and no box to drag (`transformHandles.ts@1118751f:282-288`, `:343-346`).
    A two-point line has no box under a hand either (`:352`), and is sized by id all the
    same, by the box it would have: that one is this tool's own, with no oracle.

**VERIFIED** — in a browser, with the real engine: a shape placed at the coordinates
given, two arrows joined to boxes that were already there, a move that carried its label,
a relabel through the shape's id, the person's selection the same before and after, and
one Ctrl+Z for each call (`e2e/public/aiConnect.spec.ts` › "it adds beside what is there").

**OBSERVED**, 2026-12-28 — the real chain, on this machine: the built file started with
Node 26 and spoken to over stdio; `wrangler dev` running the relay Worker; a Chromium tab
on the public dev build. `add_mermaid` 182 ms including the owner's Allow, `add_elements`
7 ms, `get_board` 5 ms, `screenshot` 31 ms for an 87 KB PNG in four parts.

What a model is told is fixed text shipped with the bridge (`packages/ai-link/src/guide.ts`). What it
reads from a board is data: inside JSON strings, cut to 200 characters an element, behind
a preface that says so. A drawing in a shared room may hold words written for the model to
obey.

Refused: any change while a text is open, a gesture is in hand or a video is being made
(the engine then looks through the film's camera, which a tool would place by, and move to
show its work); anything not in the
list — `clear`, `loadScene`, embeds and remote pictures are not reachable; an `undo`,
because the stack is the person's.

## The AI's cursor

A person watching their board drawn on from a terminal sees shapes appear with nothing to
say who made them or where to look next; other people in a live room see less, since the
changes arrive as the host's own. So the AI has what every collaborator has: a cursor,
named, where it is working (`apps/web/src/lib/ai/aiPointer.ts`).

- **Where.** Nothing computes a position. It is put where the AI _said_: the point a batch
  was centred on, the coordinates of the first thing placed exactly, the place an edit
  moved something to — or, for an edit that names no place, where the board has that
  element (`pointing`, a wrapper round `AiBoard` that follows what happened, not what was
  asked: a refused change moves nothing).
- **The name** is what the client called itself, cut to printable text and marked:
  `claude-code (AI)`. Cut so the mark fits inside the 24 characters a room shows of any
  name (`cleanName`): cut after it, a long name arrived as a person's.
- **When.** Shown on a change — a deletion too, where the thing was — gone eight seconds
  after the last, and at once when the AI disconnects. A tool still running when the link
  is turned off finishes, and points nowhere (`whileConnected`).
- **To the room.** Sent as a cursor frame under an id of its own, the person's id then
  `:ai` (`realtimeClient.ts` › `sendGuestCursor`, `guestId`). A cursor frame is all a peer
  needs to meet someone, so nothing in the protocol changed. The sender ignores its own
  guest when the relay hands the frame back. Never queued for a reconnect: it would
  replace the person's own waiting cursor.
- **A guest is not a person.** It leaves with its owner — on their `leave`, and when
  their connection drops — because its own goodbye is sent only while the owner is there
  to send it. And it is not counted when a room works out who brings a newcomer up to
  date (`answersJoin`): counted, a few AI cursors made a small room a crowded one in which
  nobody answered.

**VERIFIED** — `e2e/public/aiConnect.spec.ts` › "the AI has a cursor of its own";
`aiPointer.test.ts`; `realtime.test.ts` › "a guest of ours in the room".

## The browser's own agent (WebMCP)

The same tools, offered to an agent built into the browser, with no bridge, no relay
and no pairing: `apps/web/src/lib/ai/webTools.ts` registers them on `window.toolManager`.
Off until the person turns on "This browser's own AI" in the dialog, kept per browser
(`webToolsPreference.ts`), and the switch is not shown where the browser has no tool
manager. `read_guide` is answered by the page as the bridge answers it; the guide moved to
`packages/ai-link/src/guide.ts` so both can hand it out. What a tool reads off the board
is marked untrusted, the guide trusted.

**NOT VERIFIED against a browser that ships it.** Written to the explainer as it stood on
2026-12-28 — `registerTool({ name, naturalLanguageProperties, execute }, { signal })` —
and proved against a stand-in for it (`webTools.test.ts`, and a spec that injects one:
"a browser with an agent of its own is offered the board's tools"). The interface has
changed shape before (`navigator.modelContext.provideContext` was its first form); when
it does again, `toolManagerOf` answers null and nothing is offered.

## The Docker build

The link needs something to carry it and somewhere to fetch the bridge from. The Docker
build has both:

- **Its own realtime server** (`engine/realtime`, `REALTIME_AUTH=noauth`) routes a topic
  it is given, as the relay does. The pairing code names this origin's `/ws`, which the
  gateway proxies to it.
- **The bridge** is built into the web image (`docker/web.Dockerfile`), and by `make dev`
  into `apps/web/static/connect`.

**VERIFIED** — both ends of the link as they run in a browser and a terminal, a real
WebSocket each, through the real server: the handshake, the owner's yes, a call and its
answer, a 300 KB result in five frames, and a second bridge taking over.

```sh
docker compose up -d realtime
docker compose run --rm --no-deps -e AI_LINK_RELAY=ws://realtime:4000/ws tooling \
  pnpm --filter @hydrawn/ai-link exec vitest run tests/realServer.test.ts
```

That test is skipped unless the server is named, and a skipped test is not a passed one:
the run above is the proof, and it is by hand. `e2e/aiConnectServer.spec.ts` covers what
is the build's own in a browser — the entry is offered, the code names this origin, a call
draws — with the relay played by `packages/relay`.

**VERIFIED** — the web image builds (`docker compose build web`) and carries the bridge
at `apps/web/build/client/connect/hydrawn-mcp.mjs`, 56 KB, its banner first; its
Dockerfile fails the build with a sentence if the file is missing. **NOT VERIFIED** — the
whole stack behind the gateway (`make up`), with a real AI client on the other side.

## Open

**OPEN** — a label for a shape that has none can be added (`add_elements`, a text with a
`container`), but `edit_elements` cannot give one to a shape that never had it: its `text`
rewrites what is there.

**OPEN** — two tabs with the link on both answer a bridge, and it takes whichever answers
first. One hosting tab at a time wants `navigator.locks`.

**OPEN** — the code is still shown on screen and passes through a terminal once. Pairing
by a short code typed into the dialog would need a password-authenticated key exchange
(a short code as the key itself can be guessed offline by anyone who saw the relay's
traffic), and WebCrypto has none.

## What the site tells an AI that fetches it

`apps/web/static/llms.txt`: what Hydrawn is, the two ways an AI draws on it, where the
bridge and the guide are served, and every tool by name. `aiConnect.test.ts` holds it to
the bridge's path, the guide's path, the tool list and the menu's own spelling, so it
cannot fall behind any of them. `static/ai-guide.md` — the text-only path's guide — ends
with a paragraph pointing an agent with tools at this one.
