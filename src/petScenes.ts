/**
 * Pixel-art props for the built-in companions. Coordinates are in the pet's
 * 20 × 15 body grid; negative x draws to the pet's left and negative y above
 * its head, so the body never moves between activities.
 */
export type Px = [x: number, y: number, w: number, h: number, color: string];
export type Scene = {
  frames: number;
  ms: number;
  /** Visible area in body units: [x, y, width, height]. */
  box: [number, number, number, number];
  /** Pixels drawn behind the body, then in front of it. */
  back?: (f: number, body: string) => Px[];
  front: (f: number, body: string) => Px[];
  /** Eyes closed (sleeping) or looking down (reading, coding). */
  eyes?: "closed" | "down";
};

const OUTLINE = "#453334";
const code = [
  [
    [0, 3, "#cba6f7"],
    [4, 4, "#89b4fa"],
  ],
  [
    [1, 2, "#e9a481"],
    [4, 4, "#a6e3a1"],
  ],
  [[1, 6, "#89b4fa"]],
  [
    [2, 3, "#a6e3a1"],
    [6, 2, "#e9a481"],
  ],
  [[0, 2, "#cba6f7"]],
] as const;

/** Typing on a laptop: lines of code appear, paw taps the keys. */
const coding: Scene = {
  frames: 6,
  ms: 230,
  box: [-12, 0, 32, 15],
  eyes: "down",
  front: (f, body) => {
    const px: Px[] = [
      [-13, 3, 11, 7, "#3b3a40"],
      [-12, 4, 9, 5, "#1b2230"],
      [-14, 10, 14, 1, "#d6d6dc"],
      [-13, 11, 12, 1, "#9d9da6"],
      [-9, 10, 3, 1, "#b9b9c1"],
    ];
    code
      .slice(0, Math.min(f, 5))
      .forEach((line, y) => line.forEach(([x, w, c]) => px.push([-12 + x, 4 + y, Math.min(w, 9 - x), 1, c])));
    if (f < 5 && f % 2 === 0) px.push([-12 + (f ? 3 : 0), 4 + f, 1, 1, "#f2efea"]);
    const up = f % 2;
    px.push([-3, 9 + up, 4, 1, OUTLINE], [-2, 10 + up, 3, 1, body], [-3, 10 + up, 1, 1, OUTLINE]);
    return px;
  },
};

/** Browsing on the laptop: a web page scrolls by while the paw swipes the trackpad. */
const page: [number, number, string][][] = [
  [
    [0, 4, "#c96442"],
    [5, 3, "#c9c2b8"],
  ],
  [[0, 8, "#c9c2b8"]],
  [[0, 6, "#c9c2b8"]],
  [
    [0, 3, "#7aa2d6"],
    [4, 4, "#c9c2b8"],
  ],
  [[0, 7, "#c9c2b8"]],
  [[0, 9, "#e8d9b0"]],
  [[0, 5, "#c9c2b8"]],
  [
    [0, 2, "#a6c48a"],
    [3, 5, "#c9c2b8"],
  ],
];
const browsing: Scene = {
  frames: 8,
  ms: 260,
  box: [-12, 0, 32, 15],
  eyes: "down",
  front: (f, body) => {
    const px: Px[] = [
      [-13, 3, 11, 7, "#3b3a40"],
      [-12, 4, 9, 5, "#f4f1ec"],
      [-12, 4, 9, 1, "#d9d4cc"],
      [-12, 4, 1, 1, "#e06c5a"],
      [-10, 4, 6, 1, "#ffffff"],
      [-14, 10, 14, 1, "#d6d6dc"],
      [-13, 11, 12, 1, "#9d9da6"],
      [-9, 10, 3, 1, "#b9b9c1"],
    ];
    for (let y = 0; y < 4; y++)
      page[(y + f) % page.length].forEach(([x, w, c]) => px.push([-12 + x, 5 + y, Math.min(w, 9 - x), 1, c]));
    const dx = f % 4 < 2 ? 0 : 1;
    px.push([-3 - dx, 9, 4, 1, OUTLINE], [-2 - dx, 10, 3, 1, body], [-3 - dx, 10, 1, 1, OUTLINE]);
    return px;
  },
};

