import { playCatMeow } from "./cat-meows.js";
import { Mesh, cat, coats } from "./cat-model.js";

// The footer cats are live voxel cats drawn over the DITTO letters. They
// wander the letter tops, hop across the gaps, jump down to the platform,
// climb the letters' edges and leap back up. Click one to hear it meow.

// Coordinates are footer-scene pixels (the sprite scene is 1280 × 468).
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
  miso: { coat: coats[0], hat: true },
  tofu: { coat: coats[2], accessory: "glasses" },
  ember: { coat: coats[4], accessory: "scarf" },
  pebble: { coat: coats[3] },
  moss: { coat: coats[5], accessory: "scarf" },
};

const rand = (a, b) => a + Math.random() * (b - a);
// Every footer cat, so a walking cat can see who is in its way.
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

// ---- Tasks: small state machines that move a cat until they report done ----

function sit(duration) {
  let t = 0;
  return {
    still: true,
    update(c, dt) {
      t += dt;
      c.pose = "sit";
      c.yawTarget = c.facing > 0 ? 1.05 : Math.PI - 1.05;
      c.roll = turn(c.roll, 0, dt * 10);
      // Look around, and now and then lick a paw.
      c.gaze = Math.sin(c.clock * 0.55 + c.seed) * 0.5;
      const groom = (c.clock + c.seed * 3) % 9;
      c.paw = groom < 1.4 ? Math.sin((groom / 1.4) * Math.PI) * 0.22 : 0;
      return c.attention ? false : t >= duration;
    },
  };
}

function walk(x) {
  return {
    still: true,
    update(c, dt) {
      const dx = x - c.x;
      c.pose = undefined;
      c.gaze = 0;
      c.paw = 0;
      if (Math.abs(dx) < 1) {
        c.x = x;
        return true;
      }
      c.facing = Math.sign(dx);
      c.yawTarget = c.facing > 0 ? 0.32 : Math.PI - 0.32;
      // Someone in the way: hop clean over them, or give up if there's no room.
      const o = blocker(c, SIZE * 0.85);
      if (o) {
        const [lo, hi] = bounds(c);
        const past = o.x + c.facing * SIZE * 0.9;
        const clear = !world.some((w) => w !== c && w !== o && !w.air && sameGround(c, w) && Math.abs(w.x - past) < SIZE * 0.7);
        if (past > lo + 4 && past < hi - 4 && clear) {
          const y = c.y, surface = c.surface;
          c.queue.unshift(
            arc(past, y, surface, { height: 46, duration: 0.6, nose: [0.4, -0.4] }),
            walk((x - past) * c.facing > 0 ? x : past),
          );
          return true;
        }
        return true;
      }
      const step = Math.min(Math.abs(dx), 58 * dt);
      c.x += c.facing * step;
      c.stride += step / (SIZE * 0.085);
      return false;
    },
  };
}

