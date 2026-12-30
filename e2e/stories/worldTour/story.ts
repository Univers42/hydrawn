import {
  bows,
  cheers,
  lifted,
  mia,
  nods,
  pip,
  points,
  speaks,
  walks,
  waves,
  type Mia,
  type Pip,
} from "./cast.ts";
import { INK, Pen, scene, type Entrance, type Motion, type Pt, type StoryElement } from "./pen.ts";

/**
 * "Mia & Pip go around the world": a story in seven scenes, drawn by a script.
 *
 * **Cut the way the series it is modelled on is cut** (`docs/reference/stories.md` › "What
 * the episode does"): a scene is a small vignette in the middle of a white page; each
 * drawing in it — a tower, a girl, a bird — arrives as one thing, in about half a second;
 * what is written is a keyword and a word or two of speech; and once it is built the scene
 * is held, because the holding is where a story is told.
 *
 * One big sheet. The first scene is the whole of it — a title and the route — each country
 * is a scene somewhere on the sheet that the camera flies to, and the last pulls back to
 * show every stop drawn. A scene that has not been reached is blank paper while the story
 * plays, so the sheet fills as the journey goes.
 *
 * The order things are drawn in here is the order they are drawn in on screen, and each
 * `together` is one entrance.
 *
 * **And a scene that is held is alive** (`docs/reference/motion.md`): the bird bobs and
 * flaps, a cloud drifts, the sea moves like water, the two of them dance in Brazil. And
 * drawing is not the only way to arrive: in Egypt the great pyramid is built, stone by
 * stone from the ground up. All of it is a word on an element — where a thing is at a
 * moment is the engine's.
 *
 * **And things happen once** (`docs/reference/rig.md`): at home Mia raises her arm to wave
 * and it stays up, in France she points at the top of the tower, in Egypt Pip's head
 * follows the pyramid up and lands on its cap as the cap does, in Japan she walks in
 * through the gate to her mark, bows and comes back. Each is an act — a time and a turn — on one part of a figure whose parts are pinned
 * to one another (`cast.ts`), and a mouth talks while its bubble is written and for a
 * while after.
 */

const SLOW = { speed: "slow" } as const;
/** Starts with what is before it: the sky comes in while the tower is drawn. */
const WITH = { with: true } as const;
const POP = { kind: "pop" } as const;
const POP_WITH = { kind: "pop", with: true } as const;
/** Raised from below, piece by piece, slowly enough to see each stone go on. */
const BUILD = { kind: "build", speed: "slow" } as const;
/** One after another on a beat, each simply there: a list being told off. */
const COUNTED = { kind: "pieces", speed: "slow" } as const;
const DROP = { kind: "drop" } as const;
const DROP_WITH = { kind: "drop", with: true } as const;
/** Uncovered by a scribble, as a scratch card is. */
const SCRATCH = { kind: "scratch" } as const;
/** Water. */
const WAVE: Motion = { kind: "wave" };

/** A scene's size: sixteen by nine. */
const WIDE = 1280;
const TALL = 720;
/** Where the ground is in a scene. */
const GROUND = 592;
/** A vignette: the drawing at two thirds of the page, about a point a little above its middle. */
const VIGNETTE = { about: [WIDE / 2, 400] as Pt, by: 0.66 };
/** How long a finished scene is held. */
const HOLD = 2400;

/**
 * When somebody speaks, in milliseconds after they arrived: their bubble is the next thing
 * drawn, so their mouth opens as it starts to be. Mia stops when it is Pip's turn; Pip,
 * who has the last word, goes on into the hold.
 */
const SAYS = { from: 100, mia: 1250, pip: 1900 } as const;

/**
 * The sheet is well to the right of where a board opens, and the cover is where it opens:
 * a board shows its top-left corner at 100% until somebody moves it, and at 100% a sheet
 * made to be seen whole is a corner of blank paper. The gap is wider than the margin any
 * screen leaves beside a sheet it fits, so the cover is never in the film.
 */
const SHEET = { x: 3000, y: 0, width: 6400, height: 3600 };
const STOPS = {
  home: { x: SHEET.x + 520, y: 1560 },
  france: { x: SHEET.x + 2320, y: 420 },
  egypt: { x: SHEET.x + 4560, y: 940 },
  japan: { x: SHEET.x + 4620, y: 2560 },
  brazil: { x: SHEET.x + 2280, y: 2820 },
} as const;

