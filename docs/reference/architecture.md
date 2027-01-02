# Architecture: which file owns what

`CLAUDE.md` points here. This is the code map: the two boundaries, and then the one module
that answers for each concern. It is deliberately _not_ a second copy of
`docs/collaboration.md` — that page is the user-facing guide to working together, this one is
where the code for it lives. Where the two overlap, this page wins on file names and
`docs/collaboration.md` wins on what a person sees.

Format 5 preserves a frame’s optional top-level film name. Each frame in a rename participates independently in the existing merge rule. See [Several presentations on one board](videos.md).

## The two boundaries

**The engine never talks to the network; the server never runs WASM.** The only thing
crossing between them is an `.osidraw` scene document.

**The engine owns the render data.** It holds the scene, all geometry, all painting, the
camera maths and the scene formats. The front end draws _chrome_ from what the engine
returns and turns clicks and keys into engine calls. So the front may not compute a
position, a size or a bound, may not keep its own copy of scene state, and may not
re-implement an engine formula in TypeScript. If the front needs a number, add an engine
method that returns it.

The one sanctioned mirror is `packages/contract/src/bounds.ts`, which copies
`scene/geometry.rs` because the API has no WASM runtime. Tests pin the two together. Do not
add a second one.

## Sharing: the gateway, and the code behind it

`docs/collaboration.md` explains it for a person. The modules are:

| what                              | where                                                                                                                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the one origin, and who is asking | `docker/gateway/Caddyfile` — three entrances, `:80` this computer, `:81` the network, `:82` the tunnel                                                                                         |
| the role the gateway asserts      | the `X-Drawnosaurus-Role` header, which the gateway **overwrites**; a guest cannot list, create or delete boards, nor open the tunnel                                                          |
| the links the Share dialog offers | `GET /v1/share` → `apps/api/src/share.ts`, fed by `scripts/lan.sh` (the DNS name first when the network resolves it, then each address, each marked with the network it goes over)             |
| the internet link                 | `apps/api/src/tunnel.ts` runs cloudflared and offers the link only once Cloudflare's DNS publishes the name; opened and closed by `POST` / `DELETE /v1/share/tunnel` (`apps/api/src/share.ts`) |
| encryption on plain `http://`     | `apps/web/src/lib/realtime/roomCrypto.ts` — browsers withhold `crypto.subtle` off `https://`, so it falls back to `@noble/*` with byte-identical envelopes                                     |
| the image's API URL               | the web image runs with `PUBLIC_API_URL=""` because the gateway serves the app and `/v1` together                                                                                              |

api and mongo are on 127.0.0.1 only: **4300** and **27019**. The gateway is the only door.

## `packages/contract` — the single source of truth

Zod schemas (`element.ts`, `board.ts`), the merge rule (`reconcile.ts`), scene bounds
(`bounds.ts`), limits. **No Fastify, no Mongo, no DOM.** Both apps are thin glue over it, so
the element schema and the merge rule exist once and are unit-tested without a server or a
database in the way. Changes to the wire format start here.

## Autosave: the dirty-set diff

`routes/boards/[slug]/+page.svelte` keeps a plain `live: DrawElement[]` — it never reads the
DOM — fed by `onSceneChange`, which accepts either an `osidraw-delta` payload or a full
scene. `SceneAutosaver` (`apps/web/src/lib/autosave/autosaver.ts`) hands the scene to
`SceneDiffTracker.diff()` (`sceneDiff.ts`), which produces the patch.

Three engine behaviours shape it, and each is a test:

1. **Exported JSON drops tombstones.** A deletion arrives as an id that simply vanished, so
   the tombstone the server's merge needs has to be synthesised.
2. **Undo can resurrect a deleted element.** The engine stamps an undo _above_ whatever it
   restores over (undo is a new edit, as in Excalidraw —
   `engine/crates/draw-engine/src/engine/stamp.rs`), so the host re-stamps a resurrection
   only when it does **not** outrank the tombstone already sent (an older engine, a local
   draft). Minting a second stamp for an engine-stamped one would desync the two.
3. **Z-order is array position**, and the engine reorders without touching stamps, so a
   reorder is invisible to a stamp diff. The client **tries to** predict the order the server
   will reach, and sends an explicit `order` on a mismatch. For a resurrected id, which keeps
   the slot of its tombstone (`docs/reference/zorder.md`), it looks there as well. Once a peer
   has moved the stack or drawn something, and after a write that was never answered and may
   have landed, it does not know what order the server holds: it then sends its own when this
   page has moved something, whatever the prediction says. The cost is a full-order PATCH on
   every undo of a delete, unless the shape was on top, and on the first z-order command after
   a peer has drawn.

The `send` callback must **not** swallow the rejection — the autosaver needs it to leave the
patch unacknowledged and arm the retry.

**A shared drawing's online copy has a saver of its own** (`draw-chrome/onlineCopy.ts`, over
the same `SceneAutosaver`): this page's own edits, at most once every twenty seconds while
there are any, and at once when the page is hidden or goes. That last write is made in the
moment the browser still gives a page that is leaving, and only a body of 64 KB or less is
sure to outlive it. A reloaded page can be gone before anything answers it from another
thread, so while it leaves (`StoredCopy.leaving`) a copy that fits those 64 KB as it is goes
out not compressed (`gzipAsIs`, which every reader of a gzip reads) and sealed by `@noble`:
the request is made in the microtasks that follow the handler that asked for it, with nothing
awaited from another thread. Until 2026-12-30 it waited for
`CompressionStream` and Web Crypto, and on GitHub's machines 34 reloads in 150 lost the last
edit; and in WebKit all did, because the bytes were read out of a Blob, which WebKit loads by
a `blob:` URL and refuses by then (`e2e/public/lastEdit.spec.ts`).

