import { playCatMeow } from "./cat-meows.js";
import { Mesh, cat, catCoats, coats } from "./cat-model.js";

// The footer cats are live plush chibi cats drawn over the DITTO letters.
// They sit and tilt their heads, groom their faces, curl up for naps, wake
// with big stretches, crouch and wiggle before leaping, hop over friends,
// climb letter edges, and meow happily when clicked.

const W = 1280;
const H = 468;
const TOP = -110; // the canvas reaches above the scene so leaps aren't clipped
const TILT = 0.36;
const SIZE = 62;
const FLOOR = { x0: 196, x1: 1092, y: 399, z: 70 };
const TOPS = [
  { x0: 214, x1: 334, y: 161 },
  { x0: 400, x1: 490, y: 161 },
  { x0: 528, x1: 684, y: 161 },
  { x0: 722, x1: 878, y: 157 },
  { x0: 952, x1: 1044, y: 161 },
];
// Edges the cats climb in profile: the D's left side, both T stems and the O's right side.
const WALLS = [
  { x: 200, facing: 1, top: 0, stop: 210, land: 228 },
  { x: 591, facing: 1, top: 2, stop: 226, land: 604 },
  { x: 784, facing: 1, top: 3, stop: 222, land: 798 },
  { x: 1079, facing: -1, top: 4, stop: 214, land: 1032 },
];
const LOOKS = {
  miso: { coat: catCoats.miso, hat: true },
  tofu: { coat: catCoats.tofu, accessory: "glasses" },
  ember: { coat: catCoats.ember, accessory: "scarf", scarfColor: "8dc49e" },
  pebble: { coat: catCoats.pebble },
  moss: { coat: catCoats.moss, accessory: "scarf", scarfColor: "d66b78" },
};

const rand = (a, b) => a + Math.random() * (b - a);
let world = [];
/** The live cats, for tests. */
export const footerWorld = () => world;
const sameGround = (a, b) =>
  a.surface.kind === b.surface.kind && (a.surface.kind === "floor" || a.surface.i === b.surface.i);
/** The nearest grounded cat within `reach` ahead of `c` on the same surface. */
function blocker(c, reach) {
  let found, best = reach;
  for (const o of world) {
    if (o === c || o.air || !sameGround(c, o)) continue;
    const d = (o.x - c.x) * c.facing;
    if (d > 4 && d < best) [found, best] = [o, d];
  }
  return found;
}
const bounds = (c) =>
  c.surface.kind === "floor" ? [FLOOR.x0, FLOOR.x1] : [TOPS[c.surface.i].x0, TOPS[c.surface.i].x1];
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const turn = (from, to, rate) => {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d * Math.min(1, rate);
};

function program(gl) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error("Footer cat shader failed");
    return shader;
  };
  const p = gl.createProgram();
  gl.attachShader(
    p,
    compile(
      gl.VERTEX_SHADER,
      `attribute vec3 position, color;
      varying vec3 shade;
      void main() {
        gl_Position = vec4(position.x / ${W / 2}.0 - 1.0,
          1.0 - (position.y - ${TOP}.0) / ${(H - TOP) / 2}.0, -position.z / 2400.0, 1.0);
        shade = color;
      }`,
    ),
  );
  gl.attachShader(
    p,
    compile(
      gl.FRAGMENT_SHADER,
      `precision mediump float; varying vec3 shade;
      void main() { gl_FragColor = vec4(shade, 1.0); }`,
    ),
  );
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error("Footer cat program failed");
  return p;
}

// ---- Tasks: expressive cat state machines ----

