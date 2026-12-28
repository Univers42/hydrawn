import { mia, pip } from "./cast.ts";
import { INK, Pen, scene, type Pt, type StoryElement } from "./pen.ts";

/**
 * "Mia & Pip go around the world": a story in seven scenes, drawn by a script.
 *
 * One big sheet. The first scene is the whole of it — a title and the route — and each
 * country is a scene somewhere on the sheet that the camera flies into. A scene that has
 * not been reached is blank paper while the story plays, so the sheet fills as the journey
 * goes, and the last scene pulls back to show all of it.
 *
 * The order things are drawn in here is the order they are drawn in on screen.
 */

const FAST = { speed: "fast" } as const;
const PAIR = { speed: "fast", with: true } as const;
const SLOW = { speed: "slow" } as const;
const POP = { kind: "pop" } as const;
const POP_WITH = { kind: "pop", with: true } as const;

/** A scene's size: sixteen by nine. */
const WIDE = 1280;
const TALL = 720;
/** Where the ground is in a scene. */
const GROUND = 592;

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
  brazil: { x: SHEET.x + 2280, y: 2720 },
} as const;

type Stop = keyof typeof STOPS;

/** The ground: a wash of its colour, and the line of the horizon over it. */
function ground(pen: Pen, colour: string): void {
  pen.wash(
    [
      [14, GROUND],
      [WIDE - 14, GROUND - 6],
      [WIDE - 14, TALL - 14],
      [14, TALL - 14],
    ],
    colour,
    { sharp: true },
  );
  pen.line(
    [
      [14, GROUND + 2],
      [380, GROUND - 5],
      [860, GROUND + 3],
      [WIDE - 14, GROUND - 4],
    ],
    { enter: FAST },
  );
}

/** The country's name, written large in a corner. */
function title(pen: Pen, name: string, colour: string): void {
  pen.write(48, 30, name, 64, { stroke: colour });
}

function sun(pen: Pen, cx: number, cy: number, radius: number, colour: string): void {
  pen.round(cx, cy, radius, radius, { fill: colour });
  for (let ray = 0; ray < 8; ray += 1) {
    const angle = (ray / 8) * Math.PI * 2 + 0.2;
    pen.line(
      [
        [cx + Math.cos(angle) * (radius + 14), cy + Math.sin(angle) * (radius + 14)],
        [cx + Math.cos(angle) * (radius + 40), cy + Math.sin(angle) * (radius + 40)],
      ],
      { stroke: "#f59f00", enter: ray === 0 ? FAST : PAIR },
    );
  }
}

function cloud(pen: Pen, x: number, y: number): void {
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
    { fill: "#f1f3f5", width: 3, enter: FAST },
  );
}

function palm(pen: Pen, x: number): void {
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
  leaves.forEach(([dx, dy], index) => {
    pen.shape(
      [
        top,
        [top[0] + dx * 0.5, top[1] + dy - 26],
        [top[0] + dx, top[1] + dy],
        [top[0] + dx * 0.45, top[1] + dy * 0.4 + 4],
      ],
      { fill: "#51cf66", width: 3, enter: index === 0 ? FAST : PAIR },
    );
  });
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
  // edge of the next, so it never runs under a scene.
  const edge = (stop: Stop, fx: number, fy: number): Pt => [
    STOPS[stop].x + WIDE * fx,
    STOPS[stop].y + TALL * fy,
  ];
  const legs: Pt[][] = [
    [edge("home", 0.7, -0.08), [SHEET.x + 1700, 1000], edge("france", -0.04, 0.6)],
    [edge("france", 1.04, 0.4), [SHEET.x + 4000, 560], edge("egypt", 0.2, -0.3)],
    [edge("egypt", 0.8, 1.08), [SHEET.x + 5560, 2100], edge("japan", 0.7, -0.3)],
    [edge("japan", -0.04, 0.7), [SHEET.x + 4000, 3300], edge("brazil", 1.04, 0.6)],
    [edge("brazil", -0.04, 0.5), [SHEET.x + 1300, 3000], edge("home", 0.4, 1.08)],
  ];
  legs.forEach((leg) => pen.route(leg, { stroke: "#868e96", width: 22 }));
  // A name over each stop, popped onto the sheet. Well above it: the camera fits a scene
  // with what is round it dimmed in the margins, and on a window taller than the scene a
  // name just over the frame was in the film as a caption nobody wrote.
  const NAME_ABOVE = 400;
  const names: [Stop, string][] = [
    ["home", "1. Home"],
    ["france", "2. France"],
    ["egypt", "3. Egypt"],
    ["japan", "4. Japan"],
    ["brazil", "5. Brazil"],
  ];
  names.forEach(([stop, name], index) => {
    pen.write(STOPS[stop].x + 20, STOPS[stop].y - NAME_ABOVE, name, 110, {
      stroke: "#1971c2",
      enter: index === 0 ? POP : POP_WITH,
    });
  });
  return pen.elements;
}

