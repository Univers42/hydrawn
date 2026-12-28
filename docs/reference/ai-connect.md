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

Public build only (`BROWSER_MODE`), and only where Share is offered: a framed board and
the board library have no link of their own.

It is the second of two ways to draw with an AI. The first, "Draw with your AI…"
(`docs/reference/ai.md`), needs nothing set up: a prompt to copy and an answer to paste.
This one is for an AI that can run tools — it reads the board, draws, looks at what it
drew and fixes it, without the person carrying text between the two. Both speak the same
element skeleton (`mermaid/skeleton.ts`), so what an AI learns for one holds for the other.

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
into a file people commit, with the code in it).

## The tools

| tool              | engine calls                                                                    |
| ----------------- | ------------------------------------------------------------------------------- |
| `read_guide`      | none — the bridge answers                                                       |
| `get_board`       | `exportJson`, `getSelection`, `screenToWorld` for the view's corners            |
| `add_elements`    | `skeletonToElements` → `insertJson` (centred), or → `insertPlaced` with `exact` |
| `add_mermaid`     | `mermaidToElements` → `insertJson` → `zoomToFitSelectionInViewport`             |
| `edit_elements`   | `editElements`: every edit in one call                                          |
| `screenshot`      | `exportPng`, at the first scale whose file is small enough                      |
| `delete_elements` | `editElements`, a delete for each id                                            |

`add_elements` draws rectangles, ellipses, diamonds, texts, arrows, lines and **freehand
strokes** (`freedraw`: a pen line through up to 5,000 points, which is how an AI sketches a
thing rather than a diagram). The stroke is the Mermaid import's skeleton with one more
case (`mermaid/skeleton.ts`), so a pasted sketch takes it too (`docs/reference/ai.md`).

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

What a model is told is fixed text in the bridge (`packages/mcp/src/guide.ts`). What it
reads from a board is data: inside JSON strings, cut to 200 characters an element, behind
a preface that says so. A drawing in a shared room may hold words written for the model to
obey.

Refused: any change while a text is open or a gesture is in hand; anything not in the
list — `clear`, `loadScene`, embeds and remote pictures are not reachable; an `undo`,
because the stack is the person's.

## Open

**OPEN** — a label for a shape that has none can be added (`add_elements`, a text with a
`container`), but `edit_elements` cannot give one to a shape that never had it: its `text`
rewrites what is there.

**OPEN** — two tabs with the link on both answer a bridge, and it takes whichever answers
first. One hosting tab at a time wants `navigator.locks`.

**OPEN** — the pairing code is in the AI client's configuration. Pairing by a short code
typed into the dialog would keep any secret out of it.

**OPEN** — the server (Docker) build, the AI as a named cursor in a live room, and
WebMCP's `document.modelContext` once Chrome ships it.

## What the site tells an AI that fetches it

`apps/web/static/llms.txt`: what Hydrawn is, the two ways an AI draws on it, where the
bridge and the guide are served, and every tool by name. `aiConnect.test.ts` holds it to
the bridge's path, the guide's path, the tool list and the menu's own spelling, so it
cannot fall behind any of them. `static/ai-guide.md` — the text-only path's guide — ends
with a paragraph pointing an agent with tools at this one.