**A save does not hold the page while it is made.** The scene is written out, encoded and
compressed in blocks of some 64 KB, and the page is free between two of them once 4 ms have gone
by (`storedCopy.ts` › `rests`, `compress.ts` › `compressBlocks`): Chromium compresses on the
thread that asks for it, whatever `CompressionStream` looks like. Measured 2027-01-01 in the
Playwright image, on 18,504 generated shapes, 18 MB of JSON: the longest task of a save went from
371 ms to 14 ms, and what the store is sent is the same bytes, sealed. What is written is what was
merged before the first block, so an edit made meanwhile is the next save's. A page that is leaving
or a hidden tab takes no rest, and a save it is in the middle of goes on without one. Reading a
copy is still in one piece: about 90 ms for the same board, 41 of them to decompress it and 37 to
parse it, when the drawing is opened and when somebody else's save landed first.

**What moved in the stack is in the copy too.** The sealed document is the elements in their
order, and a save that carries an `order` puts them in it (`storedCopy.ts` › `save`, with the
contract's `applyOrder`). A z-order command, a shape that joins a frame, a duplicate placed
above its original: the engine reports each as a delta with `order`, and only comparing
everything finds it. This browser's saver and the copy's are told of every change from one
function, so what one saves the other does (`board/noteChange.ts`); a peer's change goes to the
first alone. Until 2026-12-31 the copy's was told only of the changed elements: after a z-order
command alone nothing was written, and twenty seconds later the header read "Shared copy saved"
(`e2e/public/orderCopy.spec.ts`).

Whose order wins, when two people move the stack: the write that lands last, whole. An order has
no stamp, so nothing compares two of them. Each write carries the stack as that page has it as
it writes, and in the room that already holds what the other did, so the two agree; apart, the
one written later replaces the other's, and what it does not name (a shape its page never saw)
goes on top, in the order the copy had. A write refused on its rev is merged again and puts its
own order on the newer copy. A save with no `order` leaves the copy's as it is and adds what the
copy lacks (below). A page sends an order when its stack is not the one it last knew the copy to
hold, and, once a peer has moved the stack, at its own next reorder, or undo of one, whatever
the order is (`SceneDiffTracker.noteTheirs`): bringing back the order it came in on is a change
to a copy that has the peer's. The same once a peer has drawn something: the copy may have it
already, in the peer's place for it, and refuses hers as one it has, so only an `order` moves
it. That save carries the peer's new shapes too: the copy may as well not have them yet, and an
order places only what the copy holds.

A shape the copy lacks goes on top of it, unless a peer has drawn over it since. Each page saves
on a timer of its own, so theirs can be in the copy first, and hers, added on top, would cover it
for whoever opens the link later. So a save with no `order` carries this page's stack, and what in
it this page knew the copy to have (`OnlineCopy.stack`). Each shape the copy lacks goes directly
under the nearest one above it there that a peer drew, that the copy has, and that the copy has
over everything this shape lies on (`sharing/placeNew.ts`). So a new shape is never put under what
its writer drew it over: a peer's shape read back after a link drop comes without its place, on top
of her screen, and may be at the very bottom of the copy. It is decided where the copy is merged,
with the stack as it is then, again if the write is refused on its rev, and nothing the copy has
changes places: an `order` here would put her whole stack over a restack she has not heard. Nothing
goes under what the copy was known to have: brought back by a peer, that is on top of her screen
until its order is heard, and was not drawn over hers. The Docker build needs none of this: there
each page saves everybody's shapes, in the order it heard them.

A save made because somebody joined places nothing: what it adds goes on top
(`OnlineCopy.saveForNewcomer`). They opened the copy without it, and hear it now without its place,
on top of their screen. Their page takes the copy to have it there too, so an undo of a deletion of
theirs can send the room their stack and the copy no order: with the shape put under what they had
read, every screen would then have one stack and the copy another.

A shape a peer takes away is theirs to write as deleted, though this page has written it for them.
Written here as well, it took out of the copy shapes everybody still saw: stamped above what this
page last wrote, it could tie with the peer's undo and win, and when that undo was never saved
nobody put the shape back. A deleted shape left in the copy can be deleted again; one missing
from it is lost.

Not knowing the copy's order is a reason for a page to say its own when it has one to say, and
no reason to say one. An undo of a colour hands over the whole scene as an undo of a reorder
does, so the page looks whether anything in it changed places (`SceneMirror.replace`), and the
order goes only then. Without that, the undo put a stack the page had merely not heard the end
of over a peer's.

The room is not a store, and is told less: a shape brought back is sent there without the
order (`SceneDiffTracker`'s `room`). With some 1,800 ids or more no frame carries an order, the
relay drops the frame unanswered, and the shape in it would be lost to the others.

Known limit: a page that reads the copy again after its link dropped takes the elements and not
their order (`DrawSurface.svelte` › `catchUp`), so an order moved meanwhile is on its screen
only after the next one is sent to the room. Until then what makes that page send its own stack
puts it over the peer's in the copy: a z-order command or an undo of one, a shape drawn into a
frame, the undo of a delete, unless the shape was on top, or any undo once she has drawn over a
shape of the peer's. Any other undo leaves the peer's. The other side of it, and rare: a shape
that she takes away and brings back, while a peer's page writes it as deleted and an order after
that, can be on top in the copy until the next order is sent, though not on her screen. And an
order a peer's page writes for her unseen: she moves something and it is saved, she undoes it,
the peer's page saves everything it has, and she does it again before her own next save. Her page
finds the order it last wrote and sends none, and the copy keeps the undone one until the next.

Known limit: a new shape can still be out of place in the copy until the next order is sent.

- A peer draws one, she draws over it, and hers is saved; she then edits theirs, and her page saves
  that before theirs has. It goes on top, since hers is by then one the copy was known to have.
- A peer brings back a shape of their own that her page never wrote, and she saves a new one after
  hearing the shape and before hearing its order. Hers goes under it, though no screen shows that
  once the order is heard. An undo sends the two in one frame, so this takes a frame that brought
  the shape alone; it was only ever made by splitting one by hand.
- Two people draw at the same moment, neither having heard the other: each has the other's on top,
  and the screens differ until the next order. The one saved second goes under the first, as on its
  own drawer's screen; on top, it would be as on the other's. The same after a link drop: a peer's
  shape read from the copy is on top of her screen, over what she drew meanwhile, and the peer has
  hers on top. Where the copy has theirs over all that hers lies on, hers goes under it.
- One person has drawn under or over another's and not both are saved as somebody joins: what that
  save adds is on top, though the two who drew have it lower.
- A link that comes back counts as joining. So nobody new need come: one short drop of a third
  person's link, while a shape she drew under a peer's saved one is not saved yet, and whoever opens
  the link later finds hers over it, until somebody next moves something in the stack.
- An ordinary save places nothing either when it is already under way as somebody joins, or waits
  behind the save made for them: only the page's saves after those place again. What it adds is on
  top for whoever opens the link later, until somebody next moves something in the stack.
- Somebody opens the link, and before they join (the invitation is open) a page saves on its own
  timer a shape that goes under one they have read; or the save made as they join fails, and is
  tried again. Joined, they have it on top; if they then undo a deletion, every screen can take
  their stack while the copy keeps the other. No page knows of somebody who has not joined.
- A page that compares everything writes a peer's new shape for them, at its place; the peer then
  moves it to the top before their own first save. Their page takes it to be on top already, and
  sends no order.
- She draws one, a peer draws over it, saves, deletes theirs and saves again; she saves, and the
  peer undoes the deletion. Hers went on top, there being nothing over it then, and theirs comes
  back in the slot its tombstone kept, under hers.
- She draws a picture, a peer draws over it and saves, and while her picture is being sent she
  deletes it, and undoes that before her next save. Every screen has the picture under theirs, and
  whoever opens the link later finds it on top, until somebody next moves something in the stack.
  Had the deletion been saved before the undo, it would be in its place.
- A peer on a build from before 2026-12-31 adds what they drew on top.

Known limit: a shape can stay in the copy though everybody took it away. A peer draws it; she
restacks something, or undoes something, before their page has saved it, so her page writes it
with the rest; the peer deletes it. Their page never saved the shape and has no deletion to send,
or saved it older than hers did and may stamp the deletion below that. It goes when her page next
compares everything (a z-order command, an undo). Not when her page has closed by then; nor when
it had no answer to its write, and does not know that it landed; nor when it has read the copy
again since and found something new in it, which puts the shape back in the page's record of the
scene, though not on its screen. Whoever opens the link next finds it, and can delete it.

Known limit: a page that compares everything also writes as deleted what the copy had, as far as
it knows, and it has no more, whoever took it away: that is what clears the shape above. It can
take out one that comes back. Her link was down and her last edit of the shape was saved unheard;
the peer deletes it; back on, she restacks something and it is saved; the peer undoes the delete.
Both stamps are then one above her edit, and the higher nonce wins. Or the peer's page goes before
it has saved the undo. The shape is on the screens and not in the copy until it is next edited, or
her page next compares everything. So too for a shape of a kind her build cannot read, drawn by a
peer on a newer one: her page writes it with the rest, and once a peer has moved the stack her next
comparison writes it as deleted.

Known limit: it takes no full comparison when the two cross, she editing a shape as the peer
deletes it. Where the deletion wins on her page, the shape is among what she changed, and her next
save writes it as deleted if she had written it before. The peer's page can have taken her edit
over its own deletion, and saves that: the stamps are level again and the higher nonce wins, so the
copy can lack a shape the peer still sees. The screens disagree by then, whatever the copy holds.

The first copy, the one Share live makes, is written without asking for one, on rev 0
(`OnlineCopy.writeFirstCopy`). The store creates and never overwrites, so where a copy is there
after all — a first write whose answer was lost, tried again — it is refused with a 409, then
read and merged like any other save.

A last write still has to wait for something a leaving page may not live to see, and can
still be lost:

- when the drawing is over 64 KB of JSON, which has to be compressed;
- when the edit brought a picture or a sound, which is sent first;
- when this page has neither read nor written the copy yet, which has to be read first: a
  shared drawing opened again from this browser's own store is in that state until its first
  write, so "reload, draw, reload within twenty seconds" is this case;
- when somebody else has written the copy since this page last did: the write is refused on
  its rev, and the read and second write that follow need the page;
- when an ordinary save was already on its way as the page left: the last write waits for
  that one's answer.

A tab that has stopped (below, "Two builds of the app") writes the copy as it stops and not as
it goes: either Reload waits for that write, ten seconds at most (`Board.svelte` › `saveLast`).

This browser has those edits. The copy gets them when the same elements are next changed (an
order that missed it, when this page next sends one), and not before: the page that opens next takes this browser's drawing for what the copy holds,
and reads "Shared copy saved". Putting a mark down before the write and sending everything
when one is found on opening is its own change.

## Server: element-level last-write-wins

Winner per id in `reconcile.ts`: higher `version`, tie broken by `versionNonce`, then
`updated` — in that order, so clock skew only ever decides a tie the edit counts could not.
Order-independent and idempotent.

**The stamp is the only change signal** the host diff, the server and the peers share, so
every local edit must move it. The engine stamps each element a commit changed, once per
commit, in `push_history` (`engine/crates/draw-engine/src/engine/stamp.rs`) — moves, resizes
and re-routed arrows included. A peer's copy of an element with an uncommitted local change
is refused, and the commit stamps above it.

| route                             | precondition                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `PUT /v1/boards/:slug`            | **requires `If-Match`** — 428 without it, 409 if stale, because a full replace from a stale tab destroys newer work |
| `PATCH /v1/boards/:slug/elements` | none, by design: the autosave path merges per element so two writers converge                                       |
| `PUT /v1/boards/:slug/thumbnail`  | none: a picture of the board is not an edit, so it never bumps `rev` or `updatedAt`                                 |
| `PATCH /v1/boards/:slug`          | none: `{ title }` and nothing else of it. The last name wins, and it never bumps `rev` or `updatedAt`               |

**A rename is not an edit of the drawing.** It writes the title alone, and the autosave never
writes it: a save sends elements and their order, and its `$set` has no title in it. So neither
can undo the other, in whichever order they land, and a rename never makes the next save, or a
replace whose `If-Match` is the `rev` from before it, a conflict (`apps/api/tests/integration/boards.test.ts`
› "renaming"). Not moving `updatedAt` keeps the drawing where it is in the gallery. In the
public build the same rule is `rename` in `apps/web/src/lib/store/browser.ts`, where a drawing
not saved yet gets its row with the name, as it does with a secret.

What a name may be is the contract's, the same as for a new board: trimmed, not empty, at most
`MAX_TITLE_LENGTH` (200). What the header does about each is `draw-chrome/renameTitle.ts`:
spaces alone change nothing, and the field takes no more than 200 characters, so what is cut is
cut where it is typed and seen. The name shows at once; a store that refuses it gets the old
one put back, and she is told.

**A name being typed is kept when the page goes.** A reload and the browser's Back take the field
away without a blur in time, so the header hears them itself (`DrawHeader.svelte` › `takeKeys`):
Back before the router, whose list would otherwise read the old name. Against a server the list
waits for the rename, and the request is a `keepalive` one (`store/server.ts`, `api/client.ts`).
In the public build a write that the page does not live to finish is lost with it, so the name is
noted in `localStorage` first and written by the next page (`store/givenNames.ts`). The note is
gone once the store has answered, kept or refused.

`rename` is optional on `BoardStore`: a host that has none gets a title that is plain text, with
no field (the osionos bridge has no such route). A guest at the gateway may rename a board they
were given the link to, as they may draw on it. Nobody else in the room is told: nothing of it
is on the live link, and they read the new name when they next open the board.

`apps/api/src/boards/routes.ts` is HTTP only; merge rules are in the contract, persistence in
`repository.ts`.

**Ownership resolves in exactly one function**, `resolveOwner` in `apps/api/src/auth.ts`, and
every repository query is scoped by its result, so cross-owner access is impossible by
construction. `AUTH_MODE=dev` maps every request to one owner; `AUTH_MODE=bearer` refuses to
boot rather than serve everything to everyone. Replacing auth is a change to `resolveOwner`
and nothing else.

## Live: holds and previews

Beside patches, the live link carries `presence` (what each person has selected, each
element with when they took it) and `preview` / `preview-end` (a gesture in progress, streamed
at most every `previewInterval`).

`apps/web/src/lib/realtime/peerClaims.ts` settles a race — earlier claim, then smaller client
id — identically on every side, and `engine.setPeers` enforces the result: **what a peer holds
is untouchable, exactly like a locked element** (select, marquee, eraser, text edit, undo).
Previews are painted as live but never enter the scene, history or autosave
(`engine/crates/draw-engine/src/engine/peers.rs`). A preview carries the pre-gesture version,
so a commit outranks it whichever arrives first. Frames go out in send order — sealing is
async, and a preview landing after its end would freeze a shape mid-move. A text being typed
is a gesture too: `engine.gestureElements()` carries it and the shape it grows, laid out per
keystroke by `updateTextEdit` and committed once by `commitTextEdit`
(`engine/crates/draw-engine/src/engine/text_session.rs`). Letting go of an element goes out
after what was done to it (`realtimeClient.ts` › `setClaims`): said first, a colleague's words
waiting for a scene were written on one whose deletion was still on its way.

The server only has what has been saved, so a `join` carries the newcomer's inventory (each
id with its stamp) and everyone there answers with a `sync` of what it lacks plus their own
inventory, which the newcomer answers with what _they_ lack — the same exchange brings a
client back from a dropped link (`liveBroadcast.ts` › `inventory` / `missing`). The live route
stays blind but answers `{"type":"ping"}`, because a dead link can read as open for minutes.
It also sends plaintext `welcome` / `gone` naming its own sockets, so what someone held is let
go the moment their page goes. Client ids are per page and never stored — a duplicated tab
copies `sessionStorage`. Pictures go to each side once (`docs/reference/images.md`).

## Big bytes: stored once, sent once, never riding every edit

Two fields of an element hold megabytes where every other holds a few characters: an
image's picture (`dataUrl`) and a scene's voice (`sound`). They are one list,
`BLOB_FIELDS` in `packages/contract/src/blobs.ts`, and everything that sends or stores an
element treats them alike from that list. They ride on the element, so a file, an undo, a
copy and a paste carry them with no plumbing of their own; what they must not do is ride
every edit of the element.

**What a copy without its bytes keeps** is one rule, `blobKept` (same file), which every
side has: a picture never changes once an image has one, so a live image without its
picture keeps the one here; a voice can be recorded again or taken away, so a scene
without its sound keeps the one here **only when it names the same take**
(`scene.voice.id`). A tombstone keeps none, and is sent with none (`sceneDiff.ts` ›
`tombstoneOf`).

| where                                    | what it does with the list                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `autosave/pictures.ts` › `PictureLedger` | what one other side — the server, the room, the online copy — is known to hold; `strip` leaves those bytes off, and `note` follows `blobKept`, so it forgets what the other side has just dropped                                                                                                           |
| `autosave/pictures.ts` › `fillPictures`  | a copy that arrived without its bytes is given the ones here                                                                                                                                                                                                                                                |
| `autosave/split.ts`                      | an element carrying big bytes is its own request, after everything else, so one the server refuses refuses only itself                                                                                                                                                                                      |
| `apps/api/src/boards/pictures.ts`        | each is its own document beside the board (`picture`, `voiceKey` on the stored element), written once; `keepPictures` is `blobKept`                                                                                                                                                                         |
| `sharing/storedCopy.ts`                  | the shared drawing's online copy: the scene without big bytes, and each stored once under a keyed id (`pictures`, `sounds` in the sealed document). A sound is named with its take. A read names the revision it has and a copy that has not moved is a 304; a save of a copy over one part asks that first |
| `store/browser.ts`, `store/host.ts`      | the browser's own store and a host's: `fillPictures`                                                                                                                                                                                                                                                        |
| the engine                               | `engine/clipboard.rs` › `inherit_picture`, `brings_what_came`; `engine/voice.rs` › `inherit_sound`. A drag streams the element without them (`peers.rs`)                                                                                                                                                    |
| `realtime/liveBroadcast.ts`              | the room's ledger, the join inventory's third entry (1 when an image has its picture and a narrated scene its sound), and the rule below                                                                                                                                                                    |

**No frame carries more than it can.** The relay drops a publish over 65,536 bytes,
unanswered (`packages/relay/src/relay.ts`; the Rust relay does the same), and sealing writes
a frame in base64, a third larger. Measured on 2026-12-29 before this rule: a picture of
58,582 characters made a frame of 78,738, which never arrived; the sender went on believing
the room had it, and the next move of the image reached everyone as an image with no
picture, for good. So:

- **Bytes over `FRAME_BLOB_CHARS` (30,000 characters) are held back.** The element goes
  without them, a second ledger remembers that the stored copy was asked to carry them, and
  `LiveSceneBroadcaster.takeHeldBack()` says so.
- **The stored copy takes them, then the room is told** (`realtime/heldBack.ts`): the page
  saves now — the server in the Docker build, the online copy in the public one
  (`Board.svelte` › `onStoreNow`) — and only when that has landed sends `stored` to
  everyone (`EVERYONE`). Told before, the room would read a copy without them. A save that
  fails is tried again, further apart, for as long as the page lives.
- **Everyone reads the stored copy** (`catchUp`) and the engine takes from it the bytes its
  element lacks, even from a copy older than the edit it has by now
  (`brings_what_came`) — the image may have been moved again meanwhile.
  A picture brings its line plan with it, and a plan that comes alone is taken the same way.
  Bytes that land on an element being dragged outlive the drag, also one that is put back
  (`scene/store.rs` › `fill_in`), and are taken from a newer copy that the drag itself
  refuses. They outlive a delete that is undone, done again and undone again as well: the
  tombstone keeps none, so the step of history is given them before it is replayed
  (`engine/stamp.rs` › `fill_in_step`).
  What reached a page from the server is not saved back to it (`saved.note` in
  `fetchLatest`).
- **The page is handed what the engine keeps, and nothing else**
  (`LiveSceneBroadcaster.taken`): of a peer's patch and of a board read whole, the copies
  newer than its own, and of the others only the bytes and the line plan its own lacks.
  The stored copy can be behind the screen by the second an edit takes to be saved, and a
  peer's patch by the time it takes to come; handed over whole, a copy older than an edit
  just made put that element back as it was in the page's record of the scene, and the
  save then had nothing to send for it.
- **A patch over a frame's worth goes as several** (`roomFrames`, `ROOM_PATCH_BYTES`): its
  elements in order, its `order` on the last. The order names every shape of the board: with
  no room for it beside those elements it goes in a frame of its own, and on a board where it
  fits none (some thousands of shapes) it is left out, and only the restacking is missed
  until the drawing is next opened.

So a picture or a voice over the limit crosses the live link never, and to the stored copy
once. Under it, it crosses the live link once.

**The limit is known in one place**, `realtime/frameFit.ts`, and every message is weighed
against it as it is sealed (`RealtimeChannel.encodePayload`). Nothing tells a sender that the
relay dropped a frame, so what would be dropped is not sent: it is counted (`notCarried`), and
the first is a warning in the console. What may be that large is made to fit before:

| Message                         | When it is over what a frame carries                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `join`                          | goes without `have`, and is heard: the newcomer is told to read the copy. A list of over `MAX_INVENTORY` elements is not made at all                                        |
| `sync`, the answer to a join    | as many of the elements as fit, and the sender's own `have` only if it fits beside them: the copy brings the rest                                                           |
| `presence`                      | as many of the claims as fit, with `partial: true`: whoever hears it adds them to what they knew. An older build takes the part for all of it                               |
| `preview`                       | not sent, and what was shown of the gesture before it grew is taken away (`preview-end`): its commit is patches, and arrives                                                |
| `chat-sync`                     | bounded where it is made (`chat.ts` › `syncSlice`)                                                                                                                          |
| one element larger than a frame | alone in its `patch`, which is kept back. The room is **owed** it: once the copy has it, by a save that comes in its own time, everyone is told to read it (`onOwedToCopy`) |

A client back from a drop with no room for its `have` cannot be told what the others missed
of its work while the link was going, so the room is owed the copy then too. No save is made
for any of this (`realtime/owedToCopy.ts`): the board is large, and either its own save is
seconds away, or it landed while the link was down, and the room is told at once.

## Two builds of the app: the reload gate

An older build strips every field it does not know and saves the element back without it,
under a newer stamp, which wins the merge. So builds are counted — `FORMAT`, in
`packages/contract/src/limits.ts` — and where two meet, the older's work does not go over the
newer's.

**The site says whether a tab is behind; a peer's word only makes the tab ask it.** A build
that is not out yet joins a public room as easily as any other, and a tab stopped on its word
could not be reloaded out of it: the site would serve that same tab again, for as long as the
other stayed (issue 78).

**A release that adds a field to `element.ts`, or a word one may hold, raises `FORMAT` by
one**, and `packages/contract/tests/format.test.ts` is red until it has. **Never lower it, a
revert included**: the API refuses every save below a board's number, and no reload brings an
older build nearer to it. Take back the feature and keep the number. What each number added
is listed beside it.

| where two builds meet | what happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | in                                                                         |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| a tab and the site    | the build writes `format.json` beside the app; the tab reads it on focus, when the network is back, and every five minutes it can be seen. No answer, or anything but a number — the public site answers a missing file with its page and a 200 — changes nothing                                                                                                                                                                                                                                                                                        | `apps/web/vite.config.ts` › `siteFormat`, `apps/web/src/lib/reloadGate.ts` |
| two people in a room  | `join`, `presence`, `patch`, `sync`, `preview` and `stored` carry the number, inside the seal: the relay cannot read it and needs no change. The last four, which carry elements or send their hearer to read some, are taken only from a peer of the same number. From an older one: said once (`olderPeer`). A higher number on any of the six makes the tab ask the site, at most every thirty seconds (`ReloadGate.hear`): it stops if the site's number is higher too; if not it goes on, and says so once (`newerPeer`); no answer changes nothing | `realtime/realtimeClient.ts` › `NUMBERED`, `NEEDS_OUR_BUILD`               |
| a save and its board  | `PATCH …/elements` and `PUT` carry `format`; the board keeps the highest, and a lower one is a 422 `older_app` with nothing written. 422 and not 409, because a tab from before the rule reads it as final ("Not saved — refused by the server") where it would retry a 409 every thirty seconds                                                                                                                                                                                                                                                         | `apps/api/src/boards/repository.ts` › `formatAfter`                        |

`older_app` stops the tab at once, whatever the site answers. And once the site has said that
a build is the one it serves, the note that Reload was pressed on it (`noteReload`) is
forgotten, so a real stop later begins with "Reload to edit". Not after a stop the API caused:
there the site serving this very build is why Reload was in vain, so the note stands until the
site has a newer one (`weighReload`).

A build that says no number is taken for one at `FORMAT_BEFORE_THE_GATE`, which is 1, in a room
and on a save alike: the release that brought the number added no field, so such a tab loses
nothing until `FORMAT` is 2, and is refused from then on.

There was no view-only state to reuse: `readOnly` never writes but still edits, and Present
takes the screen. So a tab that is behind has its board `inert` (`board/Board.svelte` ›
`stopEditing`): one attribute stops the pointer, the keys, the focus and paste, where a flag
would have had to reach every way of editing. The last save goes out there and is retried until
it lands or is refused (`SceneAutosaver.finish`), a recording is ended and kept
(`RecordingSession.finish`), and what a peer of its own number sends is still shown and never
stored. What the newer tab draws does not come by the live link; a read of the stored copy
(below) can still bring it to the stopped board, where it is shown and not stored either.
Reload brings it from the server's board. The public build opens this browser's own drawing
when it has one (`boards/openBoard.ts` › `fromBrowser`), without reading the online copy, so
there it comes from the next peer who has it, or the next read of the copy.

A voice being recorded for a scene is ended first and is part of that last save
(`VoiceSession.finish`): the one change still taken from a tab
that has stopped, and not when a peer has changed that scene since, which this build would
write back without what it dropped (`board/lastVoice.ts`). A show and a film being made
(`presenting`) keep the board in reach until they end, so the keys that stop them still do.
Nothing sent again on a timer outlives the stop (`HeldBackBytes.dispose`).

The public build's store (`store/browser.ts`) keeps no number and refuses nothing, and
neither does the online copy: the only guard there is the tab's own. The osionos build reads
its own `format.json`, but its saves go to a bridge that knows of no number, and a board
mounted by `packages/board` has no gate at all: which version it runs is its host's business.
With no gate, a newer peer is told of (`newerPeer`) and never stops the board.

A tab the site says is current goes on writing the online copy with a newer build in the
room. The save merges only what this page changed, and every other element goes back as it was
read, unknown fields included (`sharing/storedCopy.ts`; held by `onlineCopy.test.ts`). When
both change the same element, the newer stamp wins whole, as between any two people who were
apart.

**Known limit: the online copy carries no number.** A tab that reads it takes what a newer
build wrote there, and if it then changes one of those elements it writes it back without the
fields it does not know. It happens only while a build ahead of the site has written to a
public drawing. The copy is read:

- to open a shared drawing this browser has none of (`fromBrowser`);
- when the live link comes back after a drop (`DrawSurface.svelte` › `catchUp`, as the next two);
- when a peer of the same number says `stored`: they answer a join, or held big bytes back;
- once, five seconds after joining, in a room of more than `SMALL_ROOM` others.

The last three read the server's board in the Docker build. There a tab on an older build can
be shown a newer one's work too, but not save over it: the API refuses.

## Web app shape

`apps/web/src/lib/draw-chrome/` is the editor chrome. `DrawSurface.svelte` is the
orchestrator that mounts the engine and owns tool/theme/selection state; everything testable
is factored into plain `.ts` modules beside it (`tools.ts`, `menu.ts`, `theme.ts`,
`inspector.ts`, `style.ts`, `camera.ts`, `shapeActions.ts`, `shortcuts.ts`, …) each with a
`.test.ts`.

**Unit tests target the `.ts` modules, not the Svelte components** — the components are
covered by the browser specs. Follow that split when adding behaviour. (`DrawSurface.svelte`
is already too long; a new behaviour that can be tested goes in a `.ts` module beside
it, not in the orchestrator.)

**The engine is handed to the page before the board is in it.** `DrawCanvas.svelte` calls
`onReady`, then gives the engine the scene, and a scene the page hands in is not reported back.
So a read of the board in `onReady` is of an empty one: what the page shows of the board
belongs in `DrawSurface.svelte` › `readView`, read in the frame after the scene arrives and
whenever the camera moves, something on the board changes, the window has a new size or a film
is over.

**A board page is one board's for its whole life.** SvelteKit keeps a page when only its
params change, so `routes/boards/[slug]/+layout.svelte` keys it on the slug, and the page
reads its slug once: going from one board to another — a template picked inside a board —
builds a new page, and nothing the old one still has to send can reach the new board. What
it opens with is `lib/boards/openBoard.ts`: the store's copy, repaired from the draft (waited
for at most `DRAFT_REPAIR_WAIT_MS` once the server has answered), the draft or the legacy
copy when the server cannot be reached, and the sticky-note migration. The public build runs
no draft, so an in-app navigation away from an unsaved edit waits for the save there, and
does not happen if it failed; once the save line shows the failure, the next one goes through
(`lib/boards/holdForSave.ts`).