type Stop = keyof typeof STOPS;

/** A country's scene: what is drawn in it, and the two of them as they are there. */
interface Visit {
  elements: StoryElement[];
  her: Mia;
  bird: Pip;
  /** The bubble each of them speaks in. */
  said: { her: StoryElement; bird: StoryElement };
}

/** A country's page: a pen whose drawing is a vignette in the middle of it. */
const page = (stop: Stop, seed: number) =>
  new Pen(stop, STOPS[stop].x, STOPS[stop].y, seed, VIGNETTE);

/**
 * The ground: a patch of its colour, and the line of the horizon over it. A soft patch —
 * its top goes where the horizon goes and its corners are round, as a marker leaves them.
 */
function ground(pen: Pen, colour: string): void {
  pen.together("ground", () => {
    pen.patch(
      [
        [14, GROUND + 2],
        [380, GROUND - 5],
        [860, GROUND + 3],
        [WIDE - 14, GROUND - 4],
        [WIDE - 14, TALL - 14],
        [860, TALL - 8],
        [380, TALL - 12],
        [14, TALL - 14],
      ],
      44,
      colour,
    );
    pen.line([
      [14, GROUND + 2],
      [380, GROUND - 5],
      [860, GROUND + 3],
      [WIDE - 14, GROUND - 4],
    ]);
  });
}

/** The sun, disc and rays: it pulses as one, about its middle. */
function sun(pen: Pen, cx: number, cy: number, radius: number, colour: string): void {
  pen.together(
    "sun",
    () => {
      pen.round(cx, cy, radius, radius, { fill: colour });
      for (let ray = 0; ray < 8; ray += 1) {
        const angle = (ray / 8) * Math.PI * 2 + 0.2;
        pen.line(
          [
            [cx + Math.cos(angle) * (radius + 14), cy + Math.sin(angle) * (radius + 14)],
            [cx + Math.cos(angle) * (radius + 40), cy + Math.sin(angle) * (radius + 40)],
          ],
          { stroke: "#f59f00" },
        );
      }
    },
    WITH,
    { kind: "pulse", amount: "big" },
  );
}

/** A cloud, which drifts. `motion` so that two in one sky do not go as one. */
function cloud(pen: Pen, x: number, y: number, motion: Motion): void {
  pen.shape(
    [
      [x, y + 30],
      [x + 22, y + 4],
      [x + 58, y - 8],
      [x + 92, y + 6],
      [x + 126, y + 2],
      [x + 150, y + 28],
      [x + 122, y + 48],
      [x + 30, y + 50],
    ],
    { fill: "#f1f3f5", width: 3, motion },
  );
}

/**
 * A palm. The whole of it sways about its foot, and each leaf swings from the top of the
 * trunk — a swing and not a sway of its own, which would turn the leaf about the bottom of
 * its own box and off the trunk it grows from.
 */
function palm(pen: Pen, x: number): void {
  pen.together(
    "palm",
    () => {
      pen.line(
        [
          [x, GROUND],
          [x + 14, GROUND - 90],
          [x + 6, GROUND - 190],
        ],
        { stroke: "#8d5524", width: 12 },
      );
      const top: Pt = [x + 6, GROUND - 190];
      const leaves: Pt[] = [
        [-110, 10],
        [-80, -60],
        [0, -90],
        [84, -56],
        [112, 16],
      ];
      leaves.forEach(([dx, dy]) => {
        pen.shape(
          [
            top,
            [top[0] + dx * 0.5, top[1] + dy - 26],
            [top[0] + dx, top[1] + dy],
            [top[0] + dx * 0.45, top[1] + dy * 0.4 + 4],
          ],
          { fill: "#51cf66", width: 3, motion: { kind: "swing", speed: "slow", amount: "small" } },
        );
      });
    },
    WITH,
    { kind: "sway", amount: "small" },
  );
}

/**
 * A star, drawn: five points, coloured in. Drawn and not typed — a star is not a letter of
 * the hand-written face, and a glyph borrowed from whatever font the machine has is a
 * different width on every machine.
 */
