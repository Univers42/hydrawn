# The room's chat

`CLAUDE.md` points here. The people drawing on one board can talk in it: all together, or two
of them privately. **No oracle**: Excalidraw has no chat, so this is a fresh design.

**No server keeps a chat, and no page of this version does.** A message is one sealed frame on
the live link a shared drawing already has (`mode.ts`: the public build has no server at all). It
is remembered by the pages open on the board, in memory, and is gone when they are. A page still
open on a version from before that goes on storing what the room says in its own browser, until it
is reloaded.

## Where it is

- **A Chat button in the top bar** of a shared drawing, with the count of what has not been
  read on this screen. It opens the panel on the chat with the caret in the box; pressed
  again from inside the chat, it shuts the panel. `Alt+C` does the same, from the box she writes
  in too ([`shortcuts.md`](shortcuts.md) has whose the key is, and where). With something unread it
  opens the conversation that is in.
- **The Chat section** of the panel's board tab (`PanelChat.svelte`, in `DrawInspector.svelte`).
- **Pinned on the board**, as a box she can move and resize like any shape: "Pin the chat to
  the board", under the box she types in. On a phone the panel then goes out of the way, for it
  lies over the box it has just put there.
- **A word of what arrives** while the chat is not on screen: who, and the first words, by the
  button for six seconds. It is announced politely and never takes the focus. Not over a
  presentation, while a film is made, in zen mode, nor in a tab older than the site
  (`chatButton.ts` › `showsPreview`).

**Why a section and not a third tab.** The panel's two tabs are what is selected and what is
the board's, and the chat is the board's. As a section it has what every section has: its fold
is remembered, "Go to" reaches it (`panelPlaces.ts` › `CHAT_PLACE`), the phone's and the
tablet's panel hold it, and the focus goes back where it was. A tab would need each again.

A drawing that is not shared has no room, and no button: the section says so and offers Share.
Nothing is connected to offer it (`e2e/public/chat.spec.ts`).

**Read** is what was on the screen: the box she types in was in view, in a tab in front, with no
window over the board. An unfolded section rolled below the others is not being read, nor is one in
a tab behind, nor one under Share or the templates: when the window is shut, what is in view is
seen then (`DrawSurface.svelte` › `sayReading`).

**Under a window nothing opens** (`modalWatch.ts`, one answer for the chord, the notification, undo
and what is read). `Alt+C` does nothing there. A notification that is pressed brings the tab to
the front and waits: the count stays, the window keeps the keys, and she is taken to the message
when the window is shut (`goToNoticed`). Over a show it waits for its end.

**With a tool in hand the panel shows the tool's settings**, and the chat leaves the screen until
she is done: the panel's rule, not the chat's. What comes meanwhile is counted and shown by the
button. Nothing in the app says that a pinned chat would stay.

**From inside the chat** is where the focus is, and a control she pressed has it: Safari on a Mac
gives a pressed button or switch none, so the chat gives it (`PanelChat.svelte` ›
`keepTheKeys`). Without that the button took her for somebody who was elsewhere, and the first
of two presses only brought her back to the box.

The panel rolls to the box, and to the pin under it, when the chat is opened, when another conversation is, and when she
writes, and then stays with it as messages come (`PanelChat.svelte` › `follow`,
`draw-chrome/keepInView.ts`) — unless she rolls away from it: then nothing moves under her, and
what comes is counted as unread. The sections above can push the box out too, for the library's
tiles are read after the panel has opened: it stays with that as well, for as long as the last
thing she pressed or went to in the panel is of the chat. A section she unfolds herself is what
she looks at, and the chat leaves it there. None of it is left to the browser's `focus()`:
WebKit's leaves the box half under the panel's edge, where nothing would ever count as read.

## The conversations

**Everyone** is the room's. Beside it there is one tab for each person written to, each with
its own unread count; the button's is the sum. A person is written to from the names under
"Write privately to" or from a name in the chat; on the Docker build, also from the people in the
Share dialog. The public build's Share dialog lists nobody.

- **Nothing but her own press changes which is open**, and what is half written stays with
  the conversation it was begun in: words meant for one person cannot be sent to the room by
  a message that arrived meanwhile. **Shutting the panel keeps it**, by the key, the button or a
  tool picked: `DrawSurface.svelte` › `chatDrafts`, in memory, gone with the page. The box on the
  board keeps its own, for as long as the box is there: the two do not share one.
- **While she presents**, only the room's is shown, in the pinned box too: her screen is the
  audience's.