**What a browser keeps beside its drawings** is in databases of its own, in both builds and
never sent: the recordings, `hydrawn-voices` (`recording.md`), each by drawing, and
`hydrawn-library` (`library.md`), one for every drawing opened here. All are `idb/slugDb.ts`,
which says why they are not the drawings'. The chat keeps nothing (`chat.md`). **The view a
drawing was left in** is a line of `localStorage`, `drawnosaurus:view:<slug>`
(`draw-chrome/keptView.ts`, `camera.md`): not in the drawing, its file, a link or what goes live,
and deleted with the drawing.

**The public build opens a drawing, and connects it to nothing.** Its `/` goes to the drawing
last open in this browser, or to a new one (`lib/boards/lastDrawing.ts`; the gallery's delete
forgets it), and writes nothing: a drawing's row comes with its first save, or with a name
given in the gallery, so the gallery lists every row there is. Whether a drawing has a live
link is `liveKeyFor` in `lib/realtime/liveRoom.ts`: every board in the Docker build, none in
the public build until it is shared — no socket, and nothing on the header. Two things a
person asks for by name have a channel of their own, apart from the drawing's: the AI link,
which an unshared drawing may open, and the phone remote, which shares the drawing first
(`remote.md`, `REMOTE_NEEDS_SHARING`).

