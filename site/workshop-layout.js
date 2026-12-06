export const workshopBounds = [-14.9, 14.9, -0.85, 6.95, -5.6, 6.37];

const t = Math.PI * 2;
const peach = "f0a47f";
const mint = "a8e0bc";
const amber = "ffd89c";
const oak = "906348";
const mossPlanter = [11.42, 0.205, 3.49, 0.79, "a3c38a", 11.42];

const PLANT_SPOTS = [
  [-12.8 - 0.97, 5.45 - 0.015, -4.35, 0.79, "a9b985", -1],
  [12.1 + 0.97, 5.63 - 0.015, -4.33, 0.79, "a9b985", 1],
  [-1.91, 0.21, 3.65, 0.7, "9aa778", 0.2],
  [7.08, 0.21, -2.48, 0.86, "acd182", 1.4],
  ...Array.from({ length: 6 }, (_, col) => [
    9.12 + col * 0.54,
    1.24,
    0.3,
    0.55 + (col % 2) * 0.16,
    col % 2 ? "bfd27e" : "82af8b",
    col,
  ]),
  [12.27, 0.205, 2.55, 1.39, "a3c38a", 12.27],
  [8.97, 0.205, 2.69, 0.9, "a3c38a", 8.97],
  mossPlanter,
  [12.48, 0.205, 4.3, 1.11, "a3c38a", 12.48],
];

function planterPot(box, x, y, z, size) {
  box(x, y + 0.16 * size, z, 0.53 * size, 0.32 * size, 0.53 * size, "835d4e");
  box(x, y + 0.34 * size, z, 0.6 * size, 0.1 * size, 0.6 * size, "ba876b");
  box(x, y + 0.39 * size, z, 0.46 * size, 0.03 * size, 0.46 * size, "54432f");
  box(x, y + 0.6 * size, z, 0.08 * size, 0.49 * size, 0.08 * size, "708354");
}

function planterLeaves(box, x, y, z, size, color, seed, time, bounce = 0) {
  for (let i = 0; i < 5; i++) {
    const sway = Math.sin(time * 1.55 + seed * 1.9 + i * 1.1) * 0.11;
    const a = (i / 5) * t + seed + sway;
    const bob = Math.sin(time * 2.1 + seed + i) * 0.014 * size + bounce * 0.035;
    box(
      x + Math.cos(a) * 0.25 * size,
      y + (0.71 + i * 0.075) * size + bob,
      z + Math.sin(a) * 0.25 * size,
      0.35 * size,
      0.13 * size,
      0.25 * size,
      i % 2 ? color : "9db684",
      a,
    );
  }
}

function cabinet(box, x, z, width, height, front, top) {
  box(x, 0.21 + height / 2, z, width, height, 1.04, front);
  box(x, 0.25 + height, z, width + 0.12, 0.13, 1.14, top);
  for (let i = -1; i <= 1; i++) {
    box(
      x + (i * width) / 3,
      0.42 + height * 0.43,
      z + 0.53,
      width * 0.27,
      height * 0.54,
      0.036,
      front,
    );
    box(
      x + (i * width) / 3,
      0.51 + height * 0.43,
      z + 0.57,
      0.19,
      0.047,
      0.047,
      top,
    );
  }
}
function warmWindow(box, x, z, width, height, accent) {
  box(x, height / 2, z, width, height, 0.3, "4a3632");
  box(x, height * 0.5, z + 0.16, width * 0.8, height * 0.76, 0.031, accent);
  box(x, height * 0.5, z + 0.19, width * 0.79, height * 0.73, 0.025, "586061");
  box(x, height * 0.15, z + 0.21, width * 0.88, 0.11, 0.18, "8b6859");
  for (let i = -1; i <= 1; i++) {
    box(
      x + i * width * 0.26,
      height * 0.56,
      z + 0.22,
      0.065,
      height * 0.68,
      0.032,
      "ab8068",
    );
    box(
      x + i * width * 0.17,
      height * 0.39,
      z + 0.21,
      width * 0.11,
      height * 0.25,
      0.028,
      "6d7475",
    );
    box(
      x + i * width * 0.17,
      height * 0.47,
      z + 0.24,
      width * 0.055,
      0.14,
      0.014,
      "c6ad79",
    );
  }
  box(x, height * 0.56, z + 0.22, width * 0.78, 0.069, 0.032, "ab8068");
  box(x, height * 0.88, z + 0.18, width * 0.89, 0.1, 0.12, accent);
}
function monitor(box, x, z, top, large = false) {
  const width = large ? 1.9 : 1.37,
    height = large ? 1.1 : 0.84;
  box(x, top + 0.15, z, 0.4, 0.27, 0.25, "545366");
  box(x, top + 0.36 + height / 2, z, width, height, 0.16, "8c91a9");
  box(
    x,
    top + 0.36 + height / 2,
    z + 0.084,
    width - 0.13,
    height - 0.13,
    0.025,
    "273a49",
  );
  box(x, top + 0.29, z + 0.092, width - 0.08, 0.08, 0.035, "9fa5b8");
  box(x, top + 0.05, z + 0.63, 1.06, 0.065, 0.36, "454956");
}

