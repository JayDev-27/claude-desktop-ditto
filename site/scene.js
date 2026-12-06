import { createCanvasPainter } from "./canvas-scene.js";
import { mountCatInteractions } from "./workshop-interactions.js";
import {
  animateActivities,
  buildWorkshop,
  stations,
} from "./workshop-layout.js";

const TAU = Math.PI * 2;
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

class Mesh {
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

const coats = [
  ["e09a65", "ffdbad", "ad6244"],
  ["575459", "d6c7b9", "807477"],
  ["c9b8a2", "fff2de", "8e8379"],
  ["a2a5ad", "e3d5ce", "777780"],
  ["cc8061", "f4bc9b", "6e4944"],
  ["a4a891", "e2d0af", "6c7969"],
  ["eac6ad", "fff0d3", "c08b6b"],
  ["946957", "d2a694", "634840"],
];

function cat(mesh, x, y, z, angle, size, coat, stride, time, action = {}) {
  const [body, chest, stripe] = coat;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const working = action.pose === "work",
    asleep = action.pose === "nap";
  const breathe = Math.sin(time * 2.6) * 0.021;
  const bob = working ? breathe + 0.09 : Math.abs(Math.sin(stride)) * 0.037;
  const down = asleep ? -0.27 : 0;
  const glance = action.gaze ?? (working || asleep ? 0.65 : 0);
  const headAngle = angle + glance;
  const headCos = Math.cos(headAngle);
  const headSin = Math.sin(headAngle);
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
  const head = (px, py, pz, w, h, d, color) => {
    const offset = px - 0.29;
    box(
      0.29 * cos + offset * headCos - pz * headSin,
      py + bob,
      0.29 * sin + offset * headSin + pz * headCos,
      w,
      h,
      d,
      color,
      headAngle,
    );
  };
  part(
    -0.07,
    0.42 + bob,
    0,
    asleep ? 0.82 : 0.65,
    0.37 + breathe,
    asleep ? 0.48 : 0.39,
    body,
  );
  if (working) part(-0.03, 0.48, 0, 0.46, 0.61, 0.42, body);
  if (action.hat) {
    head(0.29, 0.92, 0, 0.44, 0.12, 0.48, "f5d7bd");
    head(0.24, 1.06, 0, 0.44, 0.18, 0.5, "fff0d7");
    head(0.4, 1.055, 0, 0.14, 0.14, 0.48, "f0d6c0");
  }
  part(0.21, 0.39 + bob, 0, 0.19, 0.31, 0.34, chest);
  head(0.31, 0.61, 0, 0.4, 0.35, 0.46, body);
  head(0.459, 0.545, 0, 0.13, 0.17, 0.31, chest);
  head(0.538, 0.588, 0, 0.025, 0.048, 0.072, "76544e");
  head(0.529, 0.531, 0, 0.015, 0.03, 0.08, "9d7667");
  head(0.425, 0.72, 0, 0.19, 0.12, 0.4, stripe);
  head(0.505, 0.7, 0, 0.07, 0.14, 0.105, body);
  if (action.accessory === "apron") {
    part(0.22, 0.42 + bob, 0, 0.095, 0.31, 0.3, "d9a8a1");
    part(0.248, 0.385 + bob, 0, 0.048, 0.094, 0.14, "f2cfc1");
  }
  if (action.accessory === "scarf")
    part(0.19, 0.46 + bob, 0, 0.2, 0.075, 0.435, "b5c193");
  const blink = asleep || time % 4.7 < 0.115;
  for (const side of [-1, 1]) {
    head(0.3, 0.831, side * 0.15, 0.149, 0.18, 0.14, stripe);
    head(0.367, 0.844, side * 0.15, 0.028, 0.11, 0.091, "d69882");
    head(
      0.517,
      0.661,
      side * 0.138,
      0.032,
      blink ? 0.021 : 0.092,
      0.061,
      "27221e",
    );
    head(0.377, 0.89, side * 0.15, 0.064, 0.12, 0.088, "dfa79b");
    head(0.496, 0.537, side * 0.135, 0.076, 0.062, 0.163, chest);
    head(0.535, 0.548, side * 0.204, 0.04, 0.018, 0.086, "f1d4ba");
    head(0.525, 0.524, side * 0.215, 0.043, 0.013, 0.075, "f1d4ba");
    if (!blink)
      head(0.536, 0.69, side * 0.135, 0.011, 0.022, 0.027, "fff4db");
    if (action.accessory === "glasses") {
      const lens = side * 0.137;
      head(0.546, 0.718, lens, 0.023, 0.024, 0.143, "745948");
      head(0.546, 0.614, lens, 0.023, 0.024, 0.143, "745948");
      head(
        0.546,
        0.666,
        lens + side * 0.066,
        0.023,
        0.097,
        0.023,
        "745948",
      );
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
    for (const leg of [-1, 1]) {
      const swing = Math.sin(stride) * side * leg * 0.126;
      const lift = Math.max(0, Math.cos(stride) * side * leg) * 0.06;
      part(
        leg * 0.225 + swing,
        0.188 + lift,
        side * 0.126,
        0.135,
        0.265,
        0.126,
        body,
      );
      part(
        leg * 0.225 + swing + 0.022,
        0.064 + lift,
        side * 0.126,
        0.164,
        0.08,
        0.143,
        leg === 1 ? chest : body,
      );
    }
    part(-0.16, 0.55 + bob, side * 0.199, 0.073, 0.14, 0.02, stripe);
  }
  if (action.accessory === "headset")
    head(0.25, 0.86, 0, 0.126, 0.041, 0.49, "86a1a6");
  const sway = Math.sin(time * (asleep ? 1.1 : 4.4)) * 0.1;
  part(-0.43, 0.45 + bob, 0, 0.21, 0.12, 0.115, body);
  part(-0.536, 0.54 + bob, sway * 0.4, 0.12, 0.22, 0.12, body);
  part(-0.55, 0.69 + bob, sway, 0.115, 0.165, 0.117, stripe);
}

function getProgram(gl) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw new Error("Unable to compile workshop shader");
    }
    return shader;
  };
  const vertex = compile(
    gl.VERTEX_SHADER,
    `
    attribute vec3 position, color;
    uniform vec3 right, up, near;
    uniform vec2 scale, offset;
    varying vec3 shade;
    void main() {
      vec3 p = position - vec3(0.0, 0.65, 0.0);
      gl_Position = vec4(dot(p, right) * scale.x + offset.x, dot(p, up) * scale.y + offset.y, -dot(p, near) / 64.0, 1.0);
      shade = color;
    }`,
  );
  const fragment = compile(
    gl.FRAGMENT_SHADER,
    `
    precision mediump float;
    varying vec3 shade;
    void main() { gl_FragColor = vec4(shade, 1.0); }`,
  );
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    throw new Error("Unable to link workshop shader");
  }
  return program;
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cameraView(width, height, bounds, overview) {
  const aspect = width / height;
  const pitch = overview ? 0.31 : 0.43;
  const tilt = Math.sin(pitch),
    lift = Math.cos(pitch);
  const right = [1, 0, 0],
    up = [0, lift, -tilt],
    near = [0, tilt, lift];
  const [x0, x1, y0, y1, z0, z1] = bounds;
  const xs = [],
    ys = [];
  for (const x of [x0, x1])
    for (const y of [y0, y1])
      for (const z of [z0, z1]) {
        const p = [x, y - 0.65, z];
        xs.push(dot(p, right));
        ys.push(dot(p, up));
      }
  const left = Math.min(...xs),
    rightEdge = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys);
  const scaleX = Math.min(
    1.86 / (rightEdge - left),
    (overview ? 1.9 : 1.78) / ((top - bottom) * aspect),
  );
  const scaleY = scaleX * aspect;
  return {
    right,
    up,
    near,
    scale: [scaleX, scaleY],
    offset: [
      -(left + rightEdge) * 0.5 * scaleX,
      -(bottom + top) * 0.5 * scaleY,
    ],
  };
}