**`/remote` is the phone's page, and has no engine.** The phone that is a presentation's
remote opens it from a code: `lib/remote/`, both ends of a sealed channel on the relay as it
is, through `packages/ai-link` › `./transport`. It is told a slide's number and its notes, and
sends `next`, `prev` or `exit`; it never has the scene, nor the drawing's link. `remote.md`.

**A page before its files.** For a few seconds after a release the host can serve the new page
before the files it names, and answers a missing one with the page itself, so the app never
starts. A few lines in `apps/web/src/app.html` notice that — the start could not be loaded and
nothing is on the page — say so, and load the page again up to six times. They do nothing once
anything has been drawn on the page (`e2e/public/beforeItsFiles.spec.ts`).

The file missing can also be a page's own, asked for by a start that was there — just after a
release, or in a tab left open across one. SvelteKit catches that one and shows "500 Internal
Error" for good (Safari, 2026-12-30). So `hooks.client.ts` › `handleError` asks the same lines
to look again (`lib/host/startAgain.ts`), and its message is the sentence shown. It asks only
for a page somebody is waiting for: the first one of a load, or one a link was followed to. A
link the pointer rests on is fetched ahead and reported the same way, and a board that works
is not reloaded for it; nor is anything reloaded with no network, or for an address that is
no page. Where the root layout's file is the one missing, nothing of the app can be drawn and
SvelteKit puts `src/error.html` in the page's place: it carries that sentence and a link, and
no number. Any other error of a page is `routes/+error.svelte`: words, and a button to load
it again. Both are in one language at a time, French in a French browser and English in any
other (`lib/host/errorWords.ts`). No script of `error.html` runs, so it holds its link in
both and `app.html` says on `<html>` which is shown.

