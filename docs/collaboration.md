# Drawing together

**In one sentence:** open a board, press **Share** (top right), and send the first link.
Whoever opens it draws on the board with you, live — from another computer on your
network, or from anywhere through the internet link. Nothing to install, no account.

## Where to find everything

| What                                  | Where                                                               |
| ------------------------------------- | ------------------------------------------------------------------- |
| The link to send                      | A board → **Share** → the first link, with its **Copy link** button |
| The same link for a phone or a tablet | The **QR** button next to it: they scan it with their camera        |
| A link for someone on the Wi-Fi       | **Share** → **Share on the internet** (see below why)               |
| A link for someone far away           | **Share** → **Share on the internet**                               |
| The network link, from the terminal   | `make up` prints it on its last lines                               |
| This guide                            | `docs/collaboration.md`, and **Share** → **How does this work?**    |

## On the same network

1. On the computer that runs Hydrawn: `make up`. It ends with the link for your
   network, and which network that is:

   ```
   ✔ up: http://localhost:5273
     for people on the wired network: http://c2r19s1.42madrid.com:5274
     this computer is not on the Wi-Fi: for anyone there, or elsewhere, run 'make share'
   ```

2. Open a board at `http://localhost:5273`, press **Share**, press **Copy link**.
3. Send it — chat, mail, anything — or press **QR** and let them scan it.
4. They open it and you draw together. Every change is saved on your computer.

**By name.** The first link uses your computer's _name_, not its address: at 42 Madrid
every seat has one (`c2r19s1.42madrid.com`), given out by the school's DNS, and it keeps
working if your computer's address changes. Where the network gives computers no name —
at home, usually — the first link is the address (`http://192.168.1.20:5274`), and
**Other links** often has the `.local` name as well.

**The wired network and the Wi-Fi are two networks.** A link reaches your computer over
the network your computer is on, and the dialog says which — `make up` looks at the
interface each address belongs to. A lab computer is on the wired network only, and the
school keeps the Wi-Fi apart from it: a laptop on the Wi-Fi cannot reach `10.12.x.x` at
all, by name or by address, and the page simply never loads. Nothing on your computer
changes that. **For someone on the Wi-Fi, use Share on the internet** — it goes around.
At home, where the router joins its Wi-Fi and its cables into one network, the network
link works from both. A computer that is on the wired network and the Wi-Fi at once gets
a link for each.

`virbr0` (`192.168.122.1`), in `ip addr`, is not the Wi-Fi: it is a virtual network that
libvirt makes for virtual machines inside this computer, and nothing outside can reach
it. The Wi-Fi card is the `wl…` interface (`wlp3s0` here); `ip -4 addr show wlp3s0`
shows no address while it is not connected.

