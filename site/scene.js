import { createCanvasPainter } from "./canvas-scene.js";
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
  const part = (px, py, pz, w, h, d, color) =>
    mesh.box(
      x + (px * cos - pz * sin) * size,
      y + (py + down) * size,
      z + (px * sin + pz * cos) * size,
      w * size,
      h * size,
      d * size,
      color,
      angle,
    );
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
    part(0.29, 0.92 + bob, 0, 0.44, 0.12, 0.48, "f5d7bd");
    part(0.24, 1.06 + bob, 0, 0.44, 0.18, 0.5, "fff0d7");
    part(0.4, 1.055 + bob, 0, 0.14, 0.14, 0.48, "f0d6c0");
  }
  part(0.21, 0.39 + bob, 0, 0.19, 0.31, 0.34, chest);
  part(0.31, 0.61 + bob, 0, 0.4, 0.35, 0.46, body);
  part(0.459, 0.545 + bob, 0, 0.13, 0.17, 0.31, chest);
  part(0.532, 0.6 + bob, 0, 0.024, 0.05, 0.067, "76544e");
  const blink = asleep || time % 4.7 < 0.115;
  for (const side of [-1, 1]) {
    part(0.3, 0.831 + bob, side * 0.15, 0.149, 0.18, 0.14, stripe);
    part(0.367, 0.844 + bob, side * 0.15, 0.028, 0.11, 0.091, "d69882");
    part(
      0.517,
      0.661 + bob,
      side * 0.138,
      0.032,
      blink ? 0.021 : 0.092,
      0.061,
      "27221e",
    );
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

function cameraView(width, height, expanded, pointer, focus) {
  const aspect = width / height;
  const narrow = aspect < 1;
  const yaw = 0.17 + pointer[0] * 0.046;
  const pitch = (narrow ? 0.47 : 0.4) + pointer[1] * 0.04;
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  const tilt = Math.sin(pitch),
    lift = Math.cos(pitch);
  const sx = Math.min(
    narrow ? 0.135 : expanded ? 0.067 : 0.072,
    0.215 / aspect,
  );
  return {
    right: [cos, 0, -sin],
    up: [-sin * tilt, lift, -cos * tilt],
    near: [sin * lift, tilt, cos * lift],
    scale: [sx, sx * aspect],
    offset: [
      -focus * sx * cos,
      (expanded ? -0.08 : narrow ? -0.54 : -0.38) +
        focus * sx * aspect * sin * tilt,
    ],
  };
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

function animateCats(animation, time) {
  animation.count = 0;
  animateActivities(animation, time, cat, coats);
  // Three cats roam the aisle while the others stay in their activity rooms.
  for (let i = 0; i < 3; i++) {
    const phase = time * (0.6 + i * 0.06) + i * 2.1;
    const x = (i - 1) * 8.4 + 1.89 * Math.cos(phase);
    const z = 4.52 + 0.43 * Math.sin(phase);
    const angle = Math.atan2(0.43 * Math.cos(phase), -1.89 * Math.sin(phase));
    animation.box(x, 0.162, z, 0.71, 0.004, 0.38, "624840", angle);
    cat(
      animation,
      x,
      0.17,
      z,
      angle,
      0.96 + i * 0.09,
      coats[7 - i],
      time * 8.6 + i,
      time + i,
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
  let pointer = [0, 0],
    camera = [0, 0];
  let focus = 0;
  let destination = 0;
  let station = stations[0];

  function activate(nextPainter) {
    painter = nextPainter;
    const fallback = painter?.mode === "canvas";
    canvas.hidden = fallback;
    if (backup) backup.canvas.hidden = !fallback;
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
      if (backup)
        wrapper.insertBefore(surface, wrapper.querySelector("figcaption"));
    }
    activate(backup);
  }

  function render() {
    if (!painter) return;
    const { width, height } = painter.canvas;
    if (!width || !height) return;
    const expanded = document.fullscreenElement === wrapper;
    const view = cameraView(
      width,
      height,
      expanded,
      painter.mode === "webgl" ? camera : [0, 0],
      focus,
    );
    animateCats(animation, time);
    painter.paint(view, animation);
    wrapper.dataset.rendered = "";
  }

  function resize() {
    if (!painter) return;
    const { width, height } = wrapper.getBoundingClientRect();
    destination = station.x * (width < 800 ? 1 : 0.33);
    if (painter.mode === "canvas" || (paused ?? motion.matches))
      focus = destination;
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

  function update(now) {
    if (!previous || painter.mode === "webgl" || now - previous >= 30) {
      const elapsed = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      time += elapsed;
      previous = now;
      camera = camera.map((value, i) => value + (pointer[i] - value) * 0.055);
      focus += (destination - focus) * 0.075;
      render();
    }
    frame = requestAnimationFrame(update);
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
    if (painter && !still && visible && !document.hidden)
      frame = requestAnimationFrame(update);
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
  new ResizeObserver(resize).observe(wrapper);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    setPlayback();
  }).observe(wrapper);
  wrapper.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const rect = wrapper.getBoundingClientRect();
    pointer = [
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      (2 * (event.clientY - rect.top)) / rect.height - 1,
    ];
  });
  wrapper.addEventListener("pointerleave", () => {
    pointer = [0, 0];
  });
  toggle.addEventListener("click", () => {
    paused = !(paused ?? motion.matches);
    setPlayback();
  });
  for (const button of buttons) {
    button.addEventListener("click", () => {
      const next = stations.find(
        (station) => station.id === button.dataset.station,
      );
      if (!next || !painter) return;
      station = next;
      studioTitle.textContent = station.caption;
      for (const control of buttons)
        control.setAttribute("aria-pressed", String(control === button));
      // Small screens pan across the rooms; wide screens keep the entire set in shot.
      destination = station.x * (wrapper.clientWidth < 800 ? 1 : 0.33);
      if (painter.mode === "canvas" || paused || motion.matches) {
        focus = destination;
        painter.resize();
        render();
      }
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