A stylesheet that `index.html` links is looked for again too. Answered with the page, it is
refused and nothing is thrown: the app came up working and without its look. WebKit and
Firefox say `error` of such a link and Chromium says `load`, and in all three the sheet holds
no rule, so that is what `app.html` reads once the document is parsed. One whose connection
broke is looked for too: Chromium and WebKit then refuse to have its rules read. The looks
end as any do, but with the app shown: it works without its look, and a sentence in its place
would keep a person from their drawings. A stylesheet linked later reloads nothing.

The looks are counted in the tab, and what ends the count is time, not a page that opened:
`/` has its bar on the page before the drawing it goes on to is asked for, so "something is
on the page" is no start.

A look is not a reload alone. WebKit does not ask again, on a reload, for a file it had fetched
ahead: it gets back the page it was handed in the file's place, for as long as the tab lives,
and used up every look on a file that was there by the second one. So the page's scripts and
stylesheets are fetched afresh first (`cache: "reload"`) and the reload follows. And a page
that is up asks the site for itself before it looks again: a network that is not there misses
files too, whatever the browser says of it, and a reload would then leave nothing.
`error.html`'s link loads the page as it stands — a link to "" would drop what follows the `#`,
which for a shared drawing is its key.

All of this is run before a release is published, by `scripts/check-missed-files.mjs`, which
fails on any error a page reports. One line is let go. A page that has begun to load itself
again may still ask for a file, the engine say; WebKit refuses, and writes "Fetch API cannot
load … due to access control checks" to the console, which Playwright reports as an error of the
page though nothing was thrown (it stopped the release of 2026-12-31). It is let go for a file of
the site itself, and only from the moment the next page is asked for until that page is parsed.
What that gets wrong: the same line from the next page, before it is parsed, is let go too.
Both checks around a release let it go, and so do the browser specs (`e2e/fixtures.ts`), by the one
definition in `scripts/webkit-refusal.mjs`.