Why port 5274, when you use 5273? 5273 only answers this computer; 5274 is the door for
everyone else, and it only lets them into the boards they have links to (see
[Who can do what](#who-can-do-what)). The links always carry the right port.

## Anywhere on the internet

1. In the **Share** dialog, press **Share on the internet**. About ten seconds later a
   second link appears there, `https://….trycloudflare.com/…`.
2. Send that one. It works from any network — another school, home, a phone on mobile
   data.
3. When you are done: **Stop sharing on the internet**. The link stops working at once.
   Restarting Hydrawn (`make up`) closes it too. The next one gets a new address,
   so an old link cannot be reused.

From a terminal it is `make share` and `make unshare`.

It is a Cloudflare _quick tunnel_: Hydrawn dials out to Cloudflare, which gives it a
public HTTPS address — no account, and no port to open on any router or firewall, so it
works from networks you do not control. The link is offered only once Cloudflare's DNS
publishes the new name, so the first person to open it is not told it does not exist. It
is made for a working session, not for hosting: Cloudflare may slow a tunnel that is used
heavily.

## Working on the same thing

- **You see what the others do while they do it.** A shape someone is drawing grows on
  your screen as they draw it; one they are moving, resizing or turning moves on yours
  before they let go. Their cursor and name follow their mouse.
- **The laser pointer (`K`) shows on every screen**, not only the presenter's: a trail
  follows their mouse while they hold the button down, in their colour, and fades out the
  way it does for them once they let go. It is a gesture, not a mark — it never becomes
  part of the drawing, so there is nothing to undo and nothing saved.
- **While someone presents (see `docs/reference/presentation.md`)**, everyone else sees
  "_name_ is presenting" with a **Follow** button. Pressing it tracks their slide — the
  same camera move they see — until you press `Esc` or pan yourself; either lets go
  without interrupting their show.
- **What someone has selected is theirs until they let go.** It is outlined in their
  colour with their name on it, and nobody else can select it, move it, resize it, edit
  its text, delete it or erase it — the eraser passes over it, and undo leaves it as they
  have it. A click on it says who is working on it. When they select something else, it
  is anyone's again. The bucket leaves it alone too, and a scene's name, sentence and voice
  cannot be changed while somebody else has the scene. The order of the scenes can: it is
  the film's, not one scene's.
- **Two people reaching for the same shape at once:** the one who took it first keeps it
  — both screens agree — and the other lets go without their change being applied.
- **A text shows while it is typed**, word by word, and nobody else can touch it until
  it is finished.
- **Whoever arrives gets everything on the board**, including what the others drew a
  moment ago and has not been saved yet: the people already there send it. A picture or a
  video is sent once; moving it afterwards sends only where it went.
- **A new name for the drawing is not told to the room.** Press the name at the top, type, and
  Enter keeps it. On a board kept by a server the others read it when they next open the board.
  On the public site a shared link carries no name: whoever opens one keeps the name their own
  browser gave the drawing ("Drawing" and the day), and can give it another, for themselves.
  A second tab of the same browser goes on showing the old name until it is reloaded; what is
  drawn in it is saved under the new one.
- **When someone leaves** — closes the tab, reloads, loses their connection — what they
  held is released at once. A tab duplicated from another is a second person, and the two
  see each other.

## Talking

On a shared board the top bar has a **Chat** button; `Alt+C` is its key, and shuts it
again from the box you write in. The number on it is what you have not read. A message that arrives
while the chat is shut also shows beside the button for a few seconds.

- **Everyone** is the whole room. To write to one person, press their name under **Write privately
  to**, or their name on a message. Each person you write to has a tab of their own. Somebody who
  reloads is a new person to the chat: the old tab says "left" and can still be read.
- **A private message can be read by that person only.** The others can see that the two of you
  write, and when. To be certain it is really them, open **Is it really …?** and read each other the
  digits. If the chat says that a key is in doubt, do so before you write.
- **Nothing is kept**, unless somebody's page is still open on an earlier version, which stores what
  the room says until it is reloaded. Whoever arrives is told what the room said by the people still
  there. When everyone has left it is gone, and private messages go with your own page.
- **Under what you wrote** it says how far it got: sent, received by whom, seen by whom. "Received"
  is a page that was open, not a person who looked. You can keep to yourself what you have seen:
  **Tell others when I have seen their messages**.
- A message counts as seen when it was on the screen with nothing over it: not under a window
  such as Share, nor in a tab you are not looking at.
- **Pin the chat to the board** puts it on the drawing as a box, for everyone there. Make it any
  size: in a narrow one the conversations are in a menu. Picking a tool shows that tool's settings
  in the panel in place of the chat; a pinned chat stays in sight while you draw.
- **Notify me when I am away**, once you turn it on, tells you of a message while you are in another
  tab, for as long as the board's tab stays open.
- Private messages need the board opened over `https://` or on `localhost`. On a plain `http://`
  network link there is only the room, and the chat says so.

## Presenting from your phone

On the public site, on a computer or a tablet: main menu › **Present from your phone**. Scan
the code with the phone's camera, type the two digits it shows, and the phone has **Next**,
**Previous**, the slide's number, your notes and the time. The notes are each scene's
sentence.

- A drawing that was never shared is shared live first, and the card says so before it does.
- The phone is not one of the people on the board, and is never given the drawing's link:
  who holds it can move the slides and nothing else.
- What passes between the two is sealed, like everything live here.
- If the phone loses its network, go on with the keyboard: the phone comes back by itself.
  If the computer's page was reloaded, press **Present from your phone** again and scan again.

## Being invited, and your name and cursor

Someone who opens a shared link is greeted before they join: a dialog says they were
invited, names the drawing, and asks for three things — a name, a cursor colour and a
cursor shape — with their cursor shown as the others will see it. **Join the board** (or
Enter) puts them in the room under that name. Until then they are not in it: nobody sees a
made-up name arrive and rename itself, and the dialog has one way out, which is in. The
drawing is visible behind it. What was chosen is kept in that browser and offered again
next time. `CollabInvite.svelte`, `realtime/invite.ts`.

The invitation is asked once per board in a tab: a reload does not ask again, a link opened
in a new tab does. Whoever shared the board is never asked — they opened it without a link
— so the Share dialog is where they say who they are: their own row there reads their name
and "(you)", with **Change name and cursor** beside it.

Afterwards everyone has a chip in the corner with their cursor and name; pressing it opens a
small card with the same three fields. `CollabProfile.svelte`, `ProfileFields.svelte`,
`realtime/collabProfile.ts`.

## Cursors

A cursor is a point on the board, drawn on its way to where its owner last said it was
(`realtime/cursorGlide.ts`): a critically damped spring, so it neither overshoots nor
changes speed abruptly, whatever rhythm the network delivers positions in. Because the
glide is in the board's coordinates, panning or zooming moves a cursor exactly as it moves
the drawing under it. A laser pointer's cursor does not glide — its trail is drawn at every
position as it arrives, and a cursor behind its own trail would read as two pointers — and
someone who asked their system for less motion gets cursors that are simply where they are.

Live frames are handled in the order they arrived, even when a later one finishes
decrypting first.

## A tab older than the app

A tab left open for days still runs the app as it was when it was opened. That version drops
whatever it does not know from a drawing it opens, and used to save the drawing back without
it: a tab forgotten on one computer undid work done on another. So a tab that is behind stops
editing. The board stays on the screen, out of reach, and one sentence says what to do: "This
tab is older than the app. Reload to edit.", with a **Reload** button — in French, where the
browser is.

What she was typing is kept, and what she did before the tab found out is saved first. A menu
or a dialog that was open is shut, the eraser's menu and the New video dialog with them (what
was typed in New video is there after Reload), a recording under way is ended and kept, and the
bars are dimmed. What was in the box of "Draw with your AI" is there after Reload too. A voice
she was recording for a scene is ended too, and saved on its scene. While she presents, or a
film of the video is being made, all of that and the sentence wait for the end of it: the film
is finished and handed over, or she stops it, as on any other day.

**Reload** waits a moment for that last save. Under the sentence the tab says when there is
something to know about it:

- the save failed, as it can while a release is going out: it is tried again until it lands;
- the save was refused, because someone has saved the board from the newer version since, or
  it is too large: what she did last is only on this screen, and **Reload loses it**;
- a sentence was typed for a scene someone else was holding, and they had not let go: it is
  on no scene, and the line says that what she did last could not be saved;
- the voice could not be saved on its scene: "Your voice is kept in this browser. After you
  reload, you can put it back on its scene.", which that scene's row then offers. A scene that
  already had a voice keeps the older one and offers nothing, so there the line says that what
  she did last could not be saved;
- the browser has no room for the recording: a **Download** button is beside Reload.

If Reload brings the same old version back, the sentence says that the new one is not there
yet and to try again in a minute. On a board kept by a server that can last: a version being
tried out has saved the board, the server refuses anything older, and the site has nothing
newer to give until that version is out.

**A part of the app that does not load.** Some parts are fetched only when they are asked for:
"Connect your AI", what reads Mermaid, a story. A new version that changes nothing of how a
drawing is stored does not stop the tab, but it takes those parts of the old one off the site.
Asked for then, they say so where she pressed: "A new version of the app is out. Reload the
page to use this.", with a **Reload** button. Where the network dropped the file and the site
has it, the words are "This part could not load. Reload the page to use it.", and the button is
the same.

That Reload stops the editing ("Editing has stopped, to reload the page."), saves, and loads
the page after. If the site's answer is that the tab is older than the app as well, it says
that instead, and it is still the one Reload. A save that fails is tried again, and the page is
loaded by itself once it lands. If something cannot be saved at all, the page stays with the
matching line of the list above, and a Reload that is hers to press. What is in the box of
"Draw with your AI" or of "Mermaid to diagram" is there when she opens it again. When the site
does not answer, it says so and stops nothing: the board goes on, and the button can be pressed
again.

A tab finds out:

- from the site, when she comes back to the tab, when the network comes back, and every five
  minutes the tab is on the screen;
- from the site again, asked as soon as someone on a newer version is in a live room with
  her, and at most every thirty seconds while they are;
- on a board kept by a server (`make up`), when it saves: a server refuses a save older than
  the board's last one.

In a live room, what someone draws does not cross to a tab of another version. The two still
have each other's name, cursor and messages. Whoever goes on is told so, once:

- beside an older tab: "Someone here has an older tab open, and what they draw does not reach
  you. Ask them to reload.";
- beside a version the site does not serve yet, as one being tried out: "Someone here is using
  a version of the app that is not out yet. What they draw does not reach you live, and what
  you draw does not reach them live." Her tab is the current one, so it is not stopped: she
  goes on drawing, and it is saved. On a board kept by a server that is so only until the
  other version has saved the board: then her next save is refused and her tab stops, with
  that last change on her screen alone.

That is of the live link. A drawing's stored copy — the online one, or the server's board — is
written by both and read by both, so what one drew can still reach the other by that way: when
the link has dropped and come back, when someone on her own version is there as she joins or
has put a big picture or a voice in the copy, and a few seconds after she joins a room of more
than eight others.

**What this does not cover on the public site**, which keeps each drawing in the browser and
has no server to refuse anything:

- _A tab opened before this existed_ never asks and never stops. It keeps everything the first
  version with a number keeps, so until a version adds something, the two draw together as
  before. From then on the newer tabs do not take what it draws, and say so; the old tab
  itself says nothing. Alone, or in the copy a share link opens, it still writes what it
  likes.
- _Two tabs of one browser_ share one copy of a drawing. The older one asks as she comes back
  to it, so what it could still write over the newer one's work is what she does in it before
  the site has answered, a fraction of a second on most networks. With no network there is no
  answer: it goes on editing.
- _A laptop and a tablet_ meet only through a shared drawing. In the live room the older one
  asks the site at once, and stops if the site has the newer version. If the two are never in
  the room together, it finds out as any tab does.
- _A version that is not out yet_ can write to a shared drawing's online copy. Someone who
  opens the link, or whose open tab reads the copy again as above, then gets what it drew,
  less whatever their own version does not know, and saves those shapes that way if they
  change them.
- _What a newer version drew while her tab was stopped_ is not always there after Reload: the
  drawing opens from her own browser. It is in the online copy, and comes when she is next in
  the room with someone who has it, or when her link drops and comes back.

Beyond Excalidraw, which has nothing of the kind: our own design, 2026-12-29, and 2026-12-30
for the version that is not out yet.

## A full room

The relay copies every frame to everyone, so a room's traffic grows with the square of the
people in it. Up to eight others, nothing is paced. Past that (`realtime/roomPacing.ts`):

- each person's cursor is sent less often the fuller the room is — 8 ms a head, 800 ms at
  most — and the glide is lengthened to match, so it still reads as moving;
- a join is answered with presence after a short random wait, once for every join that
  arrived meanwhile, and only three of those present bring the newcomer up to date;
- cursor moves reach the page once a frame, cursors off the screen are not drawn, and their
  shadows are dropped.

Edits are never paced: a patch goes out when it is made.

## Can it be fully automatic?

Everything but the sending. Hydrawn finds your computer's name and addresses, builds
the links with the room key in them, puts the best one first, opens the internet link on
a click, and shows a QR code. What it cannot do is make the link appear on your
colleague's screen by itself: a browser has no way to look around the network for
Hydrawn, so someone has to send them the link — or show them the QR code.

## Who can do what

|                                            | You, on this computer | Anyone with a link |
| ------------------------------------------ | :-------------------: | :----------------: |
| Open and edit the board the link points to |          yes          |        yes         |
| See the list of all boards                 |          yes          |         no         |
| Create or delete boards                    |          yes          |         no         |
| Open or close the internet link            |          yes          |         no         |

- **A link is a key.** Anyone who has it can open and edit that board — send it only to
  the people you want there.
- **Live changes are end-to-end encrypted.** The part of the link after `#room=` is the
  room key. Browsers never send what follows a `#` to a server, so the live link carries
  only sealed frames that neither Hydrawn's server nor Cloudflare can read. The
  saved board itself is stored readable, on your computer.
- **Nothing else is open.** Other computers reach port 5274 and nothing more: port 5273,
  the API and the database answer this computer only.

## When it does not work

**The link does not open on the other computer.** Try the other links, under **Other
links** — the address instead of the name, or the other way round. To see whether the
network is the problem, on that computer:

```sh
curl http://c2r19s1.42madrid.com:5274/healthz
```

(with your computer's name or address). `{"status":"ok"}`: the network is fine — check
the link was copied whole. If it hangs or is refused, something between the two computers
blocks it:

- they are on the Wi-Fi and your computer is on the wired network: at school the two are
  kept apart (see [On the same network](#on-the-same-network)), and many Wi-Fi networks
  also stop the devices on them from talking to each other. Nothing on your computer
  changes that — use **Share on the internet**, which goes around it;
- a firewall on the computer running Hydrawn. If you administer it:
  `sudo ufw allow 5274/tcp` (Ubuntu), or allow incoming connections for Docker (macOS).

**The first link is not the right one** — several networks, a VPN: find the right
address (`ip -4 addr` or `hostname -I` on Linux, `ipconfig getifaddr en0` on macOS) and
start with it:

```sh
make up LAN_IPS=192.168.1.20
```

**Port 5274 is taken:** `make up SHARE_PORT=5500`. The links follow.

**Share on the internet says it did not open:** the network blocks connections to
Cloudflare. The message says what happened; there is no way around it from here.

**The header says "Connection lost — reconnecting…":** the live link dropped. It
reconnects by itself, and nothing drawn in the meantime is lost on either side: once the
link is back, each side sends the other what it missed. A link that dies without closing
— a laptop lid shut, a network changed — is noticed within about fifteen seconds and
reopened. If it stays, check the stack is up: `docker compose ps`.

**A video or a frame's name was missing after reloading a board saved before this was
fixed:** the server used to drop an embed's address, a frame's name and what was inside a
frame. Open the board once in the browser that made it: its local copy still has them,
and they are put back and saved again.

**"Only the computer running Hydrawn can do that":** the home page, or deleting a
board, from another computer. That is on purpose — open boards from their links.

## How it works

```
 you, on this computer ── 127.0.0.1:5273 ──▶ gateway :80 ─┐
 the network ──────────── any address:5274 ─▶ gateway :81 ─┼─▶ web (the app)
 the internet ── Cloudflare ── tunnel ──────▶ gateway :82 ─┘   api (/v1, live websocket) ─▶ mongo
```

- **One origin.** The gateway (`docker/gateway/Caddyfile`) serves the app and its API
  together, so a page talks back to wherever it was opened from — `localhost`, the
  computer's name, an address, the tunnel's name — and one link works from all of them.
- **Who is asking is where they came in.** Each entrance tells the API who is on the
  other side, and guests are kept to the boards they have links to. Nothing in a request
  can change that: a door cannot be faked the way a header can.
- **The Share dialog asks the server where it can be reached** (`GET /v1/share`): the
  name and addresses `make up` found (`scripts/lan.sh`), and the internet link while it
  is open. Someone arriving from the internet is not told the network addresses.
- **Plain `http://` on the network is enough.** Browsers offer their built-in
  cryptography only to `https://` pages and `localhost`, so a colleague opening
  `http://c2r19s1.42madrid.com:5274` has none. The live link then uses the same
  encryption written in JavaScript (`@noble/ciphers`, `@noble/hashes`): same key, same
  sealed frames, so the two of you read each other either way.

Checked end to end on the real stack, in browsers driven through the dialog: the link
Share recommended opened on another browser over plain http by the computer's name, the
two drew together; **Share on the internet** gave a link in twelve seconds, a third
browser opened it at once and all three saw each other's shapes; **Stop** closed it.
`e2e/share.spec.ts` keeps what a browser spec can reach from coming back.

## While developing

`make dev` serves the app with hot reload on port 5373, reachable from the network too
(`http://10.12.19.1:5373`), but without the gateway: nobody's access is limited, and there
is no internet link. Use `make up` to work with someone else.