- **When the other leaves**, the conversation can still be read, and its tab says "left": it is
  kept because nothing else keeps what was said. Nothing can be sent: it would go to a page that
  is not there.
- **A person is a page.** Who reloads comes back with a new key, and it is a new conversation
  that says it is one.
- **Somebody called otherwise** since it began is said to be: "Ann is now called Mum". A member
  can send a name in anybody's place; the key stays the one it was.

## How a conversation is drawn

The same in the panel and in the pinned box (`PanelChat.svelte`): the list of what was said,
which rolls in itself and shows its newest line, and under it the field she writes in. How it
looks is all CSS: no line is measured in order to be drawn. Where it is rolled to is still the
script's, which measures to do it: as a line arrives it puts the list at its newest line
(`toNewest`), unless she has rolled up to read, and rolls the panel to keep the field in sight
(`follow`), unless she has rolled away from it.

- **Hers are on the trailing side**, tinted, and **the others' on the leading side**. Neither
  takes the whole width of the list, so a side is told without reading a name.
- **What one person adds in one breath is one group** (`chat/groups.ts` › `goesOn`): the name
  and the time are drawn once, over its first line, and the lines after it stand close under
  it. A group ends when somebody else speaks, after five minutes of silence, when her name or
  her colour changes, and when she is another page of the room — who reloads is a new person
  to write to privately, and the name over a group is the button that does it. The name and
  the time of a line that goes on are still in the list, out of sight: a screen reader has
  them, and a line that arrives is announced with who said it.
- **"You" is not drawn** over her own lines, which their side tells. It is in the list for who
  does not see it.
- **The list is bounded**: 280 px in the panel, and never over two fifths of the window, so the
  field under it is not pushed out of a low panel. Pinned, it has what the box leaves it.
