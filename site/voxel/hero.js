// The landing page's cat workshop: a voxel room drawn with three.js at low
// resolution, so it reads as pixel art. Point at a corner to light it up in
// Ditto's colours; point at a cat and it looks up and changes colour; click
// (or press Enter on its button) and it meows and tells you something.
import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  BoxGeometry,
  NearestFilter,
  OrthographicCamera,
  PointLight,
  Raycaster,
  Scene,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import { characters } from "../workshop-cats.js";
import { sceneRenderer, animateCat, block, hoverPalette, makeCat, meow, solid, tintCat } from "./kit.js";

// A fixed seed keeps the bookshelf and plants the same on every visit.
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (list) => list[Math.floor(random() * list.length)];

function box(parent, w, h, d, x, y, z, material) {
  const m = block(w, h, d, x, y + h / 2, z, material);
  parent.add(m);
  return m;
}
const glow = (color) => new MeshBasicMaterial({ color });

function canvasTexture(w, h, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  paint(g, w, h);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = SRGBColorSpace;
  return Object.assign(texture, { g });
}

function floorTexture() {
  return canvasTexture(192, 60, (g, w, h) => {
    const tones = ["#6c4535", "#654031", "#72493a", "#5f3c2e"];
    for (let row = 0; row < h / 4; row++) {
      let x = -Math.floor(random() * 30);
      while (x < w) {
        const len = 22 + Math.floor(random() * 26);
        g.fillStyle = pick(tones);
        g.fillRect(x, row * 4, len, 4);
        g.fillStyle = "#4a2d23";
        g.fillRect(x, row * 4, 1, 4);
        x += len;
      }
      g.fillStyle = "#4f3026";
      g.fillRect(0, row * 4 + 3, w, 1);
    }
  });
}

function letterTexture(paint) {
  const t = canvasTexture(8, 8, paint);
  return new SpriteMaterial({ map: t, transparent: true, depthWrite: false });
}
const zMaterial = () =>
  letterTexture((g) => {
    g.fillStyle = "#f4efe8";
    g.fillRect(1, 1, 6, 1);
    g.fillRect(5, 2, 1, 1);
    g.fillRect(4, 3, 1, 1);
    g.fillRect(3, 4, 1, 1);
    g.fillRect(2, 5, 1, 1);
    g.fillRect(1, 6, 6, 1);
  });
const heartMaterial = (color) =>
  letterTexture((g) => {
    g.fillStyle = color;
    for (const [x, y, w] of [
      [1, 1, 2],
      [5, 1, 2],
      [0, 2, 8],
      [0, 3, 8],
      [1, 4, 6],
      [2, 5, 4],
      [3, 6, 2],
    ])
      g.fillRect(x, y, w, 1);
  });

/** Code that scrolls by on the desk monitors. */
function screenTexture(tint) {
  const lines = [];
  const t = canvasTexture(40, 26, () => {});
  t.tick = () => {
    lines.push([Math.floor(random() * 4) * 3, 6 + Math.floor(random() * 22), pick(["#7fd6a3", "#79b8ff", "#f6d365", "#e8a27c", "#c79bff", "#cfd6e2"])]);
    if (lines.length > 7) lines.shift();
    const g = t.g;
    g.fillStyle = tint;
    g.fillRect(0, 0, 40, 26);
    lines.forEach(([indent, len, color], i) => {
      g.fillStyle = color;
      g.fillRect(3 + indent, 3 + i * 3, len, 2);
    });
    g.fillStyle = "#ffffff";
    if (Math.floor(performance.now() / 400) % 2) g.fillRect(3, 3 + lines.length * 3, 2, 2);
    t.needsUpdate = true;
  };
  for (let i = 0; i < 6; i++) t.tick();
  return t;
}

// Zones, left to right; each is lit in a cycling colour while you point at it.
const zones = {
  kitchen: { x: -8.6, rug: "#c9775a" },
  library: { x: -4.2, rug: "#6b5a8e" },
  lounge: { x: 0, rug: "#a85a78" },
  desks: { x: 4.4, rug: "#4d7394" },
  garden: { x: 8.9, rug: "#6f9a5a" },
};

