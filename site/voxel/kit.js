// Shared pieces for Ditto's voxel scenes: a sharp three.js renderer and
// blocky, Minecraft-style cats with pixel-art faces and coats.
import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PCFSoftShadowMap,
  WebGLRenderer,
} from "three";
import { characters } from "../workshop-cats.js";

const clips = {
  quick: ["workshop-meow.mp3", 0.45],
  soft: ["workshop-meow-soft.mp3", 0.76],
  long: ["workshop-meow-long.mp3", 0.88],
};
const sounds = new Map();
let playing;
/** The cat's own meow; the bundle sits in voxel/, so media is one level up. */
export function meow(id) {
  const clip = clips[characters[id]?.sound ?? "quick"];
  if (!sounds.has(clip[0])) {
    const audio = new Audio(new URL("../media/" + clip[0], import.meta.url));
    audio.volume = clip[1];
    sounds.set(clip[0], audio);
  }
  playing?.pause();
  playing = sounds.get(clip[0]);
  playing.currentTime = 0;
  void playing.play().catch(() => {});
}

export const coats = {
  miso: { name: "Miso", base: "#f0a35a", dark: "#c96d2c", light: "#ffe2bd", eye: "#7fc46a", pattern: "tabby" },
  tofu: { name: "Tofu", base: "#f4efe8", dark: "#d8cfc4", light: "#ffffff", eye: "#6fb3e8", pattern: "plain" },
  ember: { name: "Ember", base: "#2a2430", dark: "#e7894a", light: "#f4e6d8", eye: "#f2c14e", pattern: "calico" },
  pebble: { name: "Pebble", base: "#7d8fa6", dark: "#56657b", light: "#d5dde8", eye: "#f2c14e", pattern: "tabby" },
  fern: { name: "Fern", base: "#a68ad8", dark: "#7d61b5", light: "#ebe2fa", eye: "#7fd6a3", pattern: "plain" },
  moss: { name: "Moss", base: "#7fc59a", dark: "#4f9a6c", light: "#dff5e6", eye: "#f2c14e", pattern: "tabby" },
  cloud: { name: "Cloud", base: "#fbfbfd", dark: "#e1e1ea", light: "#ffffff", eye: "#79b8ff", pattern: "plain" },
  comet: { name: "Comet", base: "#262234", dark: "#17141f", light: "#3a3550", eye: "#c6e36b", pattern: "plain" },
  button: { name: "Button", base: "#f6f1ea", dark: "#e58a54", light: "#ffffff", eye: "#7fc46a", pattern: "calico", patch: "#3a3038" },
  biscuit: { name: "Biscuit", base: "#f2c46b", dark: "#cf9134", light: "#fff0cf", eye: "#7fc46a", pattern: "tabby" },
  ash: { name: "Ash", base: "#a3a7b0", dark: "#7a7f8a", light: "#eceef2", eye: "#f2c14e", pattern: "plain" },
};
const isDark = (hex) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3;

// Hovering a cat runs its coat through these, so it lights up in Ditto's colours.
export const hoverPalette = ["#e8a27c", "#f6d365", "#7fd6a3", "#79b8ff", "#c79bff", "#ff8fb1"];

const unitBox = new BoxGeometry(1, 1, 1);
const lambert = new Map();
/** One shared Lambert material per colour, so a room of blocks stays cheap. */
export function solid(color) {
  const key = typeof color === "string" ? color : "#" + new Color(color).getHexString();
  if (!lambert.has(key)) lambert.set(key, new MeshLambertMaterial({ color: key }));
  return lambert.get(key);
}

/** A box from its size and centre, made of one shared unit cube. */
export function block(w, h, d, x, y, z, material) {
  const m = new Mesh(unitBox, typeof material === "string" ? solid(material) : material);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}