- **The field is one rounded edge round the box and Send.** In the panel the box is as tall
  as what is written in it, from one line to five, where the browser can size a field by
  what is in it (`field-sizing`); two lines where it cannot. Five whole lines under a finger
  too, where the box is taller round them; what is written past that rolls in the box.
  Pinned, the box does not grow with what is written: it has one line, two or three by the
  height of the box on the board ([below](#how-the-pinned-box-lays-itself-out)). Send is
  inside the edge and beside the box, never over it: every point of the box is the box's to
  a press (`e2e/chatLook.spec.ts`).
- **What is said under the field** is grey while she only has to wait — "Connecting", "Looking
  for Bea", "Bea has left" — and in the colour of an error when something is wrong: the link
  down, somebody who cannot take private messages, a message too long.
- **What is set once and left** — the pin and the two switches — is under a line at the
  section's foot, apart from the conversation.

## Pinned on the board: a host panel

A pinned chat is not a new kind of element. It is an **embed** whose address is
`hydrawn:chat`, which the engine resolves to a kind of its own, `host`: a box on the board
that the host fills with a panel of its own (`engine/…/src/scene/embed.rs` › `host_panel`).
The engine keeps the box, says where it is on screen (`embedFrames`), and moves, resizes
and saves it like any embed. What is in it is the web app's: where an embed gets an
`<iframe>`, a host panel gets the chat (`DrawSurface.svelte`, `embed.ts` › `hostPanelOf`).

- **Nothing is ever framed from such an address.** The engine's allow-list is a security
  boundary (`ci_embed.rs`), so a panel's address is as tight as it: `hydrawn:` and a bare
  lowercase name, no slash, no dot, no query. `hydrawn://evil.test/x` is not a panel.
- **It is the drawing's, so everyone in the room has the box**, each showing the
  conversations from their own side. Someone on an older build sees an empty box.
- **It is clicked into like an embed**: a click in its middle hands it the pointer, and a
  click on the board takes it back, so the box can still be dragged by its edge.
- A panel this build does not know is an empty box, never a page.
- **Out of the view it is out of reach**: `inert` while the engine says that none of it is in
  sight (`EmbedFrame.visible`), like every embed. Who is writing in it as it leaves the view keeps
  the keys, for the rest of her sentence would be the board's shortcuts; Tab then goes to the
  board. Her window going behind another is not her leaving (`onEmbedLeft`): the browser says
  `focusout` of both, and only the second changes what is active in the page. And nothing round the canvas can be rolled (`overflow: clip` on `.draw-chrome`, on the
  box and on `Board.svelte`): `hidden` only hides, and a focus off-screen rolled the whole app
  out of the window, with nothing to roll it back.

### How the pinned box lays itself out

By container queries on the box (`host-panel`, in `PanelChat.svelte` and `ChatTalks.svelte`), in the
box's own pixels: the zoom makes all of it larger and smaller together. What a query counts
is the inside of the box's 1 px edge (`draw-chrome.css` › `.embed-frame > .pinned`), so every
size below but the first is reached by a box 2 px larger: the second line to write in comes
in a box 282 tall, not 280.

| what                         | sizes                                                                   |
| ---------------------------- | ----------------------------------------------------------------------- |
| the least it is laid out at  | 180 by 200 (`embed.ts` › `LEAST_PANEL`)                                 |
| the conversations are tabs   | from 120 px of width for each place in the row, never under 240 px      |
| and one menu                 | under that, and always from nine places on                              |
| the title "Chat"             | from 320 px of height                                                   |
| the box she writes in        | one line; two from 280 px of height; three from 560                     |
| the type of a message        | 12 px up to 320 px of width, 16 px from 640 px, in between by the width |
| captions, times and receipts | 10 px up to 320 px of width, never over 13 px                           |

A place is a conversation, and one more for the list "Write privately to…" when somebody here has no
conversation yet; the menu has both. The engine lets a box be as small as one unit, and one pinned
while zoomed in is small on the board: under the least, the same thing is shown made smaller, and
is used by zooming in. Only the middle rolls, with the newest message at its foot; what is to be
known of a conversation rolls above the messages, but for a doubt about its key, which stays in
sight.

## Which module owns what

| what                                                                  | where                                 |
| --------------------------------------------------------------------- | ------------------------------------- |
| what a message is, what a peer's may be, the order, the history       | `chat/chat.ts`                        |
| every decision about what is open, unread, sent, waiting, previewed   | `chat/session.ts`                     |
| the private conversations: who, their state, the first key heard      | `chat/privateTalks.ts`                |
| the key two pages share, the nonces, the digits compared              | `chat/pairKey.ts`                     |
| receipts: what is owed, what is known, and the line that says it      | `chat/receipts.ts`, `receiptLine.ts`  |
| which lines are drawn as one group under one name                     | `chat/groups.ts`                      |
| the tab's title, the notifications, the two switches as they are kept | `chat/away.ts`, `chat/preferences.ts` |
| what a press of the button does, whose Alt+C is, when a preview shows | `chat/chatButton.ts`                  |
| whether a window lies over the board                                  | `draw-chrome/modalWatch.ts`           |
| deleting what earlier versions kept, and the tab's author id          | `chat/leftovers.ts`                   |
| the browser's globals, named once                                     | `chat/boardChat.ts`                   |
| the two kinds on the live link, and what a page announces             | `realtime/realtimeClient.ts`          |
| who answers a newcomer, how often a receipt is said                   | `realtime/roomPacing.ts`              |

## On the wire

Two kinds, sealed with the room's key like every frame:

- `chat` — to the room. Its body is one of three things: **a message**
  (`{id, author, name, color, text, at}`); **a receipt** (`{got, seen}`, ids of messages); or
  **something sealed for one person** (`{v: 1, to, n, ct}`), which is again a message or a
  receipt, inside.
- `chat-sync` — for one client, who just joined: what the room said before they came. Never
  anything private.

They are one kind on purpose. The relay sees a frame's kind, its size and its moment, and
nothing tells it a private message or a receipt from any other word of the chat.

A page announces itself with its `join` and its `presence`: `chat: {key}`, its public key or
null. An older page says nothing, and that is how it is known.

**An older page** hands a `chat` frame to its own `cleanChatMessage`, which needs an id and a
text: the two new bodies have neither, so it shows nothing and counts nothing
(`olderBuild.test.ts`, with that reader copied in). It cannot be written to privately, and
its name is disabled with the reason.

Whatever arrives is read as untrusted (`cleanChatMessage`, `cleanPrivateBody`,
`cleanPublicKey`, `cleanReceipt`): the room's key keeps strangers out, not mistakes, and a
name goes into the page and a colour into a style.

## How two browsers come to the same conversation

- **A message has an id.** Heard twice — live, and again in a history — it is one message.
- **Order is by the sender's clock, then by id**, the same on every side.
- **A newcomer is brought up to date by the people already there**, as they are brought the
  scene: on a join, those who answer (`answersJoin` — everyone in a small room, a few in a
  crowded one) send `syncSlice`, the newest messages that fit one frame.
- **A history is the past, not news**: it is not counted unread, and no receipt is sent for it.
  But when her link was lost and is back, what the others tell her that was said since she first
  came is what she missed: it is counted, and the last of it is shown by the button and notified.
  Still no receipt: it was not sent to her, and its sender's line does not count her.
- **What is written to the room with the link down** is held by the session and sent when it is
  back, in order; the line under it says that it waits.

The relay drops a frame over 64 KiB after sealing, and sealing writes bytes as base64, a
third larger. So a history is at most 100 messages and 40,000 bytes of JSON, whichever is
less (`SYNC_MESSAGES`, `SYNC_BYTES`), and a receipt at most 100 ids of each sort.

## What is kept: nothing

No message, name, key or receipt is written to any storage. Alone in the room and reloaded,
the chat is empty; `e2e/chat.spec.ts` looks through every database, both storages and the
caches for its words. The section says it: "Nothing here is kept. It is gone when everyone has
left."

Earlier versions kept a history in a database, `hydrawn-chat`, and an author id in
`localStorage`. Both are deleted when a board opens, and when a drawing is deleted in the gallery
(`leftovers.ts`).

Three things remain that are not of any conversation: the **author id**, random, in
`sessionStorage` — it goes with the tab, and is only what makes her own messages still hers
after a reload — and the two switches, in `localStorage`.

## Privately

Everyone in the room holds the room's key, so a private message is sealed a second time, under
a key that only two pages have (`pairKey.ts`; WebCrypto and nothing else).

1. When it goes live a page makes an **ECDH key pair on P-256**. The private key is not
   extractable, is never stored, and lasts as long as the page.
2. The public key is announced to the room, 65 bytes, uncompressed.
3. Two pages derive 256 shared bits, and **HKDF-SHA-256** makes of them one **AES-256-GCM**
   key. The salt is the room's secret; the info is a label, the drawing's id and, for both
   pages, client id and public key, the lower public key first.
4. The **ids are in it** because a public key is public. Somebody announcing another's as her
   own would otherwise be a second conversation under one key, counting from 0 again.
5. The **nonce** is 12 bytes: the first is the side (0 for the lower public key), the last
   eight a count of what that side has sealed. The sides cannot meet, a side counts before it
   seals, and a pair's key is derived once in a page's life, so no nonce comes twice.
6. The sender's and the receiver's ids are the additional data. A message handed back to who
   wrote it, or passed off as another's, does not open.
7. A count that was opened is not opened again: a **replay** is dropped. Messages may come in
   any order.
8. What does not open is dropped without a word, and the conversation goes on.
9. The **first thing heard of a client id's key** is kept for the page's life, "none" too: a page
   never changes what it announces. Another key later is not used, and is said loudly. A key and
   "none", in whichever order, is said as loudly, and nothing private can be written there any
   more: the key may be a forger's who spoke first for a page that has none. Either is shown by the
   name or on the conversation's tab for as long as the page is open, so one that came during a
   show is there after it.
10. **"Is it really Bea?"** shows twenty-four digits, PBKDF2 (200,000 rounds) over both public
    keys, the same on both screens. Read out by voice, they show that nobody is between the
    two. Whoever is between chooses a key for each side, so a match is a birthday search: about
    2^40 slow tries, where sixteen digits would have been 2^27.

Who a message is from is whose key opened it. The name inside it is not believed.

### What it does not protect

- **The others see that two people write, when, and about how much.** Not what.
- **Nobody vouches for a key.** A member of the room, or a relay that has the room's key, can
  announce its own key in somebody's name before they do, and read what is written to them. Their
  own page says otherwise within fifteen seconds (`PRESENCE_HEARTBEAT_MS`), which raises the alarm
  — unless the forger also keeps their frames from arriving, as a relay can. The digits then differ
  on the two screens, and only comparing them shows it.
- **Whoever is in the room can raise that alarm for nothing**, and so stop private messages to
  somebody, until the page is reloaded. It fails shut on purpose.
- **In the room's own conversation nobody is certain.** Any member can sign with any name, and with
  the author id that sets a message on her side of the list.
- **On the Docker build the room's key is made from the board's id**
  (`deriveBoardRoomKeyBytes`), which the server knows. It could therefore read the room's chat,
  and stand between two people as above; on the public build the secret is random and stays in
  the link.
- **No forward secrecy inside a page's life.** Whoever takes the keys out of a running page
  reads all of that page's private conversations, though none of an earlier page's.
- **A page not opened over https** (or `localhost`) has no WebCrypto, and so no private
  messages. The room's chat works there.
- **A private message is lost** if the other's link is down as it is sent. There is nobody to
  send it again, and its line stays at "Sent".

## How far a message got

Under her newest message, one line; before each older one, a small mark with the same words.

| it says                              | it means                                                |
| ------------------------------------ | ------------------------------------------------------- |
| Waiting for the link…                | it has not left this page                               |
| Sent                                 | it has, and nobody has answered                         |
| Received by 1 of 2, by everyone here | those **pages** were open and heard it                  |
| Seen by Bea, by everyone here        | it was in the chat on their screen, in the tab in front |

The count is of the **others**: with three people in the room it is out of two.

"Sent" with nobody connected says so on hover: "Nobody else was connected then." Somebody's link
may only have dropped, so it does not say that nobody will read it.

- Who is named on hover and focus. More than three are counted.
- **"Not received" is never said.** Silence can be a page from before there were receipts,
  which is named as such.
- **For those who were here** when it was said. Who left without a word is not counted, and who
  came later was told it as the past.
- **Batched**: one receipt a second at most, however many messages; in a crowded room, more
  seldom the more there are (`receiptPace`), and only counted there, never named.
- **In private it is sealed for the pair**, so the room does not learn who has read what.
- A receipt counts only for a message of hers, in the conversation it came by, from somebody it
  was sent to. It can make no message appear. In the room a member could still send one in
  another's name, as any frame.

**"Tell others when I have seen their messages"** is on until she turns it off. Off, her page
says received, and never seen.

## While she is in another tab

The tab's title carries the count, "(2) …", and loses it when she is back.

**"Notify me when I am away"** is off until she turns it on, and that press is what asks the
browser for its permission: nothing is asked on load. From then on a message that arrives while
the tab is hidden is a notification of the system's: who, and the first words — but for a private
one only "Private message from …", because it shows on a locked screen. There is no server to
push anything, so it works while the tab is open, and the switch says so. Where there are no
notifications, or the browser refuses, the switch is disabled with the reason. Nothing is
shown while she presents or makes a film.

## Known limits

Beside [what a private message does not protect](#what-it-does-not-protect):

- **Order follows the senders' clocks.** Two people whose clocks disagree by a minute can
  see two messages sent seconds apart in the other order. A clock that runs ahead cannot
  post from the future: a received time is capped at the receiver's own now. For the same reason,
  what was missed while the link was down is not counted from somebody whose clock is so far
  behind that it was said, by it, before she came.
- **What was said while she was away is known only if somebody stayed** to tell her, and then
  the newest 100 messages of it.
- **A duplicated tab shares its author id**, so each shows the other's messages as "You".
- **In the chat's boxes a Mac does not write "ç" with Option+C**: the key is the chat's there.
- **Changing the pinned menu with the arrow keys opens each conversation in passing**, where the
  browser changes a list so: with somebody who had none, an empty one, and the box has the keys.
- **A phone may put a tab to sleep**: it then hears nothing until it is opened again.

## Tests

- `chat/pairKey.test.ts` — the derivation against a NIST vector and Node's own crypto, a third
  member, tampering, replays, nonces, points off the curve, the digits.
- `chat/privateTalks.test.ts`, `chat/conversations.test.ts` — two and three pages, whose frames
  all go to all: who reads what, what is unread, a changed key, leaving and coming back.
- `chat/receipts.test.ts`, `receiptLine.test.ts`, `away.test.ts`, `preferences.test.ts`.
- `chat/boardChat.test.ts` — where the author id is kept, and what a pressed notification does.
- `chat/chat.test.ts`, `session.test.ts`, `leftovers.test.ts`, `chatButton.test.ts`,
  `olderBuild.test.ts`.
- `chat/groups.test.ts` — which lines go on the one over them, and what ends a group.
- `engine/…/tests/ci_embed.rs` — what may be a host panel's address, and that nothing else is.
- `e2e/chat.spec.ts` (nothing kept, nothing readable on the relay, one name over what one person
  says in a row), `e2e/chatFound.spec.ts` (the button, the key, the preview),
  `e2e/chatPrivate.spec.ts`, `e2e/chatReceipts.spec.ts`,
  `e2e/chatKeys.spec.ts` (Alt+C, a window over the chat), `e2e/chatPinned.spec.ts` (the box's sizes,
  out of sight), `e2e/chatLook.spec.ts` (nothing cut off, covered or too small to press),
  `e2e/public/chat.spec.ts` (an unshared drawing connects to nothing; a shared one, as the live site
  has it, on both channels).

**Run the browser specs in WebKit too** when the panel or the box changes: CI has Chromium only,
and what is on the screen is what counts as read (`browser-tests.md`, `E2E_BROWSER=webkit`).
