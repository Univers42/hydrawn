# Groups

Confidence markers: **OBSERVED** (seen in the running reference), **VERIFIED** (read in
the pinned source _and_ observed), **INFERRED**, **IMPLEMENTATION DETAIL**, **UNKNOWN**.

Oracle pinned at `scripts/oracle-sha.txt`. Live observations taken on excalidraw.com,
2026-09-23, by dispatching pointer and keyboard events and reading `localStorage`.

## The model

**VERIFIED** — `groupIds: readonly GroupId[]` (`packages/element/src/types.ts@1118751f:73`). An
ordered array, **innermost → outermost**. The array _is_ the nesting; there is no separate
group entity, no tree, and no parent pointer. A group is just an id that several elements
happen to carry.

Observed directly. Three rectangles; group A+B, then group all three:

```
after grouping A+B      A [g1]        B [g1]        C []
after grouping all      A [g1, g2]    B [g1, g2]    C [g2]
```

The outer id is **appended**, and the inner one survives. An element joining only the
outer group carries only the outer id.

**VERIFIED** — `addToGroup` (`groups.ts@1118751f:311-326`) inserts the new id _before_
`editingGroupId` when one is set, and pushes to the end otherwise. So grouping while
inside a group nests inward; grouping at the top level wraps outward.

## The selection rule

**VERIFIED** — `selectGroupsFromGivenElements` (`groups.ts@1118751f:243-270`). This is the whole of
nested-group selection, and every other group behaviour falls out of it:

```
groupIds = element.groupIds                       // innermost → outermost
if (editingGroupId) {
  i = groupIds.indexOf(editingGroupId)
  if (i > -1) groupIds = groupIds.slice(0, i)     // only what is strictly INSIDE it
}
select( groupIds.length ? groupIds[last] : element )   // outermost of what remains
```

- No editing group → a click selects the **outermost** group.
- Editing group `G` → a click selects the outermost group still **inside** `G`, or the
  element itself when nothing is left.

## Descending and leaving

**VERIFIED** — double-click (`App.tsx@1118751f:7312-7336`): when a group is selected and the hit
element belongs to it, `editingGroupId` becomes that group and the hit element is
selected. The selection rule above then picks the next level in. Each double-click
descends exactly one level, to any depth. A label's hit is its shape's, as bound text is
never hit on its own there (`App.tsx@1118751f:6715-6739`), so a double-click on a grouped shape's
label steps in holding the shape, never the label alone (`DrawEngine::element_at`;
`ci_group_editing.rs` › a double click on a label steps in to its shape). The hover cursor
and the "held by" notice read a label the same way (`ci_hover.rs`, `ci_peers.rs`).

**VERIFIED** — leaving (`App.tsx@1118751f:9649-9658`): a press on an element _not_ in the edited
group clears `editingGroupId` and the selection.

**VERIFIED** — Escape steps out **one** level, into the group directly around, holding
it; only from the outermost does it let go (`actionDeselect.ts@1118751f:36-62`, `:72-111`).

**VERIFIED** — the edited group is a claim about the selection: it holds only while
something is held, all of it is inside, and the group still has two live members. The
oracle drops it on an empty selection (`App.tsx@1118751f:12897-12910`), a press outside it,
select-all (`actionSelectAll.ts@1118751f:49`) and once the group is gone (`delta.ts@1118751f:806-818`).
Here `set_selection` enforces it (`edit::keeps_editing`), and so do a peer's patch, a
loaded scene and the eraser (`revalidate_editing`), rather than each way out. A lasso
press is the one empty selection that keeps it, as the oracle's does
(`lasso/index.ts@1118751f:72-89`): the loop is resolved at that level on release.

**VERIFIED** — a click (press and release with no move) on a member of a
multi-selection narrows to that member's group at the current level; any move makes it
a drag and keeps everything (`drag.hasOccurred`, `App.tsx@1118751f:10926-10929`, `:12191-12198`).