/** Cooking: the egg flips in the pan over a flickering flame, steam rises. */
const flip = [9, 9, 8, 6, 5, 6, 8, 9];
const cooking: Scene = {
  frames: 8,
  ms: 130,
  box: [-12, -4, 32, 19],
  front: (f, body) => {
    const y = flip[f];
    const thin = y < 8;
    const flame = f % 2 ? "#ffb347" : "#ff7b39";
    const steam = (x: number, k: number): Px[] => {
      const t = (f + k) % 8;
      return t < 6 ? [[x + (t % 2), 6 - t, 1, 1, t < 3 ? "#e6e1dc" : "#e6e1dc88"]] : [];
    };
    return [
      ...steam(-11, 0),
      ...steam(-8, 4),
      [-12, 13, 2, 1, flame],
      [-9, 12, 2, 2, f % 2 ? "#ff7b39" : "#ffd166"],
      [-7, 13, 1, 1, flame],
      [-13, 10, 9, 1, "#2a2a2f"],
      [-12, 11, 7, 1, "#1f1f23"],
      [-4, 10, 3, 1, "#7a5a40"],
      thin ? [-11, y, 5, 1, "#fff4e0"] : [-11, y, 5, 1, "#fff4e0"],
      ...(thin ? [] : ([[-10, y, 2, 1, "#f5b942"]] as Px[])),
      [-2, 9, 3, 1, OUTLINE],
      [-1, 10, 2, 1, body],
      [-2, 10, 1, 1, OUTLINE],
    ];
  },
};

/** Reading a book after finishing a turn: pages turn now and then. */
const reading: Scene = {
  frames: 8,
  ms: 340,
  box: [0, 0, 20, 15],
  eyes: "down",
  front: (f, body) => {
    // An open book held at the chest, narrower than the body so the cat
    // still reads as a cat: the line being read darkens in turn, then a
    // page lifts and flips over.
    const lines: [number, number][] = [
      [5, 10],
      [5, 12],
      [11, 10],
      [11, 12],
    ];
    const at = f % 4;
    const turn: Px[] =
      f === 6
        ? [
            [11, 8, 3, 1, "#fffaf0"],
            [10, 8, 1, 1, "#e3d6c2"],
          ]
        : f === 7
          ? [[6, 8, 3, 1, "#fffaf0"]]
          : [];
    return [
      [4, 9, 12, 5, "#9a5b3f"],
      [4, 13, 12, 1, "#6e3c2a"],
      [5, 9, 4, 4, "#fbf3e4"],
      [11, 9, 4, 4, "#fbf3e4"],
      [9, 9, 2, 5, "#6e3c2a"],
      [9, 9, 1, 4, "#e3d6c2"],
      ...lines.map(([x, y], i) => [x + 1, y, i === 3 ? 2 : 3, 1, f < 6 && i === at ? "#7a6a58" : "#cdbfa9"] as Px),
      ...turn,
      // Paws gripping the covers.
      [3, 10, 3, 3, OUTLINE],
      [3, 10, 2, 2, body],
      [14, 10, 3, 3, OUTLINE],
      [15, 10, 2, 2, body],
    ];
  },
};

/** Sleeping after a long idle: eyes shut, Zs drift up. */
const Z = (x: number, y: number, c: string): Px[] => [
  [x, y, 4, 1, c],
  [x + 2, y + 1, 1, 1, c],
  [x + 1, y + 2, 1, 1, c],
  [x, y + 3, 4, 1, c],
];
const sleeping: Scene = {
  frames: 6,
  ms: 520,
  box: [0, -8, 21, 23],
  eyes: "closed",
  front: (f) => [
    ...(f >= 1 ? Z(13, -1 - Math.min(f, 3), "#cfc7f0") : []),
    ...(f >= 3 ? Z(17, -4 - Math.min(f - 3, 3), "#cfc7f0aa") : []),
  ],
};

/** Move a scene's props sideways so they meet the pet's paw. */
const shift = (scene: Scene, dx: number): Scene => ({
  ...scene,
  front: (f, body) => scene.front(f, body).map(([x, y, w, h, c]) => [x + dx, y, w, h, c] as Px),
});

export const scenes = {
  coding: shift(coding, 2),
  browsing: shift(browsing, 2),
  cooking: shift(cooking, 2),
  reading,
  sleeping,
} as const;
export type Activity = keyof typeof scenes;
