# The device checklist

One page a person runs **on her own tablet and phone** at the end of each round. The test
suite cannot: it runs Chromium and WebKit in a headless Linux image, which have no pencil,
no real microphone, no hardware encoder, and none of a phone's rules about memory and
sleeping tabs. Write the answers under each line; a "no" is a finding, not a failure of
the person.

Device, browser and version: …………………………………… Date: ……………

## 1. `/bench`

1. Open the site's `/bench`. Copy the results (the button under the measurements) and
   paste them here.
2. What do the sentences under **A video made here** say? Do they agree with what the
   Download step then offers, on a drawing with a voice on it?
3. In **Six scenes of pictures played**: is "pictures shown as an empty box" 0, and the
   longest wait for a frame under a tenth of a second?

## 2. A heavy board

4. Open the heaviest board you have. Touch nothing for ten seconds. Did the page stop —
   a stuck spinner, a pinch that does nothing?
5. Press Play in the Board panel. Does the first scene start at once? Does any picture
   show as an empty grey box, even for a blink? Does the film end when the last scene's
   time is up? Then open the board again, press Present at once and step through it with
   the arrows: any grey box?
6. Go back to the gallery. Is the board's small picture the whole board, with no grey
   boxes in it?

## 3. A scene's time

7. Select a scene, type `0.12` in **Stays for**, tap elsewhere, select it again. Does it
   read 0.12?

## 4. Export

8. Export a video of a minute or more, and leave the device alone: no touching, screen
   brightness as usual. Does it finish? Did the screen stay on?
9. Open the file on this device. Does it play?

## 5. A voice

The image's WebKit has no `MediaRecorder` at all, and its Firefox never starts an
`AudioContext`, so nothing below can be checked in either: do it in Safari and in Firefox
as well as in Chrome.

- Record a sentence on a scene (Board panel › Voice › Record, then Stop and keep). Does the
  browser ask for the microphone once, does the bar show the sentence and the level move
  while you speak, and does Listen play it back at a level like any other sound?
- Lock the device or switch apps while a take runs. Is the take kept, or lost with a
  sentence saying so?
- **Across browsers** (this decides whether takes must be re-encoded to one format): a
  take recorded in Safari on an iPhone or iPad — is it heard in Chrome on a laptop, and
  one recorded in Chrome heard in that Safari? Share the drawing and open the link on the
  other device.
- Bring in a voice memo from the device's own files. Is it taken, and is the scene as long
  as it?

### The file she posts

No machine here can say this: a container is right by its standard and refused by an app.
Make a vertical video of two scenes with a voice on each (New video… from two sentences),
press Download, and write down the format it gave and what it said.

- Does the file open and play **with sound** in the device's own player? In time: does each
  sentence begin with its scene, the last as the first?
- Send it in two chat apps and put it on one video site. Taken, and with its sound?
- **In Safari 26, on a Mac, an iPhone and an iPad**: is it an MP4, does it get past the
  first few pictures, and is the voice heard? Its engine on a Mac made none until
  2026-12-30, and the phone's encoders have been tried by nobody.
- In Safari before 26, and Firefox on Linux: does it say that this browser puts no sound in
  such a file, and does "Record it with your voice" give one that has it?
- Make three scenes, a voice on the first and the last, and press **Record the video**. In
  the file, does the last voice begin with the last scene, or straight after the first
  voice? Chrome's MP4 had it early until a silence was kept under the voices; Safari's
  recorder, which writes MP4 too, has not been listened to.
- On an iPhone or iPad: where did the file go, and how many presses is it to post it?

## 6. A phone as the remote

On a computer plugged into the projector: main menu › **Present from your phone**
(`remote.md`). An iPhone and an Android phone, each.

- Does the phone's own camera read the code from where the speaker stands? From how far?
- Go through ten slides without looking at the phone. Did the thumb ever miss Next? Does it
  vibrate when the slide changes?
- Leave it two minutes on one slide. Is the phone's screen still on, and the projector's?
- Lock the phone, wait a minute, unlock it. How long before Next works again, with no scan?
- Take a call, or open another app, and come back. The same question.
- Put the phone in airplane mode, press Next three times, and take it out. Did any slide move
  that should not have?
- Scan with a private window. Does reloading the phone's page keep it the remote?

## 7. What only a hand can tell

10. Draw with the pencil or a finger for a minute on the heavy board. Does the line keep
    up?
11. Rotate the device mid-drawing. Is anything lost or off screen?

## What the WebKit run found, and what it cannot tell

`E2E_BROWSER=webkit` runs a spec in the Playwright image's WebKit
(`docs/reference/browser-tests.md` › "WebKit"). Run on 2026-12-29 over
`e2e/mobile.spec.ts`, `e2e/tablet.spec.ts` and `e2e/bench.spec.ts`: **37 passed, 6
failed**, and all six for one reason that is the test rig's and not the app's — they send
touches through Chromium's devtools session (`browserContext.newCDPSession`), which WebKit
does not have. Every test that taps and reads the layout passed: the bars inside the
screen, the sheets, the Animate and Scene rows, the menus at 360 and 390 wide, every
tablet size, and `/bench`, which ran its measurements there.

What `/bench` said in that WebKit, for comparison with a real device: H.264, AAC, VP9, VP8
and Opus encoders yes; **no** live recorder format at all (`MediaRecorder`); no
`requestIdleCallback` (so the gallery's picture takes its short steps on a timer there);
a wake lock yes. In the image's Chromium: H.264 **yes**, AAC no, VP9, VP8, Opus yes, every
recorder format yes.

What it cannot tell, and why this page exists: it is the engine Safari is built on,
running on Linux. No pencil, no real microphone, no hardware encoder ("yes" there is a
software one), none of iOS's limits on memory or on a tab left in the background, and
none of its rules about what a page may do before a tap. The six touch tests — a pinch, a
two-finger pan, a quick drag then a tap, a joint placed by a tap — are exactly the ones a
person has to do by hand on the device: lines 10 and 11 above, and a pinch.