/** A jump along a parabola to (x, y) on `surface`, tipping the nose as it goes. */
function arc(x, y, surface, { height = 40, duration = 0.7, nose = [0.45, -0.5], landing } = {}) {
  let t = 0,
    from;
  return {
    update(c, dt) {
      c.air = true;
      if (!from) {
        from = { x: c.x, y: c.y, z: c.z, roll: c.roll };
        if (Math.abs(x - c.x) > 2) c.facing = Math.sign(x - c.x);
        c.yawTarget = c.facing > 0 ? 0.45 : Math.PI - 0.45;
      }
      t = Math.min(1, t + dt / duration);
      const k = ease(t);
      c.pose = t < 0.1 || t > 0.92 ? "sit" : "leap";
      c.gaze = 0;
      c.x = lerp(from.x, x, k);
      c.y = lerp(from.y, y, t) - height * 4 * t * (1 - t);
      c.z = lerp(from.z, surface.z, k);
      const pitch = lerp(nose[0], nose[1], t) * Math.sin(Math.PI * t);
      c.roll = lerp(from.roll, 0, Math.min(1, t * 2.2)) + c.facing * pitch;
      if (t < 1) return false;
      c.air = false;
      c.roll = 0;
      c.surface = surface;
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
      c.gaze = 0;
      if (phase === 0) {
        // Rear up against the edge.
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
        // Scramble up, a little faster at the start, slower near the top.
        const left = c.y - wall.stop;
        const step = Math.min(left, (34 + Math.min(left, 120) * 0.25) * dt);
        c.y -= step;
        c.stride += step / (SIZE * 0.05);
        c.pose = "climb";
        if (left <= 0.5) {
          phase = 2;
          wall.busy = false;
        }
        return false;
      }
      // Pull up over the top edge.
      c.queue.unshift(
        arc(wall.land, TOPS[wall.top].y, { kind: "top", i: wall.top, z: 0 }, {
          height: 22,
          duration: 0.5,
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
    const top = TOPS[i];
    return {
      id,
      index: i,
      button,
      letter: pair.querySelector(".footer-letter"),
      glow: pair.querySelector(".footer-glow"),
      effects: pair.querySelector(".footer-effects"),
      impact: pair.querySelector(".footer-impact"),
      sparks: [...pair.querySelectorAll(".footer-spark")],
      look: LOOKS[id] ?? { coat: coats[i] },
      x: (top.x0 + top.x1) / 2,
      y: top.y,
      z: 0,
      facing: i < 2 ? 1 : -1,
      yaw: i < 2 ? 1.05 : Math.PI - 1.05,
      yawTarget: 0,
      roll: 0,
      stride: 0,
      clock: i * 1.7,
      seed: i * 2.3 + 0.7,
      pose: "sit",
      gaze: 0,
      paw: 0,
      surface: { kind: "top", i, z: 0 },
      queue: [sit(rand(1.2, 4.5))],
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
    const spread = Math.max(15, scene.clientWidth * (strong ? 0.042 : 0.03));
    const timing = { duration: strong ? 620 : 445, easing: "ease-out" };
    c.impact.animate(
      [
        { opacity: 0, transform: "scale(0.26)" },
        { opacity: 0.86, transform: "scale(0.65)", offset: 0.16 },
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
    letter?.animate(
      [
        { filter: "brightness(1)" },
        { filter: "brightness(1.22) drop-shadow(0 0 9px #f5b3889c)", offset: 0.3 },
        { filter: "brightness(1)" },
      ],
      { duration: 620, easing: "ease-out" },
    );
    sparkle(c);
  }

  // ---- Planning ----

  // Where every other cat is, or is headed, on top `i`.
  const others = (i, self) =>
    cats
      .filter((c) => c !== self && (c.dest ? c.dest.i === i : c.surface.kind === "top" && c.surface.i === i))
      .map((c) => (c.dest ? c.dest.x : c.x));
  /** A free spot on top `i` near `want`, at least a body length from other cats. */
  function spot(i, want, self, gap = 50) {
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
      if (r < 0.3) return [sit(rand(2, 5))];
      if (r < 0.5) {
        const x = spot(c.surface.i, rand(here.x0, here.x1), c);
        return x === undefined ? [sit(rand(1, 3))] : [walk(x), sit(rand(1, 2.5))];
      }
      if (r < 0.74) {
        const dir = c.surface.i === 0 ? 1 : c.surface.i === TOPS.length - 1 ? -1 : Math.random() < 0.5 ? -1 : 1;
        const j = c.surface.i + dir;
        const there = TOPS[j];
        const x = spot(j, dir > 0 ? there.x0 : there.x1, c);
        if (x !== undefined && Math.abs(x - (dir > 0 ? there.x0 : there.x1)) < 60) {
          headTo(c, j, x);
          return [
            walk(dir > 0 ? here.x1 : here.x0),
            arc(x, there.y, { kind: "top", i: j, z: 0 }, {
              height: 34,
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
        if (floorCats.every((o) => Math.abs(o - want) > SIZE * 0.9)) x = want;
      }
      if (x === undefined) return [sit(rand(1, 3))];
      return [
        arc(x, FLOOR.y, { kind: "floor", z: FLOOR.z }, { height: 26, duration: 0.8, nose: [0.25, -0.8], landing: landed }),
        sit(rand(0.6, 1.4)),
      ];
    }
    if (r < 0.28) return [walk(rand(FLOOR.x0, FLOOR.x1)), sit(rand(1, 2.5))];
    if (r < 0.72) {
      const free = WALLS.filter((w) => !w.busy && spot(w.top, w.land, c) !== undefined && Math.abs(spot(w.top, w.land, c) - w.land) < 30);
      if (free.length) {
        const wall = free.sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[Math.random() < 0.7 ? 0 : free.length - 1];
        wall.busy = true;
        wall.owner = c;
        headTo(c, wall.top, wall.land);
        return [walk(wall.x - wall.facing * SIZE * 0.55), climb(wall, arrive), sit(rand(1.5, 3.5))];
      }
    }
    // Leap straight up, preferring home.
    const order = [c.index, ...[0, 1, 2, 3, 4].sort(() => Math.random() - 0.5)];
    const i = order.find((i) => spot(i, (TOPS[i].x0 + TOPS[i].x1) / 2, c) !== undefined);
    if (i === undefined) return [walk(rand(FLOOR.x0, FLOOR.x1)), sit(rand(1, 2.5))];
    const there = TOPS[i];
    const x = headTo(c, i, spot(i, rand(there.x0, there.x1), c));
    return [
      walk(Math.min(FLOOR.x1, Math.max(FLOOR.x0, x - (x > c.x ? 46 : -46)))),
      sit(0.45),
      arc(x, there.y, { kind: "top", i, z: 0 }, { height: 70, duration: 0.85, nose: [0.9, -0.2], landing: arrive }),
      sit(rand(1.5, 3)),
    ];
  }

  function step(c, dt) {
    c.clock += dt;
    if (!c.task) c.task = c.queue.shift() ?? (c.queue = plan(c)).shift();
    if (c.task.update(c, dt)) c.task = undefined;
    c.yaw = turn(c.yaw, c.yawTarget, dt * (c.pose === "climb" ? 14 : 6));
  }

  // ---- Drawing ----

  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * dpr);
    const height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    mesh.count = 0;
    for (const c of cats) {
      const start = mesh.count;
      cat(mesh, 0, 0, 0, c.yaw, SIZE, c.look.coat, c.stride, c.clock, {
        pose: c.pose,
        gaze: c.gaze,
        paw: c.paw,
        hat: c.look.hat,
        accessory: c.look.accessory,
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
    const reach = SIZE * 0.45;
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
    dialog.style.top = `${((active.center?.y ?? active.y) - SIZE * 0.75) * k}px`;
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
      // Stop wandering after whatever jump or climb is under way, then sit and listen.
      if (!c.task || c.task.still) {
        for (const wall of WALLS) if (wall.owner === c) wall.busy = false;
        if (c.task?.still || !c.task) c.dest = undefined;
        c.task = undefined;
        c.queue = [];
        if (!motion.matches && c.surface)
          c.queue.push(arc(c.x, c.y, c.surface, { height: 24, duration: 0.42, nose: [0.3, -0.3] }));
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
    // Without WebGL the sprite cats stay put; the click targets sit on them.
    for (const c of cats) {
      const [x, y] = [c.x, c.y - SIZE * 0.45];
      c.center = { x, y };
      c.button.style.left = `${(x / W) * 100}%`;
      c.button.style.top = `${(y / H) * 100}%`;
    }
  }
}
