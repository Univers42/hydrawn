# Several presentations on one board

A presentation is a set of frames. On a board with scenes, **New presentation…** proposes a name from the script. **Add scenes from a script…** adds to the current presentation. The engine lays those frames below everything on the board. A template with slides added to a board with scenes takes its template name, with a number if needed.

## Working with scenes

Select frames and choose **Put in a presentation…** from the canvas menu. If the selection contains only objects inside frames, the command acts on their frames. Pick a name or type a fresh one. On a named board the Scene panel, tablet popover and phone sheet also have **In the presentation**. A newly drawn frame starts unnamed. The button below the Scenes list adds it to the current presentation.

The Board tab and timeline show the current name and scene count. Pick another name there, or select a frame belonging to it. **Other scenes** holds the unnamed frames. Selecting one keeps the current presentation. The browser remembers the choice and a frame id per board. When a name disappears it follows the anchor frame, then falls back to the scene in view or the first presentation. A camera move alone never switches presentations.

The name menu can rename a presentation, select its frames or take them all out. Renaming onto an existing name requires **Join them**. Removing membership leaves every frame on the drawing. To name runs of unnamed scenes, use **Split the scenes into presentations…** in Find a command. Pick the first scene of each run, edit its proposed name and confirm once. An empty name leaves that run unnamed. One Undo reverses the split.

## Order and playback

Each presentation orders its live frames by path step, followed by unplaced frames in stacking order. Numbers start at one. Scenes moved together keep their relative order and join an existing presentation after its last scene. New names retain their frames’ existing steps. Copies retain their name and go last. Flipbook cels go immediately after their source. A paste from another drawing can join a presentation here by name.

Play, Present, the timeline, recordings and video downloads use the current scenes. While one plays, drawings held by frames of other presentations are blank. A drawing needed in two presentations must be unframed or copied. Earlier scenes in the same presentation remain visible unless their contents leave. The engine prepares only the next scene in this presentation. Presenting by hand keeps the entire drawing visible. Follow reaches any scene by id. Scene cards retain every scene’s words, the export picker offers every presentation and the voice storage total covers the board.

**As my scenes** measures the chosen presentation. Rate, paper and pen are shared by the drawing. Changing the hand can change every scene’s duration and where its voice falls.

## Decisions and limits

Format 5 adds one optional top-level `film` string on a frame. Membership comes from that name alone. It has no parent, colour, stored presentation id or separate record. The last scene leaving removes the presentation. Exact letters and accents distinguish stored names. The picker folds accents and capitals for search. New names fit 64 UTF-16 units on a character boundary. The presentation list uses a fixed English numeric collation with unnamed scenes last.

The engine writes assignments and renames in one undo step, including held and locked frames. Ordinary by-id edits respect locks. Each edited frame still merges separately. Simultaneous renames can leave a frame with the earlier name, which can be reassigned. Outside the format gate an older editor can drop names and combine the paths into one.

A plain board keeps its existing appearance at rest. The canvas label takes no pointer input and only appears when there is room beside the frame name. Numbers and labels use the engine’s painted scene boxes. There is no gesture to drag a scene between presentations, no inferred split boundary and no shortcut to change membership.