/*
 * Voxel cats, in the style of the cats in the site's artwork: a big rounded
 * head, stepped ears with pink insides, square eyes with a white glint, a
 * white snout, chest and paws, and a tail that curls up. Every cat is built
 * from small cubes (V units each) on a grid; x is forward (the face), y up.
 */
const V = 0.1;
const voxel = new BoxGeometry(V * 0.94, V * 0.94, V * 0.94);
const hash = (x, y, z) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

function catVoxels(coat, mood) {
  const parts = { body: new Map(), head: new Map(), tail: new Map(), paw: new Map() };
  const put = (part, x, y, z, color) => parts[part].set(`${x},${y},${z}`, [x, y, z, color]);
  const lying = mood === "sleep";
  const fur = (x, y, z) => {
    if (coat.pattern === "tabby" && (y + Math.floor(x / 2)) % 3 === 0) return coat.dark;
    if (coat.pattern === "calico") {
      const h = hash(Math.floor(x / 3), Math.floor(y / 3), Math.floor(z / 3));
      if (h < 0.28) return coat.dark;
      if (h < 0.48) return coat.patch ?? coat.light;
    }
    return coat.base;
  };

  // Body: an ellipsoid per layer; sitting cats taper up into the neck.
  const layers = lying
    ? [0, 1, 2, 3].map((y) => [y, -1.5, 5 - Math.abs(y - 1.5) * 0.6, 3.3 - Math.abs(y - 1.5) * 0.4])
    : [
        [0, -1.6, 3.4, 3.2],
        [1, -1.6, 3.4, 3.3],
        [2, -1.3, 3.0, 3.1],
        [3, -1.0, 2.7, 2.9],
        [4, -0.7, 2.4, 2.7],
        [5, -0.4, 2.1, 2.4],
        [6, -0.2, 1.9, 2.2],
      ];
  for (const [y, cx, rx, rz] of layers)
    for (let x = -7; x <= 4; x++)
      for (let z = -4; z <= 4; z++)
        if (((x - cx) / rx) ** 2 + (z / rz) ** 2 <= 1) {
          const front = ((x + 1 - cx) / rx) ** 2 + (z / rz) ** 2 > 1;
          const chest = !lying && front && Math.abs(z) <= 1 && y >= 2;
          put("body", x, y, z, chest ? coat.light : fur(x, y, z));
        }

  // Front legs and paws (one leg can wave).
  if (!lying)
    for (const z of [-2, -1, 1, 2])
      for (let y = 0; y <= 3; y++)
        put(z < 0 ? "paw" : "body", 2, y, z, y === 0 ? coat.light : fur(2, y, z));
  else for (const z of [-2, -1, 1, 2]) put("body", 4, 0, z, coat.light);

  // Head, relative to the neck pivot so it can turn and nod: wide and round.
  const hx = lying ? 6 : 0.5;
  const hy = lying ? 3 : 10;
  for (let x = -3; x <= 2; x++)
    for (let y = -3; y <= 4; y++)
      for (let z = -5; z <= 5; z++) {
        const edges = (Math.abs(z) === 5) + (y === -3 || y === 4) + (x === -3 || x === 2);
        if (edges >= 2) continue; // round the edges
        let color = coat.pattern === "calico" ? fur(x + 10, y + 10, z) : coat.base;
        if (coat.pattern === "tabby" && y >= 2 && z % 2 === 0 && Math.abs(z) < 4) color = coat.dark;
        if (x === 2 && y <= -1 && Math.abs(z) <= 2) color = coat.light; // muzzle
        put("head", x, y, z, color);
      }
  const ink = "#1b1622";
  for (const side of [-1, 1]) {
    if (lying) {
      put("head", 2, 0, side * 2, ink);
      put("head", 2, 0, side * 3, ink);
    } else {
      for (const [dy, dz] of [
        [0, 2],
        [0, 3],
        [1, 2],
        [1, 3],
      ])
        put("head", 2, dy, side * dz, ink);
      put("head", 2, 1, side * 2, "#ffffff"); // glint
    }
    put("head", 2, -1, side * 4, "#ff9fb2"); // cheeks
  }
  // Snout with a pink nose.
  for (const z of [-1, 0, 1]) put("head", 3, -2, z, coat.light);
  put("head", 3, -1, -1, coat.light);
  put("head", 3, -1, 1, coat.light);
  put("head", 3, -1, 0, "#ff8fa3");
  // Triangular ears with pink insides.
  for (const side of [-1, 1]) {
    for (const z of [2, 3, 4]) for (const x of [-2, -1, 0]) put("head", x, 5, side * z, coat.base);
    for (const z of [3, 4]) for (const x of [-1, 0]) put("head", x, 6, side * z, coat.base);
    put("head", -1, 7, side * 4, coat.pattern === "plain" ? coat.base : coat.dark);
    put("head", 0, 5, side * 3, "#ff9fb2");
    put("head", 0, 6, side * 3, "#ff9fb2");
  }

  // Tail: back from the haunch, then curling up (or wrapped around when asleep).
  const tail = lying
    ? [[-6, 0, 3], [-5, 0, 4], [-4, 0, 4], [-3, 0, 4], [-2, 0, 4], [-1, 1, 4], [0, 1, 4]]
    : [[0, 0, 0], [-1, 0, 0], [-2, 0, 0], [-2, 1, 0], [-3, 1, 0], [-3, 2, 0], [-3, 3, 0], [-3, 4, 0], [-2, 5, 0], [-2, 6, 0]];
  tail.forEach(([x, y, z], i) => {
    const color = i >= tail.length - 2 ? (coat.pattern === "plain" ? coat.light : coat.dark) : i % 2 && coat.pattern === "tabby" ? coat.dark : coat.base;
    put("tail", x, y, z, color);
    if (!lying) put("tail", x, y, z + 1, color);
  });
  return { parts, head: [hx, hy], lying };
}