/** Scene 2 — home: a house, a suitcase, and an idea. */
function home(): StoryElement[] {
  const pen = new Pen("home", STOPS.home.x, STOPS.home.y, 22);
  ground(pen, "#d8f5a2");
  // The house.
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
    { fill: "#8d5524", sharp: true, enter: FAST },
  );
  pen.dot(280, 536, 4, { enter: FAST });
  pen.shape(
    [
      [316, 432],
      [372, 432],
      [372, 486],
      [316, 486],
    ],
    { fill: "#a5d8ff", sharp: true, width: 3, enter: FAST },
  );
  pen.line(
    [
      [344, 432],
      [344, 486],
    ],
    { width: 3, enter: FAST },
  );
  pen.line(
    [
      [316, 459],
      [372, 459],
    ],
    { width: 3, enter: PAIR },
  );
  sun(pen, 1130, 120, 52, "#ffd43b");
  cloud(pen, 560, 70);
  // A suitcase, packed.
  pen.shape(
    [
      [470, GROUND],
      [470, 520],
      [560, 520],
      [560, GROUND],
    ],
    { fill: "#74c0fc", sharp: true, enter: FAST },
  );
  pen.line(
    [
      [496, 520],
      [500, 500],
      [530, 500],
      [534, 520],
    ],
    { enter: FAST },
  );
  // The first time they are met: drawn part by part.
  mia(pen, 700, GROUND, 1, "wave", true, "part by part");
  pip(pen, 960, GROUND, -1, "stand", false, "part by part");
  pen.say(560, 150, "Pip! Let's go and\nsee the world!", [700, 324]);
  pen.say(860, 330, "Chirp! Where\ndo we start?", [946, 486]);
  return pen.elements;
}

/** Scene 3 — France: the Eiffel Tower. */
function france(): StoryElement[] {
  const pen = new Pen("france", STOPS.france.x, STOPS.france.y, 33);
  ground(pen, "#e9ecef");
  title(pen, "France", "#1971c2");
  // The tower: its outline in one go, slowly, then the ironwork.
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
    { fill: "#ced4da", enter: SLOW },
  );
  pen.line(
    [
      [330, 104],
      [330, 66],
    ],
    { enter: FAST },
  );
  pen.line(
    [
      [250, 470],
      [410, 470],
    ],
    { enter: FAST },
  );
  pen.line(
    [
      [292, 330],
      [368, 330],
    ],
    { enter: PAIR },
  );
  pen.line(
    [
      [266, 470],
      [330, 392],
      [394, 470],
    ],
    { width: 3, sharp: true, enter: FAST },
  );
  pen.line(
    [
      [300, 330],
      [330, 262],
      [360, 330],
    ],
    { width: 3, sharp: true, enter: PAIR },
  );
  pen.line(
    [
      [282, 400],
      [378, 400],
    ],
    { width: 3, enter: PAIR },
  );
  cloud(pen, 520, 60);
  cloud(pen, 900, 120);
  // The flag: blue, white, red.
  pen.line(
    [
      [1150, GROUND],
      [1150, 380],
    ],
    { enter: FAST },
  );
  const bands = ["#339af0", "#ffffff", "#fa5252"];
  bands.forEach((colour, index) => {
    const left = 1150 + index * 30;
    pen.shape(
      [
        [left, 380],
        [left + 30, 380],
        [left + 30, 440],
        [left, 440],
      ],
      { fill: colour, sharp: true, width: 3, enter: index === 0 ? FAST : PAIR },
    );
  });
  mia(pen, 700, GROUND, -1, "point", true);
  pip(pen, 940, GROUND, -1, "flap");
  pen.say(520, 130, "Bonjour, Paris!\nThe Eiffel Tower is\n330 metres tall.", [700, 324], {
    size: 24,
  });
  pen.say(880, 330, "As tall as\n2,000 of me!", [930, 486], { size: 24 });
  return pen.elements;
}

