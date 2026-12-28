# The room's chat

`CLAUDE.md` points here. The people drawing on one board can talk in it. **No oracle**:
Excalidraw has no chat, so this is a fresh design.

**There is no server that keeps a chat**, and there is not meant to be one (`mode.ts`: the
public build has none). A message is one sealed frame on the live link a shared drawing
already has. The history is what each browser heard and kept.

## Where it is

The **Chat** section of the panel's board tab (`PanelChat.svelte`, inside
`DrawInspector.svelte` — the one panel, `panelTabs.ts`). The top bar's Board panel button
carries a mark, and a count in its name, while there are messages nobody on this screen has
read.

A drawing that is not shared has no room: the section says so and offers Share. Nothing is
connected to offer it (`e2e/public/chat.spec.ts`).

## Which module owns what

| what                                                            | where                        |
| --------------------------------------------------------------- | ---------------------------- |
| what a message is, what a peer's may be, the order, the history | `chat/chat.ts`               |
| every decision between the box and the kept history             | `chat/session.ts`            |
| where the history is kept, and the id a browser signs with      | `chat/chatStore.ts`          |
| the browser's globals, named once                               | `chat/boardChat.ts`          |
| the two kinds on the live link                                  | `realtime/realtimeClient.ts` |
| who answers a newcomer                                          | `realtime/roomPacing.ts`     |

## On the wire

Two kinds, both additive: a peer on older code never sends them and ignores them.

- `chat` — one message, to the room.
- `chat-sync` — for one client, who just joined: what was said before they came.

Both are sealed with the room's key like every frame, so the relay carries them and cannot
read them. What it can see is the frame's **kind**: it knows a chat message was sent, and its
size, and when. `e2e/chat.spec.ts` holds the frames to carrying none of the text.

The live link does not know a message's shape. It hands what arrived to
`cleanChatMessage`, which reads it as untrusted: the room's key keeps strangers out, not
mistakes, and a name goes into the page and a colour into a style.

## How two browsers come to the same conversation

- **A message has an id.** Heard twice — live, and again in a history — it is one message.
- **Order is by the sender's clock, then by id**, the same on every side.
- **A newcomer is brought up to date by the people already there**, as they are brought the
  scene: on a join, those who answer (`answersJoin` — everyone in a small room, a few in a
  crowded one) send `syncSlice`, the newest messages that fit one frame.
- **A history is the past, not news**: it fills the list in and is not counted unread.

The relay drops a frame over 64 KiB after sealing, and sealing writes bytes as base64, a
third larger. So a history is at most 100 messages and 40,000 bytes of JSON, whichever is
less (`SYNC_MESSAGES`, `SYNC_BYTES`).

## Where the history goes

Into a database of its own, `hydrawn-chat` (`idb/slugDb.ts` says why it is not the
drawings'), 500 messages a drawing at most. Deleting a drawing in the gallery deletes its
chat. A browser that cannot keep it — full, or with no database — goes on talking and says,
once, that the chat will be gone when the page closes.

## Who a message is from

The live link's client id is new on every page, by design (`realtimeClient.ts`). So a
browser signs its messages with a random id it makes once and keeps (`chatAuthor`). It is
not a name and is shown to no one: it is only what makes her own messages still hers, on her
side of the list, after a reload. A message carries the name and colour its author had when
it was sent.

## Known limits

- **Order follows the senders' clocks.** Two people whose clocks disagree by a minute can
  see two messages sent seconds apart in the other order. A clock that runs ahead cannot
  post from the future: a received time is capped at the receiver's own now.
- **Someone alone in a room has only their own history.** There is nobody to send them what
  was said while they were away, and no server that kept it.
- **A newcomer gets the newest 100 messages**, not the whole conversation.
- **Messages typed while the link is down are sent when it comes back**, but the link keeps
  at most 64 frames waiting, of every kind.
- **Not here yet:** the chat pinned on the board as a box of its own.

## Tests

- `chat/*.test.ts` — composing, cleaning a peer's message, merging, the history slice and
  its byte cap, and every path of the session.
- `e2e/chat.spec.ts` — two people talk and the unread count follows; a third who joins
  later is told what was said; a reload keeps it; the relay's frames carry none of the text.
- `e2e/public/chat.spec.ts` — an unshared drawing offers Share, and connects to nothing.