function voxelMesh(cells, material) {
  const list = [...cells.values()];
  const mesh = new InstancedMesh(voxel, material, list.length);
  const m = new Matrix4();
  const c = new Color();
  list.forEach(([x, y, z, color], i) => {
    m.makeTranslation(x * V, y * V + V / 2, z * V);
    mesh.setMatrixAt(i, m);
    // A touch of per-cube variation, like the hand-made voxel art.
    mesh.setColorAt(i, c.set(color).offsetHSL(0, 0, (hash(x, y, z) - 0.5) * 0.05));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A voxel cat facing +x. Parts are groups so they can animate. */
export function makeCat(key, { mood = "awake", hat = false } = {}) {
  const coat = coats[key];
  const { parts, head: [hx, hy], lying } = catVoxels(coat, mood);
  if (hat) {
    for (let x = -2; x <= 1; x++) for (let z = -3; z <= 3; z++) for (const y of [5, 6]) parts.head.set(`${x},${y},${z}`, [x, y, z, "#efe8df"]);
    for (let x = -3; x <= 2; x++)
      for (let z = -4; z <= 4; z++)
        for (const y of [7, 8, 9]) {
          const edges = (Math.abs(z) === 4) + (x === -3 || x === 2) + (y === 9);
          if (edges < 2) parts.head.set(`${x},${y},${z}`, [x, y, z, "#ffffff"]);
        }
  }
  const material = new MeshLambertMaterial();
  const cat = new Group();
  cat.name = key;
  const body = new Group();
  body.add(voxelMesh(parts.body, material));
  cat.add(body);
  const paw = new Group();
  paw.position.set(2 * V, 3 * V, 0);
  const pawMesh = voxelMesh(parts.paw, material);
  pawMesh.position.set(-2 * V, -3 * V, 0);
  paw.add(pawMesh);
  cat.add(paw);
  const head = new Group();
  head.position.set(hx * V, hy * V, 0);
  head.add(voxelMesh(parts.head, material));
  cat.add(head);
  const tail = new Group();
  tail.position.set((lying ? 0 : -5) * V, (lying ? 0 : 1) * V, (lying ? 0 : -0.5) * V);
  tail.add(voxelMesh(parts.tail, material));
  cat.add(tail);
  cat.userData = { key, coat, head, body, paw, tail, material, lying, headY: hy * V, phase: hash(key.length, key.charCodeAt(0), 3) * 6.28 };
  return cat;
}

/** While hovered a cat keeps its coat and gains a soft glow in Ditto's colours. */
export function tintCat(cat, t) {
  const { material, coat } = cat.userData;
  if (!t) return material.emissive.set("#000000");
  const c = new Color(hoverPalette[Math.floor(t * 3) % hoverPalette.length]);
  material.emissive.copy(c).multiplyScalar(isDark(coat.base) ? 0.2 : 0.08);
}

/** Idle and activity motion: breathing, tail swish, head turns and nods. */
export function animateCat(cat, time, activity) {
  const u = cat.userData;
  const t = time + u.phase;
  u.tail.rotation.y = Math.sin(t * 2) * (u.lying ? 0.05 : 0.35);
  u.body.scale.y = 1 + Math.sin(t * 2) * 0.02;
  u.head.position.y = u.headY;
  u.head.rotation.set(0, 0, 0);
  u.paw.rotation.set(0, 0, 0);
  cat.userData.bounce = 0;
  switch (activity) {
    case "sleep":
      u.body.scale.y = 1 + Math.sin(t * 1.3) * 0.05;
      u.head.position.y = u.headY + Math.sin(t * 1.3) * 0.01;
      break;
    case "type":
      u.head.rotation.z = -0.12 + Math.abs(Math.sin(t * 8)) * 0.05;
      u.paw.rotation.z = Math.max(0, Math.sin(t * 12)) * 0.4;
      break;
    case "stir":
      u.head.rotation.y = Math.sin(t * 2.5) * 0.25;
      u.paw.rotation.z = 0.6 + Math.sin(t * 5) * 0.3;
      break;
    case "read":
      u.head.rotation.z = -0.25;
      u.head.rotation.y = Math.sin(t * 0.8) * 0.2;
      break;
    case "water":
      u.head.rotation.z = -0.15 + Math.sin(t * 1.5) * 0.06;
      u.paw.rotation.z = 0.9;
      break;
    case "look":
      u.head.rotation.z = 0.3;
      u.head.rotation.y = Math.sin(t * 0.5) * 0.3;
      break;
    case "wave":
      u.paw.rotation.z = 1.6 + Math.sin(t * 7) * 0.4;
      break;
    case "walk":
      u.bounce = Math.abs(Math.sin(t * 5)) * 0.18;
      break;
    case "attend":
      u.head.rotation.z = 0.15;
      u.head.rotation.x = Math.sin(t * 2) * 0.12; // a curious head tilt
      break;
    default:
      u.head.rotation.y = Math.sin(t * 0.7) * 0.3;
  }
  u.body.position.y = u.bounce;
  u.head.position.y += u.bounce;
  u.paw.position.y = 3 * V + u.bounce;
  u.tail.position.y = (u.lying ? 0 : 1) * V + u.bounce;
  if (u.hop) {
    const p = Math.min(1, (time - u.hop) / 0.5);
    cat.position.y = u.baseY + Math.sin(p * Math.PI) * 0.45;
    if (p >= 1) u.hop = 0;
  }
}

/**
 * A sharp, full-resolution renderer (antialiased, up to 2× on Retina), so the
 * blocks stay crisp instead of being scaled up into blurry pixels.
 */
export function sceneRenderer(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const size = { w: 1, h: 1 };
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    size.w = Math.max(1, r.width);
    size.h = Math.max(1, r.height);
    renderer.setSize(size.w, size.h, false);
  };
  resize();
  return { renderer, size, resize };
}