function buildRoom(scene, zone) {
  // Deck and front edge.
  const floor = new MeshLambertMaterial({ map: floorTexture() });
  const edge = solid("#3d271f");
  const deck = new Mesh(new BoxGeometry(24, 0.9, 7.6), [edge, edge, floor, edge, edge, edge]);
  deck.position.y = -0.45;
  deck.receiveShadow = true;
  scene.add(deck);
  box(scene, 24.4, 0.16, 7.9, 0, -0.98, 0, "#2c1c17");
  const lamp = glow("#f3cf9a");
  const ember = glow("#b8754f");
  for (let x = -11.2; x <= 11.2; x += 1.15) {
    box(scene, 0.55, 0.06, 0.04, x, -0.32, 3.81, lamp);
    box(scene, 0.3, 0.05, 0.04, x + 0.3, -0.72, 3.81, ember);
  }
  for (const x of [-10.8, -6.4, -2.1, 2.1, 6.6, 10.8]) {
    box(scene, 0.14, 0.42, 0.14, x, 0, 3.3, "#5a3a2e");
    box(scene, 0.22, 0.16, 0.22, x, 0.42, 3.3, glow("#ffdca3"));
  }

  // Rugs belong to their zone, so pointing at one lights the corner.
  for (const [name, z] of Object.entries(zones)) {
    const rug = box(zone(name), 4.0, 0.05, 3.3, z.x, 0, 0.55, new MeshLambertMaterial({ color: z.rug }));
    rug.castShadow = false;
    box(zone(name), 3.7, 0.055, 3.0, z.x, 0, 0.55, new MeshLambertMaterial({ color: new Color(z.rug).offsetHSL(0, 0, 0.06) })).castShadow = false;
    z.rugMesh = rug;
  }

  // Corner towers with a window between their posts and a shelf on top.
  for (const side of [-1, 1]) {
    const g = zone(side < 0 ? "towerLeft" : "towerRight");
    const cx = side * 9.9;
    for (const dx of [-1.35, 1.35])
      for (const dz of [-3.3, -2.0]) box(g, 0.2, 4.0, 0.2, cx + dx, 0, dz, "#4b2f27");
    box(g, 3.1, 0.24, 1.8, cx, 4.0, -2.65, "#6b4535");
    box(g, 3.2, 0.08, 1.9, cx, 4.24, -2.65, "#7d5240");
    box(g, 2.5, 3.0, 0.16, cx, 0.9, -3.3, "#4b2f27");
    box(g, 2.2, 2.7, 0.06, cx, 1.05, -3.2, "#2f4246");
    for (const dx of [-0.55, 0, 0.55]) box(g, 0.06, 2.7, 0.08, cx + dx, 1.05, -3.17, "#6b4535");
    for (const y of [1.9, 2.8]) box(g, 2.2, 0.06, 0.08, cx, y, -3.17, "#6b4535");
    box(g, 2.7, 0.1, 0.4, cx, 0.88, -3.05, "#6b4535");
    // Pots on the shelf.
    for (const dx of [-1.0, 1.0]) {
      box(g, 0.34, 0.3, 0.34, cx + dx, 4.28, -2.8, "#a0603f");
      for (let i = 0; i < 4; i++)
        box(g, 0.16, 0.16, 0.16, cx + dx + (random() - 0.5) * 0.3, 4.58 + i * 0.13, -2.8 + (random() - 0.5) * 0.3, pick(["#7fc59a", "#5fa77a"]));
    }
    if (side > 0) {
      // Comet's telescope.
      const scope = new Group();
      scope.position.set(cx + 0.55, 4.32, -2.5);
      box(scope, 0.06, 0.55, 0.06, 0, 0, 0, "#3a3a46");
      const tube = box(scope, 0.9, 0.2, 0.2, 0.15, 0.55, 0, "#cfd6e2");
      tube.rotation.z = 0.6;
      g.add(scope);
    } else {
      box(g, 0.2, 0.36, 0.2, cx - 0.2, 4.28, -2.3, glow("#ffd99a"));
    }
  }

  // Kitchen.
  const k = zone("kitchen");
  box(k, 3.0, 1.0, 0.9, -8.4, 0, -1.55, "#7a4436");
  for (const dx of [-1, 0, 1]) box(k, 0.8, 0.7, 0.05, -8.4 + dx * 0.95, 0.12, -1.08, "#6a3a2e");
  box(k, 3.1, 0.1, 1.0, -8.4, 1.0, -1.55, "#e7d6c0");
  box(k, 0.9, 0.06, 0.7, -7.6, 1.1, -1.5, "#34343c");
  box(k, 0.56, 0.42, 0.56, -7.6, 1.16, -1.5, "#5b5b66");
  const soup = box(k, 0.46, 0.03, 0.46, -7.6, 1.56, -1.5, glow("#f0a35a"));
  box(k, 2.4, 0.08, 0.36, -8.6, 2.1, -1.95, "#6b4535");
  ["#e9b44c", "#8fbf7f", "#d98a6a", "#c9a0dc", "#f2d6a0"].forEach((c, i) => {
    box(k, 0.26, 0.34, 0.26, -9.5 + i * 0.45, 2.18, -1.95, c);
    box(k, 0.28, 0.07, 0.28, -9.5 + i * 0.45, 2.52, -1.95, "#7a4d3b");
  });
  box(k, 0.5, 0.5, 0.5, -10.3, 0, 0.6, "#9a6a4f");
  box(k, 0.6, 0.08, 0.6, -10.3, 0.5, 0.6, "#b98260");
  // Brick stack behind the counter.
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 6 - row; i++) box(k, 0.42, 0.22, 0.3, -9.9 + i * 0.44 + row * 0.22, 1.1 + row * 0.22, -2.2, pick(["#8a4a3a", "#9a5a44", "#7a4032"]));

  // Library.
  const l = zone("library");
  box(l, 2.9, 2.7, 0.6, -4.2, 0, -2.4, "#5b3a2f");
  box(l, 2.6, 2.5, 0.05, -4.2, 0.1, -2.08, "#3e2822");
  const books = ["#c96a5a", "#e1a95f", "#7aa36f", "#6f8fb8", "#a487c9", "#d9c7a3", "#c7739a", "#5fa3a0"];
  for (const y of [0.12, 0.95, 1.78]) {
    box(l, 2.6, 0.06, 0.55, -4.2, y - 0.06, -2.3, "#6b4535");
    let x = -5.45;
    while (x < -3.0) {
      const w = 0.12 + random() * 0.1;
      const h = 0.42 + random() * 0.26;
      const b = box(l, w, h, 0.42, x + w / 2, y, -2.25, pick(books));
      if (random() < 0.12) b.rotation.z = 0.18;
      x += w + 0.02;
    }
  }
  box(l, 0.12, 2.0, 0.12, -6.0, 0, -1.2, "#3e2822");
  box(l, 0.55, 0.4, 0.55, -6.0, 2.0, -1.2, glow("#ffd99a"));
  box(l, 0.9, 0.18, 0.9, -4.0, 0, 0.35, "#8f7bb5");
  box(l, 0.5, 0.12, 0.36, -2.9, 0.05, 1.3, "#c96a5a");
  box(l, 0.46, 0.12, 0.34, -2.9, 0.17, 1.3, "#6f8fb8");

  // Lounge.
  const s = zone("lounge");
  for (const dx of [-1.35, 1.35]) for (const dz of [-1.2, -2.0]) box(s, 0.12, 0.2, 0.12, dx, 0, dz, "#3d271f");
  box(s, 3.0, 0.4, 1.1, 0, 0.2, -1.6, "#8e4a63");
  for (const dx of [-0.68, 0.68]) box(s, 1.3, 0.2, 0.9, dx, 0.6, -1.5, "#b8698a");
  box(s, 3.0, 0.85, 0.3, 0, 0.6, -2.05, "#8e4a63");
  for (const dx of [-1.5, 1.5]) box(s, 0.3, 0.75, 1.1, dx, 0.2, -1.6, "#a05673");
  box(s, 0.5, 0.42, 0.18, -1.05, 0.8, -1.82, "#f2d6a0").rotation.z = 0.2;
  box(s, 0.6, 0.6, 0.6, 2.2, 0, -1.4, "#6b4535");
  box(s, 0.22, 0.24, 0.22, 2.2, 0.6, -1.4, "#f4efe8");
  // A blanket on the rug.
  box(s, 1.1, 0.07, 0.7, 0.8, 0.05, 1.5, "#e8a27c");

  // Desks.
  const d = zone("desks");
  box(d, 0.85, 2.3, 0.8, 2.6, 0, -2.0, "#2c3440");
  const leds = [];
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 3; c++) {
      const led = box(d, 0.1, 0.06, 0.03, 2.38 + c * 0.2, 0.3 + r * 0.32, -1.59, glow(pick(["#7fd6a3", "#79b8ff", "#f6d365"])));
      leds.push(led);
    }
  const screens = [];
  for (const x of [3.95, 5.75]) {
    box(d, 1.6, 0.1, 0.9, x, 0.9, -1.9, "#5d6f84");
    for (const dx of [-0.7, 0.7]) box(d, 0.1, 0.9, 0.8, x + dx, 0, -1.9, "#46566a");
    box(d, 0.12, 0.3, 0.12, x, 1.0, -2.15, "#222833");
    box(d, 1.25, 0.82, 0.1, x, 1.3, -2.2, "#222833");
    const tex = screenTexture(x < 5 ? "#1d2a3a" : "#2a1f3a");
    const screen = new Mesh(new BoxGeometry(1.08, 0.66, 0.02), glow("#ffffff"));
    screen.material = new MeshBasicMaterial({ map: tex });
    screen.position.set(x, 1.71, -2.14);
    d.add(screen);
    screens.push(tex);
    box(d, 0.7, 0.04, 0.25, x, 1.0, -1.6, "#cfd6e2");
    box(d, 0.6, 0.12, 0.6, x, 0.42, -0.85, "#3c4a5c");
    box(d, 0.1, 0.42, 0.1, x, 0, -0.85, "#2c3440");
  }

  // Garden.
  const gd = zone("garden");
  const vine = "#4f7a45";
  for (const dx of [-1.7, -0.6, 0.6, 1.7]) box(gd, 0.1, 2.6, 0.1, 8.9 + dx, 0, -2.5, vine);
  for (const y of [1.2, 1.9, 2.6]) box(gd, 3.5, 0.1, 0.1, 8.9, y, -2.5, vine);
  for (const dx of [-1.2, 0, 1.2]) {
    box(gd, 0.9, 0.5, 0.6, 8.9 + dx, 0, -1.9, "#7a4d3b");
    for (let i = 0; i < 6; i++)
      box(gd, 0.2, 0.2, 0.2, 8.9 + dx + (random() - 0.5) * 0.6, 0.5 + random() * 0.6, -1.9 + (random() - 0.5) * 0.3, pick(["#7fc59a", "#5fa77a", "#9fd98a"]));
    box(gd, 0.12, 0.12, 0.12, 8.9 + dx + 0.15, 1.05, -1.85, pick(["#ff8fb1", "#f6d365"]));
  }
  for (let i = 0; i < 9; i++) box(gd, 0.16, 0.16, 0.16, 7.4 + i * 0.38, 2.45 - (i % 3) * 0.16, -2.45, pick(["#7fc59a", "#5fa77a"]));
  for (const [x, z] of [
    [7.3, 1.6],
    [10.5, 1.4],
  ]) {
    box(gd, 0.42, 0.36, 0.42, x, 0.05, z, "#a0603f");
    for (let i = 0; i < 3; i++) box(gd, 0.18, 0.18, 0.18, x + (random() - 0.5) * 0.2, 0.41 + i * 0.15, z, "#7fc59a");
  }

  return { soup, leds, screens };
}