function star(pen: Pen, cx: number, cy: number, radius: number, enter: Entrance): void {
  const points: Pt[] = [];
  for (let corner = 0; corner < 10; corner += 1) {
    const angle = -Math.PI / 2 + (corner * Math.PI) / 5;
    const reach = corner % 2 === 0 ? radius : radius * 0.42;
    points.push([cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach]);
  }
  pen.shape(points, { fill: "#ffd43b", stroke: "#f59f00", width: 3, sharp: true, enter });
}

/** A note of music, drawn: its head, its stem and its flag, as one thing that bobs. */
function note(pen: Pen, x: number, y: number, enter: Entrance): void {
  const ink = "#ae3ec9";
  pen.together(
    "note",
    () => {
      pen.round(x, y, 9, 7, { fill: ink, stroke: ink, width: 2 });
      pen.line(
        [
          [x + 8, y - 2],
          [x + 8, y - 34],
        ],
        { stroke: ink, width: 3 },
      );
      pen.line(
        [
          [x + 8, y - 34],
          [x + 20, y - 28],
          [x + 22, y - 18],
        ],
        { stroke: ink, width: 3 },
      );
    },
    enter,
    { kind: "bob", amount: "big" },
  );
}

/** Scene 1 — the whole sheet: the title, and the way round. */
function world(): StoryElement[] {
  // Everything on the sheet is placed where it is on the board: the stops are.
  const pen = new Pen("world", 0, 0, 11);
  const centre = SHEET.x + SHEET.width / 2;
  pen.write(centre, 1420, "Mia & Pip", 300, { align: "center", stroke: "#e03131" });
  pen.write(centre, 1820, "go around the world", 150, {
    align: "center",
    enter: { kind: "fade" },
  });
  // The route, from home and back to it: a dashed line from the edge of one stop to the
  // edge of the next, so it never runs under a scene. One drawing, drawn slowly.
  const edge = (stop: Stop, fx: number, fy: number): Pt => [
    STOPS[stop].x + WIDE * fx,
    STOPS[stop].y + TALL * fy,
  ];
  const legs: Pt[][] = [
    [edge("home", 0.7, -0.08), [SHEET.x + 1700, 1000], edge("france", -0.04, 0.6)],
    [edge("france", 1.04, 0.4), [SHEET.x + 4000, 560], edge("egypt", 0.2, -0.3)],
    [edge("egypt", 0.8, 1.08), [SHEET.x + 5560, 2100], edge("japan", 0.7, -0.3)],
    [edge("japan", -0.04, 0.7), [SHEET.x + 4000, 3360], edge("brazil", 1.04, 0.6)],
    [edge("brazil", -0.04, 0.5), [SHEET.x + 1300, 3060], edge("home", 0.4, 1.08)],
  ];
  pen.together("route", () => {
    legs.forEach((leg, index) =>
      pen.route(leg, { stroke: "#868e96", width: 22, ...(index === 0 ? { enter: SLOW } : {}) }),
    );
  });
  // A name over each stop, cut in one at a beat: one, two, three, four, five, in the order
  // the two of them go there. Well above it: the camera fits a scene with what is round it
  // dimmed in the margins, and on a window taller than the scene a name just over the frame
  // was in the film as a caption nobody wrote.
  const NAME_ABOVE = 400;
  const names: [Stop, string][] = [
    ["home", "1. Home"],
    ["france", "2. France"],
    ["egypt", "3. Egypt"],
    ["japan", "4. Japan"],
    ["brazil", "5. Brazil"],
  ];
  pen.together(
    "names",
    () => {
      for (const [stop, name] of names) {
        pen.write(STOPS[stop].x + 20, STOPS[stop].y - NAME_ABOVE, name, 110, { stroke: "#1971c2" });
      }
    },
    COUNTED,
  );
  return pen.elements;
}

