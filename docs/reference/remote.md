# The phone remote

"Present from your phone": the drawing is on the big screen, and the phone in the
presenter's hand is its remote — Next, Previous, the slide's number, its notes, the time.
What the show itself does is `presentation.md`; this page is the phone, the channel between
the two, and what each end does when the other is gone.

Excalidraw+ has a phone remote and no source to read, so this is a design of our own
(**DESIGN**), not a port.

The phone counts the slides of the presentation being shown. A follower can still follow any frame id on the board. See [Several presentations on one board](videos.md).

## What a person does

1. Main menu, **Present from your phone** (also in the command palette, and as the phone
   button on the presenting bar). The show opens on slide 1 with a card over it.
2. If the drawing was never shared, the card asks to share it live first (below).
3. She scans the code. The phone shows two digits.
4. She types them on the computer, wherever the focus is. No Enter. The card closes and the
   phone is the remote. Until then the card says how many phones are waiting.

A press on the phone does what that key does on the computer, by the same function
(`presentRun.ts` › `presentRun`): while a film is on, a step goes to that scene and the film
stays what it was, playing or paused (`playback.md`), and the first Next after a blank only
brings the slide back. The keyboard, a clicker and the bar go on working; whoever acts last
wins, and the phone shows the result.

**End** on the phone is asked once and then does what Escape does. However the show ends, the
pairing lasts two minutes more, so an accidental Escape costs one press of Present and no new
scan. **Use another phone** and **Disconnect** are on the card, which the menu opens with no
show on too; Escape closes it wherever the focus is, but for a text.

**Notes** are the scene's sentence (`presentation.ts` › `slideNotes`), the one its voice is
read from. There is no separate field for a speaker's notes: where the sentence is also
written on the slide, the phone says what the room reads.

## Where it is offered

`remoteRules.ts` › `remoteOffered`: the public build, on a board that can be shared, in a page
that has `crypto.subtle`, and not on a phone — which would be shown a code to scan with
itself. Elsewhere the row, the palette's command and the bar's button are absent.

## A drawing that was never shared

An unshared drawing opens no socket (`e2e/public/nothingLeaves.spec.ts`), so the card shares
it live first, and says what that gives away: whoever has the link can change the drawing, and
it stays online afterwards. That is **one constant**, `REMOTE_NEEDS_SHARING` in
`apps/web/src/lib/remote/remoteRules.ts`, read by `firstStep` and by nothing else. The remote
does not need the share: its own channel carries nothing of the drawing but the notes and the
slide's number. To let an unshared drawing go straight to the code, the owner's yes is that
constant `false`, its pin test in `remoteRules.test.ts` turned with it, and the public
build's spec amended. Both answers are already tried in a browser, through
`window.__remoteNeedsSharing`, which only a development build reads.

Whichever it is, nothing is opened until the card is: a show given without touching the
remote sends nothing (`e2e/public/remote.spec.ts`).

## Who owns what

| what                                                       | where                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------- |
| every number and rule: when offered, how long, how many    | `apps/web/src/lib/remote/remoteRules.ts`                      |
| the code: `/remote#k=…`, the channel's id, the pair's key  | `remoteCode.ts`                                               |
| the messages, their readers, and the late-press rule       | `remoteWire.ts`                                               |
| the big screen's end: phones, digits, the chosen one       | `remoteHost.ts` › `RemoteHost`                                |
| the phone's end: sessions, retries, what it knows          | `remotePhone.ts` › `RemotePhone`                              |
| the card's steps                                           | `remoteDesk.ts`, drawn by `draw-chrome/DrawRemoteCard.svelte` |
| the phone's page                                           | `routes/remote/+page.svelte`, `RemoteScreen.svelte`           |
| the words, and which one is said                           | `remoteWords.ts` (English and French), `remoteSays.ts`        |
| what an action does, and whose a key is with the card up   | `draw-chrome/presentRun.ts`                                   |
| the sealed session and the socket, shared with the AI link | `packages/ai-link` › `./transport`, not changed for this      |

The phone's page loads no engine and never has the drawing: it is told a slide's number, how
many there are, the notes, the time and whether the screen is blank. It sends intentions,
`next`, `prev` and `exit`, and nothing it worked out. It is never given the share link.

## The channel

One socket per end on the relay as it is, topic `ai/<id>/rpc`, and the AI link's own sealed
session: `PageSession` on the big screen, `BridgeSession` on the phone.

- **The code** holds the big screen's P-256 public key and nothing else, after the `#`, which
  no server is sent. The channel's id is the first 16 bytes of its SHA-256. The private half
  never leaves the page's memory.
- **The phone speaks first**, with a public key of its own in clear and a `hello` sealed under
  the key the two make (ECDH, HKDF-SHA-256). The big screen answers; the phone says `here`; the
  answer is its two digits, or the slide if it is already the remote.
- **Every frame says which phone it is from or for**, in clear, by that phone's one-time key.
  It is what the big screen finds the phone's session by.
- **Every `here` and press is numbered and answered**, and the answer names the last number
  dealt with. One rule heals everything lost: nothing answered in 4 s, and the phone starts a
  new session, which is always given the notes and the slide whole.

### What the code is worth to somebody who photographs it