export function buildWorkshop(Mesh) {
  const grid = new Mesh(),
    terrace = new Mesh(),
    tiles = new Mesh(),
    props = new Mesh();
  // Furniture gets soft bevelled edges that catch the light.
  props.round = 0.2;
  props.minRound = 0.05;
  for (let i = -34; i <= 34; i += 2) {
    grid.box(i, -0.88, 0, 0.017, 0.011, 35, "302b32");
    grid.box(0, -0.876, i / 2, 68, 0.011, 0.017, "302b32");
  }
  terrace.box(0, -0.48, 0.3, 29.4, 0.65, 12.1, "32272b");
  terrace.box(0, -0.13, 0.3, 29.15, 0.18, 11.92, "9d6550");
  terrace.box(0, 0.04, 0.3, 28.96, 0.2, 11.74, "58403a");
  terrace.box(0, -0.21, 0.3, 29.3, 0.042, 12, "684742");
  terrace.box(0, -0.53, 6.36, 29.34, 0.095, 0.035, "af725a");

  const floor = tiles.box.bind(tiles);
  const box = props.box.bind(props);
  for (let x = -14; x <= 14; x++) {
    floor(x, 0.143, 0.3, 0.028, 0.006, 11.7, "49353a");
    if (x % 2 === 0) floor(x, 0.148, 5.69, 0.72, 0.014, 0.1, "bb8664");
  }
  for (let z = -5; z <= 5; z++)
    floor(0, 0.144, z, 28.8, 0.005, 0.027, "49353a");
  for (const [x, z, w, d, color, edge] of [
    [-10.6, 0, 6.5, 5.8, "ad7058", "d5a17b"],
    [-5.1, 1.54, 4.1, 4.6, "675978", "8d7995"],
    [0.15, 3.1, 4.65, 3.4, "8c596d", "b48090"],
    [5.03, 0.74, 4.73, 5.3, "405b70", "6d91a4"],
    [10.57, 1.25, 5.3, 5.5, "65734e", "92ab71"],
  ]) {
    floor(x, 0.159, z, w, 0.032, d, edge);
    floor(x, 0.181, z, w - 0.18, 0.027, d - 0.18, color);
    for (let i = -2; i <= 2; i++) {
      floor(x + i * w * 0.15, 0.2, z + d * 0.4, 0.078, 0.008, 0.073, edge);
    }
  }

  // Tall shelves and lit windows dress the edges of the scene while the headline stays clear.
  warmWindow(box, -12.45, -3.91, 3.36, 3.84, "df9774");
  warmWindow(box, 12.35, -3.67, 3.45, 3.97, "9cb38d");
  for (const [x, direction] of [
    [-13.45, -1],
    [13.45, 1],
  ]) {
    box(x, 0.32, -4.7, 0.42, 0.53, 0.45, "59413b");
    box(x, 1.57, -4.7, 0.16, 2.75, 0.19, "8a6154");
    box(x + direction * 0.28, 2.8, -4.7, 0.62, 0.12, 0.42, "b58b62");
    box(x + direction * 0.5, 2.28, -4.7, 0.47, 0.105, 0.47, "7d5b54");
  }

  // The far ends are higher than the activity rooms. A string of lights,
  // elevated plant boxes, and a little observatory give the set a silhouette.
  for (const [x, z, height, side] of [
    [-12.8, -4.3, 5.45, -1],
    [12.1, -4.28, 5.63, 1],
  ]) {
    box(x - 1.33, height / 2, z - 0.28, 0.13, height, 0.19, "694a43");
    box(x + 1.33, height / 2, z - 0.28, 0.13, height, 0.19, "694a43");
    box(x, height - 0.19, z, 3.18, 0.22, 1.12, "6f4b41");
    box(x, height - 0.055, z, 3.32, 0.073, 1.19, "ca9271");
    box(x, height - 0.84, z + 0.2, 0.11, 1.42, 0.13, "93725c");
    box(x + side * 1.25, height - 0.37, z + 0.42, 0.16, 0.53, 0.13, "a77b67");
    box(x - side * 1.22, height - 0.37, z + 0.42, 0.16, 0.53, 0.13, "a77b67");
    box(x, height - 0.13, z + 0.45, 2.74, 0.065, 0.083, "d2a589");
    for (let j = 0; j < 5; j++) {
      const lightX = x - side * (j * 0.76 - 1.08);
      const lightY = height + 0.26 + (j - 2) ** 2 * 0.078;
      box(lightX, lightY, z + 0.31, 0.36, 0.016, 0.038, "94735e");
    }
  }
  box(11.83, 5.76, -4.26, 0.2, 0.5, 0.2, "7b7779");

  // Kitchen: tiled backsplash, copper cookware and a bright enamel stove.
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 10; col++) {
      box(
        -12.19 + col * 0.365,
        1.03 + row * 0.29,
        -1.89,
        0.34,
        0.26,
        0.09,
        (row + col) % 2 ? "9f6658" : "c28568",
      );
    }
  cabinet(box, -10.57, -1.24, 3.98, 0.74, "87606a", "dfae92");
  cabinet(box, -9.6, 0.64, 1.56, 0.65, "b8634d", "e3bfac");
  box(-9.59, 0.98, 0.57, 1.36, 0.14, 0.87, "47434a");
  box(-9.61, 1.19, 0.53, 0.67, 0.24, 0.66, "ba7352");
  box(-9.61, 1.328, 0.53, 0.58, 0.04, 0.57, "7b3d38");
  for (const x of [-10.02, -9.2])
    box(x, 1.24, 0.54, 0.24, 0.052, 0.13, "d38b67");
  box(-11.53, 2.1, -1.77, 2.26, 0.13, 0.34, oak);
  for (const [i, color] of ["d18b6d", "d5a65f", "c7af7b", "81565d"].entries()) {
    box(-12.35 + i * 0.43, 2.3, -1.66, 0.31, 0.27, 0.28, color);
    box(-12.35 + i * 0.43, 2.455, -1.66, 0.32, 0.052, 0.3, "eed6ab");
  }
  box(-12.24, 0.52, 1.61, 0.54, 0.63, 0.5, "db9a72");
  box(-12.24, 0.855, 1.61, 0.76, 0.13, 0.77, "e4b49b");
  for (let i = 0; i < 5; i++)
    box(
      -11.83 + i * 0.15,
      0.95,
      -0.77,
      0.1,
      0.12,
      0.11,
      i % 2 ? "d3b66f" : "76915b",
    );

  // Library: bookcases, an open book and a cone of warm lamp light.
  box(-5.18, 1.34, -0.46, 3.45, 2.27, 0.48, "6b4c53");
  for (let row = 0; row < 3; row++) {
    box(-5.18, 0.4 + row * 0.74, -0.22, 3.5, 0.1, 0.54, "b08073");
    for (let k = 0; k < 10; k++) {
      const h = 0.26 + ((k * 7 + row) % 5) * 0.064;
      box(
        -6.62 + k * 0.31,
        0.46 + row * 0.74 + h / 2,
        -0.11,
        0.235,
        h,
        0.32,
        ["b47c8f", "cb9a65", "8fa382", "7c8ca8", "c1a9ab"][(k + row * 2) % 5],
      );
      box(
        -6.62 + k * 0.31,
        0.56 + row * 0.74,
        -0.272,
        0.2,
        0.026,
        0.02,
        "d3b497",
      );
    }
  }
  box(-4.69, 0.39, 2.45, 1.75, 0.34, 1.34, "a07283");
  box(-4.69, 0.58, 2.45, 1.65, 0.095, 1.19, "b88eab");
  box(-3.83, 0.51, 2.76, 0.88, 0.23, 0.67, "916d7d");
  box(-3.83, 0.645, 2.76, 0.93, 0.049, 0.71, "dbc7af");
  box(-3.83, 0.682, 2.76, 0.024, 0.049, 0.7, "754b60");
  for (const side of [-1, 1])
    for (let line = 0; line < 4; line++) {
      box(
        -3.83 + side * 0.222,
        0.676,
        2.56 + line * 0.112,
        0.32,
        0.014,
        0.014,
        "9a7c70",
      );
    }
  box(-6.46, 0.39, 2.41, 0.56, 0.2, 0.55, "7e626b");
  box(-6.46, 1.12, 2.41, 0.077, 1.41, 0.077, "ba966f");
  box(-6.46, 1.87, 2.41, 0.69, 0.4, 0.69, "dca875");
  box(-6.46, 1.64, 2.41, 0.76, 0.054, 0.76, amber);

  // Nap nook: a low daybed between the two noisy rooms.
  box(0.17, 0.405, 3.17, 3.26, 0.4, 1.63, "764b59");
  box(0.17, 0.645, 3.18, 3.34, 0.14, 1.68, "c18193");
  box(0.62, 0.74, 3.2, 1.98, 0.1, 1.39, "dda9aa");
  box(-0.87, 0.82, 3.16, 0.91, 0.25, 0.94, "f4c2a9");
  box(0.19, 1.03, 2.44, 3.32, 0.72, 0.22, "96576c");
  for (let i = -3; i <= 3; i++)
    box(0.19 + i * 0.44, 1.26, 2.56, 0.18, 0.11, 0.025, "c47e92");

  // Coding desks: glass, keys, seats and a small server rack.
  for (const [x, z, i] of [
    [4.4, 0.18, 0],
    [6.54, -0.52, 1],
  ]) {
    cabinet(box, x, z, 2.03, 0.69, "375366", "839aa6");
    monitor(box, x, z - 0.2, 0.995, i === 0);
    box(x, 0.38, z + 1.14, 0.49, 0.29, 0.49, "46677b");
    box(x, 0.58, z + 1.14, 0.69, 0.18, 0.65, "7686a2");
  }
  box(3.17, 0.85, -0.99, 0.76, 1.43, 0.75, "395264");
  for (let i = 0; i < 5; i++)
    box(3.17, 0.33 + i * 0.234, -0.606, 0.64, 0.16, 0.025, "547487");

  // Garden: glasshouse frame, planting bench, leaves and flowers.
  box(10.51, 0.72, 0.38, 3.38, 0.91, 1.43, "6d6951");
  box(10.51, 1.18, 0.38, 3.52, 0.15, 1.49, "a2b075");
  for (const x of [8.88, 12.14]) {
    box(x, 1.78, -0.49, 0.13, 3.18, 0.13, "839a77");
    box(x, 0.74, 1.12, 0.11, 1.08, 0.12, "6f936e");
  }
  box(10.51, 3.38, -0.49, 3.4, 0.14, 0.14, "a6be88");
  box(10.51, 2.65, -0.51, 3.32, 0.083, 0.086, "879969");
  for (let i = 0; i < 5; i++)
    box(9.23 + i * 0.64, 2.38, -0.56, 0.043, 1.67, 0.046, "6b8b69");

  for (const [px, py, pz, ps] of PLANT_SPOTS) planterPot(box, px, py, pz, ps);

  // Scattered low details finish the front edge without covering the cats.
  for (const x of [-13.4, -8, -2.8, 3.2, 7.5, 13.15]) {
    box(x, 0.27, 5.21, 0.38, 0.23, 0.36, "82584a");
    box(x, 0.64, 5.21, 0.23, 0.055, 0.23, "ffd6a7");
  }
  for (const x of [-0.4, 0.4])
    for (const z of [5.22, 5.68]) {
      floor(x, 0.152, z, 0.62, 0.033, 0.29, peach);
    }
  return { floor: [grid, terrace, tiles], props };
}

