// Rounded chibi-voxel cats shared by the workshop and the footer. Every cat
// is built from plush superellipsoids and soft rounded cones: wide mochi
// cheeks, rosy blush, big sparkling eyes, outward-tilted ears with pink insides,
// plump belly, stubby bean paws, varied coat patterns and an expressive tail.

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
  [[3, 2, 1, 0], 0.72],
  [[4, 5, 6, 7], 0.94],
  [[0, 4, 7, 3], 0.78],
  [[2, 6, 5, 1], 0.86],
  [[0, 1, 5, 4], 0.65],
  [[7, 6, 2, 3], 1],
];
const triangles = [0, 1, 2, 0, 2, 3];
const colorCache = new Map();

const basisYaw = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};
const basisPitch = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
};
const basisRoll = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c];
};
function mulBasis(a, b) {
  return [
    a[0] * b[0] + a[3] * b[1] + a[6] * b[2],
    a[1] * b[0] + a[4] * b[1] + a[7] * b[2],
    a[2] * b[0] + a[5] * b[1] + a[8] * b[2],
    a[0] * b[3] + a[3] * b[4] + a[6] * b[5],
    a[1] * b[3] + a[4] * b[4] + a[7] * b[5],
    a[2] * b[3] + a[5] * b[4] + a[8] * b[5],
    a[0] * b[6] + a[3] * b[7] + a[6] * b[8],
    a[1] * b[6] + a[4] * b[7] + a[7] * b[8],
    a[2] * b[6] + a[5] * b[7] + a[8] * b[8],
  ];
}
const rotBasis = (yaw = 0, pitch = 0, roll = 0) => {
  let m = basisYaw(yaw);
  if (pitch) m = mulBasis(m, basisPitch(pitch));
  if (roll) m = mulBasis(m, basisRoll(roll));
  return m;
};

// Unit superellipsoids, cached by detail and roundness.
const shapes = new Map();
const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
function shape(segU, segV, e) {
  const key = `${segU}:${segV}:${e}`;
  if (shapes.has(key)) return shapes.get(key);
  const at = (i, j) => {
    const u = -Math.PI + (i / segU) * Math.PI * 2;
    const v = -Math.PI / 2 + (j / segV) * Math.PI;
    const cv = Math.cos(v), sv = Math.sin(v), cu = Math.cos(u), su = Math.sin(u);
    const p = [spow(cv, e) * spow(cu, e), spow(sv, e), spow(cv, e) * spow(su, e)];
    const n = [spow(cv, 2 - e) * spow(cu, 2 - e), spow(sv, 2 - e), spow(cv, 2 - e) * spow(su, 2 - e)];
    const l = Math.hypot(...n) || 1;
    return [p, n.map((c) => c / l)];
  };
  const out = [];
  for (let j = 0; j < segV; j++)
    for (let i = 0; i < segU; i++) {
      const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      for (const k of triangles) out.push(...q[k][0], ...q[k][1]);
    }
  const quads = new Float32Array(out);
  shapes.set(key, quads);
  return quads;
}

// A soft plush rounded-tip cone for cat ears.
function cone(segU, segV) {
  const key = `cone:${segU}:${segV}`;
  if (shapes.has(key)) return shapes.get(key);
  const at = (i, j) => {
    const u = -Math.PI + (i / segU) * Math.PI * 2;
    const t = j / segV;
    // Rounds gently into a plush dome at the tip instead of a sharp spike.
    const r = j === segV ? 0 : Math.pow(1 - t * 0.92, 0.72) * (0.9 + 0.14 * Math.sin(t * Math.PI));
    const y = j === segV ? 0.96 : -1 + 1.96 * Math.sin((t * Math.PI) / 2) * 0.35 + 1.96 * t * 0.65;
    const cu = Math.cos(u), su = Math.sin(u);
    const p = j === segV ? [0, 0.96, 0] : [spow(cu, 0.85) * r, y, spow(su, 0.85) * r];
    const n = j === segV ? [0, 1, 0] : [cu, 0.48 + t * 0.7, su];
    const l = Math.hypot(...n) || 1;
    return [p, n.map((c) => c / l)];
  };
  const out = [];
  for (let j = 0; j < segV; j++)
    for (let i = 0; i < segU; i++) {
      const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      for (const k of triangles) out.push(...q[k][0], ...q[k][1]);
    }
  const quads = new Float32Array(out);
  shapes.set(key, quads);
  return quads;
}

export class Mesh {
  vertices = new Float32Array(180_000);
  count = 0;
  /** 0 draws plain boxes; above 0 draws rounded shapes (1 = ellipsoid). */
  round = 0;
  /** Parts smaller than this stay boxes (whiskers, catchlights). */
  minRound = 0;
  /** Uses warm plush shading instead of dark directional shadows. */
  fur = false;
  /** Keeps luminous highlights/eyes crisp and un-darkened. */
  flat = false;
  /** Draws the next parts as plush cones (ears). */
  cone = false;
  /** Reduces mesh segments when painting onto 2D software Canvas. */
  lowDetail = false;