/** Scene 2 — home: a house, a suitcase, and an idea. */
function home(): Visit {
  const pen = page("home", 22);
  ground(pen, "#d8f5a2");
  pen.together("house", () => {
    pen.shape(
      [
        [120, GROUND],
        [120, 390],
        [400, 390],
        [400, GROUND],
      ],
      { fill: "#ffe8cc", sharp: true },
    );
    pen.shape(
      [
        [92, 394],
        [260, 262],
        [428, 394],
      ],
      { fill: "#e03131", sharp: true },
    );
    pen.shape(
      [
        [228, GROUND],
        [228, 474],
        [292, 474],
        [292, GROUND],
      ],
      { fill: "#8d5524", sharp: true },
    );
    pen.dot(280, 536, 4);
    pen.shape(
      [
        [316, 432],
        [372, 432],
        [372, 486],
        [316, 486],
      ],
      { fill: "#a5d8ff", sharp: true, width: 3 },
    );
    pen.line(
      [
        [344, 432],
        [344, 486],
      ],
      { width: 3 },
    );
    pen.line(
      [
        [316, 459],
        [372, 459],
      ],
      { width: 3 },
    );
  });
  sun(pen, 1130, 150, 52, "#ffd43b");
  // A suitcase, packed.
  pen.together("suitcase", () => {
    pen.shape(
      [
        [470, GROUND],
        [470, 520],
        [560, 520],
        [560, GROUND],
      ],
      { fill: "#74c0fc", sharp: true },
    );
    pen.line([
      [496, 520],
      [500, 500],
      [530, 500],
      [534, 520],
    ]);
  });
  pen.tag(120, 150, "Home", 40);
  // She raises her arm to wave as she says it, and it stays up, the hand waving.
  const her = mia(pen, 700, GROUND, 1, { speaking: true, waving: true });
  waves(pen, her, 150);
  const spoken = pen.say(560, 150, "Let's see\nthe world!", [700, 324], { size: 30 });
  speaks(pen, her, SAYS.from, SAYS.mia);
  // And Pip answers, with a nod for each half of it.
  const bird = pip(pen, 960, GROUND, -1, { speaking: true });
  const chirped = pen.say(900, 340, "Chirp!", [946, 462], { size: 30 });
  speaks(pen, bird, SAYS.from, SAYS.pip);
  pen.acts(bird.head, nods(bird, 250));
  return { elements: pen.elements, her, bird, said: { her: spoken, bird: chirped } };
}

/** The top of the tower, where its mast ends: what Mia points at. */
export const TOWER_TOP: Pt = [330, 66];

/**
 * The two turns of Mia's arm that point it at `TOWER_TOP`: her upper arm's, and her
 * forearm's on it. **The engine's**, from "Reach for…" at that place (`reachActAt`), and
 * written here as a person's panel would hold them. `worldTour.spec.ts` asks the engine
 * for them again and fails when these are not its answer.
 */
export const POINTS_AT_THE_TOP = [107.6, 36.8] as const;

/** Scene 3 — France: the Eiffel Tower. */
function france(): Visit {
  const pen = page("france", 33);
  ground(pen, "#e9ecef");
  // The tower: its outline and its ironwork, one drawing.
  pen.together("tower", () => {
    pen.shape(
      [
        [190, GROUND],
        [258, 470],
        [298, 330],
        [322, 200],
        [330, 104],
        [338, 200],
        [362, 330],
        [402, 470],
        [470, GROUND],
        [416, GROUND],
        [330, 500],
        [244, GROUND],
      ],
      { fill: "#ced4da" },
    );
    pen.line([
      [330, 104],
      [330, 66],
    ]);
    pen.line([
      [250, 470],
      [410, 470],
    ]);
    pen.line([
      [292, 330],
      [368, 330],
    ]);
    pen.line(
      [
        [266, 470],
        [330, 392],
        [394, 470],
      ],
      { width: 3, sharp: true },
    );
    pen.line(
      [
        [300, 330],
        [330, 262],
        [360, 330],
      ],
      { width: 3, sharp: true },
    );
    pen.line(
      [
        [282, 400],
        [378, 400],
      ],
      { width: 3 },
    );
  });
  pen.together(
    "sky",
    () => {
      cloud(pen, 700, 84, { kind: "drift" });
      cloud(pen, 930, 150, { kind: "drift", amount: "big" });
    },
    WITH,
  );
  // The flag: blue, white, red. Pole and cloth sway as one.
  pen.together(
    "flag",
    () => {
      pen.line([
        [1150, GROUND],
        [1150, 380],
      ]);
      ["#339af0", "#ffffff", "#fa5252"].forEach((colour, index) => {
        const left = 1150 + index * 30;
        pen.block(
          [
            [left, 380],
            [left + 30, 380],
            [left + 30, 440],
            [left, 440],
          ],
          { fill: colour, width: 3 },
        );
      });
    },
    WITH,
    { kind: "sway" },
  );
  pen.tag(420, 60, "France", 40);
  // How tall: scratched out from under a scribble.
  pen.tag(420, 136, "Eiffel Tower: 330 m", 26, { enter: SCRATCH });
  // She points at the top of it.
  const her = mia(pen, 700, GROUND, -1, { speaking: true });
  points(pen, her, 150, POINTS_AT_THE_TOP);
  const spoken = pen.say(600, 220, "Bonjour!", [700, 324], { size: 30 });
  speaks(pen, her, SAYS.from, SAYS.mia);
  const bird = pip(pen, 940, GROUND, -1, { pose: "flap", speaking: true });
  const chirped = pen.say(900, 330, "So tall!", [928, 462], { size: 28 });
  speaks(pen, bird, SAYS.from, SAYS.pip);
  pen.acts(bird.head, nods(bird, 250));
  return { elements: pen.elements, her, bird, said: { her: spoken, bird: chirped } };
}