function sit(duration) {
  let t = 0;
  return {
    still: true,
    update(c, dt) {
      t += dt;
      c.pose = "sit";
      c.yawTarget = c.facing > 0 ? 1.02 : Math.PI - 1.02;
      c.roll = turn(c.roll, 0, dt * 10);
      c.wiggle = 0;
      c.tailMood = c.attention ? "happy" : "normal";

      // Notice leaping cats or close neighbors, or tilt head curiously!
      const flyer = world.find((o) => o !== c && o.air);
      const neighbor = world.find((o) => o !== c && !o.air && Math.abs(o.x - c.x) < SIZE * 1.7 && Math.abs(o.y - c.y) < 30);
      if (c.hovered) {
        c.gazeTarget = c.facing > 0 ? 0.55 : -0.55;
        c.headRollTarget = Math.sin(c.clock * 1.4 + c.seed) * 0.22;
        c.headPitchTarget = 0.08;
        c.earPerkTarget = 0.75;
      } else if (flyer) {
        const dx = flyer.x - c.x;
        const dy = c.y - flyer.y;
        c.gazeTarget = Math.max(-0.65, Math.min(0.65, dx / 180));
        c.headPitchTarget = Math.max(-0.15, Math.min(0.32, dy / 160));
        c.headRollTarget = Math.sin(c.clock * 1.2 + c.seed) * 0.16;
        c.earPerkTarget = 0.65;
      } else if (neighbor) {
        c.gazeTarget = Math.sign(neighbor.x - c.x) * c.facing * 0.45;
        c.headRollTarget = 0.18 * Math.sin(c.clock * 0.9 + c.seed);
        c.headPitchTarget = 0;
        c.earPerkTarget = 0.35;
      } else {
        c.gazeTarget = Math.sin(c.clock * 0.55 + c.seed) * 0.42;
        const tiltWave = Math.sin(c.clock * 0.8 + c.seed * 1.7);
        c.headRollTarget = Math.abs(tiltWave) > 0.65 ? Math.sign(tiltWave) * 0.2 : tiltWave * 0.06;
        c.headPitchTarget = Math.sin(c.clock * 0.45 + c.seed) * 0.06;
        c.earPerkTarget = 0.1;
      }
      const pat = (c.clock + c.seed * 3) % 8.5;
      c.pawTarget = pat < 1.1 ? Math.sin((pat / 1.1) * Math.PI) * 0.2 : 0;
      return c.attention ? false : t >= duration;
    },
  };
}

function groom(duration) {
  let t = 0;
  const side = Math.random() < 0.5 ? 1 : -1;
  return {
    still: true,
    update(c, dt) {
      t += dt;
      c.pose = "groom";
      c.groomSide = side;
      c.yawTarget = c.facing > 0 ? 0.92 : Math.PI - 0.92;
      c.roll = turn(c.roll, 0, dt * 10);
      c.gazeTarget = side * 0.22;
      c.headPitchTarget = -0.24 - Math.sin(t * 7.5) * 0.06;
      c.headRollTarget = side * 0.22;
      c.pawTarget = 0.52 + Math.sin(t * 7.5) * 0.34;
      c.eyesOverride = "happy";
      c.earPerkTarget = -0.1;
      c.tailMood = "normal";
      if (t < duration && !c.attention) return false;
      c.eyesOverride = undefined;
      c.pawTarget = 0;
      return true;
    },
  };
}

function nap(duration) {
  let t = 0;
  return {
    still: true,
    update(c, dt) {
      t += dt;
      c.pose = "nap";
      c.yawTarget = c.facing > 0 ? 0.52 : Math.PI - 0.52;
      c.roll = turn(c.roll, 0, dt * 8);
      c.gazeTarget = 0.32;
      c.headPitchTarget = -0.18;
      c.headRollTarget = 0.14;
      c.pawTarget = 0;
      c.wiggle = 0;
      c.earPerkTarget = -0.15;
      c.tailMood = "curl";
      return c.attention ? true : t >= duration;
    },
  };
}

function stretch(duration = 1.65) {
  let t = 0;
  return {
    still: true,
    update(c, dt) {
      t += dt;
      const p = Math.min(1, t / duration);
      const curve = Math.sin(p * Math.PI);
      c.pose = "stretch";
      c.yawTarget = c.facing > 0 ? 0.36 : Math.PI - 0.36;
      c.roll = turn(c.roll, 0, dt * 10);
      c.gazeTarget = 0.15;
      c.headPitchTarget = 0.24 * curve;
      c.headRollTarget = 0;
      c.bodyPitchTarget = -0.34 * curve;
      c.squashTarget = -0.06 * curve;
      c.eyesOverride = curve > 0.25 ? "happy" : undefined;
      c.tailMood = "happy";
      if (p < 1 && !c.attention) return false;
      c.eyesOverride = undefined;
      c.bodyPitchTarget = 0;
      c.squashTarget = 0;
      return true;
    },
  };
}

