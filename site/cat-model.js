// Voxel cats shared by the workshop and the footer. Every cat is built from
// shaded boxes: rounded cheeks, stepped triangular ears, irises with slit
// pupils, whiskers, haunches, tabby stripes and a tail that curls and waves.

const corners = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];
const faces = [
  [[3, 2, 1, 0], 0.62],
  [[4, 5, 6, 7], 0.85],
  [[0, 4, 7, 3], 0.69],
  [[2, 6, 5, 1], 0.77],
  [[0, 1, 5, 4], 0.54],
  [[7, 6, 2, 3], 1],
];
const triangles = [0, 1, 2, 0, 2, 3];
const colorCache = new Map();

export class Mesh {
  vertices = new Float32Array(120_000);
  count = 0;

  box(x, y, z, width, height, depth, hex, yaw = 0) {
    if (this.count + 216 > this.vertices.length) {
      const expanded = new Float32Array(this.vertices.length * 2);
      expanded.set(this.vertices);
      this.vertices = expanded;
    }
    if (!colorCache.has(hex)) {
      colorCache.set(
        hex,
        [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
      );
    }
    const color = colorCache.get(hex);
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    const points = corners.map(([a, b, c]) => [
      x + (a * width * cos - c * depth * sin) / 2,
      y + (b * height) / 2,
      z + (a * width * sin + c * depth * cos) / 2,
    ]);
    for (const [face, light] of faces) {
      for (const i of triangles) {
        this.vertices.set(points[face[i]], this.count);
        this.vertices[this.count + 3] = color[0] * light;
        this.vertices[this.count + 4] = color[1] * light;
        this.vertices[this.count + 5] = color[2] * light;
        this.count += 6;
      }
    }
  }

  data() {
    return this.vertices.subarray(0, this.count);
  }
}

// [fur, chest and muzzle, markings, irises]
export const coats = [
  ["e09a65", "ffdbad", "ad6244", "c9a43c"],
  ["575459", "d6c7b9", "807477", "a9c46a"],
  ["c9b8a2", "fff2de", "8e8379", "7fae8c"],
  ["a2a5ad", "e3d5ce", "777780", "d8b04a"],
  ["cc8061", "f4bc9b", "6e4944", "b8c25a"],
  ["a4a891", "e2d0af", "6c7969", "d9a447"],
  ["eac6ad", "fff0d3", "c08b6b", "79a7c4"],
  ["946957", "d2a694", "634840", "c7b04e"],
];

/**
 * Adds one cat to `mesh`, standing at (x, y, z) and facing `angle` (0 = +x).
 * Poses: walking (default), "work" (upright, paws busy), "nap", "sit",
 * "leap" (legs stretched mid-jump) and "climb" (fast scrambling gait).
 */
export function cat(mesh, x, y, z, angle, size, coat, stride, time, action = {}) {
  const [body, chest, stripe, iris = "c9a43c"] = coat;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const pose = action.pose;
  const working = pose === "work",
    asleep = pose === "nap",
    sitting = pose === "sit",
    leaping = pose === "leap",
    climbing = pose === "climb";
  const upright = working || sitting;
  const breathe = Math.sin(time * (asleep ? 1.6 : 2.6)) * 0.021;
  const bob = upright
    ? breathe + (sitting ? 0.19 : 0.09)
    : leaping
      ? 0.02
      : Math.abs(Math.sin(stride)) * 0.037;
  const down = asleep ? -0.27 : 0;
  const glance = action.gaze ?? (working || asleep ? 0.65 : 0);
  const headAngle = angle + glance;
  const headCos = Math.cos(headAngle);
  const headSin = Math.sin(headAngle);
  // Heads nod down a touch while sleeping and tilt now and then while sitting.
  const tilt = sitting ? Math.sin(time * 0.7) * 0.025 : 0;
  const box = (px, py, pz, w, h, d, color, rotation) =>
    mesh.box(
      x + px * size,
      y + (py + down) * size,
      z + pz * size,
      w * size,
      h * size,
      d * size,
      color,
      rotation,
    );
  const part = (px, py, pz, w, h, d, color) =>
    box(px * cos - pz * sin, py, px * sin + pz * cos, w, h, d, color, angle);
  const headX = sitting ? 0.22 : 0.29;
  const head = (px, py, pz, w, h, d, color) => {
    const offset = px - 0.29;
    box(
      headX * cos + offset * headCos - pz * headSin,
      py + bob + tilt * pz,
      headX * sin + offset * headSin + pz * headCos,
      w,
      h,
      d,
      color,
      headAngle,
    );
  };

  // Body: a long torso with shoulders, haunches and a pale chest.
  if (sitting) {
    part(-0.12, 0.27, 0, 0.5, 0.4, 0.44, body);
    part(0.07, 0.5, 0, 0.3, 0.42, 0.38, body);
    part(0.2, 0.47, 0, 0.1, 0.34, 0.3, chest);
    for (const side of [-1, 1])
      part(-0.16, 0.23, side * 0.2, 0.36, 0.3, 0.07, body);
  } else {
    part(
      -0.08,
      0.42 + bob,
      0,
      asleep ? 0.86 : 0.72,
      0.36 + breathe,
      asleep ? 0.5 : 0.38,
      body,
    );
    if (working) part(-0.03, 0.48, 0, 0.46, 0.61, 0.42, body);
    part(0.21, 0.39 + bob, 0, 0.19, 0.3, 0.33, chest);
    if (!working)
      for (let k = 0; k < 3; k++)
        part(-0.3 + k * 0.17, 0.605 + bob + breathe / 2, 0, 0.055, 0.02, 0.4, stripe);
    for (const side of [-1, 1]) {
      part(-0.3, 0.38 + bob, side * 0.17, 0.26, 0.28, 0.06, body);
      part(0.12, 0.42 + bob, side * 0.165, 0.16, 0.22, 0.06, body);
    }
  }
  if (action.hat) {
    head(0.29, 0.92, 0, 0.44, 0.12, 0.48, "f5d7bd");
    head(0.24, 1.06, 0, 0.44, 0.18, 0.5, "fff0d7");
    head(0.4, 1.055, 0, 0.14, 0.14, 0.48, "f0d6c0");
  }

  // Head: skull, cheek fluff, muzzle, nose, chin and forehead stripes.
  head(0.31, 0.62, 0, 0.4, 0.33, 0.44, body);
  head(0.33, 0.55, 0, 0.34, 0.12, 0.5, body);
  head(0.462, 0.545, 0, 0.12, 0.16, 0.3, chest);
  head(0.47, 0.49, 0, 0.09, 0.05, 0.17, chest);
  head(0.536, 0.592, 0, 0.03, 0.045, 0.075, "c98479");
  head(0.531, 0.548, 0, 0.015, 0.03, 0.02, "8a5d55");
  head(0.425, 0.73, 0, 0.19, 0.1, 0.38, stripe);
  head(0.505, 0.72, 0, 0.07, 0.12, 0.05, stripe);
  head(0.505, 0.73, 0, 0.07, 0.08, 0.16, body);
  if (action.accessory === "apron") {
    part(0.22, 0.42 + bob, 0, 0.095, 0.31, 0.3, "d9a8a1");
    part(0.248, 0.385 + bob, 0, 0.048, 0.094, 0.14, "f2cfc1");
  }
  if (action.accessory === "scarf")
    part(0.19, 0.46 + bob, 0, 0.2, 0.075, 0.435, "b5c193");

  const blink = asleep || time % 4.7 < 0.115;
  // One ear flicks every few seconds, like a cat listening to something.
  const flick = (side) =>
    side === (Math.floor(time / 6.3) % 2 ? 1 : -1) && time % 6.3 < 0.22
      ? 0.035
      : 0;
  for (const side of [-1, 1]) {
    const twitch = flick(side);
    const ear = side * (0.15 + twitch * 0.6);
    head(0.3, 0.81, side * 0.15, 0.16, 0.07, 0.15, body);
    head(0.305, 0.865, ear, 0.12, 0.06, 0.1, body);
    head(0.31, 0.91 - twitch * 0.4, ear + side * 0.012, 0.07, 0.05, 0.05, stripe);
    head(0.375, 0.845, side * 0.15, 0.02, 0.08, 0.075, "e1a196");
    head(0.372, 0.885, ear, 0.02, 0.04, 0.04, "e1a196");

    // Eyes: an iris with a slit pupil and a catchlight.
    head(0.512, 0.664, side * 0.128, 0.03, blink ? 0.02 : 0.095, 0.09, blink ? "3b302b" : iris);
    if (!blink) {
      head(0.522, 0.664, side * 0.128, 0.02, 0.085, 0.026, "1d1815");
      head(0.531, 0.688, side * 0.112, 0.012, 0.022, 0.022, "fff7e6");
    }

    // Whisker pads and three whiskers fanning out on each side.
    head(0.5, 0.537, side * 0.07, 0.07, 0.06, 0.1, chest);
    for (let k = 0; k < 3; k++)
      head(0.5, 0.56 - k * 0.022, side * (0.27 + k * 0.01), 0.012, 0.009, 0.2 - k * 0.02, "f8ecdd");

    if (action.accessory === "glasses") {
      const lens = side * 0.137;
      head(0.546, 0.718, lens, 0.023, 0.024, 0.143, "745948");
      head(0.546, 0.614, lens, 0.023, 0.024, 0.143, "745948");
      head(0.546, 0.666, lens + side * 0.066, 0.023, 0.097, 0.023, "745948");
    }
    if (action.accessory === "headset") {
      head(0.26, 0.78, side * 0.225, 0.13, 0.185, 0.07, "567780");
    }
    if (working) {
      const reach = side * (action.paw ?? 0);
      part(0.44 + reach, 0.4 + reach, side * 0.13, 0.34, 0.12, 0.14, chest);
      part(-0.18, 0.19, side * 0.145, 0.27, 0.19, 0.16, body);
      continue;
    }
    if (asleep) {
      part(0.29, 0.41, side * 0.15, 0.25, 0.1, 0.18, chest);
      continue;
    }
    if (sitting) {
      // Straight front legs with white socks, back paws tucked by the haunches.
      const lift = action.paw && side === 1 ? action.paw : 0;
      part(0.2 + lift * 0.5, 0.2 + lift, side * 0.1, 0.1, 0.36, 0.1, body);
      part(0.23 + lift * 0.6, 0.04 + lift, side * 0.1, 0.14, 0.07, 0.12, chest);
      part(0.0, 0.05, side * 0.2, 0.2, 0.08, 0.1, chest);
      continue;
    }
    for (const leg of [-1, 1]) {
      const swing = leaping
        ? leg * 0.15
        : Math.sin(stride) * side * leg * (climbing ? 0.16 : 0.126);
      const lift = leaping ? 0.05 : Math.max(0, Math.cos(stride) * side * leg) * 0.06;
      part(leg * 0.225 + swing, 0.19 + lift, side * 0.13, 0.11, 0.27, 0.1, body);
      part(
        leg * 0.225 + swing * 1.2 + 0.022,
        0.06 + lift,
        side * 0.13,
        0.15,
        0.07,
        0.12,
        leg === 1 ? chest : body,
      );
    }
    part(-0.16, 0.55 + bob, side * 0.193, 0.073, 0.14, 0.02, stripe);
  }
  if (action.accessory === "headset")
    head(0.25, 0.86, 0, 0.126, 0.041, 0.49, "86a1a6");

  // Tail: nine segments. Awake, it rises in an S that waves from base to tip;
  // sitting, it wraps around the paws; asleep, it curls round the body.
  const segments = 9;
  const speed = asleep ? 1.1 : upright ? 1.6 : 3.4;
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const thick = 0.115 - t * 0.04;
    const color = i >= segments - 2 ? stripe : i % 3 === 1 ? stripe : body;
    if (asleep || upright) {
      const a = t * 2.4;
      const reach = sitting ? 0.36 : 0.42;
      const wave = Math.sin(time * speed - i * 0.5) * 0.02 * t;
      part(
        -0.28 + Math.sin(a) * reach * 0.9 - (sitting ? 0.1 : 0) + wave,
        (sitting ? 0.06 : 0.2) + t * 0.02,
        (0.24 - Math.cos(a) * 0.24) * (sitting ? 1.15 : 1),
        thick,
        thick * 0.9,
        thick,
        color,
      );
      continue;
    }
    const wave = Math.sin(time * speed - i * 0.55) * 0.05 * (0.3 + t);
    const rise = leaping ? 0.03 : climbing ? 0.02 : 0.045;
    part(
      -0.44 - i * 0.06 * (1 - t * 0.2),
      0.5 + bob + i * rise + t * t * (leaping ? 0 : 0.12),
      wave,
      thick + 0.01,
      thick,
      thick,
      color,
    );
  }
}