/**
 * Egypt, counted from when Pip arrived: when the cap of the great pyramid sets off for
 * its place, and when Pip's own bubble starts to be drawn. Read off the engine's timeline
 * for the scene; `worldTour.spec.ts` holds the story to them on the canvas.
 */
const WATCHED = { cap: 1740, says: 4200 } as const;

/** Scene 4 — Egypt: the pyramids. */
function egypt(): Visit {
  const pen = page("egypt", 44);
  ground(pen, "#ffe8a3");
  sun(pen, 1170, 110, 46, "#ffd43b");
  // A smaller pyramid further off, which is dropped into place: its lit face and the one
  // in shadow at the same moment, so it lands as one thing. Not a group — a group that
  // drops, drops piece by piece. It is there first, because Pip is on it to watch the
  // great one go up.
  pen.block(
    [
      [520, GROUND],
      [690, 370],
      [752, GROUND],
    ],
    { fill: "#ffe066", enter: DROP },
  );
  pen.block(
    [
      [752, GROUND],
      [690, 370],
      [860, GROUND],
    ],
    { fill: "#fab005", enter: DROP_WITH },
  );
  palm(pen, 1160);
  const bird = pip(pen, 690, 372, -1, { speaking: true });
  // The great pyramid is not drawn: it is built. Six courses of stone, the lowest first
  // and the cap last, each one a lit block and the block of the side in shadow, in one
  // group that enters with `build` — so each rises into its place from under the one
  // before it. The order here is the order they go on.
  const apex: Pt = [360, 220];
  const half = 270;
  // Where the lit face meets the one in shadow, at the foot.
  const ridge = 452;
  const COURSES = 6;
  // The pyramid's left edge, its ridge and its right edge at a level, 0 at the foot.
  const across = (level: number): [number, number, number, number] => {
    const up = level / COURSES;
    return [
      apex[0] - half * (1 - up),
      ridge + (apex[0] - ridge) * up,
      apex[0] + half * (1 - up),
      GROUND + (apex[1] - GROUND) * up,
    ];
  };
  pen.together(
    "pyramid",
    () => {
      for (let course = 0; course < COURSES; course += 1) {
        const [left, middle, right, foot] = across(course);
        const [topLeft, topMiddle, topRight, top] = across(course + 1);
        const lit: Pt[] = [
          [left, foot],
          [topLeft, top],
          [topMiddle, top],
          [middle, foot],
        ];
        const shadowed: Pt[] = [
          [middle, foot],
          [topMiddle, top],
          [topRight, top],
          [right, foot],
        ];
        // The cap comes to a point: three corners, not four.
        if (course + 1 === COURSES) {
          lit.splice(2, 1);
          shadowed.splice(2, 1);
        }
        pen.block(lit, { fill: "#ffd43b", width: 3 });
        pen.block(shadowed, { fill: "#f59f00", width: 3 });
      }
    },
    BUILD,
  );
  pen.tag(700, 70, "Egypt", 40);
  pen.tag(700, 150, "4,500 years old");
  // "Wow!": she throws her arms up, past where they end.
  const her = mia(pen, 930, GROUND + 10, -1, { speaking: true });
  cheers(pen, her, 80, true);
  const spoken = pen.say(820, 230, "Wow!", [924, 336], { size: 30 });
  speaks(pen, her, SAYS.from, SAYS.mia);
  const chirped = pen.say(430, 130, "Older than\ngrandma!", [660, 252], { size: 24 });
  // Pip was there before the first stone. Its head goes down to where that is laid, comes
  // up with the courses, and lands on the cap as the cap does — every time counted from
  // when Pip arrived, which is why Pip is drawn before the pyramid and not after it.
  speaks(pen, bird, WATCHED.says, WATCHED.says + 1900);
  pen.acts(bird.head, [
    { at: 100, over: 350, turn: lifted(bird, -36) },
    { at: 500, over: 1200, turn: lifted(bird, 2) },
    { at: WATCHED.cap, over: 500, turn: lifted(bird, 16), ease: "bounce" },
    ...nods(bird, WATCHED.says + 150),
  ]);
  return { elements: pen.elements, her, bird, said: { her: spoken, bird: chirped } };
}