// Who sits where, and what they do there.
const cast = [
  ["miso", "kitchen", [-9.3, 0, -0.45], -0.85, "stir", { hat: true }],
  ["tofu", "library", [-4.15, 0.18, 0.4], -1.15, "read"],
  ["ember", "lounge", [-0.35, 0.8, -1.45], -0.6, "sleep", { mood: "sleep" }],
  ["biscuit", "lounge", [1.3, 0.05, 0.75], -2.0, "idle"],
  ["pebble", "desks", [3.95, 0.54, -0.75], 2.0, "type"],
  ["fern", "desks", [5.75, 0.54, -0.75], 1.15, "type"],
  ["moss", "garden", [8.2, 0.05, -0.6], -0.2, "water"],
  ["ash", "garden", [9.9, 0.05, 1.0], -2.1, "idle"],
  ["cloud", "towerLeft", [-9.75, 4.32, -2.5], -1.2, "wave"],
  ["comet", "towerRight", [9.45, 4.32, -2.55], -0.8, "look"],
  ["button", null, [-6, 0.02, 2.6], 0, "walk"],
];

export function mountHero(canvas) {
  const stage = canvas.closest("[data-workshop-stage]");
  const studio = canvas.closest("[data-studio]");
  const hero = canvas.closest(".hero");
  const targetsHost = stage.querySelector("[data-cat-targets]");
  const dialog = hero.querySelector("[data-cat-dialog]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  let view;
  try {
    view = sceneRenderer(canvas);
  } catch {
    return; // No WebGL: the poster image stays.
  }
  const { renderer, size } = view;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

  scene.add(new HemisphereLight("#ffe9d6", "#3b2a33", 1.6));
  scene.add(new AmbientLight("#ffd9c0", 0.35));
  const sun = new DirectionalLight("#ffd8b0", 2.0);
  sun.position.set(-6, 14, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 9, bottom: -9, near: 1, far: 40 });
  sun.shadow.bias = -0.002;
  scene.add(sun);

  const zoneGroups = new Map();
  const zone = (name) => {
    if (!zoneGroups.has(name)) {
      const g = new Group();
      g.name = name;
      scene.add(g);
      const x = zones[name]?.x ?? (name === "towerLeft" ? -9.9 : 9.9);
      const light = new PointLight("#ffffff", 0, 11, 1);
      light.position.set(x, name.startsWith("tower") ? 5.9 : 3.2, 1.2);
      scene.add(light);
      g.userData = { kind: "zone", name, light, level: 0, hovered: false };
      zoneGroups.set(name, g);
    }
    return zoneGroups.get(name);
  };
  const room = buildRoom(scene, zone);

  const cats = cast.map(([key, home, [x, y, z], turn, activity, options]) => {
    const cat = makeCat(key, options);
    cat.scale.setScalar(1.2);
    cat.position.set(x, y, z);
    cat.rotation.y = turn;
    Object.assign(cat.userData, { kind: "cat", home, activity, baseY: y, turn, hover: 0, level: 0 });
    scene.add(cat);
    return cat;
  });
  const walker = cats.find((c) => c.userData.key === "button");
  walker.userData.dir = 1;

  // Ember's sleepy Zs, fireflies, and hearts when you boop a cat.
  const zs = Array.from({ length: 3 }, (_, i) => {
    const s = new Sprite(zMaterial());
    s.scale.setScalar(0.32);
    s.userData.offset = i / 3;
    scene.add(s);
    return s;
  });
  const fireflies = new InstancedMesh(new BoxGeometry(0.07, 0.07, 0.07), glow("#ffd99a"), 46);
  const flies = Array.from({ length: 46 }, () => [random() * 26 - 13, 1 + random() * 6, random() * 6 - 3.5, random() * 6.28]);
  scene.add(fireflies);
  const hearts = [];
  const heartMaterials = hoverPalette.map(heartMaterial);
  function burst(cat, now) {
    const head = cat.userData.head.getWorldPosition(new Vector3());
    for (let i = 0; i < 6; i++) {
      const s = new Sprite(heartMaterials[i % heartMaterials.length].clone());
      s.scale.setScalar(0.34);
      s.position.copy(head);
      s.userData = { born: now, v: new Vector3((random() - 0.5) * 1.6, 1.4 + random(), (random() - 0.5) * 0.6) };
      scene.add(s);
      hearts.push(s);
    }
  }

  // Hit testing: every mesh knows the zone or cat it belongs to.
  const pickables = [];
  const owners = new Map();
  for (const owner of [...zoneGroups.values(), ...cats])
    owner.traverse((o) => {
      if (o.isMesh) {
        pickables.push(o);
        owners.set(o, owner);
      }
    });
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let pointerInside = false;
  let hovered = null;
  let focused = null;
  let parallax = 0;
  let parallaxTarget = 0;

  function setHover(next) {
    if (next === hovered) return;
    if (hovered) hovered.userData.hovered = false;
    hovered = next;
    if (hovered) {
      hovered.userData.hovered = true;
      if (hovered.userData.kind === "cat") hop(hovered, clock());
    }
    canvas.style.cursor = hovered?.userData.kind === "cat" ? "pointer" : "";
    requestRender();
  }

  function pick() {
    if (!pointerInside) return setHover(focused);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    setHover(hit ? owners.get(hit.object) : focused);
  }

  function hop(cat, now) {
    if (motion.matches) return;
    const u = cat.userData;
    if (u.hop) return;
    u.hop = now;
    u.baseY = cat.position.y;
  }

  // Buttons over each cat, for keyboards and screen readers.
  const buttons = new Map();
  for (const cat of cats) {
    const { key } = cat.userData;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cat-target";
    button.setAttribute("aria-label", `${characters[key].name}: ${characters[key].action}`);
    button.setAttribute("aria-controls", "studio-cat-dialog");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("focus", () => {
      focused = cat;
      setHover(cat);
    });
    button.addEventListener("blur", () => {
      focused = null;
      pick();
    });
    button.addEventListener("click", () => activate(cat));
    targetsHost.append(button);
    buttons.set(cat, button);
  }

  const nameEl = dialog.querySelector("[data-cat-name]");
  const lineEl = dialog.querySelector("[data-cat-line]");
  const seen = new Map();
  let talking = null;
  function activate(cat) {
    const { key } = cat.userData;
    const character = characters[key];
    meow(key);
    hop(cat, clock());
    if (!motion.matches) burst(cat, clock());
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (talking) buttons.get(talking).setAttribute("aria-expanded", "false");
    talking = cat;
    buttons.get(cat).setAttribute("aria-expanded", "true");
    nameEl.textContent = character.name;
    lineEl.textContent = character.lines[count % character.lines.length];
    dialog.hidden = false;
    dialog.dataset.thinking = "";
    setTimeout(() => delete dialog.dataset.thinking, 650);
    placeDialog();
    requestRender();
  }
  function closeDialog(returnFocus) {
    if (!talking) return;
    buttons.get(talking).setAttribute("aria-expanded", "false");
    if (returnFocus) buttons.get(talking).focus({ preventScroll: true });
    talking = null;
    dialog.hidden = true;
  }
  dialog.querySelector("[data-cat-close]").addEventListener("click", () => closeDialog(true));
  hero.addEventListener("keydown", (e) => e.key === "Escape" && closeDialog(true));
  document.addEventListener("pointerdown", (e) => {
    if (talking && !dialog.contains(e.target) && !stage.contains(e.target)) closeDialog(false);
  });

  const screenPos = new Vector3();
  function project(cat) {
    cat.userData.head.getWorldPosition(screenPos).project(camera);
    return [((screenPos.x + 1) / 2) * stage.clientWidth, ((1 - screenPos.y) / 2) * stage.clientHeight];
  }
  function placeButtons() {
    for (const [cat, button] of buttons) {
      const [x, y] = project(cat);
      button.style.transform = `translate(${x - 26}px, ${y - 24}px)`;
    }
  }
  function placeDialog() {
    if (!talking) return;
    const [x, y] = project(talking);
    const bounds = stage.getBoundingClientRect();
    const origin = hero.getBoundingClientRect();
    const width = dialog.offsetWidth;
    const left = Math.max(8, Math.min(stage.clientWidth - width - 8, x - width / 2));
    dialog.style.setProperty("--bubble-tail", `${Math.max(12, Math.min(width - 12, x - left))}px`);
    dialog.style.left = `${bounds.left - origin.left + left}px`;
    dialog.style.top = `${bounds.top - origin.top + y - 22}px`;
  }

  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerInside = true;
    pick();
  });
  canvas.addEventListener("pointerleave", () => {
    pointerInside = false;
    pick();
  });
  canvas.addEventListener("click", () => {
    if (hovered?.userData.kind === "cat") activate(hovered);
    else if (hovered?.userData.kind === "zone")
      for (const cat of cats) if (cat.userData.home === hovered.userData.name) hop(cat, clock());
  });
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = hero.getBoundingClientRect();
    parallaxTarget = ((e.clientX - r.left) / r.width - 0.5) * 2;
  });
  hero.addEventListener("pointerleave", () => (parallaxTarget = 0));

  function frameCamera(now) {
    const aspect = size.w / size.h;
    let w = stage.clientWidth < 700 ? 14 : 25.5;
    let h = w / aspect;
    if (h < 10.2) {
      h = 10.2;
      w = h * aspect;
    }
    if (h > 12.5) {
      h = 12.5;
      w = h * aspect;
    }
    // Narrow screens see part of the room and drift slowly across it.
    const spare = Math.max(0, 25 - w) / 2;
    const pan = motion.matches ? 0 : Math.sin(now * 0.12) * spare;
    Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 });
    camera.updateProjectionMatrix();
    const yaw = parallax * 0.08;
    camera.position.set(pan + Math.sin(yaw) * 30, 17, Math.cos(yaw) * 30);
    camera.lookAt(pan, 2.55, 0);
  }

  const start = performance.now();
  const clock = () => (performance.now() - start) / 1000;
  const m = new Matrix4();
  const tmp = new Color();
  let last = 0;
  let screenTick = 0;

  function update(now, dt) {
    parallax += (parallaxTarget - parallax) * Math.min(1, dt * 4);
    frameCamera(now);
    const still = motion.matches;

    for (const g of zoneGroups.values()) {
      const u = g.userData;
      u.level += ((u.hovered ? 1 : 0) - u.level) * Math.min(1, dt * 6);
      const i = Math.floor(now * 1.5);
      tmp.set(hoverPalette[i % hoverPalette.length]).lerp(new Color(hoverPalette[(i + 1) % hoverPalette.length]), still ? 0 : now * 1.5 - i);
      u.light.color.copy(tmp);
      u.light.intensity = u.level * 90;
      const z = zones[u.name];
      if (z) {
        z.rugMesh.material.color.set(z.rug).lerp(tmp, u.level * 0.9);
        z.rugMesh.material.emissive.copy(tmp).multiplyScalar(u.level * 0.3);
      }
    }

    for (const cat of cats) {
      const u = cat.userData;
      u.level = u.hovered ? Math.min(1, u.level + dt * 5) : Math.max(0, u.level - dt * 4);
      if (u.level > 0) tintCat(cat, still ? 0.34 : (now * 0.5) % 2);
      else tintCat(cat, 0);
      let activity = u.activity;
      if (cat === walker && !u.hovered && !still) {
        cat.position.x += u.dir * dt * 0.9;
        if (Math.abs(cat.position.x) > 10.2) u.dir *= -1;
        cat.rotation.y += ((u.dir > 0 ? 0 : Math.PI) - cat.rotation.y) * Math.min(1, dt * 6);
      } else if (cat === walker) activity = "idle";
      if (u.hovered && activity !== "sleep") {
        activity = "attend";
        cat.rotation.y += (-Math.PI / 2 - cat.rotation.y) * Math.min(1, dt * 5);
      } else if (cat !== walker) cat.rotation.y += (u.turn - cat.rotation.y) * Math.min(1, dt * 3);
      animateCat(cat, still ? 0 : now, activity);
    }

    const ember = cats.find((c) => c.userData.key === "ember");
    const head = ember.userData.head.getWorldPosition(new Vector3());
    for (const z of zs) {
      const p = (now * 0.35 + z.userData.offset) % 1;
      z.position.set(head.x + 0.3 + p * 0.5, head.y + 0.35 + p * 1.1, head.z);
      z.material.opacity = still ? 0.8 : Math.sin(p * Math.PI);
      z.scale.setScalar(0.22 + p * 0.2);
    }

    flies.forEach(([x, y, z, ph], i) => {
      const t = still ? 0 : now;
      m.makeTranslation(x + Math.sin(t * 0.3 + ph) * 0.8, y + Math.sin(t * 0.7 + ph * 2) * 0.4, z + Math.cos(t * 0.25 + ph) * 0.5);
      fireflies.setMatrixAt(i, m);
    });
    fireflies.instanceMatrix.needsUpdate = true;

    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      const age = now - h.userData.born;
      if (age > 1.1) {
        scene.remove(h);
        h.material.dispose();
        hearts.splice(i, 1);
        continue;
      }
      h.position.addScaledVector(h.userData.v, dt);
      h.userData.v.y -= dt * 1.6;
      h.material.opacity = 1 - age / 1.1;
    }

    room.soup.material.color.setHSL(0.08, 0.85, 0.6 + Math.sin(now * 3) * 0.06);
    if (!still && now - screenTick > 0.35) {
      screenTick = now;
      room.screens.forEach((s) => s.tick());
      room.leds.forEach((led) => (led.visible = random() > 0.25));
    }
  }

  function render() {
    const now = clock();
    const dt = Math.min(0.05, now - last);
    last = now;
    update(now, dt);
    renderer.render(scene, camera);
    placeButtons();
    placeDialog();
    if (!studio.hasAttribute("data-rendered")) studio.setAttribute("data-rendered", "");
  }

  // Run while the hero is on screen; with reduced motion, draw only on change.
  let visible = true;
  let frame = 0;
  function loop() {
    frame = 0;
    if (!visible || document.hidden) return;
    render();
    if (!motion.matches || hovered) frame = requestAnimationFrame(loop);
  }
  function requestRender() {
    if (!frame) frame = requestAnimationFrame(loop);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestRender();
  }).observe(stage);
  document.addEventListener("visibilitychange", requestRender);
  motion.addEventListener("change", requestRender);
  new ResizeObserver(() => {
    view.resize();
    requestRender();
  }).observe(stage);
  render();
  requestRender();
}