After each release `scripts/check-live-site.mjs` opens the live site in three browsers and
turns the deploy job red when the board does not come up, or showed an error on the way
(`.github/workflows/deploy.yml`). It runs after the deploy and takes nothing back: a red job
is a release that is live.

**A part of the app fetched when it is asked for** — the AI link, the Mermaid parser, a story,
a template — is gone from the site in a tab left open across a release. The board is up, so nothing reloads
by itself. `lib/host/feature.ts` carries the rule: a fetch that failed is never kept, so the
next try asks again; and where it is a missed file and the site answers, the person is told
where they pressed, with a Reload (`draw-chrome/ReloadOffer.svelte`). That a new version is out
is said only when the site, asked for the file, has it no more: a network that dropped misses
files too, and Chromium and WebKit keep that miss after it is back. Any other failure is said
in its own words. A new `import()` of a feature goes through `feature()`, and what catches it
through `troubleWith()`.

On a board that Reload is `Board.svelte` › `reloadKept`. It asks the site for itself first, and
with no answer leaves the board as it was. Then the tab stops as one that is behind the site
does, and the page is loaded again once the last save is kept: at once, or when a try after a
failed one lands. A save that is refused for good keeps the page, which says so. The files are
asked for afresh first, as for a look and for the same reason.

Both Reloads can be due at once: a release that raised `FORMAT` also takes files away. So
`reloadKept` has the gate ask too (`ReloadGate.check`). A tab found behind says that it is older
in place of "Editing has stopped", is loaded again by itself all the same, and remembers the
press (`noteReload`), so the same build coming back reads "not here yet". A tab the gate stops
first shuts the dialog and takes down the board's notice, and the bar's Reload is the only one.
A release that left `FORMAT` alone is the feature's to tell of and the gate says nothing: "a new
version is out" and "this tab is current" are then both true. The answer in "Draw with your AI"
is kept in the tab as it is written, so either Reload keeps it, and forgotten when she closes the
dialog (`ai/keptAnswer.ts`).