  grow(n) {
    if (this.count + n > this.vertices.length) {
      const expanded = new Float32Array(Math.max(this.vertices.length * 2, this.count + n));
      expanded.set(this.vertices.subarray(0, this.count));
      this.vertices = expanded;
    }
  }

  box(x, y, z, width, height, depth, hex, rot = 0) {
    if (!colorCache.has(hex)) {
      colorCache.set(
        hex,
        [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
      );
    }
    const color = colorCache.get(hex);
    const isMat = typeof rot !== "number";
    const cos = isMat ? rot[0] : Math.cos(rot);
    const sin = isMat ? rot[2] : Math.sin(rot);
    const smallest = Math.min(width, height, depth);
    if (this.round > 0 && smallest > this.minRound) {
      const biggest = Math.max(width, height, depth);
      const rel = this.minRound > 0 ? biggest / (this.minRound * 8) : 2;
      const segU = this.lowDetail
        ? (rel > 1.3 ? 8 : 6)
        : (rel > 2.2 ? 12 : rel > 1.0 ? 8 : 6);
      const segV = this.lowDetail
        ? (segU > 6 ? 4 : 3)
        : (segU > 8 ? 6 : segU > 6 ? 5 : 4);
      const quads = this.cone ? cone(this.lowDetail ? 6 : 8, 4) : shape(segU, segV, this.round);
      this.grow(quads.length);
      const hw = width / 2, hh = height / 2, hd = depth / 2;
      const ihw = 1 / (hw || 1), ihh = 1 / (hh || 1), ihd = 1 / (hd || 1);
      const v = this.vertices;
      const [r, g, b] = color;
      const fur = this.fur, flat = this.flat;
      let o = this.count;
      for (let k = 0; k < quads.length; k += 6) {
        const lx = quads[k] * hw, ly = quads[k + 1] * hh, lz = quads[k + 2] * hd;
        let wx, wy, wz;
        let ax = quads[k + 3] * ihw, ay = quads[k + 4] * ihh, az = quads[k + 5] * ihd;
        const len = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
        ax *= len; ay *= len; az *= len;
        let nx, ny, nz;
        if (isMat) {
          wx = x + lx * rot[0] + ly * rot[3] + lz * rot[6];
          wy = y + lx * rot[1] + ly * rot[4] + lz * rot[7];
          wz = z + lx * rot[2] + ly * rot[5] + lz * rot[8];
          nx = ax * rot[0] + ay * rot[3] + az * rot[6];
          ny = ax * rot[1] + ay * rot[4] + az * rot[7];
          nz = ax * rot[2] + ay * rot[5] + az * rot[8];
        } else {
          wx = x + lx * cos - lz * sin;
          wy = y + ly;
          wz = z + lx * sin + lz * cos;
          nx = ax * cos - az * sin;
          ny = ay;
          nz = ax * sin + az * cos;
        }
        if (flat) {
          const l = 0.94 + 0.06 * Math.max(0, ny);
          v[o] = wx; v[o + 1] = wy; v[o + 2] = wz;
          v[o + 3] = Math.min(1, r * l);
          v[o + 4] = Math.min(1, g * l);
          v[o + 5] = Math.min(1, b * l);
        } else if (fur) {
          // Soft plush vinyl/clay hemisphere lighting: bright, warm, no muddy shadows.
          let l = 0.79 + 0.17 * ny + 0.13 * nz + 0.05 * nx;
          l = l < 0.62 ? 0.62 : l > 1.05 ? 1.05 : l;
          const sh = l < 0.8 ? (0.8 - l) * 0.5 : 0;
          v[o] = wx; v[o + 1] = wy; v[o + 2] = wz;
          v[o + 3] = Math.min(1, r * l * (1 - sh * 0.06));
          v[o + 4] = Math.min(1, g * l * (1 - sh * 0.14));
          v[o + 5] = Math.min(1, b * l * (1 + sh * 0.05));
        } else {
          let l = 0.6 + 0.33 * ny + 0.15 * nz + 0.07 * nx;
          l = l < 0.36 ? 0.36 : l > 1.05 ? 1.05 : l;
          const cool = l < 0.72 ? (0.72 - l) * 0.35 : 0;
          v[o] = wx; v[o + 1] = wy; v[o + 2] = wz;
          v[o + 3] = r * l * (1 - cool * 0.5);
          v[o + 4] = g * l * (1 - cool * 0.2);
          v[o + 5] = b * l * (1 + cool * 0.4);
        }
        o += 6;
      }
      this.count = o;
      return;
    }
    this.grow(216);
    const points = corners.map(([a, b, c]) => {
      const lx = (a * width) / 2, ly = (b * height) / 2, lz = (c * depth) / 2;
      if (isMat) {
        return [
          x + lx * rot[0] + ly * rot[3] + lz * rot[6],
          y + lx * rot[1] + ly * rot[4] + lz * rot[7],
          z + lx * rot[2] + ly * rot[5] + lz * rot[8],
        ];
      }
      return [x + lx * cos - lz * sin, y + ly, z + lx * sin + lz * cos];
    });
    const lightFloor = this.flat ? 1 : 0;
    for (const [face, faceLight] of faces) {
      const light = Math.max(lightFloor, faceLight);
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

// Eleven distinct, cute, vibrant coats with patterns, eye hues, blushes & collars.
export const coats = [
  // 0: Miso — Sunny Ginger Marmalade Tabby
  {
    body: "f39a54",
    chest: "fff3df",
    mark: "ce6230",
    iris: "68bd5c",
    nose: "f28392",
    blush: "f48b95",
    pattern: "tabby",
    glow: "#ffaa68",
    spark: "#ffd7a8",
  },
  // 1: Ash — Dove Silver-Grey Mackerel Tabby
  {
    body: "adb4c4",
    chest: "f6f7fb",
    mark: "61697a",
    iris: "7fd17a",
    nose: "f08d9e",
    blush: "f39aa8",
    pattern: "tabby",
    collar: "df82a4",
    glow: "#b9c5db",
    spark: "#e6ecf7",
  },
  // 2: Tofu — Creamy Milk-Tea Siamese / Ragdoll
  {
    body: "fbf3e6",
    chest: "fffaf2",
    mark: "b5836b",
    iris: "52a8f5",
    nose: "ec8b99",
    blush: "f7a3ae",
    pattern: "siamese",
    glow: "#ffe4c4",
    spark: "#b8dcff",
  },
  // 3: Pebble — Cool Periwinkle-Blue Tuxedo
  {
    body: "6d84aa",
    chest: "f5f8fd",
    mark: "495c7c",
    iris: "f5c34b",
    nose: "ef8d9b",
    blush: "f49aa8",
    pattern: "tuxedo",
    glow: "#8fb3e8",
    spark: "#cfe2ff",
  },
  // 4: Ember — Plush Charcoal-Plum Tortie with Ember-Orange Patches
  {
    body: "443b4c",
    chest: "fff1e4",
    mark: "ef7f49",
    mark2: "2d2635",
    iris: "f7c644",
    nose: "f08c99",
    blush: "f09098",
    pattern: "tortie",
    glow: "#f49164",
    spark: "#ffd19e",
  },
  // 5: Moss — Soft Matcha Sage-Mint Tabby
  {
    body: "88ba95",
    chest: "f8f5e3",
    mark: "4e7e5d",
    iris: "f2b548",
    nose: "ee8a98",
    blush: "f598a4",
    pattern: "tabby",
    glow: "#9cd9ab",
    spark: "#d6f2c9",
  },
  // 6: Cloud — Fluffy Snow-White
  {
    body: "f7f8fc",
    chest: "ffffff",
    mark: "dae4f2",
    iris: "62b4f7",
    nose: "f5889b",
    blush: "faa3b2",
    pattern: "solid",
    collar: "81c8f5",
    glow: "#cce8ff",
    spark: "#ffffff",
  },
  // 7: Comet — Starry Midnight-Indigo Void Tuxedo
  {
    body: "2a2a3a",
    chest: "faf6ee",
    mark: "494a66",
    iris: "ffd44d",
    nose: "ee8e9d",
    blush: "eb8e9c",
    pattern: "tuxedo",
    collar: "f0be59",
    glow: "#a99bf5",
    spark: "#ffe68a",
  },
  // 8: Fern — Dreamy Pastel Lavender-Lilac Tabby
  {
    body: "a793cc",
    chest: "f9f4fd",
    mark: "715a99",
    iris: "6bd4b5",
    nose: "f08ca0",
    blush: "f49eb0",
    pattern: "tabby",
    glow: "#c5b3ee",
    spark: "#e8ddff",
  },
  // 9: Button — Classic Tri-Color Calico
  {
    body: "fcf6ed",
    chest: "ffffff",
    mark: "ee8b47",
    mark2: "5b3e35",
    iris: "78c97a",
    nose: "f28595",
    blush: "f69ca8",
    pattern: "calico",
    collar: "e86b7a",
    glow: "#ffbb8c",
    spark: "#ffe0c7",
  },
  // 10: Biscuit — Golden Honey-Butterscotch Bicolor
  {
    body: "efba68",
    chest: "fff6e2",
    mark: "c27c38",
    iris: "5ec2b6",
    nose: "ec8592",
    blush: "f598a0",
    pattern: "bicolor",
    collar: "64b3b8",
    glow: "#ffd488",
    spark: "#fff0c2",
  },
];

export const catCoats = {
  miso: coats[0],
  ash: coats[1],
  tofu: coats[2],
  pebble: coats[3],
  ember: coats[4],
  moss: coats[5],
  cloud: coats[6],
  comet: coats[7],
  fern: coats[8],
  button: coats[9],
  biscuit: coats[10],
};

function parseCoat(coat) {
  if (!Array.isArray(coat)) return coat;
  return {
    body: coat[0],
    chest: coat[1],
    mark: coat[2],
    iris: coat[3] ?? "c9a43c",
    nose: "f28495",
    blush: "f49aa6",
    pattern: "tabby",
  };
}

/**
 * Adds one plush chubby cat to `mesh`, standing at (x, y, z) and facing `angle` (0 = +x).
 * Poses: walking (default), "sit", "groom", "crouch", "leap", "stretch",
 * "nap", "work" (or "knead"), and "climb".
 */
export function cat(mesh, x, y, z, angle, size, coatSpec, stride, time, action = {}) {
  const c = parseCoat(coatSpec);
  const { body, chest, mark, mark2 = mark, iris, nose, blush, pattern = "tabby" } = c;
  const saved = [mesh.round, mesh.minRound, mesh.fur, mesh.flat, mesh.cone];
  mesh.round = 0.9;
  mesh.minRound = size * 0.022;
  mesh.fur = true;
  mesh.flat = false;
  mesh.cone = false;

  const pose = action.pose;
  const working = pose === "work" || pose === "knead";
  const asleep = pose === "nap";
  const sitting = pose === "sit" || pose === "groom";
  const grooming = pose === "groom";
  const crouching = pose === "crouch";
  const leaping = pose === "leap";
  const stretching = pose === "stretch";
  const climbing = pose === "climb";
  const upright = working || sitting;

  const squash = action.squash ?? 0;
  const sx = 1 + squash * 0.45;
  const sy = Math.max(0.72, 1 - squash * 0.65);
  const sz = 1 + squash * 0.55;

  const breathe = Math.sin(time * (asleep ? 1.5 : 2.5)) * 0.02;
  const bob = upright
    ? breathe + (sitting ? 0.01 : 0.015)
    : asleep || stretching || crouching
      ? 0
      : leaping
        ? 0.015
        : Math.abs(Math.sin(stride)) * 0.032;

  const wiggle = action.wiggle ?? 0;
  const bodyPitch =
    action.bodyPitch ??
    (stretching ? -0.32 : crouching ? -0.14 : leaping ? 0.14 : 0);
  const bodyRoll =
    action.bodyRoll ??
    (crouching ? wiggle * 0.08 : upright || asleep || stretching ? 0 : Math.sin(stride) * 0.035);

  const bodyBasis = rotBasis(angle, bodyPitch, bodyRoll);

  const emit = (basis, px, py, pz, w, h, d, color, flat = false, isCone = false) => {
    mesh.flat = flat;
    mesh.cone = isCone;
    mesh.box(
      x + px * size,
      y + py * size,
      z + pz * size,
      w * size,
      h * size,
      d * size,
      color,
      basis,
    );
  };

  // Transform point in body space (pivoted around bodyCenter = (0, pivY, 0) for body tilts).
  const pivY = stretching ? 0.24 : crouching ? 0.22 : 0.26;
  const bodyPt = (lx, ly, lz) => {
    const dx = lx * sx;
    const dy = (ly - pivY) * sy;
    const dz = lz * sz;
    return [
      dx * bodyBasis[0] + dy * bodyBasis[3] + dz * bodyBasis[6],
      pivY + dx * bodyBasis[1] + dy * bodyBasis[4] + dz * bodyBasis[7],
      dx * bodyBasis[2] + dy * bodyBasis[5] + dz * bodyBasis[8],
    ];
  };
  const part = (lx, ly, lz, w, h, d, color, localBasis, flat = false, isCone = false) => {
    const [wx, wy, wz] = bodyPt(lx, ly, lz);
    const b = localBasis ? mulBasis(bodyBasis, localBasis) : bodyBasis;
    emit(b, wx, wy, wz, w * sx, h * sy, d * sz, color, flat, isCone);
  };

  const pawColor = pattern === "siamese" ? mark : chest;
  const earColor = pattern === "siamese" ? mark : body;
  const isPatchy = pattern === "calico" || pattern === "tortie";

  // ---- Torso, Belly, Haunches & Markings ----
  if (sitting) {
    // Chubby pear-shaped rump & round upright chest.
    part(-0.07, 0.23, 0, 0.49, 0.43, 0.54, body);
    part(0.05, 0.42, 0, 0.37, 0.36, 0.44, body);
    part(0.17, 0.38, 0, 0.16, 0.26, 0.31, chest);
    if (pattern === "tabby") {
      part(-0.14, 0.39, 0, 0.13, 0.10, 0.37, mark);
      part(-0.22, 0.29, 0, 0.12, 0.10, 0.41, mark);
    } else if (isPatchy) {
      part(-0.12, 0.29, 0.14, 0.24, 0.26, 0.28, mark);
      part(-0.10, 0.24, -0.15, 0.24, 0.24, 0.26, mark2);
    } else if (pattern === "bicolor") {
      part(0.02, 0.22, 0, 0.34, 0.28, 0.46, chest);
    }
    for (const side of [-1, 1])
      part(-0.10, 0.20, side * 0.21, 0.31, 0.29, 0.15, side === 1 && isPatchy ? mark : body);
  } else if (asleep) {
    // Cozy cinnamon-roll / loaf nap on the ground.
    part(-0.03, 0.19, 0, 0.72, 0.36 + breathe * 1.4, 0.58, body);
    part(0.18, 0.18, 0, 0.22, 0.26 + breathe, 0.38, chest);
    if (pattern === "tabby") {
      for (let k = 0; k < 3; k++)
        part(-0.20 + k * 0.14, 0.31 + breathe, 0, 0.065, 0.11, 0.42, mark);
    } else if (isPatchy) {
      part(-0.14, 0.24, 0.16, 0.32, 0.24, 0.28, mark);
      part(-0.02, 0.25, -0.15, 0.28, 0.23, 0.28, mark2);
    }
    for (const side of [-1, 1]) {
      part(-0.20, 0.16, side * 0.21, 0.30, 0.24, 0.16, body);
      part(0.24, 0.055, side * 0.14, 0.17, 0.09, 0.14, pawColor);
    }
  } else if (working) {
    // Plump teddy-cat seated upright at a desk/pot/book/garden.
    part(-0.06, 0.25, 0, 0.48, 0.43, 0.52, body);
    part(0.05, 0.44, 0, 0.38, 0.37, 0.44, body);
    part(0.18, 0.41, 0, 0.16, 0.27, 0.32, chest);
    if (pattern === "tabby") {
      part(-0.14, 0.41, 0, 0.13, 0.10, 0.36, mark);
      part(-0.22, 0.30, 0, 0.12, 0.10, 0.40, mark);
    } else if (isPatchy) {
      part(-0.10, 0.32, 0.14, 0.24, 0.26, 0.26, mark);
      part(-0.12, 0.26, -0.14, 0.24, 0.24, 0.26, mark2);
    }
    for (const side of [-1, 1])
      part(-0.12, 0.20, side * 0.19, 0.28, 0.26, 0.15, body);
  } else {
    // Standing / Walking / Crouching / Leaping / Stretching / Climbing.
    const torsoY = crouching ? 0.27 : stretching ? 0.31 : 0.39 + bob;
    const torsoLen = leaping ? 0.76 : stretching ? 0.74 : 0.68;
    const torsoH = crouching ? 0.38 : 0.43 + breathe;
    const torsoD = crouching ? 0.54 : 0.50;
    part(-0.04 + (crouching ? wiggle * 0.015 : 0), torsoY, wiggle * 0.05, torsoLen, torsoH, torsoD, body);
    part(0.22, torsoY - 0.02, 0, 0.22, 0.31, 0.39, chest);
    if (pattern === "tabby") {
      for (let k = 0; k < 3; k++)
        part(-0.23 + k * 0.14, torsoY + 0.155 + breathe * 0.4, wiggle * 0.04, 0.065, 0.11, 0.36, mark);
    } else if (isPatchy) {
      part(-0.16, torsoY + 0.08, 0.12 + wiggle * 0.04, 0.28, 0.26, 0.28, mark);
      part(0.02, torsoY + 0.07, -0.12 + wiggle * 0.04, 0.26, 0.25, 0.28, mark2);
    } else if (pattern === "bicolor") {
      part(-0.02, torsoY - 0.08, 0, 0.52, 0.24, 0.44, chest);
    }
    for (const side of [-1, 1]) {
      part(-0.24, torsoY - 0.02, side * 0.19 + wiggle * 0.06, 0.28, 0.30, 0.14, body);
      part(0.11, torsoY - 0.01, side * 0.18, 0.22, 0.25, 0.13, body);
    }
  }

  // Accessories on torso (apron / scarf / collar & bell).
  if (action.accessory === "apron") {
    const ay = working ? 0.39 : 0.38 + bob;
    part(0.20, ay, 0, 0.11, 0.28, 0.30, "e3a8a1");
    part(0.235, ay - 0.04, 0, 0.05, 0.10, 0.15, "f7d6ca");
  }
  if (action.accessory === "scarf") {
    const syOff = asleep ? 0.22 : upright ? 0.50 : 0.46 + bob;
    const scarfClr = action.scarfColor ?? "8dc49e";
    part(asleep ? 0.16 : 0.09, syOff, 0, 0.34, 0.09, 0.44, scarfClr);
    part(asleep ? 0.24 : 0.19, syOff - 0.09, 0.14, 0.09, 0.16, 0.11, scarfClr);
  } else if (c.collar && !asleep) {
    const cyOff = upright ? 0.50 : 0.46 + bob;
    part(upright ? 0.09 : 0.16, cyOff, 0, 0.32, 0.055, 0.41, c.collar);
    part(upright ? 0.23 : 0.29, cyOff - 0.045, 0, 0.055, 0.055, 0.055, "ffd45a", undefined, true);
  }

  // ---- Head & Face (big, wide, plush mochi head!) ----
  const K = 1.28;
  const headPivotX = asleep ? 0.21 : sitting ? 0.13 : working ? 0.13 : crouching ? 0.29 : stretching ? 0.26 : 0.23;
  const headPivotY = asleep ? 0.36 + breathe * 0.5 : sitting ? 0.66 + bob : working ? 0.68 + bob : crouching ? 0.43 : stretching ? 0.34 : 0.60 + bob;
  const gaze = action.gaze ?? (asleep ? 0.42 : working ? 0.42 : 0);
  const headPitch = action.headPitch ?? (asleep ? -0.05 : stretching ? 0.22 : crouching ? 0.12 : 0);
  const headRoll = action.headRoll ?? (asleep ? 0.16 : sitting ? Math.sin(time * 0.65) * 0.04 : 0);
  const headBasis = mulBasis(bodyBasis, rotBasis(gaze, headPitch, headRoll));

  const [hpWx, hpWy, hpWz] = bodyPt(headPivotX, headPivotY, 0);
  const head = (hx, hy, hz, w, h, d, color, localBasis, flat = false, isCone = false) => {
    const px = hx * K * sx;
    const py = hy * K * sy;
    const pz = hz * K * sz;
    const wx = hpWx + px * headBasis[0] + py * headBasis[3] + pz * headBasis[6];
    const wy = hpWy + px * headBasis[1] + py * headBasis[4] + pz * headBasis[7];
    const wz = hpWz + px * headBasis[2] + py * headBasis[5] + pz * headBasis[8];
    const b = localBasis ? mulBasis(headBasis, localBasis) : headBasis;
    emit(b, wx, wy, wz, w * K * sx, h * K * sy, d * K * sz, color, flat, isCone);
  };

  // Skull & chubby mochi cheeks.
  head(0.05, 0.04, 0, 0.42, 0.37, 0.54, body);
  for (const side of [-1, 1]) {
    head(0.06, -0.044, side * 0.15, 0.26, 0.19, 0.26, pattern === "bicolor" ? chest : body);
  }
  // Soft muzzle pillow, :3 whisker puffs, chin, tiny nose & sweet mouth.
  const muzzleColor = pattern === "siamese" ? "f2e2d2" : chest;
  if (pattern === "siamese") {
    // Soft warm cafe-au-lait mask across center face so eyes & glasses stay vivid.
    head(0.185, 0.008, 0, 0.078, 0.145, 0.34, "dec2ae");
  }
  head(0.210, -0.052, 0, 0.095, 0.104, 0.21, muzzleColor);
  for (const side of [-1, 1])
    head(0.238, -0.048, side * 0.044, 0.054, 0.050, 0.074, muzzleColor);
  head(0.195, -0.100, 0, 0.075, 0.042, 0.14, muzzleColor);
  head(0.260, -0.022, 0, 0.032, 0.034, 0.056, nose, undefined, true);
  head(0.257, -0.056, 0, 0.012, 0.014, 0.026, "b46269", undefined, true);

  // Coat markings on head (clean, flush — zero overhanging brow slab).
  if (pattern === "tabby") {
    for (const tz of [-0.052, 0, 0.052])
      head(0.185, 0.148, tz, 0.052, 0.055, 0.022, mark, basisPitch(-0.55));
  } else if (pattern === "tuxedo") {
    head(0.05, 0.08, 0, 0.38, 0.31, 0.50, body);
  } else if (pattern === "calico" || pattern === "tortie") {
    head(0.03, 0.11, 0.12, 0.26, 0.22, 0.26, mark);
    head(0.02, 0.10, -0.13, 0.24, 0.20, 0.24, mark2);
  } else if (pattern === "bicolor") {
    head(0.02, 0.115, 0, 0.35, 0.21, 0.46, body);
  }

  // Miso's cute puffy mini chef toque.
  if (action.hat) {
    const hatB = rotBasis(0, -0.1, 0.06);
    head(0.02, 0.225, 0, 0.23, 0.068, 0.27, "f3e5d6", hatB);
    head(0.01, 0.285, 0, 0.28, 0.125, 0.33, "fff8ef", hatB);
  }

  // Blink / eye state logic (keeps t=0 and t=1.57 wide open for static posters).
  const blinkCycle = (time + 1.2) % 4.6;
  const autoBlink = blinkCycle < 0.12 || (blinkCycle > 0.24 && blinkCycle < 0.34 && ((time * 0.7) % 3 < 1));
  const eyeState = action.eyes ?? (asleep ? "sleep" : autoBlink ? "sleep" : "normal");

  // One ear flicks crisply now and then like a real cat listening.
  const flickPhase = (time + 0.9) % 5.4;
  const flickSide = Math.floor((time + 0.9) / 5.4) % 2 ? 1 : -1;
  const flick = (side) =>
    side === flickSide && flickPhase < 0.24
      ? Math.sin((flickPhase / 0.24) * Math.PI) * 0.26
      : 0;
  const earPerk = action.earPerk ?? (crouching ? -0.2 : 0);

  for (const side of [-1, 1]) {
    // Rosy cheek blush tucked cleanly below outer eye & above whiskers.
    head(0.186, -0.054, side * 0.168, 0.032, 0.048, 0.092, blush, basisYaw(side * 0.36), true);

    // Outward-tilted plush cat ears with soft pink inner ear.
    const earTilt = side * (0.31 + flick(side) * 0.7);
    const earFwd = 0.10 + earPerk * 0.18;
    const earBasis = rotBasis(side * 0.08, earFwd, earTilt);
    const earClr = isPatchy ? (side === 1 ? mark : mark2) : earColor;
    const eX = -0.01, eY = 0.235, eZ = side * 0.172;
    head(eX, eY, eZ, 0.145, 0.21, 0.18, earClr, earBasis, false, true);
    const ix = eX + 0.032 * earBasis[0] - 0.015 * earBasis[3];
    const iy = eY + 0.032 * earBasis[1] - 0.015 * earBasis[4];
    const iz = eZ + 0.032 * earBasis[2] - 0.015 * earBasis[5];
    head(ix, iy, iz, 0.058, 0.145, 0.115, "f7a6af", earBasis, true, true);

    // Eyes!
    const eyeYaw = basisYaw(side * 0.14);
    const isWink = eyeState === "wink" && side === -1;
    if (eyeState === "happy") {
      // Adorable ^ ^ arched smiling eyes!
      head(0.228, 0.020, side * 0.132 - 0.020, 0.026, 0.026, 0.064, "2c1e1a", mulBasis(eyeYaw, basisRoll(-0.55)), true);
      head(0.228, 0.020, side * 0.132 + 0.020, 0.026, 0.026, 0.064, "2c1e1a", mulBasis(eyeYaw, basisRoll(0.55)), true);
    } else if (eyeState === "sleep" || isWink) {
      head(0.228, -0.004, side * 0.132, 0.024, 0.024, 0.102, "3a2924", eyeYaw, true);
    } else {
      const wide = eyeState === "wide";
      const irisH = wide ? 0.138 : 0.128;
      const irisD = wide ? 0.134 : 0.124;
      const pupH = wide ? 0.118 : 0.104;
      const pupD = wide ? 0.110 : 0.094;
      head(0.214, 0.010, side * 0.132, 0.044, irisH, irisD, iris, eyeYaw, true);
      head(0.224, 0.012, side * 0.132, 0.038, pupH, pupD, "191317", eyeYaw, true);
      head(0.238, 0.040, side * 0.132 - 0.018, 0.018, 0.038, 0.038, "ffffff", eyeYaw, true);
      head(0.238, -0.018, side * 0.132 + 0.020, 0.014, 0.020, 0.020, "ffffff", eyeYaw, true);
    }

    // Two delicate angled whiskers positioned below the cheek blush.
    const whiskerHex = pattern === "solid" ? "cdd6e4" : "fff6eb";
    for (let k = 0; k < 2; k++) {
      const wBasis = rotBasis(side * -0.18, 0, side * (-0.10 - k * 0.14));
      head(0.218, -0.068 - k * 0.022, side * 0.21, 0.009, 0.008, 0.122 - k * 0.014, whiskerHex, wBasis, true);
    }

    // Cute thin round specs for Tofu hugging the bridge closely.
    if (action.accessory === "glasses") {
      const lensZ = side * 0.132;
      head(0.236, 0.068, lensZ, 0.015, 0.016, 0.122, "6c4e3e", eyeYaw, true);
      head(0.236, -0.044, lensZ, 0.015, 0.016, 0.122, "6c4e3e", eyeYaw, true);
      head(0.236, 0.012, lensZ + side * 0.056, 0.015, 0.104, 0.016, "6c4e3e", eyeYaw, true);
      head(0.236, 0.012, lensZ - side * 0.056, 0.015, 0.104, 0.016, "6c4e3e", eyeYaw, true);
    }

    // Cute padded round headset for Pebble & Fern.
    if (action.accessory === "headset") {
      head(-0.01, 0.02, side * 0.275, 0.13, 0.175, 0.075, action.headsetColor ?? "587a84");
    }

    // ---- Legs & Chubby Bean Paws ----
    if (working) {
      const reach = side * (action.paw ?? 0);
      const pawB = basisPitch(-0.55 + reach * 1.4);
      part(0.22 + reach * 0.4, 0.34 + Math.abs(reach) * 0.2, side * 0.13, 0.22, 0.125, 0.135, body, pawB);
      part(0.29 + reach * 0.5, 0.29 + Math.abs(reach) * 0.2, side * 0.13, 0.12, 0.11, 0.13, pawColor, pawB);
      part(-0.14, 0.11, side * 0.17, 0.26, 0.17, 0.16, body);
      part(-0.01, 0.05, side * 0.18, 0.16, 0.09, 0.14, pawColor);
      continue;
    }
    if (asleep) continue;
    if (sitting) {
      const isGroomPaw = grooming && side === (action.groomSide ?? 1);
      const lift = isGroomPaw
        ? (action.paw ?? 0.5 + Math.sin(time * 7) * 0.25)
        : (action.paw && side === 1 ? action.paw : 0);
      if (isGroomPaw) {
        const gPawB = rotBasis(0, 0.55 + lift * 0.25, side * -0.2);
        part(0.21, 0.31 + lift * 0.14, side * 0.10, 0.135, 0.25, 0.135, body, gPawB);
        part(0.26, 0.44 + lift * 0.18, side * 0.08, 0.15, 0.10, 0.14, pawColor, gPawB);
      } else {
        part(0.17 + lift * 0.35, 0.18 + lift * 0.7, side * 0.11, 0.14, 0.27, 0.14, body);
        part(0.20 + lift * 0.45, 0.048 + lift * 0.7, side * 0.11, 0.17, 0.095, 0.155, pawColor);
      }
      part(0.02, 0.05, side * 0.23, 0.20, 0.095, 0.14, pawColor);
      continue;
    }
    if (stretching) {
      part(0.24, 0.14, side * 0.13, 0.14, 0.22, 0.13, body, basisPitch(-1.1));
      part(0.36, 0.048, side * 0.13, 0.17, 0.09, 0.145, pawColor);
      part(-0.25, 0.19, side * 0.15, 0.14, 0.28, 0.135, body, basisPitch(0.1));
      part(-0.23, 0.048, side * 0.15, 0.17, 0.09, 0.145, pawColor);
      continue;
    }
    if (crouching) {
      part(0.19, 0.14, side * 0.17, 0.14, 0.21, 0.14, body, basisPitch(-0.55));
      part(0.26, 0.048, side * 0.17, 0.17, 0.09, 0.15, pawColor);
      part(-0.20, 0.14, side * 0.18 + wiggle * 0.05, 0.14, 0.21, 0.14, body, basisPitch(0.45));
      part(-0.18, 0.048, side * 0.18 + wiggle * 0.04, 0.17, 0.09, 0.15, pawColor);
      continue;
    }
    // Walking / Trotting / Leaping / Climbing legs with joint swing & paw socks.
    for (const leg of [-1, 1]) {
      const phase = stride + (leg === 1 ? 0 : Math.PI * 0.65);
      const swing = leaping
        ? leg * 0.22
        : Math.sin(phase) * side * (climbing ? 0.18 : 0.14);
      const lift = leaping ? 0.08 : Math.max(0, Math.cos(phase) * side) * 0.065;
      const legPitch = leaping ? leg * 0.55 : swing * 1.4;
      const lx = leg * 0.205 + swing * 0.7;
      part(lx, 0.16 + lift, side * 0.14, 0.135, 0.24, 0.13, body, basisPitch(legPitch));
      part(
        lx + (leaping ? leg * 0.08 : swing * 0.35 + 0.022),
        0.048 + lift,
        side * 0.14,
        0.165,
        0.088,
        0.145,
        pawColor,
        basisPitch(legPitch * 0.5),
      );
    }
  }

  // Glasses bridge & headset band.
  if (action.accessory === "glasses")
    head(0.236, 0.025, 0, 0.014, 0.016, 0.046, "6c4e3e", undefined, true);
  if (action.accessory === "headset")
    head(-0.01, 0.23, 0, 0.10, 0.042, 0.52, action.headsetBandColor ?? "88a4aa");

  // ---- Plush 10-Segment Expressive Tail ----
  const segments = 10;
  const tailMood = action.tailMood ?? "normal";
  const tailSpeed = asleep ? 1.0 : tailMood === "happy" ? 7.5 : tailMood === "twitch" ? 5.5 : upright ? 1.8 : 3.6;
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const thick = 0.135 - t * 0.042 + (t > 0.8 ? 0.01 : 0);
    const tailColor =
      pattern === "siamese" || pattern === "tuxedo"
        ? (i >= segments - 2 ? (pattern === "tuxedo" ? chest : mark) : body)
        : isPatchy
          ? (i >= segments - 2 ? mark2 : i > 4 ? mark : body)
          : (i >= segments - 2 || i % 3 === 1 ? mark : body);

    if (asleep || sitting) {
      const a = t * (asleep ? 2.8 : 2.3);
      const reach = sitting ? 0.39 : 0.48;
      const wave = Math.sin(time * tailSpeed - i * 0.45) * 0.025 * t;
      part(
        -0.25 + Math.sin(a) * reach * 0.9 - (sitting ? 0.06 : 0) + wave,
        (sitting ? 0.055 : 0.08) + t * 0.02,
        (0.24 - Math.cos(a) * 0.25) * (sitting ? 1.18 : 1.25),
        thick * 1.25,
        thick * 0.95,
        thick * 1.25,
        tailColor,
      );
      continue;
    }

    const amp = tailMood === "happy" ? 0.07 : tailMood === "twitch" ? 0.09 * t * t : 0.055;
    const wave = Math.sin(time * tailSpeed - i * 0.52) * amp * (0.3 + t);
    const rise = leaping ? 0.025 : crouching ? 0.015 : stretching ? 0.068 : working ? 0.045 : 0.05;
    const baseTailX = working ? -0.27 : stretching ? -0.37 : -0.35;
    const baseTailY = working ? 0.24 : stretching ? 0.44 : crouching ? 0.32 : 0.44 + bob;
    part(
      baseTailX - i * 0.054 * (1 - t * 0.32),
      baseTailY + i * rise + t * t * (leaping ? 0 : stretching ? 0.18 : 0.15),
      wave + wiggle * 0.06,
      thick * 1.08,
      thick,
      thick,
      tailColor,
    );
  }

  [mesh.round, mesh.minRound, mesh.fur, mesh.flat, mesh.cone] = saved;
}