/**
 * Japan: Mia walks in through the gate. Where she is drawn — under it — and where her mark
 * is, both across the scene; when she sets off and how long she takes, counted from when
 * her skirt arrived, which is what its act counts from; and when her bubble starts to be
 * drawn, counted from when the last of her did. That last one is read off the canvas, as
 * `WATCHED` is: the blossom and the two keywords are drawn in between, and she is on her
 * mark, standing, a moment before it. `worldTour.spec.ts` holds the story to it there.
 */
export const STROLL = { from: 1036, to: 760, at: 350, over: 1250, says: 1300 } as const;

/** Scene 5 — Japan: Mount Fuji and a torii gate. */
function japan(): Visit {
  const pen = page("japan", 55);
  ground(pen, "#d3f9d8");
  // The red sun, rising behind the mountain.
  pen.round(150, 250, 54, 54, { fill: "#fa5252", stroke: "#e03131" });
  // Mount Fuji, and the snow on it.
  pen.together("fuji", () => {
    pen.shape(
      [
        [40, GROUND],
        [170, 430],
        [270, 268],
        [306, 230],
        [384, 230],
        [420, 268],
        [520, 430],
        [650, GROUND],
      ],
      { fill: "#91a7ff" },
    );
    pen.shape(
      [
        [306, 232],
        [384, 232],
        [432, 284],
        [408, 272],
        [386, 304],
        [358, 274],
        [332, 306],
        [306, 274],
        [276, 288],
      ],
      { fill: "#ffffff", sharp: true, width: 3 },
    );
  });
  // The torii gate: two posts, and two beams across them.
  const red = "#e03131";
  pen.together("torii", () => {
    pen.shape(
      [
        [944, GROUND],
        [952, 372],
        [976, 372],
        [972, GROUND],
      ],
      { fill: red, sharp: true, width: 3 },
    );
    pen.shape(
      [
        [1100, GROUND],
        [1096, 372],
        [1120, 372],
        [1128, GROUND],
      ],
      { fill: red, sharp: true, width: 3 },
    );
    pen.shape(
      [
        [906, 346],
        [1036, 356],
        [1166, 346],
        [1174, 318],
        [1036, 330],
        [898, 318],
      ],
      { fill: red, width: 3 },
    );
    pen.shape(
      [
        [926, 404],
        [1146, 404],
        [1146, 384],
        [926, 384],
      ],
      { fill: red, sharp: true, width: 3 },
    );
  });
  // She comes in through the gate. Drawn under it, where she sets off from, and before
  // the blossom and the words: she walks to her mark while those arrive, and is there,
  // standing, when it is her turn to speak.
  const her = mia(pen, STROLL.from, GROUND + 14, -1, { speaking: true, walking: true });
  walks(pen, her, STROLL.at, STROLL.over, STROLL.to - STROLL.from);
  // Cherry blossom, drifting.
  const petals: Pt[] = [
    [700, 110],
    [800, 250],
    [880, 170],
    [1010, 240],
    [1220, 250],
    [620, 300],
  ];
  petals.forEach(([cx, cy], index) => {
    // No two quite alike: one goes further, the next rises and falls more slowly.
    const drift: Motion =
      index % 2 === 0
        ? { kind: "drift", speed: "fast", amount: "big" }
        : { kind: "drift", speed: "fast" };
    const bob: Motion = index % 2 === 0 ? { kind: "bob" } : { kind: "bob", speed: "slow" };
    pen.round(cx, cy, 11, 9, {
      fill: "#fcc2d7",
      stroke: "#f06595",
      width: 2,
      enter: index === 0 ? POP : POP_WITH,
      motion: [drift, bob],
    });
  });
  pen.tag(420, 60, "Japan", 40);
  pen.tag(420, 140, "Fuji: a sleeping volcano");
  // She bows as she says it, and comes back. Her bubble is the next thing drawn, which is
  // `STROLL.says` after she arrived.
  bows(pen, her, STROLL.says + 250);
  const spoken = pen.say(600, 220, "Konnichiwa!", [752, 340], { size: 26 });
  speaks(pen, her, STROLL.says + SAYS.from, STROLL.says + SAYS.mia);
  // Pip has found a perch, and looks down from it.
  const bird = pip(pen, 1050, 322, -1, { speaking: true });
  const chirped = pen.say(1090, 110, "Shhh...", [1068, 204], { size: 26 });
  speaks(pen, bird, SAYS.from, SAYS.pip);
  pen.acts(bird.head, [{ at: 150, over: 300, turn: lifted(bird, -14) }]);
  return { elements: pen.elements, her, bird, said: { her: spoken, bird: chirped } };
}