function crouch(targetX, duration = 0.62) {
  let t = 0;
  return {
    still: true,
    update(c, dt) {
      t += dt;
      if (Math.abs(targetX - c.x) > 2) c.facing = Math.sign(targetX - c.x);
      c.yawTarget = c.facing > 0 ? 0.42 : Math.PI - 0.42;
      c.pose = "crouch";
      const k = Math.min(1, t / duration);
      // Real cat pre-pounce hip wiggle ramping up right before takeoff!
      c.wiggle = Math.sin(t * 28) * Math.sin(k * Math.PI);
      c.gazeTarget = 0;
      c.headPitchTarget = 0.15;
      c.headRollTarget = c.wiggle * 0.08;
      c.earPerkTarget = -0.22;
      c.eyesOverride = "wide";
      c.tailMood = "twitch";
      if (k < 1 && !c.attention) return false;
      c.wiggle = 0;
      c.eyesOverride = undefined;
      return true;
    },
  };
}

function walk(x) {
  return {
    still: true,
    update(c, dt) {
      const dx = x - c.x;
      c.pose = undefined;
      c.gazeTarget = 0;
      c.headPitchTarget = 0;
      c.headRollTarget = 0;
      c.pawTarget = 0;
      c.wiggle = 0;
      c.earPerkTarget = 0.2;
      c.tailMood = "normal";
      if (Math.abs(dx) < 1) {
        c.x = x;
        return true;
      }
      c.facing = Math.sign(dx);
      c.yawTarget = c.facing > 0 ? 0.34 : Math.PI - 0.34;
      // Someone in the way: quick crouch & hop clean over them, or stop to say hi!
      const o = blocker(c, SIZE * 0.9);
      if (o) {
        const [lo, hi] = bounds(c);
        const past = o.x + c.facing * SIZE * 0.98;
        const clear = !world.some(
          (w) => w !== c && w !== o && !w.air && sameGround(c, w) && Math.abs(w.x - past) < SIZE * 0.78,
        );
        if (past > lo + 6 && past < hi - 6 && clear) {
          const y = c.y,
            surface = c.surface;
          c.queue.unshift(
            crouch(past, 0.3),
            arc(past, y, surface, { height: 48, duration: 0.56, nose: [0.4, -0.4] }),
            walk((x - past) * c.facing > 0 ? x : past),
          );
          return true;
        }
        return true;
      }
      const step = Math.min(Math.abs(dx), 60 * dt);
      c.x += c.facing * step;
      c.stride += step / (SIZE * 0.082);
      return false;
    },
  };
}

/** A jump along a parabola to (x, y) on `surface`, with takeoff stretch & landing squash. */
function arc(x, y, surface, { height = 40, duration = 0.7, nose = [0.45, -0.5], landing } = {}) {
  let t = 0,
    from;
  return {
    update(c, dt) {
      c.air = true;
      if (!from) {
        from = { x: c.x, y: c.y, z: c.z, roll: c.roll };
        if (Math.abs(x - c.x) > 2) {
          c.facing = Math.sign(x - c.x);
          c.yawTarget = c.facing > 0 ? 0.45 : Math.PI - 0.45;
        } else {
          c.yawTarget = c.facing > 0 ? 1.05 : Math.PI - 1.05;
        }
      }
      t = Math.min(1, t + dt / duration);
      const k = ease(t);
      c.pose = t < 0.1 || t > 0.92 ? "sit" : "leap";
      c.gazeTarget = 0;
      c.headPitchTarget = t < 0.4 ? 0.18 : -0.15;
      c.headRollTarget = 0;
      c.eyesOverride = "wide";
      c.squashTarget = t < 0.2 ? -0.12 : t > 0.88 ? 0.16 : -0.04;
      c.x = lerp(from.x, x, k);
      c.y = lerp(from.y, y, t) - height * 4 * t * (1 - t);
      c.z = lerp(from.z, surface.z, k);
      const pitch = lerp(nose[0], nose[1], t) * Math.sin(Math.PI * t);
      c.roll = lerp(from.roll, 0, Math.min(1, t * 2.2)) + c.facing * pitch;
      if (t < 1) return false;
      c.air = false;
      c.roll = 0;
      c.surface = surface;
      c.eyesOverride = undefined;
      c.squash = 0.22; // springy cushion landing!
      c.squashTarget = 0;
      landing?.(c);
      return true;
    },
  };
}