**VERIFIED** — a shift-press on something already held changes nothing until the
release: a click then takes it out, a drag moves everything held, it included
(`App.tsx@1118751f:9664-9668`, `:12191-12268`). A shift-press on something not held adds it at
once, so it can be dragged in the same gesture.

**VERIFIED** — a press inside the selection's box picks the selection up, hit or hole:
a selected element is hit anywhere in its box and several in their common box
(`App.tsx@1118751f:6784-6808`, `:9791-9814`), and the cursor says so. A drag from there moves it;
a release with no drag was a click on nothing and lets go of it and of the edited group
(`App.tsx@1118751f:12352-12395`). A line or arrow edited by its points has no box, and so none to
press in (`hasBoundingBox`, `transformHandles.ts@1118751f:328-353`).

**VERIFIED** — deleting inside the edited group keeps it open holding its first member,
steps up a level once it is down to one, or leaves it holding the survivor
(`actionDeleteSelected.tsx@1118751f:130-204`). **IMPLEMENTATION DETAIL, deliberate divergence:**
only a member that is neither locked nor held by a peer is picked; the oracle takes the
first sibling whatever it is, which here would hand a locked element to the next Delete.

## Grouping and ungrouping

**OBSERVED** — **Ctrl+G on a selection that is already exactly one group does nothing.**
Pressed on a fully-grouped selection, the scene came back byte-identical: no new id, no
re-wrap. Excalidraw treats grouping an existing group as a no-op rather than as another
layer.

**VERIFIED** — Ctrl+Shift+G removes **only the selected level**
(`removeFromSelectedGroups`, `groups.ts@1118751f:327-330`). Observed:
`A [g1, g2] → [g1]`, `C [g2] → []`. Inner groups survive an outer ungroup.

## Wrap selection in frame

**VERIFIED** — `actionWrapSelectionInFrame` (`actionFrame.ts@1118751f:125-180`): a frame 16
round everything selected, what was selected put in it, the group stepped into left, and the
frame selected (`engine/arrange.rs` › `wrap_selection_in_frame`). It is a row of the
context menu under Group and a command of the palette, both by the oracle's name
(`menu.ts` › `WRAP_FRAME_LABEL`), and not offered with a frame selected.