/** Scene 6 — Brazil: the sea, the Sugarloaf, and a dance. */
function brazil(): Visit {
  const pen = page("brazil", 66);
  // The sea first, then the beach over the front of it. Water moves like water: a crest
  // travels along its edge, and along each of the waves drawn on it.
  pen.patch(
    [
      [14, 430],
      [WIDE - 14, 424],
      [WIDE - 14, GROUND + 30],
      [14, GROUND + 30],
    ],
    36,
    "#a5d8ff",
    { motion: WAVE },
  );
  ground(pen, "#ffec99");
  sun(pen, 1090, 150, 58, "#ffd43b");
  // The Sugarloaf, a lower hill beside it, and the waves.
  pen.together("hills", () => {
    pen.shape(
      [
        [70, 432],
        [118, 340],
        [176, 240],
        [236, 206],
        [296, 244],
        [338, 340],
        [372, 432],
      ],
      { fill: "#69db7c" },
    );
    pen.shape(
      [
        [340, 432],
        [400, 370],
        [470, 346],
        [540, 380],
        [580, 432],
      ],
      { fill: "#8ce99a" },
    );
    const waves: [number, number][] = [
      [640, 470],
      [820, 500],
      [980, 462],
      [700, 540],
      [1100, 520],
    ];
    waves.forEach(([wx, wy]) => {
      pen.line(
        [
          [wx, wy],
          [wx + 16, wy - 9],
          [wx + 32, wy],
          [wx + 48, wy - 9],
          [wx + 64, wy],
          [wx + 80, wy - 9],
          [wx + 96, wy],
        ],
        { stroke: "#339af0", width: 3, motion: WAVE },
      );
    });
  });
  palm(pen, 1180);
  // A football on the sand.
  pen.together("ball", () => {
    pen.round(470, GROUND + 40, 24, 24, { fill: "#ffffff", width: 3 });
    pen.dot(470, GROUND + 40, 8);
  });
  pen.tag(420, 60, "Brazil", 40);
  pen.tag(420, 140, "Rio: samba by the sea");
  // "Cha-cha!": the two of them dance, to the same beat, their legs stepping on opposite
  // ones. She throws her arms up first.
  const her = mia(pen, 700, GROUND + 56, 1, { speaking: true, dancing: true });
  cheers(pen, her, 100);
  const spoken = pen.say(600, 250, "Olá!", [700, 384], { size: 30 });
  speaks(pen, her, SAYS.from, SAYS.mia);
  const bird = pip(pen, 930, GROUND + 56, -1, { pose: "flap", speaking: true, dancing: true });
  const chirped = pen.say(890, 408, "Cha-cha!", [924, 518], { size: 24 });
  speaks(pen, bird, SAYS.from, SAYS.pip);
  // Music in the air.
  const notes: Pt[] = [
    [830, 350],
    [1020, 320],
    [1110, 440],
  ];
  notes.forEach(([nx, ny], index) => note(pen, nx, ny, index === 0 ? POP : POP_WITH));
  return { elements: pen.elements, her, bird, said: { her: spoken, bird: chirped } };
}