function climb(wall, land) {
  let phase = 0,
    t = 0,
    start;
  return {
    update(c, dt) {
      const f = wall.facing;
      c.facing = f;
      c.air = true;
      c.yawTarget = f > 0 ? 0 : Math.PI;
      c.gazeTarget = 0;
      c.headPitchTarget = 0.18;
      c.headRollTarget = 0;
      c.eyesOverride = "wide";
      if (phase === 0) {
        start ??= { x: c.x, y: c.y };
        t = Math.min(1, t + dt / 0.4);
        const k = ease(t);
        c.pose = "climb";
        c.x = lerp(start.x, wall.x, k);
        c.y = lerp(start.y, FLOOR.y - SIZE * 0.5, k);
        c.z = lerp(FLOOR.z, 30, k);
        c.roll = f * (Math.PI / 2) * k;
        if (t >= 1) phase = 1;
        return false;
      }
      if (phase === 1) {
        const left = c.y - wall.stop;
        const step = Math.min(left, (36 + Math.min(left, 120) * 0.25) * dt);
        c.y -= step;
        c.stride += step / (SIZE * 0.05);
        c.pose = "climb";
        if (left <= 0.5) {
          phase = 2;
          wall.busy = false;
        }
        return false;
      }
      c.eyesOverride = undefined;
      c.queue.unshift(
        arc(wall.land, TOPS[wall.top].y, { kind: "top", i: wall.top, z: 0 }, {
          height: 24,
          duration: 0.48,
          nose: [0.2, -0.25],
          landing: land,
        }),
      );
      return true;
    },
  };
}