Nothing he can read, and nothing he can press. Scanning first gives him digits of his own,
which nobody types; every other phone is told that another was chosen. He cannot answer as
the big screen, which is known by the key in the code, nor as the phone, whose key is its own.

What it does not protect against:

- wrong digits that happen to be a stranger's: the presenter's phone says at once that another
  was chosen. A code answers eight phones (`MAX_PHONES`), so a slip meets one of at most seven
  strangers among ninety numbers, and only a phone that shows a number can be chosen;
- a code that is not the one on her own screen;
- somebody who blocks pairing, which is cheap. With the code, eight phones that scan first
  fill it, and the card offers **New code**. Without it, four made-up hellos a second on the
  channel, whose name anyone on the relay can see, use up the new phones looked at in each
  second (`NEW_PHONES_A_SECOND`). The remote then does not pair, and the keyboard works;
- whoever holds the phone, unlocked;
- what the relay sees, and so does anyone who subscribes to all of it, since it asks nobody
  who they are: that a channel is in use, when, and how big its frames are; that it is a phone
  remote's and not an AI link's, by the phone's key on each frame; how many phones scanned;
  each one's frames, across its reconnections, by that same key; and, from who goes on being
  answered, which one was chosen. Not the code, the notes, the slide or which drawing it is.

## What closes, and when

| what                                     | when                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------- |
| a code nobody used                       | the card closes, the show ends, or 3 minutes: the card then offers **New code**       |
| a code that was used                     | at once, when a phone is chosen: the big screen answers no new phone on it            |
| a pairing with no show on                | 2 minutes after the show ended, a video being made meanwhile or not                   |
| a pairing whose phone is silent          | 30 minutes, during a show                                                             |
| by hand                                  | **Disconnect**, another phone chosen, or the board left                               |
| the big screen's page reloaded or closed | at once: keys are in memory only. The phone can only see silence, and says what to do |

A phone's own reload costs no scan: the pair's key is in its tab's `sessionStorage`, erased
when the big screen says it is over. Where storage is blocked, it is a new scan.

## A press is never kept, and never late

The buttons are off until the big screen has answered the last thing asked, and a press is
sent once: nothing is queued for when the network is back. A press that spent more than 3 s
on its way is dropped and answered as late, by the big screen's own clock
(`remoteWire.ts` › `tooLate`), so a phone that comes out of a tunnel does not run through
five slides. A link always that slow drops every press and says "use the keyboard".

While a video is being made or a play recorded the show is `busy` and presses do nothing: a
step would be in the film.

## The phone's screen

- **Next** and **Previous** are where they are in every state of a show, and the size they
  are: they are for a thumb nobody is looking at. Upright, Next is the whole of the bottom, so
  either hand's thumb rests on it, and Previous is a bar above it. On its side there is one at
  each edge, and Previous is only the upper half of its own.
- On the last slide Next is dimmed and still answers: after a blank it brings the slide back.
- The number changes only when the big screen says so. A short vibration then, and a double
  one when it answered without moving; some phones have neither.
- The dot is filled while the big screen answers and a ring while it does not, with the word
  beside it.
- Both screens are kept awake during the show (`lib/export/wakeLock.ts`): the phone's until
  two minutes pass without an answer. A browser that refuses — a battery saver — says nothing,
  and neither do we.
- Dark is the theme chosen on this site in that browser; where none was, it is the phone's own
  setting, on this page alone (`+layout.svelte`), which has no switch.
- The words are in `rem`, so a browser set to larger text shows them larger. The two buttons'
  are not: they are large already and stay where they are. The page does not zoom, as no page
  here does.
- Notes that do not fit fade where they are cut.

## The keys, with the card up

`presentRun.ts` › `remoteKey`; a clicker works throughout. In `shortcuts.md` › "The phone
remote's card".

## Tests

- `apps/web/src/lib/remote/*.test.ts`: the rules, the code, the readers; and `remote.test.ts`,
  both ends over the relay's own state machine with a clock the test moves — a stranger who
  scans first, one who sends presses without being chosen, one who hears every frame, frames
  lost and held, and each closing above. What passes is searched through `test/inClear.ts`,
  which undoes the base64 a message travels in: a word looked for in the frame itself is never
  found, sealed or not.
- `draw-chrome/presentRun.test.ts`: what a press does, and whose a key is.
- `e2e/public/remote.spec.ts`: two pages on the relay's own code (`remoteRelay.ts`). Next on
  the phone moves the board's camera; the network of either end goes and comes back; a press
  twenty seconds late moves nothing; the buttons are the same rectangle in every state, in
  French, at five sizes. Beside the rest of the board: a show begun from the timeline, zen
  mode, a press while the hand is drawing, a big screen the site has got ahead of.

## Known limits

- No play or pause, no blanking, no list of slides, no pointer and no picture of the next
  slide on the phone.
- A reload of the big screen ends the pairing.
- **A big screen older than the site** (`reloadGate.ts`) gives its show to the end, and then
  takes nothing until it is reloaded. The phone is told only that the show has ended, and to
  press Present there, which cannot be done before the reload.
- **UNKNOWN**: everything only a real phone can say — the camera reading the code across a
  room, the screen staying on, a lock and an unlock, the vibration
  (`device-checklist.md` › "A phone as the remote").