function catAreas(cats, view, width, height) {
  const areas = new Map();
  for (const [id, { point, size }] of cats) {
    const x =
      (1 + dot(view.right, point) * view.scale[0] + view.offset[0]) *
      width *
      0.5;
    const y =
      (1 - dot(view.up, point) * view.scale[1] - view.offset[1]) * height * 0.5;
    const w = Math.max(44, size * view.scale[0] * width * 0.61);
    const h = Math.max(44, size * view.scale[1] * height * 0.64);
    // Partly visible scenery can frame a room; hit areas stay entirely inside the stage.
    if (
      x - w / 2 < 0 ||
      y - h / 2 < 0 ||
      x + w / 2 > width ||
      y + h / 2 > height
    )
      continue;
    areas.set(id, {
      x,
      y,
      width: w,
      height: h,
      layer: Math.max(1, Math.round(dot(view.near, point) * 3) + 32),
    });
  }
  return areas;
}

function createWebGLPainter(canvas, gl, building) {
  const program = getProgram(gl);
  gl.useProgram(program);
  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  // The order of every face is counter-clockwise when seen from outside.
  const position = gl.getAttribLocation(program, "position");
  const color = gl.getAttribLocation(program, "color");
  gl.enableVertexAttribArray(position);
  gl.enableVertexAttribArray(color);
  const uniformNames = ["right", "up", "near", "scale", "offset"];
  const uniforms = Object.fromEntries(
    uniformNames.map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  const pieces = [...building.floor, building.props];
  const buffer = gl.createBuffer(),
    moving = gl.createBuffer();
  const vertices = new Float32Array(
    pieces.reduce((sum, mesh) => sum + mesh.count, 0),
  );
  let start = 0;
  for (const mesh of pieces) {
    vertices.set(mesh.data(), start);
    start += mesh.count;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  function draw(buffer, count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count / 6);
  }

  return {
    mode: "webgl",
    canvas,
    resize() {
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    paint(view, movingMesh) {
      for (const name of ["right", "up", "near"])
        gl.uniform3fv(uniforms[name], view[name]);
      for (const name of ["scale", "offset"])
        gl.uniform2fv(uniforms[name], view[name]);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      draw(buffer, vertices.length);
      gl.bindBuffer(gl.ARRAY_BUFFER, moving);
      gl.bufferData(gl.ARRAY_BUFFER, movingMesh.data(), gl.DYNAMIC_DRAW);
      draw(moving, movingMesh.count);
    },
  };
}

function animateCats(animation, time, activity, picks) {
  animation.count = 0;
  const actor = (
    mesh,
    x,
    y,
    z,
    angle,
    size,
    coat,
    stride,
    clock,
    action = {},
  ) => {
    if (action.id)
      picks.set(action.id, {
        point: [x, y + (action.pose === "nap" ? 0.32 : 0.58) * size - 0.65, z],
        size,
      });
    cat(mesh, x, y, z, angle, size, coat, stride, clock, action);
  };
  animateActivities(animation, time, actor, coats, activity);
  // Three cats roam the aisle while the others stay in their activity rooms.
  for (let i = 0; i < 3; i++) {
    const phase = time * (0.6 + i * 0.06) + i * 2.1;
    const x = (i - 1) * 8.4 + 1.89 * Math.cos(phase);
    const z = 4.52 + 0.43 * Math.sin(phase);
    const angle = Math.atan2(0.43 * Math.cos(phase), -1.89 * Math.sin(phase));
    const id = ["button", "biscuit", "ash"][i];
    const hop =
      activity?.id === id ? Math.sin(activity.progress * Math.PI) * 0.43 : 0;
    animation.box(x, 0.162, z, 0.71, 0.004, 0.38, "624840", angle);
    actor(
      animation,
      x,
      0.17 + hop,
      z,
      angle,
      1.18 + i * 0.09,
      coats[7 - i],
      time * 8.6 + i,
      time + i,
      { id },
    );
  }
  for (let i = 0; i < 28; i++) {
    const lit = (Math.floor(time * 6) + i) % 11 < 3;
    animation.box(
      i * 0.98 - 13.24,
      -0.35,
      6.34,
      0.17,
      0.044,
      0.025,
      lit ? "ffd3a0" : "865d4c",
    );
  }
}

export function mountScene(canvas) {
  const wrapper = canvas.closest("[data-studio]");
  const toggle = wrapper.querySelector("[data-motion-toggle]");
  const fullscreen = wrapper.querySelector("[data-fullscreen]");
  const stage = wrapper.querySelector("[data-workshop-stage]");
  const chooser = wrapper.querySelector("[data-stations]");
  const studioTitle = wrapper.querySelector("[data-studio-title]");
  const buttons = [...chooser.querySelectorAll("[data-station]")];
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const building = buildWorkshop(Mesh);
  const animation = new Mesh();
  let painter,
    gl,
    backup,
    frame = 0,
    previous = 0,
    time = 1.57;
  let visible = false,
    paused,
    fullscreenFailed = false;
  let station = stations[0];
  let visitorSelectedRoom = false;
  let framing = station.bounds.slice();
  let action = null;
  const interaction = mountCatInteractions(stage, (id, duration) => {
    action = {
      id,
      duration,
      started: performance.now(),
      still: motion.matches,
    };
    render();
    setPlayback();
  });

  function activate(nextPainter) {
    painter = nextPainter;
    const fallback = painter?.mode === "canvas";
    canvas.hidden = fallback;
    if (backup) backup.canvas.hidden = !fallback;
    if (!painter) interaction.layout(new Map());
    if (painter) {
      wrapper.dataset.renderer = painter.mode;
      resize();
    } else {
      delete wrapper.dataset.rendered;
      delete wrapper.dataset.renderer;
    }
    setPlayback();
  }

  function useFallback() {
    if (!backup) {
      const surface = document.createElement("canvas");
      surface.className = "hero-scene";
      surface.setAttribute("aria-hidden", "true");
      backup = createCanvasPainter(surface, building);
      if (backup) stage.prepend(surface);
    }
    activate(backup);
  }

  function render() {
    if (!painter) return;
    const { width, height } = painter.canvas;
    if (!width || !height) return;
    const view = cameraView(width, height, framing, station.id === "all");
    const progress = action
      ? action.still
        ? 0.55
        : (performance.now() - action.started) / (action.duration * 1000)
      : 0;
    if (progress >= 1) action = null;
    const picks = new Map();
    animateCats(animation, time, action && { id: action.id, progress }, picks);
    painter.paint(view, animation);
    interaction.layout(
      catAreas(picks, view, stage.clientWidth, stage.clientHeight),
    );
    wrapper.dataset.rendered = "";
  }

  function resize() {
    if (!painter) return;
    const { width, height } = stage.getBoundingClientRect();
    if (!visitorSelectedRoom)
      selectStation(width < 600 ? stations[1] : stations[0], true);
    const accelerated = painter.mode === "webgl";
    const ratio = Math.min(
      devicePixelRatio,
      accelerated ? 1.65 : 1.1,
      (accelerated ? 1920 : 1200) / Math.max(1, width),
      (accelerated ? 1080 : 768) / Math.max(1, height),
    );
    const surface = painter.canvas;
    const w = Math.round(width * ratio),
      h = Math.round(height * ratio);
    if (surface.width !== w || surface.height !== h) {
      surface.width = w;
      surface.height = h;
    }
    painter.resize();
    render();
  }

  function selectStation(next, immediate) {
    station = next;
    studioTitle.textContent = next.caption;
    for (const button of buttons)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.station === next.id),
      );
    if (immediate || painter.mode === "canvas" || (paused ?? motion.matches))
      framing = next.bounds.slice();
  }

  function needsFrame() {
    return (
      painter &&
      visible &&
      !document.hidden &&
      (!(paused ?? motion.matches) || (action && !action.still))
    );
  }

  function update(now) {
    if (!previous || painter.mode === "webgl" || now - previous >= 30) {
      const elapsed = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      if (!(paused ?? motion.matches)) {
        time += elapsed;
        framing = framing.map(
          (value, i) => value + (station.bounds[i] - value) * 0.12,
        );
      }
      render();
    }
    frame = needsFrame() ? requestAnimationFrame(update) : 0;
  }

  function setPlayback() {
    cancelAnimationFrame(frame);
    previous = 0;
    const still = paused ?? motion.matches;
    toggle.hidden = !painter;
    chooser.hidden = !painter;
    fullscreen.hidden =
      !painter ||
      fullscreenFailed ||
      !document.fullscreenEnabled ||
      !wrapper.requestFullscreen;
    toggle.textContent = still ? "Play animation" : "Pause animation";
    if (needsFrame()) frame = requestAnimationFrame(update);
  }

  try {
    gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    if (gl) activate(createWebGLPainter(canvas, gl, building));
    else useFallback();
  } catch {
    useFallback();
  }
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    setPlayback();
  }).observe(wrapper);
  toggle.addEventListener("click", () => {
    paused = !(paused ?? motion.matches);
    if (paused) {
      framing = station.bounds.slice();
      render();
    }
    setPlayback();
  });
  for (const button of buttons) {
    button.addEventListener("click", () => {
      const next = stations.find(
        (station) => station.id === button.dataset.station,
      );
      if (!next || !painter) return;
      visitorSelectedRoom = true;
      interaction.hide();
      action = null;
      selectStation(next, false);
      painter.resize();
      render();
      setPlayback();
    });
  }
  fullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement === wrapper)
        await document.exitFullscreen();
      else await wrapper.requestFullscreen();
    } catch {
      fullscreenFailed = true;
      setPlayback();
    }
  });
  document.addEventListener("fullscreenchange", () => {
    fullscreen.textContent =
      document.fullscreenElement === wrapper
        ? "Exit full screen"
        : "Full screen";
    resize();
  });
  motion.addEventListener("change", () => {
    paused = undefined;
    action = null;
    framing = station.bounds.slice();
    render();
    setPlayback();
  });
  document.addEventListener("visibilitychange", setPlayback);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    useFallback();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    try {
      activate(createWebGLPainter(canvas, gl, building));
    } catch {
      useFallback();
    }
  });
}