export function mountFooterCats(scene, motion) {
  const pairs = [...scene.querySelectorAll("[data-footer-pair]")];
  const canvas = scene.querySelector(".footer-cats-canvas");
  const dialog = scene.querySelector("#footer-cat-dialog");
  const nameEl = dialog.querySelector("[data-footer-cat-name]");
  const lineEl = dialog.querySelector("[data-footer-cat-line]");
  const close = dialog.querySelector("[data-footer-cat-close]");
  const header = document.querySelector(".site-header");

  let gl, buffer, attribs;
  try {
    gl = canvas?.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) throw new Error("No WebGL");
    const p = program(gl);
    gl.useProgram(p);
    buffer = gl.createBuffer();
    attribs = [gl.getAttribLocation(p, "position"), gl.getAttribLocation(p, "color")];
  } catch {
    gl = undefined;
  }

  const cats = pairs.map((pair, i) => {
    const button = pair.querySelector("[data-footer-cat]");
    const id = button.dataset.footerCat;
    const look = LOOKS[id] ?? { coat: coats[i] };
    const top = TOPS[i];
    const glow = pair.querySelector(".footer-glow");
    const effects = pair.querySelector(".footer-effects");
    if (look.coat?.glow) {
      glow.style.setProperty("--cat-glow", look.coat.glow);
      effects.style.setProperty("--cat-glow", look.coat.glow);
    }
    if (look.coat?.spark) effects.style.setProperty("--cat-spark", look.coat.spark);

    return {
      id,
      index: i,
      button,
      letter: pair.querySelector(".footer-letter"),
      glow,
      effects,
      impact: pair.querySelector(".footer-impact"),
      sparks: [...pair.querySelectorAll(".footer-spark")],
      look,
      x: (top.x0 + top.x1) / 2,
      y: top.y,
      z: 0,
      facing: i < 2 ? 1 : -1,
      yaw: i < 2 ? 1.02 : Math.PI - 1.02,
      yawTarget: i < 2 ? 1.02 : Math.PI - 1.02,
      roll: 0,
      stride: 0,
      clock: i * 1.7,
      seed: i * 2.3 + 0.7,
      pose: "sit",
      gaze: 0,
      gazeTarget: 0,
      headPitch: 0,
      headPitchTarget: 0,
      headRoll: 0,
      headRollTarget: 0,
      bodyPitch: 0,
      bodyPitchTarget: 0,
      squash: 0,
      squashTarget: 0,
      wiggle: 0,
      earPerk: 0,
      earPerkTarget: 0,
      paw: 0,
      pawTarget: 0,
      groomSide: 1,
      tailMood: "normal",
      eyesOverride: undefined,
      happyUntil: 0,
      hovered: false,
      surface: { kind: "top", i, z: 0 },
      queue: [sit(rand(1.0, 3.6))],
      task: undefined,
      attention: false,
      air: false,
    };
  });
  world = cats;

  const mesh = new Mesh();
  let active;
  let running = false;
  let visible = false;
  let previous = 0;
  let frame = 0;

  // ---- Effects ----

  function sparkle(c, strong = false) {
    if (motion.matches) return;
    c.effects.style.left = `${(c.x / W) * 100}%`;
    c.effects.style.top = `${(c.y / H) * 100}%`;
    const spread = Math.max(15, scene.clientWidth * (strong ? 0.044 : 0.032));
    const timing = { duration: strong ? 640 : 450, easing: "ease-out" };
    c.impact.animate(
      [
        { opacity: 0, transform: "scale(0.26)" },
        { opacity: 0.88, transform: "scale(0.65)", offset: 0.16 },
        { opacity: 0, transform: "scale(1.4)" },
      ],
      timing,
    );
    c.sparks.forEach((spark, i) => {
      const x = (i % 2 === 0 ? -1 : 1) * spread * (i < 2 ? 1 : 0.58);
      const y = -spread * (i < 2 ? 0.38 : 0.76) * (strong ? 1.6 : 1);
      spark.animate(
        [
          { opacity: 0, transform: "translate(0, 0) scale(0.25)" },
          { opacity: 1, transform: `translate(${x * 0.34}px, ${y * 0.5}px) scale(1)`, offset: 0.24 },
          { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.5)` },
        ],
        timing,
      );
    });
  }

  function landed(c) {
    if (c.surface.kind !== "top") return sparkle(c);
    const letter = cats[c.surface.i]?.letter;
    const tint = c.look.coat?.glow ?? "#f5b388";
    letter?.animate(
      [
        { filter: "brightness(1)" },
        { filter: `brightness(1.22) drop-shadow(0 0 9px ${tint}99)`, offset: 0.3 },
        { filter: "brightness(1)" },
      ],
      { duration: 620, easing: "ease-out" },
    );
    sparkle(c);
  }

  // ---- Planning ----

  const others = (i, self) =>
    cats
      .filter((c) => c !== self && (c.dest ? c.dest.i === i : c.surface.kind === "top" && c.surface.i === i))
      .map((c) => (c.dest ? c.dest.x : c.x));
  /** A free spot on top `i` near `want`, at least a body length from other cats. */
  function spot(i, want, self, gap = 52) {
    const { x0, x1 } = TOPS[i];
    const taken = others(i, self);
    let best, score = -Infinity;
    for (let k = 0; k <= 12; k++) {
      const x = x0 + ((x1 - x0) * k) / 12;
      const room = Math.min(gap + 20, ...taken.map((o) => Math.abs(o - x)));
      const value = room - Math.abs(x - want) * 0.12;
      if (room >= gap && value > score) [best, score] = [x, value];
    }
    return best;
  }
  const headTo = (c, i, x) => ((c.dest = { i, x }), x);
  const arrive = (c) => {
    c.dest = undefined;
    landed(c);
  };

  function plan(c) {
    if (c.attention) return [sit(Infinity)];
    const r = Math.random();
    if (c.surface.kind === "top") {
      const here = TOPS[c.surface.i];
      // Ember especially loves a cozy nap on a warm letter; any cat grooms or stretches too.
      if (r < (c.id === "ember" ? 0.24 : 0.12)) {
        return [nap(rand(3.2, 5.8)), stretch(1.6), sit(rand(0.8, 2))];
      }
      if (r < 0.28) return [groom(rand(2.0, 3.2)), sit(rand(1.0, 2.2))];
      if (r < 0.42) return [stretch(1.65), sit(rand(1.2, 2.6))];
      if (r < 0.56) {
        const x = spot(c.surface.i, rand(here.x0, here.x1), c);
        return x === undefined ? [sit(rand(1.2, 3))] : [walk(x), sit(rand(1, 2.5))];
      }
      if (r < 0.78) {
        const dir = c.surface.i === 0 ? 1 : c.surface.i === TOPS.length - 1 ? -1 : Math.random() < 0.5 ? -1 : 1;
        const j = c.surface.i + dir;
        const there = TOPS[j];
        const x = spot(j, dir > 0 ? there.x0 : there.x1, c);
        if (x !== undefined && Math.abs(x - (dir > 0 ? there.x0 : there.x1)) < 60) {
          headTo(c, j, x);
          return [
            walk(dir > 0 ? here.x1 : here.x0),
            crouch(x, 0.42),
            arc(x, there.y, { kind: "top", i: j, z: 0 }, {
              height: 36,
              duration: 0.55,
              landing: arrive,
            }),
            sit(rand(0.8, 2)),
          ];
        }
        return [sit(rand(1, 3))];
      }
      const floorCats = cats.filter((o) => o !== c && o.surface.kind === "floor").map((o) => o.x);
      let x;
      for (let k = 0; k < 8 && x === undefined; k++) {
        const want = Math.min(FLOOR.x1, Math.max(FLOOR.x0, c.x + rand(-90, 90)));
        if (floorCats.every((o) => Math.abs(o - want) > SIZE * 0.95)) x = want;
      }
      if (x === undefined) return [sit(rand(1, 3))];
      return [
        crouch(x, 0.36),
        arc(x, FLOOR.y, { kind: "floor", z: FLOOR.z }, { height: 28, duration: 0.78, nose: [0.25, -0.8], landing: landed }),
        sit(rand(0.6, 1.4)),
      ];
    }

    // On the platform floor: trot/walk, groom, stretch, climb, or crouch-wiggle-leap back up!
    if (r < 0.22) return [walk(rand(FLOOR.x0, FLOOR.x1)), Math.random() < 0.5 ? groom(2.2) : stretch(1.6)];
    if (r < 0.66) {
      const free = WALLS.filter(
        (w) => !w.busy && spot(w.top, w.land, c) !== undefined && Math.abs(spot(w.top, w.land, c) - w.land) < 30,
      );
      if (free.length) {
        const wall = free.sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[
          Math.random() < 0.7 ? 0 : free.length - 1
        ];
        wall.busy = true;
        wall.owner = c;
        headTo(c, wall.top, wall.land);
        return [walk(wall.x - wall.facing * SIZE * 0.55), climb(wall, arrive), sit(rand(1.5, 3.5))];
      }
    }
    const order = [c.index, ...[0, 1, 2, 3, 4].sort(() => Math.random() - 0.5)];
    const i = order.find((idx) => spot(idx, (TOPS[idx].x0 + TOPS[idx].x1) / 2, c) !== undefined);
    if (i === undefined) return [walk(rand(FLOOR.x0, FLOOR.x1)), sit(rand(1, 2.5))];
    const there = TOPS[i];
    const x = headTo(c, i, spot(i, rand(there.x0, there.x1), c));
    return [
      walk(Math.min(FLOOR.x1, Math.max(FLOOR.x0, x - (x > c.x ? 48 : -48)))),
      crouch(x, 0.68),
      arc(x, there.y, { kind: "top", i, z: 0 }, { height: 72, duration: 0.85, nose: [0.9, -0.2], landing: arrive }),
      sit(rand(1.4, 3)),
    ];
  }

  function step(c, dt) {
    c.clock += dt;
    if (!c.task) c.task = c.queue.shift() ?? (c.queue = plan(c)).shift();
    if (c.task.update(c, dt)) c.task = undefined;
    c.yaw = turn(c.yaw, c.yawTarget, dt * (c.pose === "climb" ? 14 : 7));
    const smooth = Math.min(1, dt * 10);
    c.gaze = lerp(c.gaze, c.gazeTarget, smooth);
    c.headPitch = lerp(c.headPitch, c.headPitchTarget, smooth);
    c.headRoll = lerp(c.headRoll, c.headRollTarget, smooth);
    c.bodyPitch = lerp(c.bodyPitch, c.bodyPitchTarget, smooth);
    c.squash = lerp(c.squash, c.squashTarget, Math.min(1, dt * 12));
    c.earPerk = lerp(c.earPerk, c.earPerkTarget, smooth);
    c.paw = lerp(c.paw, c.pawTarget, Math.min(1, dt * 14));
  }

  // ---- Drawing ----

  function footerProp(px, py, pz, w, h, d, hex, yaw = 0) {
    const start = mesh.count;
    mesh.flat = true;
    mesh.box(0, h / 2, 0, w, h, d, hex, yaw);
    mesh.flat = false;
    const v = mesh.vertices;
    for (let k = start; k < mesh.count; k += 6) {
      const lx = v[k],
        ly = v[k + 1],
        lz = v[k + 2];
      v[k] = px + lx;
      v[k + 1] = py - ly + lz * TILT;
      v[k + 2] = pz + lz - ly * 0.05;
    }
  }

  function drawSceneProps(t) {
    // Live open book on "I" with gently fluttering pages.
    const bx = 468,
      by = 158,
      bz = -16;
    footerProp(bx, by, bz, 30, 4, 22, "855e6e");
    footerProp(bx, by - 3, bz, 28, 3, 20, "efe0c8");
    const flip = (t * 0.45) % 1;
    const turnPage = flip > 0.65 ? Math.sin(((flip - 0.65) / 0.35) * Math.PI) : 0;
    footerProp(bx + (6 - turnPage * 12), by - 4 - turnPage * 9, bz, 13 * (1 - turnPage * 0.4), 2 + turnPage * 3, 19, "fff6e3");

    // Live mini laptop on "T2" with scrolling code lines and blinking cursor.
    const lx = 842,
      ly = 154,
      lz = -18;
    footerProp(lx, ly, lz + 9, 28, 3, 14, "6d7388"); // keyboard base
    footerProp(lx, ly - 1, lz + 9, 22, 2, 9, "3f4455"); // keybed
    footerProp(lx, ly - 2, lz, 30, 21, 3, "565b6e"); // monitor frame
    footerProp(lx, ly - 4, lz + 1.8, 25, 16, 1.5, "1c2b38"); // screen
    const step = Math.floor(t * 2.4);
    const codeClrs = ["a8e0bc", "81b9dc", "f0a47f"];
    for (let r = 0; r < 3; r++) {
      const cw = [17, 11, 14][(r + step) % 3];
      footerProp(lx - 10 + cw / 2, ly - 15 + r * 4, lz + 3, cw, 2, 1, codeClrs[r]);
    }
    if (Math.floor(t * 3) % 2 === 0) {
      footerProp(lx + 4, ly - 7, lz + 3.2, 2.5, 2.8, 1, "fff6e8");
    }

    // Subtle twinkling platform lights along the terrace front edge.
    for (let i = 0; i < 11; i++) {
      const tx = 228 + i * 82;
      const lit = (Math.floor(t * 3.5) + i) % 5 < 2;
      footerProp(tx, FLOOR.y + 8, FLOOR.z + 18, 9, 3, 4, lit ? "ffd8a6" : "7d584a");
    }

    // Gentle floating warm firefly motes around the DITTO letters.
    for (let i = 0; i < 8; i++) {
      const mx = 220 + i * 116 + Math.sin(t * 0.7 + i * 1.9) * 18;
      const my = 70 + (i % 3) * 44 + Math.cos(t * 0.9 + i * 1.4) * 12;
      const sz = 2.5 + Math.sin(t * 2.2 + i) * 1.1;
      footerProp(mx, my, 20, sz, sz, sz, i % 2 ? "ffd9a6" : "ffbfa0");
    }
  }

  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * dpr);
    const height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    mesh.count = 0;
    drawSceneProps(cats[0]?.clock ?? 0);
    for (const c of cats) {
      const start = mesh.count;
      const happy = c.clock < c.happyUntil;
      cat(mesh, 0, 0, 0, c.yaw, SIZE, c.look.coat, c.stride, c.clock, {
        pose: c.pose,
        gaze: c.gaze,
        headPitch: c.headPitch,
        headRoll: c.headRoll,
        bodyPitch: happy ? -0.05 : c.bodyPitch,
        squash: c.squash,
        wiggle: c.wiggle,
        earPerk: happy ? 0.85 : c.earPerk,
        eyes: happy ? "happy" : c.eyesOverride,
        tailMood: happy ? "happy" : c.tailMood,
        paw: c.paw,
        groomSide: c.groomSide,
        hat: c.look.hat,
        accessory: c.look.accessory,
        scarfColor: c.look.scarfColor,
      });
      const v = mesh.vertices;
      const cr = Math.cos(c.roll),
        sr = Math.sin(c.roll);
      for (let k = start; k < mesh.count; k += 6) {
        const lx = v[k],
          ly = v[k + 1],
          lz = v[k + 2];
        const rx = lx * cr - ly * sr;
        const ry = lx * sr + ly * cr;
        v[k] = c.x + rx;
        v[k + 1] = c.y - ry + lz * TILT;
        v[k + 2] = c.z + lz - ry * 0.05;
      }
      place(c);
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data(), gl.DYNAMIC_DRAW);
    const [position, color] = attribs;
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(color);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count / 6);
    positionDialog();
  }

  /** Moves the glow and the click target to the middle of the cat's body. */
  function place(c) {
    const reach =
      c.pose === "nap" ? SIZE * 0.28 : c.pose === "crouch" || c.pose === "stretch" ? SIZE * 0.34 : SIZE * 0.48;
    const x = c.x - Math.sin(c.roll) * reach;
    const y = c.y - Math.cos(c.roll) * reach;
    c.center = { x, y };
    const left = `${(x / W) * 100}%`;
    const top = `${(y / H) * 100}%`;
    c.button.style.left = c.glow.style.left = left;
    c.button.style.top = c.glow.style.top = top;
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - (previous || now)) / 1000);
    previous = now;
    for (const c of cats) step(c, dt);
    draw();
    frame = running ? requestAnimationFrame(loop) : 0;
  }

  function sync() {
    const should = gl && visible && !document.hidden && !motion.matches;
    if (should && !running) {
      running = true;
      previous = 0;
      frame = requestAnimationFrame(loop);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(frame);
    }
    if (gl && !running) draw();
  }

  // ---- Talking ----

  function positionDialog() {
    if (!active || dialog.hidden) return;
    const k = scene.clientWidth / W;
    const center = (active.center?.x ?? active.x) * k;
    const width = dialog.offsetWidth;
    const left = Math.max(8, Math.min(scene.clientWidth - width - 8, center - width / 2));
    dialog.style.left = `${left}px`;
    dialog.style.top = `${((active.center?.y ?? active.y) - SIZE * 0.8) * k}px`;
    dialog.style.setProperty("--bubble-tail", `${Math.max(12, Math.min(width - 12, center - left))}px`);
  }

  function hideDialog() {
    if (active) {
      active.attention = false;
      active.button.setAttribute("aria-expanded", "false");
      active.button.focus({ preventScroll: true });
      active.glow.classList.remove("is-happy");
    }
    active = undefined;
    dialog.hidden = true;
  }

  for (const c of cats) {
    c.button.hidden = false;
    c.button.addEventListener("pointerenter", () => (c.hovered = true));
    c.button.addEventListener("pointerleave", () => (c.hovered = false));
    c.button.addEventListener("click", () => {
      playCatMeow(c.id);
      scene.dataset.interacted = "";
      if (active && active !== c) {
        active.attention = false;
        active.button.setAttribute("aria-expanded", "false");
        active.glow.classList.remove("is-happy");
      }
      active = c;
      c.attention = true;
      c.happyUntil = c.clock + 2.0;
      if (!c.task || c.task.still) {
        for (const wall of WALLS) if (wall.owner === c) wall.busy = false;
        if (c.task?.still || !c.task) c.dest = undefined;
        c.task = undefined;
        c.queue = [];
        if (!motion.matches && c.surface)
          c.queue.push(arc(c.x, c.y, c.surface, { height: 28, duration: 0.44, nose: [0.3, -0.3] }));
      } else c.queue = [];
      c.glow.classList.remove("is-happy");
      void c.glow.offsetWidth;
      c.glow.classList.add("is-happy");
      sparkle(c, true);
      c.button.setAttribute("aria-expanded", "true");
      nameEl.textContent = c.button.dataset.name;
      lineEl.textContent = c.button.dataset.message;
      dialog.hidden = false;
      positionDialog();
      const clearance = (header?.getBoundingClientRect().bottom ?? 0) + 6;
      const top = dialog.getBoundingClientRect().top;
      if (top < clearance) window.scrollBy(0, top - clearance);
      if (!running && gl) draw();
    });
  }

  close.addEventListener("click", hideDialog);
  scene.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && active) hideDialog();
  });
  motion.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  new ResizeObserver(() => {
    if (gl && !running) draw();
    positionDialog();
  }).observe(scene);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(scene);

  if (gl) {
    scene.dataset.live = "";
    draw();
  } else {
    for (const c of cats) {
      const [x, y] = [c.x, c.y - SIZE * 0.45];
      c.center = { x, y };
      c.button.style.left = `${(x / W) * 100}%`;
      c.button.style.top = `${(y / H) * 100}%`;
    }
  }
}