/** Scene 7 — the whole sheet again, with every stop drawn on it. */
function end(): StoryElement[] {
  const pen = new Pen("end", 0, 0, 77);
  const centre = SHEET.x + SHEET.width / 2;
  pen.write(centre, 2010, "The End", 200, { align: "center", stroke: INK });
  pen.write(centre, 2250, "Where shall we go next?", 100, {
    align: "center",
    stroke: "#1971c2",
    enter: { kind: "fade" },
  });
  const stars: Pt[] = [
    [centre - 560, 2130],
    [centre + 560, 2130],
  ];
  stars.forEach(([sx, sy], index) => star(pen, sx, sy, 70, index === 0 ? POP : POP_WITH));
  return pen.elements;
}

/**
 * The cover: what the board shows when it is opened, and in no scene. Who the story is
 * about, and how to make it play.
 */
function cover(): StoryElement[] {
  const pen = new Pen(null, 0, 0, 5);
  pen.write(470, 190, "Mia & Pip", 64, { stroke: "#e03131" });
  pen.write(474, 276, "go around the world", 34);
  pen.write(474, 352, "A story that draws itself, in seven scenes.", 20, { stroke: "#495057" });
  pen.write(474, 392, "Open the Board panel (top right), then press Play.", 20, {
    stroke: "#1971c2",
  });
  // Nothing in no scene moves, so here the arm that waves is drawn waving.
  mia(pen, 1010, 700, -1, { pose: "wave" });
  pip(pen, 1140, 700, -1, { pose: "flap" });
  return pen.elements;
}

/** The story, as the scene document the app opens. */
export function worldTour(): { type: "osidraw"; version: 1; elements: StoryElement[] } {
  const at = (stop: Stop) => ({ ...STOPS[stop], width: WIDE, height: TALL });
  return {
    type: "osidraw",
    version: 1,
    elements: [
      // The frames first: a scene's frame is under what it holds.
      scene("world", "The world", SHEET, 0, { hold: 1200 }),
      scene("home", "Home", at("home"), 1, { hold: HOLD }),
      scene("france", "France", at("france"), 2, { hold: HOLD }),
      scene("egypt", "Egypt", at("egypt"), 3, { hold: HOLD }),
      scene("japan", "Japan", at("japan"), 4, { hold: HOLD }),
      scene("brazil", "Brazil", at("brazil"), 5, { hold: HOLD }),
      scene("end", "The end", SHEET, 6, { hold: 4000 }),
      ...cover(),
      ...world(),
      ...home().elements,
      ...france().elements,
      ...egypt().elements,
      ...japan().elements,
      ...brazil().elements,
      ...end(),
    ],
  };
}

/**
 * The two travellers as they are at each stop, by the names `cast.ts` gives their parts:
 * for the spec that checks on the canvas what a script cannot be trusted with — that a
 * hand goes where its arm goes, that a raised arm stays up. The same script run again is
 * the same drawing, so these are the elements of `worldTour()`.
 */
export function travellers(): Record<Stop, Omit<Visit, "elements">> {
  const of = ({ her, bird, said }: Visit) => ({ her, bird, said });
  return {
    home: of(home()),
    france: of(france()),
    egypt: of(egypt()),
    japan: of(japan()),
    brazil: of(brazil()),
  };
}

/** Where a place said in a country's own scene is on the board: through its vignette. */
export function onTheBoard(stop: Stop, [x, y]: Pt): Pt {
  const { about, by } = VIGNETTE;
  return [
    STOPS[stop].x + about[0] + (x - about[0]) * by,
    STOPS[stop].y + about[1] + (y - about[1]) * by,
  ];
}