A board in someone else's page (`mountBoard`) offers no Reload and speaks of no new version:
the page has work of its own on it, which the board cannot hold a reload for. An AI that asked
for a Mermaid diagram is told that its definition was not read (`ai/aiTools.ts`), and the
person is told on the board.

Asking again has a limit that is the browser's. Chromium keeps a miss by its address as long
as the page lives, and WebKit does for a file fetched ahead, so `feature()` asks once more
under another address. That gets back a feature with a file of its own name (the AI link, a
story). It does not get back the built Mermaid parser, whose exports the bundler renamed and
whose diagrams import it by its first address, nor a feature whose own imports were missed:
there Reload is the only way, and it is what the sentence says. A copy that came under other
names is not asked for a second time.

`scripts/check-missed-files.mjs` (`make check-missed-files`) holds the stylesheet, the
engine and the features — the AI link, Mermaid, the story, a template — on the built site, in three browsers, and the deploy job runs it before it deploys.
So does every pull request (`ci.yml` › `public-site`, the same build and the same check): a
check that only the deploy runs is first seen red on `main`, after the merge, with the site
left on the release before (2027-01-01, when the templates' nine scene chunks looked like the
story's one).
The dev server the specs run on links no stylesheet and serves every module under its own
name, so neither can be seen there.

Not covered by any of this:

- a stylesheet of a page the app goes to, the board's own among them. SvelteKit fetches a page
  twice over and drops the first failure, and the second does not ask for the stylesheet: the
  page opens without that part of its look until somebody reloads it;
- the engine, whose loader keeps a failure: the board says so in its place, with a Reload;
- the picture tracer's worker, fetched by the engine when a picture is vectorized.

Every toolbar entry in `tools.ts` is typed `DrawTool`, the engine's own union — the sticky
note included, which the engine owns now — so the toolbar cannot offer a tool `setTool` does
not accept.

**Mermaid import** (`apps/web/src/lib/mermaid/`) turns
`@excalidraw/mermaid-to-excalidraw`'s skeletons into elements, and `engine.insertJson` places
them, a label shrunk to fit before its shape grows. Mermaid is pinned to 11.12.2 in
`pnpm-workspace.yaml` (11.17 breaks the converter's subgraphs). Every type, the divergences
from the oracle, and `make fuzz-mermaid`: `docs/reference/mermaid.md`.