/** Scene 4 — Egypt: the pyramids. */
function egypt(): StoryElement[] {
  const pen = new Pen("egypt", STOPS.egypt.x, STOPS.egypt.y, 44);
  ground(pen, "#ffe8a3");
  title(pen, "Egypt", "#e8590c");
  sun(pen, 1170, 96, 46, "#ffd43b");
  // The great pyramid, its side in shadow, and its stones.
  pen.shape(
    [
      [90, GROUND],
      [360, 220],
      [630, GROUND],
    ],
    { fill: "#ffd43b", sharp: true, enter: SLOW },
  );
  pen.wash(
    [
      [360, 228],
      [622, GROUND - 8],
      [452, GROUND - 8],
    ],
    "#f59f00",
    { sharp: true },
  );
  const courses: [number, number, number][] = [
    [300, 190, 420],
    [380, 150, 482],
    [460, 118, 540],
  ];
  courses.forEach(([level, left, right], index) => {
    pen.line(
      [
        [left + 80, level],
        [right, level],
      ],
      { width: 2, stroke: "#e67700", enter: index === 0 ? FAST : PAIR },
    );
  });
  // A smaller one, further off.
  pen.shape(
    [
      [520, GROUND],
      [690, 370],
      [860, GROUND],
    ],
    { fill: "#ffe066", sharp: true },
  );
  pen.wash(
    [
      [690, 378],
      [852, GROUND - 8],
      [752, GROUND - 8],
    ],
    "#fab005",
    { sharp: true, enter: FAST },
  );
  palm(pen, 1160);
  mia(pen, 930, GROUND + 10, -1, "point", true);
  pip(pen, 690, 372, 1, "stand");
  pen.say(770, 150, "Welcome to Egypt!\nThese pyramids are\n4,500 years old.", [924, 336], {
    size: 24,
  });
  pen.say(470, 110, "Older than my\ngrandma's nest!", [690, 268], { size: 24 });
  return pen.elements;
}

/** Scene 5 — Japan: Mount Fuji and a torii gate. */
function japan(): StoryElement[] {
  const pen = new Pen("japan", STOPS.japan.x, STOPS.japan.y, 55);
  ground(pen, "#d3f9d8");
  title(pen, "Japan", "#c2255c");
  // The red sun.
  pen.round(150, 250, 54, 54, { fill: "#fa5252", stroke: "#e03131" });
  // Mount Fuji, and the snow on it.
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
    { fill: "#91a7ff", enter: SLOW },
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
  // The torii gate: two posts, and two beams across them.
  const red = "#e03131";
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
    { fill: red, sharp: true, width: 3, enter: { with: true } },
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
    { fill: red, sharp: true, width: 3, enter: FAST },
  );
  // Cherry blossom, drifting.
  const petals: Pt[] = [
    [700, 90],
    [800, 250],
    [880, 170],
    [1010, 240],
    [1220, 250],
    [620, 300],
  ];
  petals.forEach(([cx, cy], index) => {
    pen.round(cx, cy, 11, 9, {
      fill: "#fcc2d7",
      stroke: "#f06595",
      width: 2,
      enter: index === 0 ? POP : POP_WITH,
    });
  });
  mia(pen, 760, GROUND + 14, -1, "point", true);
  // Pip has found a perch.
  pip(pen, 1050, 322, -1, "stand", true);
  pen.say(560, 96, "Konnichiwa, Japan!\nMount Fuji is a\nsleeping volcano.", [752, 340], {
    size: 24,
  });
  pen.say(900, 60, "Shhh... tiptoe.\nDo not wake it!", [1040, 216], { size: 22 });
  return pen.elements;
}