Ours, on two points. The 16 is of what is being looked at, so a board gone deep gets a
margin and not a page; and what goes in is laid **under** its frame, one run in the stack, as
it is when a frame is drawn round it. The panel's own button for the same thing keeps the
thing selected ([`playback.md` › While a scene is played](playback.md#while-a-scene-is-played)).
`ci_frame.rs`, `animateRows.test.ts`, `menu.test.ts`, `commandPalette.test.ts`.

## Structure the operations keep

**VERIFIED** — a group is one run of the stack:

- grouping gathers the members directly under the topmost one, in one undo step
  (`actionGroup.tsx@1118751f:170-186`);
- z-order steps over a neighbouring group as one block, and inside an entered group
  moves only within it (`zindex.ts@1118751f:193-299`, `:431-541`);
- a copy made inside the edited group keeps that group and every level around it, with
  fresh ids only for the levels inside (`getNewGroupIdsForDuplication`,
  `groups.ts@1118751f:397-413`), and goes directly above the group. **IMPLEMENTATION DETAIL:** the
  oracle puts each copy directly above its own source (`duplicate.ts@1118751f:322-348`); above the
  group is the same run. Any other copy goes on top of the board, as before;
- a label carries its shape's groups — when grouped, and when made
  (`App.tsx@1118751f:7083`) — sits directly above its shape (`:7105-7110`), and moves and is
  stepped over with it (`zindex.ts@1118751f:48-51`, `:88-127`). A shape and its own label are
  one thing: they are not grouped with each other, and a group left holding one
  labelled shape is still that group (`actionGroup.tsx@1118751f:73-83`).

**VERIFIED** — a locked member travels with its group (move, resize, rotate, nudge,
align, distribute, flip), but is never picked up on its own; the oracle drags every
selected element and refuses only when all are locked (`App.tsx@1118751f:10907-10912`), and its
align, distribute and flip have no lock filter (flip: `resize.md` › Flip).

**VERIFIED** — align and distribute move groups, not elements
(`getSelectedElementsByGroup`, `groups.ts@1118751f:417-466`): each selected group is one block,
cut one level in when a single group is all that is selected, and at the edited group's
level while one is edited; a label rides with its shape. Distribute spaces the blocks
by equal gaps and, when they overlap too much for any gap, spaces their centres between
the two blocks at the ends, which stay (`distribute.ts@1118751f:46-100`). Align needs two blocks,
distribute three, and neither is offered while a frame is selected
(`actionAlign.tsx@1118751f:50-51`, `actionDistribute.tsx@1118751f:43-44`). The inspector asks the engine
(`canAlign`, `canDistribute`) rather than counting elements, and asks again on every
scene change, since ungroup, lock, undo or a peer's edit changes the blocks under the
same selection: two grouped elements and a third beside them are two blocks, so align
is offered and distribute is not.

**VERIFIED** — frames: a group joins or leaves a frame whole, when any one of it is over the
frame the pointer is in (`frame.ts@1118751f:857-908`); deleting a frame keeps its
children, out of any frame, and selects them (`actionDeleteSelected.tsx@1118751f:115-122`);
grouping across a frame's edge takes the group out (`actionGroup.tsx@1118751f:138-150`). Align,
distribute, flip, lock, the arrow keys, a resize, a turn, and a size or an angle that is typed
leave membership alone, as the oracle's do outside a drag (`frame.ts@1118751f:845-855`): what
sticks out after one is cut off at the edge. A child a peer holds stays put when its frame moves.

**VERIFIED** — **the pointer says which frame, and overlap says whether a thing is in it.** What
is selected and dragged is judged where it is let go of (`landing_at`, `settle_drag`,
`engine/membership.rs`; `App.tsx@1118751f:11988-12082`, `frame.ts@1118751f:697-744`):

- the frame is the topmost unlocked one with the pointer in it, its edge included
  (`frame_to_join`; `getTopLayerFrameAtSceneCoords`, `App.tsx@1118751f:7643-7720`). When something
  else is under the pointer and above that frame, the frame is the one everything dragged is
  already in, or else the one that thing is in, if the pointer is in it, and otherwise none;
- what is inside it, across its edge or round it is in it, and cut off at its edge. All else that
  is dragged is in no frame, also what lies wholly inside a frame the pointer is not in;
- something crosses an edge when some of it is outside and some strictly inside. Touching the
  edge from outside, or running along it, is outside (`element_intersects_frame`);
- with a frame among what is dragged, nothing joins one (`App.tsx@1118751f:10915-10925`);
- an arrow the drag only re-routed is not judged, and keeps its frame.

The same answer is asked for at each move and shown before the release: the drag is cut as it
will be, and the frame is marked ([`rendering.md`](rendering.md)). A peer is sent it too, in the
frame and the groups it would be let go of in (`gesture_elements`). A frame a peer is moving counts
where they have it at that moment, which is where it is seen, and so does what they move over a
frame or off it (`element_at`): it covers the frame where it is seen. A drag ended by Escape, or by a
release nobody saw, is judged as one let go of: of the frames there are by then, where the pointer
was last seen, so a frame a peer has deleted, locked or moved away since takes nothing.

A group is in one frame, so one of it that a peer holds is given the frame with the rest, though it
does not move. Each screen shows it so before the release: the dragger does not send what is
someone else's, and who is sent the rest works out the frame of the group from it
(`frames_peers_give`). The peer may let go of it with the frame it had before; the merge rule then keeps
one of the two, and the next drag of the group settles it.

**VERIFIED** — a line whose **point** is dragged stays in its frame while it overlaps it. Clear of
it, the line leaves the frame and its groups; it never joins one that way
(`let_go_of_a_line`; `App.tsx@1118751f:11955-11987`).

An unrelated click never rewrites membership elsewhere, so a child aligned out of its frame stays
that frame's until it is itself dragged. What a commit creates — drawn, typed, pasted, duplicated, dropped in — is judged where it lands, as
the oracle gives a new element the frame it is created in (`App.tsx@1118751f:10451-10474`,
`App.duplicate.ts@1118751f:124-135`); a pasted or duplicated frame adopts nothing it lands on.
What is made **in** a group that is there is not judged, nor is that group: a copy made inside an
entered group is in the frame of what it is a copy of
(`actionDuplicateSelection.tsx@1118751f:60-82`), and a label has no frame of its own
(`App.tsx@1118751f:7060-7112`). A
copied or duplicated frame takes its own children with it, so the copy is a frame with
copies in it (`includeElementsInFrames`, `selection.ts@1118751f:196-209`), those that stick out
of it too (`frame.ts@1118751f:50-73`). Paint and a trace are in the frame of the shape or the
picture they are made from (`App.bucketFill.ts@1118751f:225-231`).

**VERIFIED** — a frame settles what **it** holds, and no other frame's, when it is drawn or
changes size, by hand or by number (`settle_frame`; `App.tsx@1118751f:11920-11933`,
`:12096-12117`, `Stats/Dimension.tsx@1118751f:200-216`):

- it **keeps** each child still inside it, across its edge or round it, and cuts off what
  sticks out; one it no longer touches is let go (`frame.ts@1118751f:283-377`). A group is kept
  whole while one of its members crosses the frame or is round it, or all of them that are not
  locked are in it. With one inside, one wholly out and none across, the whole group is let go;
- it **takes in** what is wholly inside it with half its stroke round it, is not locked and is
  in no frame (`frame.ts@1118751f:93-104`, `bounds.ts@1118751f:1339-1348`), a group only whole. A
  thing in another frame stays there, whichever of the two is on top.

A frame **moved** carries its children and judges nothing: it lets go of nobody that sticks out
of it, and picks up nothing it is set down on (`App.tsx@1118751f:10915-10925`,
`dragElements.ts@1118751f:70-87`). Pinned by `ci_frame.rs` › "what a frame keeps, takes in and
leaves alone", `ci_group_locks_frames.rs` › "What a frame keeps and takes in of a group" and
`e2e/frameMembership.spec.ts`; what is dragged by `ci_frame.rs` too.

**VERIFIED** — part of the edited group dragged into or out of a frame leaves that
group, and the edited group is let go (`updateGroupIdsAfterEditingGroup`,
`App.tsx@1118751f:12001-12068`). It joins the frame under the pointer whether it overlaps it or not
(`frame.ts@1118751f:872-884`). Moved about in the frame it is in, it stays in the group. Each moved
member keeps only the groups inside the edited one, so a group nested in it and dragged whole
keeps its own id; a group left with one member dissolves. A label goes with its shape, and a
member a peer holds keeps its groups.

## Where we diverge, and why

|                   | oracle               | ours                                             |
| ----------------- | -------------------- | ------------------------------------------------ |
| model             | `groupIds: string[]` | `group_ids: Vec<String>`, same order and meaning |
| Ctrl+G on a group | no-op                | **toggles**: ungroups one level                  |
| Ctrl+Shift+G      | ungroup one level    | same                                             |
| shift-marquee out | keeps the group      | leaves it and takes whole top-level groups       |
| frame membership  | pointer + overlap    | dragged, resized or drawn frame: the same; drawn |
|                   |                      | in: containment, until ported                    |
| child of a locked | leaves on any drag   | stays while the pointer is in the frame and it   |
| frame, dragged    |                      | overlaps it                                      |
| a locked frame    | moves with the rest, | stays, and what is dragged beside it is judged   |
| selected as well  | and nothing joins    | as without it                                    |
| a point exactly   | crosses nothing: not | crosses, when the path goes on inside            |
| on a frame's edge | cut, and let go      |                                                  |
| Escape in a drag  | the whole group is   | the drag goes on of the part, which alone is     |
| in a group        | dragged from then on | judged, as part of that group                    |
| a PNG made while  | cut by the frame     | cut by the frame each thing is stored in, as the |
| dragging          | under the pointer    | SVG is there (`staticSvgScene.ts@1118751f:86`)   |
| edited part moved | leaves the group     | stays in the group                               |
| in its own frame  |                      |                                                  |
| grouped member    | hidden; one that is  | hidden while some of its group is over the       |
| wholly out        | dragged, as ours     | frame; painted whole when none is                |
| locked in a group | a drawn frame leaves | the group comes in whole, as into a frame that   |
| wholly inside     | it out: group split  | is resized (`frame.ts@1118751f:351-373`)         |
| locked child of a | let go, though       | kept                                             |
| resized frame     | wholly inside it     |                                                  |
| child wholly out  | cannot be clicked    | painted whole, and clicked                       |
| of its frame      |                      |                                                  |
| what a frame      | the eraser takes it  | out of the eraser's reach, as of a click's       |
| hides             |                      |                                                  |
| a label for what  | goes into the hidden | not made: a double click there starts a free     |
| a frame hides     | shape                | text                                             |
| child a peer      | no holds             | let go when its frame moves clear of it          |
| holds             |                      |                                                  |
| edited part moved | clears lone groups   | dissolves only the groups the move left alone    |
| into a frame      | board-wide           |                                                  |
| its labels        | stay in the group    | leave with their shapes                          |
| label of a line   | stays in the line's  | leaves them with the line                        |
| dragged clear by  | groups               |                                                  |
| a point           |                      |                                                  |
| align boxes       | rotated bounds       | unrotated bounds (`scene_bounds`)                |

The Ctrl+G divergence is deliberate and requested. The oracle's no-op leaves the key with
no inverse, so there is no way out of a group with the key you reached for; making it a
toggle costs nothing and makes it self-undoing. Ctrl+Shift+G still matches the oracle, so
nothing is lost.

What a frame hides is out of reach (`frame_hiding`, the painter's own answer but for an embed).
The oracle's click does not find a thing outside its frame either (`App.tsx@1118751f:6738-6757`),
an embed excepted there as here: its page is over the canvas and is seen whole
([`rendering.md`](rendering.md)). But its eraser does (`eraser/index.ts@1118751f:101-103`): a sweep
over bare paper past a frame's edge deletes what nobody could see there. Here it takes nothing, and
a stroke cut at the edge does not leave its hidden end in sight ([`eraser.md`](eraser.md)). The
one thing out there that **is** seen, a child of no group wholly outside its frame, is painted
whole in both; the oracle's click never finds it, so it could not be picked up by hand
again, and here it is found. So is a group none of which is over its frame. While one of it
is, a member wholly outside is out of sight and out of reach, as in the oracle.

The oracle's double click finds no hidden text either (`App.tsx@1118751f:6588-6600`), but does put a label into a hidden shape (`getTextBindableContainerAtPosition`, `:6831-6870`); a label
is cut off with its shape, so words typed on bare paper would go out of sight as the editor
closed. Here they are a free text.

A child whose **box** is round a frame that is made smaller stays its child, an open line too,
though none of it may be left in sight. That is the oracle's rule and not a divergence
(`isElementContainingFrame`, `frame.ts@1118751f:106-116`, read by `getElementsInResizingFrame` at
`:293-297` and by the clip at `:926-936`): a diagonal past the corner of the frame is cut off
whole, and is there again when the frame grows back.

A locked frame takes nothing, in both. The oracle also lets go of its own unlocked child at the
first drag, since it asks only unlocked frames (`App.tsx@1118751f:7656-7664`). Here what is drawn in
a locked scene belongs to it, and a nudge would take it out of the film: for its own children a
locked frame counts as any other, an unlocked frame above it still being the one that takes.

The oracle asks each run of a path whether it crosses a side of the frame, the ends of both left
out (`segmentsIntersectAt`, `math/src/segment.ts@1118751f:88-100`). With a point exactly on the
edge the two runs that meet there cross nothing, and the line is in no frame and is not cut. A
curve is sampled at points nobody chose, and a grid puts chosen ones there: a box as high as the
frame, sticking out of one side, has every side along an edge or ending on one.

Escape in an entered group steps out of it and selects all of it (`actionDeselect.ts@1118751f:72-111`).
With a drag of one part going on, the oracle's next move drags what is selected by then, so the rest
jumps to join it. Here the rest stays, and since nobody moved it, it is given no frame.

A child someone else holds stays where they have it when its frame moves. Once the frame is
clear of it, and of all its group, it is let go: a member of a frame that is elsewhere would
jump with that frame's next move. The arrow keys judge nothing, in both.

A locked thing wholly inside a frame that is resized is let go there because the box selection
the oracle reads the frame's content from skips what is locked (`selection.ts@1118751f:33-34`).
Nobody asks for that by making a frame larger, so here it is kept.

The oracle keeps the edited group when a shift-marquee reaches outside it
(`App.tsx@1118751f:11339-11353`), which holds part of that group beside whole groups outside it —
the state Ctrl+G turns into groups that overlap instead of nesting. A selection that holds every
member of its top-level group is a whole group joining a frame, also inside an entered group,
and keeps its groups.

The oracle takes a moved part out of its group on any drag that ends in a frame, its own
included (`App.tsx@1118751f:11999-12069`). To set one thing of a group a little to the left in its
scene would break the group up, so here that takes a change of frame.

When part of the edited group leaves, the oracle strips every group id from any element
whose outermost group has fewer than two members anywhere on the board. Here only the
groups that move emptied are dissolved: a lone group elsewhere is someone else's state,
and rewriting it would stamp and send elements the gesture never touched. The oracle
also hands that surgery the selection without its labels (`App.tsx@1118751f:12009`), so a
label stays in the group its shape left and keeps it alive; here it leaves with its
shape, as every other group operation takes it.

Align measures unrotated boxes, where the oracle measures a rotated element by the box
round what it covers — older than this work, and shared with every other `scene_bounds`
caller.

## Mental model (§4 of `prompts.md`)

- **State** — `group_ids` on each element (the document); `editing_group_id` on the engine
  (the session). The first is serialized, the second is not: which group you have stepped
  into is a property of _your_ view, not of the drawing.
- **Inputs** — click, shift-click, double-click, Escape, Ctrl+G, Ctrl+Shift+G.
- **Transformations** — the five-line rule above, in one function, used by both click
  selection and group expansion so the two cannot drift.
- **Derived** — which ids are "selected groups" is derived from the selected elements
  every time; never stored. **IMPLEMENTATION DETAIL:** Excalidraw _does_ store
  `selectedGroupIds` on `appState` and memoizes the derivation. We derive on demand — the
  invariant it preserves (selection and group membership never disagree) is cheaper to
  keep by not having a second copy.
- **Rendering** — members of the edited group need to look different from a plain
  selection, or there is no way to see which level you are on.
- **Invalidation** — any selection change repaints; there are no dirty regions here.
- **Persistence** — `groupIds` goes in the file; `editingGroupId` does not.
- **Performance** — the rule is O(depth) per element, and depth is tiny. Group expansion
  is a scene scan, which is the same cost as every other selection operation here.

## Open

**Not done** — a shift-press on an unselected element inside the selection's box adds it
at once, where the oracle waits for the release (`App.tsx@1118751f:9664-9668`). Z-order is
frame-aware now: `zorder.md`.