export function animateActivities(mesh, time, cat, coats, activity) {
  const kick = (id) =>
    activity?.id === id ? Math.sin(Math.PI * activity.progress) : 0;
  const clock = (id, speed) =>
    time + (activity?.id === id ? activity.progress * speed : 0);
  const happyFor = (id) => activity?.id === id;
  const box = mesh.box.bind(mesh);

  // Warm loft string-light lanterns swaying gently in the breeze + flickering loft lamps.
  for (const [x, z, height, side] of [
    [-12.8, -4.3, 5.45, -1],
    [12.1, -4.28, 5.63, 1],
  ]) {
    for (let j = 0; j < 5; j++) {
      const lightX = x - side * (j * 0.76 - 1.08);
      const lightY = height + 0.26 + (j - 2) ** 2 * 0.078;
      const sway = Math.sin(time * 1.45 + j * 1.2 + side) * 0.045;
      const bright = Math.sin(time * 2.2 + j * 1.7) > 0;
      box(
        lightX + sway,
        lightY - 0.125,
        z + 0.31,
        0.09,
        0.21,
        0.105,
        bright ? "ffe5b2" : j % 2 ? "f3b986" : "f9d5a3",
        sway * 1.5,
      );
    }
  }
  for (const [x, direction] of [
    [-13.45, -1],
    [13.45, 1],
  ]) {
    const glow = 0.38 + Math.sin(time * 2.4 + direction) * 0.025;
    box(x + direction * 0.5, 2.55, -4.7, glow, 0.44, glow, "ffd59a");
  }
  // Gently flickering front walkway bollards.
  for (const x of [-13.4, -8, -2.8, 3.2, 7.5, 13.15]) {
    const pulse = (Math.sin(time * 2.6 + x * 0.8) + 1) * 0.5;
    box(x, 0.49, 5.21, 0.15, 0.25, 0.15, pulse > 0.55 ? "ffe0ab" : "ffb97d");
  }

  // Moss's planter bobs as droplets reach it.
  const waterPulse = (Math.sin(clock("moss", 3) * 4) + 1) * 0.5 * (0.4 + kick("moss"));
  for (const plant of PLANT_SPOTS) {
    planterLeaves(box, ...plant, time, plant === mossPlanter ? waterPulse : 0);
  }

  // Cloud (snow-white, top-left loft): peers down at the workshop, bats playfully, occasionally grooms.
  const cloudGroom = !happyFor("cloud") && time % 14 > 11.2;
  cat(mesh, -12.35, 5.43, -4.08, 0.44, 1.09, coats[6], time, time, {
    id: "cloud",
    pose: cloudGroom ? "groom" : "work",
    gaze: happyFor("cloud") ? 0.35 : 0.2 + Math.sin(time * 0.9) * 0.18,
    headPitch: cloudGroom ? -0.22 : -0.14 + Math.sin(time * 1.4) * 0.07,
    headRoll: Math.sin(time * 1.1) * 0.18,
    paw: 0.04 + Math.sin(time * 2.6) * 0.06 + kick("cloud") * 0.24,
    eyes: happyFor("cloud") ? "happy" : undefined,
    tailMood: happyFor("cloud") ? "happy" : "normal",
    earPerk: happyFor("cloud") ? 0.8 : 0.35,
  });

  // Comet (starry midnight tuxedo, top-right observatory) + gently panning telescope & lens glint.
  const cometStargaze = !happyFor("comet") && time % 11 > 7.5;
  const scopeYaw = -0.38 + Math.sin(time * 0.55) * 0.12;
  const scopeBob = Math.sin(time * 0.9) * 0.03;
  box(11.97, 6.04 + scopeBob, -4.31, 0.75, 0.3, 0.29, "99b2b3", scopeYaw);
  box(12.28, 6.05 + scopeBob * 1.3, -4.44, 0.25, 0.42, 0.42, "d1ac89", scopeYaw);
  box(12.42, 6.05 + scopeBob * 1.5, -4.48, 0.117, 0.29, 0.31, Math.sin(time * 3.1) > 0.7 ? "b8e7ff" : "7e9eaa", scopeYaw);
  cat(
    mesh,
    11.17,
    5.6,
    -4.14,
    -0.16 + kick("comet") * 0.35,
    1.06,
    coats[7],
    time,
    time + 1,
    {
      id: "comet",
      pose: "work",
      gaze: cometStargaze ? -0.35 : 0.12,
      headPitch: cometStargaze ? 0.24 : -0.05,
      headRoll: cometStargaze ? 0.18 : 0.06,
      bodyPitch: cometStargaze ? 0.06 : -0.08,
      paw: kick("comet") * 0.15,
      eyes: happyFor("comet") ? "happy" : cometStargaze ? "normal" : "wink",
      tailMood: happyFor("comet") ? "happy" : "normal",
    },
  );
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? -1 : 1;
    const flicker = (Math.sin(time * 1.5 + i * 1.9) + 1) / 2;
    const x = side * (8.5 + (i % 6) * 1.11) + Math.sin(time * 0.4 + i) * 0.25;
    const y = 3.2 + (i % 4) * 0.96 + Math.sin(time * 0.54 + i) * 0.16;
    const z = -4.6 + (i % 3) * 0.52;
    const size = 0.028 + 0.054 * flicker;
    box(x, y, z, size, size, size, i % 3 ? "caa78d" : "ffd19c");
  }

  // Miso (sunny ginger tabby, kitchen): cheerful swaying chef + glowing burners & simmering soup.
  const cooking = clock("miso", 3.5);
  const stir = Math.sin(cooking * 6) * (0.075 + kick("miso") * 0.2);
  for (const bx of [-9.9, -9.33])
    box(bx, 1.059, 0.6, 0.37, 0.027, 0.39, Math.sin(cooking * 4 + bx) > 0 ? "e68657" : "bb6d51");
  box(-9.61, 1.355 + Math.sin(cooking * 5) * 0.012, 0.53, 0.45, 0.027, 0.44, "f2b868");
  for (let b = 0; b < 3; b++) {
    const pop = (cooking * 1.4 + b * 0.33) % 1;
    const bs = 0.07 * Math.sin(pop * Math.PI);
    box(-9.73 + b * 0.12, 1.37 + pop * 0.06, 0.48 + (b % 2) * 0.09, bs, bs, bs, "ffe1a8");
  }
  cat(mesh, -10.84, 0.2, 1.42, -0.43, 1.88, coats[0], cooking * 5, time, {
    id: "miso",
    accessory: "apron",
    pose: "work",
    hat: true,
    gaze: 0.72 + kick("miso") * 0.45,
    headPitch: -0.08 + Math.sin(cooking * 3.5) * 0.05,
    headRoll: Math.sin(cooking * 2.2) * 0.14,
    bodyRoll: Math.sin(cooking * 2.6) * 0.05,
    paw: stir,
    eyes: happyFor("miso") ? "happy" : undefined,
    tailMood: happyFor("miso") ? "happy" : "normal",
  });
  // Copper ladle and curling steam above the pot.
  box(-10.0 + stir, 1.27, 1.1, 0.12, 0.43, 0.11, "d2a167");
  box(-9.94 + stir, 1.52, 1.09, 0.18, 0.12, 0.13, "eed0a4");
  for (let i = 0; i < 5; i++) {
    const rise = (cooking * 0.62 + i * 0.21) % 1;
    const size = 0.15 + rise * 0.2;
    box(
      -9.61 + Math.sin(rise * 7 + i) * 0.17,
      1.43 + rise * 1.19,
      0.53 + rise * 0.14,
      size,
      size * 0.76,
      size * 0.88,
      ["e7bfa1", "c79379", "a77971"][Math.min(2, Math.floor(rise * 3))],
    );
  }

  // Tofu (creamy milk-tea Siamese with glasses, library): reads & tilts head while pages curl & flip.
  cat(mesh, -5.02, 0.65, 2.43, 0.3, 1.66, coats[2], time, time + 1, {
    id: "tofu",
    accessory: "glasses",
    pose: "work",
    gaze: 0.35 + Math.sin(time * 1.1) * 0.16,
    headPitch: -0.15 + Math.sin(time * 0.8) * 0.05,
    headRoll: Math.sin(time * 0.55) * 0.12,
    paw: Math.sin(time * 1.4) * 0.035 + kick("tofu") * 0.22,
    eyes: happyFor("tofu") ? "happy" : undefined,
    tailMood: happyFor("tofu") ? "happy" : "normal",
  });
  const flipPhase = activity?.id === "tofu" ? activity.progress : (time * 0.42) % 1;
  const pageTurn = flipPhase > 0.65 ? Math.sin(((flipPhase - 0.65) / 0.35) * Math.PI) : 0;
  // Softly fluttering & turning book page with curved arch + tiny ink line.
  const px = -3.83 + (0.18 - pageTurn * 0.36);
  const py = 0.69 + pageTurn * 0.26;
  box(px, py, 2.76, 0.36 * (1 - pageTurn * 0.55), 0.03 + pageTurn * 0.14, 0.62, "fdf2dc", pageTurn * 0.6);
  box(px, py + 0.02 + pageTurn * 0.04, 2.76, 0.2, 0.012, 0.015, "9a7c70");

  // Ember (charcoal-plum tortie with ember patches, nap nook): cozy curled nap + periodic big cat stretch!
  const emberCycle = time % 15;
  const emberStretching = !happyFor("ember") && emberCycle > 12.2 && emberCycle < 14.4;
  const emberPose = happyFor("ember")
    ? (kick("ember") > 0.25 ? "stretch" : "sit")
    : emberStretching
      ? "stretch"
      : "nap";
  cat(
    mesh,
    -0.15,
    0.72 + kick("ember") * 0.14,
    3.23,
    kick("ember") * 0.22,
    1.76,
    coats[4],
    time,
    time,
    {
      id: "ember",
      accessory: "scarf",
      scarfColor: "8dc49e",
      pose: emberPose,
      eyes: happyFor("ember") || emberStretching ? "happy" : "sleep",
      tailMood: happyFor("ember") || emberStretching ? "happy" : "curl",
    },
  );
  if (emberPose === "nap") {
    for (let i = 0; i < 2; i++) {
      const rise = (time * 0.45 + i * 0.49) % 1;
      const y = 1.25 + rise * 0.96,
        z = 3.15 - rise * 0.22,
        x = 0.61 + rise * 0.3;
      const scale = 0.72 + rise * 0.27;
      box(x, y + 0.135 * scale, z, 0.23 * scale, 0.037, 0.026, "eab1bd");
      box(x + 0.03 * scale, y + 0.088 * scale, z, 0.056 * scale, 0.055 * scale, 0.025, "eab1bd");
      box(x, y + 0.043 * scale, z, 0.05 * scale, 0.055 * scale, 0.025, "eab1bd");
      box(x - 0.04 * scale, y - 0.01 * scale, z, 0.052 * scale, 0.055 * scale, 0.025, "eab1bd");
      box(x, y - 0.05 * scale, z, 0.23 * scale, 0.037, 0.026, "eab1bd");
    }
  }

  // Pebble & Fern (coding desks): animated typing keycaps, scrolling code, blinking cursor, power & server LEDs!
  for (const [x, z, i] of [
    [4.4, 0.18, 0],
    [6.54, -0.52, 1],
  ]) {
    const id = i === 0 ? "pebble" : "fern";
    const typing = clock(id, 3);
    const coat = i === 0 ? coats[3] : coats[8];
    const deskZ = z - 0.2;
    const top = 0.995;
    cat(
      mesh,
      x - 0.38,
      0.64,
      z + 1.16,
      -0.91,
      1.52,
      coat,
      typing * 8,
      time + i,
      {
        id,
        pose: "work",
        accessory: "headset",
        headsetColor: i === 0 ? "567780" : "9c667c",
        headsetBandColor: i === 0 ? "86a1a6" : "cfa1b4",
        gaze: 0.75 + kick(id) * 0.7,
        headPitch: 0.06 + Math.sin(typing * 2.2) * 0.06,
        headRoll: Math.sin(typing * 1.3 + i) * 0.12,
        bodyRoll: Math.sin(typing * 2.4 + i) * 0.04,
        paw: Math.sin(typing * 11 + i) * (0.06 + kick(id) * 0.12),
        eyes: happyFor(id) ? "happy" : undefined,
        tailMood: happyFor(id) ? "happy" : "normal",
      },
    );
    // Animated monitor LED pulse.
    box(x + 0.25, top + 0.29, deskZ + 0.115, 0.07, 0.031, 0.012, Math.sin(typing * 3.5 + i) > 0 ? mint : "ffd89c");
    // Animated depressing keyboard keys.
    const activeKey = Math.floor(typing * 6 + i * 3) % 8;
    for (let k = 0; k < 8; k++) {
      const pressed = k === activeKey;
      box(
        x - 0.43 + k * 0.12,
        top + (pressed ? 0.082 : 0.094),
        deskZ + 0.64,
        0.076,
        0.016,
        0.118,
        pressed ? "f2aa87" : "b7b9c7",
      );
    }
    // Scrolling syntax-highlighted code lines + blinking terminal cursor!
    const large = i === 0;
    const baseLineY = large ? 1.91 : 1.78;
    for (let row = 0; row < 4; row++) {
      const width = [0.98, 0.58, 0.76, 0.44][(row + Math.floor(typing * 1.8 + i)) % 4] * (large ? 1 : 0.78);
      const lineX = x - (large ? 0.62 : 0.44) + width / 2;
      const lineY = baseLineY - row * 0.14;
      box(lineX, lineY, z - 0.092, width, 0.039, 0.013, [mint, "81b9dc", peach, "d5aeda"][row]);
      if (row === 3 && Math.floor(time * 2.8 + i) % 2 === 0) {
        box(lineX + width / 2 + 0.05, lineY, z - 0.09, 0.036, 0.05, 0.014, "fff6e8");
      }
    }
  }
  // Animated server rack LEDs blinking cleanly on all 5 units.
  for (let i = 0; i < 5; i++) {
    const blink = (Math.floor(time * 4.5 + i * 1.7) + i) % 3 === 0;
    box(
      3.36,
      0.33 + i * 0.234,
      -0.581,
      0.05,
      0.064,
      0.018,
      blink ? "ffd89c" : i % 2 ? mint : "81b9dc",
    );
  }

  // Moss (matcha sage-mint tabby with berry-coral scarf, garden): sways gently watering plants.
  cat(mesh, 9.77, 0.2, 2.03, -0.47, 1.74, coats[5], time * 4, time, {
    id: "moss",
    accessory: "scarf",
    scarfColor: "d66b78",
    pose: "work",
    gaze: 0.72 + kick("moss") * 0.48,
    headPitch: -0.06 + Math.sin(time * 1.2) * 0.05,
    headRoll: Math.sin(time * 0.9) * 0.15,
    bodyRoll: Math.sin(time * 1.8) * 0.045,
    paw: Math.sin(time * 3) * 0.065 + kick("moss") * 0.18,
    eyes: happyFor("moss") ? "happy" : undefined,
    tailMood: happyFor("moss") ? "happy" : "normal",
  });
  // The watering can sits in front of the paw, low and clear of the face.
  const canX = 10.54;
  const canY = 0.73 + Math.sin(time * 2) * 0.025 + kick("moss") * 0.08;
  const canZ = 2.43;
  const nozzleX = 11.04;
  const nozzleY = canY + 0.14 - kick("moss") * 0.04;
  const nozzleZ = 2.74;
  box(canX, canY, canZ, 0.49, 0.36, 0.37, "518da8");
  box(canX, canY + 0.19, canZ, 0.36, 0.045, 0.28, "93c5d3");
  box(canX, canY + 0.217, canZ, 0.17, 0.027, 0.14, "36647a");
  box(canX - 0.32, canY, canZ, 0.06, 0.27, 0.10, "80b3c6");
  for (const height of [-0.12, 0.12])
    box(canX - 0.23, canY + height, canZ, 0.22, 0.06, 0.10, "80b3c6");

  // The tube and its brass rose meet the first drop at the same outlet.
  const neckX = canX + 0.18;
  const neckZ = canZ + 0.13;
  const spoutYaw = Math.atan2(nozzleZ - neckZ, nozzleX - neckX);
  box(
    (neckX + nozzleX) / 2,
    nozzleY,
    (neckZ + nozzleZ) / 2,
    Math.hypot(nozzleX - neckX, nozzleZ - neckZ),
    0.09, 0.1, "78adbf", spoutYaw,
  );
  box(nozzleX, nozzleY, nozzleZ, 0.13, 0.16, 0.17, "ffd298", spoutYaw);
  const [plantX, soilY, plantZ, size] = mossPlanter;
  for (let i = 0; i < 6; i++) {
    const fall = (clock("moss", 3) * 0.79 + i / 6) % 1;
    box(
      nozzleX + 0.05 + (plantX - nozzleX - 0.05) * fall,
      nozzleY - 0.04 + (soilY + size * 0.39 - nozzleY) * fall ** 2,
      nozzleZ + (plantZ - nozzleZ) * fall,
      0.074, 0.086, 0.074, "b9e9f6",
    );
  }
}