/** Scene 6 — Brazil: the sea, the Sugarloaf, and a dance. */
function brazil(): StoryElement[] {
  const pen = new Pen("brazil", STOPS.brazil.x, STOPS.brazil.y, 66);
  // The sea first, then the beach over the front of it.
  pen.wash(
    [
      [14, 430],
      [WIDE - 14, 424],
      [WIDE - 14, GROUND - 2],
      [14, GROUND - 2],
    ],
    "#a5d8ff",
    { sharp: true },
  );
  ground(pen, "#ffec99");
  title(pen, "Brazil", "#2f9e44");
  sun(pen, 1090, 130, 58, "#ffd43b");
  // The Sugarloaf, and a lower hill beside it.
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
    { fill: "#69db7c", enter: SLOW },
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
  // Waves.
  const waves: [number, number][] = [
    [640, 470],
    [820, 500],
    [980, 462],
    [700, 540],
    [1100, 520],
  ];
  waves.forEach(([wx, wy], index) => {
    pen.line(
      [
        [wx, wy],
        [wx + 16, wy - 9],
        [wx + 32, wy],
        [wx + 48, wy - 9],
        [wx + 64, wy],
      ],
      { stroke: "#339af0", width: 3, enter: index === 0 ? FAST : PAIR },
    );
  });
  palm(pen, 1180);
  // A football on the sand.
  pen.round(470, GROUND + 40, 24, 24, { fill: "#ffffff", width: 3, enter: FAST });
  pen.dot(470, GROUND + 40, 8, { enter: FAST });
  mia(pen, 700, GROUND + 56, 1, "cheer", true);
  pip(pen, 930, GROUND + 56, -1, "flap", true);
  // Music in the air.
  const notes: [number, number, string][] = [
    [820, 330, "♪"],
    [1010, 300, "♫"],
    [1060, 400, "♪"],
  ];
  notes.forEach(([nx, ny, note], index) => {
    pen.write(nx, ny, note, 44, { stroke: "#ae3ec9", enter: index === 0 ? POP : POP_WITH });
  });
  pen.say(500, 120, "Olá, Brazil!\nIn Rio, people dance\nsamba by the sea.", [700, 384], {
    size: 24,
  });
  pen.say(880, 420, "Watch my\nmoves!", [926, 546], { size: 22 });
  return pen.elements;
}

/** Scene 7 — the whole sheet again, with every stop drawn on it. */
function end(): StoryElement[] {
  const pen = new Pen("end", 0, 0, 77);
  const centre = SHEET.x + SHEET.width / 2;
  pen.write(centre, 2080, "The End", 220, { align: "center", stroke: INK });
  pen.write(centre, 2380, "Where shall we go next?", 110, {
    align: "center",
    stroke: "#1971c2",
    enter: { kind: "fade", speed: "slow" },
  });
  const stars: Pt[] = [
    [centre - 700, 2180],
    [centre + 700, 2180],
    [centre - 500, 2480],
    [centre + 500, 2480],
  ];
  stars.forEach(([sx, sy], index) => {
    pen.write(sx, sy, "★", 120, { stroke: "#fab005", enter: index === 0 ? POP : POP_WITH });
  });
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
  mia(pen, 1010, 700, -1, "wave");
  pip(pen, 1140, 700, -1, "flap");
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
      scene("world", "The world", SHEET, 0, { hold: 1500 }),
      scene("home", "Home", at("home"), 1, { hold: 2600 }),
      scene("france", "France", at("france"), 2, { hold: 2600 }),
      scene("egypt", "Egypt", at("egypt"), 3, { hold: 2600 }),
      scene("japan", "Japan", at("japan"), 4, { hold: 2600 }),
      scene("brazil", "Brazil", at("brazil"), 5, { hold: 2600 }),
      scene("end", "The end", SHEET, 6, { hold: 5000 }),
      ...cover(),
      ...world(),
      ...home(),
      ...france(),
      ...egypt(),
      ...japan(),
      ...brazil(),
      ...end(),
    ],
  };
}
