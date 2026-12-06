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
  [[0, 1, 2, 3], 0.62],
  [[4, 5, 6, 7], 0.85],
  [[0, 4, 7, 3], 0.69],
  [[1, 5, 6, 2], 0.77],
  [[0, 1, 5, 4], 0.54],
  [[3, 2, 6, 7], 1],
];
const triangles = [0, 1, 2, 0, 2, 3];
const colorCache = new Map();

class Mesh {
  vertices = new Float32Array(120_000);
  count = 0;

  box(x, y, z, width, height, depth, hex, yaw = 0) {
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

function studio() {
  const mesh = new Mesh();
  const box = mesh.box.bind(mesh);
  const floor = "4a3c36";
  const grout = "57463d";
  const peach = "e9a481";

  // A dim grid continues beyond the terrace so the scene can fill wide screens.
  for (let i = -30; i <= 30; i += 2) {
    box(i, -0.9, 0, 0.025, 0.013, 34, "2e2725");
    box(0, -0.898, i / 2, 62, 0.014, 0.025, "2e2725");
  }
  box(0, -0.41, 0, 26, 0.84, 9.6, "332b29");
  box(0, 0.012, 0, 25.7, 0.109, 9.33, floor);
  for (let x = -12; x <= 12; x++) box(x, 0.07, 0, 0.021, 0.008, 9.3, grout);
  for (let z = -4; z <= 4; z++) box(0, 0.071, z, 25.6, 0.008, 0.021, grout);
  box(0, -0.16, 4.81, 25.8, 0.065, 0.035, "aa7159");
  box(13, -0.16, 0, 0.035, 0.065, 9.5, "aa7159");

  // The center of the scene stays low. Taller workstations frame the copy.
  for (const [x, z, accent] of [
    [-10.3, -2.45, "b88e7a"],
    [-6.9, -3, "9c7060"],
    [6.85, -3, "9c7060"],
    [10.3, -2.45, "b88e7a"],
  ]) {
    box(x, 0.82, z, 3, 0.19, 1.5, accent);
    for (const offset of [-1.28, 1.28]) {
      box(x + offset, 0.42, z - 0.52, 0.16, 0.75, 0.15, "71574d");
      box(x + offset, 0.42, z + 0.52, 0.16, 0.75, 0.15, "71574d");
    }
    box(x, 1.04, z - 0.2, 0.34, 0.27, 0.25, "69564b");
    box(x, 1.82, z - 0.29, 2.43, 1.48, 0.14, "b48d73");
    box(x, 1.82, z - 0.206, 2.26, 1.31, 0.03, "262322");
    for (let row = 0; row < 4; row++) {
      const code = [1.45, 1, 1.75, 0.69][(row + (x > 0 ? 1 : 0)) % 4];
      box(
        x - 0.94 + code / 2,
        2.13 - row * 0.22,
        z - 0.184,
        code,
        0.052,
        0.012,
        [peach, "b9cdab", "d6a777", "c598a5"][row],
      );
    }
    box(x, 0.94, z + 0.46, 1.4, 0.055, 0.4, "57504a");
    for (let key = 0; key < 10; key++) {
      box(
        x - 0.57 + key * 0.125,
        0.973,
        z + 0.46,
        0.077,
        0.018,
        0.13,
        "c6b2a1",
      );
    }
    box(x + 1.14, 0.98, z + 0.26, 0.27, 0.18, 0.25, "a5b18d");
  }
  for (const [x, z, height] of [
    [-3, -3.35, 1.15],
    [-1.6, -3.76, 1.54],
    [-0.12, -3.4, 0.92],
    [1.9, -3.57, 1.43],
    [3.25, -3.55, 1.02],
  ]) {
    box(x, height / 2, z, 1.12, height, 0.86, "59483f");
    box(x, height, z, 1.14, 0.13, 0.9, "977461");
    for (let i = 0; i < 3; i++) {
      box(
        x - 0.25,
        height * (0.24 + i * 0.23),
        z + 0.435,
        0.08,
        0.08,
        0.02,
        i % 2 ? peach : "c2cc96",
      );
      box(
        x + 0.11,
        height * (0.24 + i * 0.23),
        z + 0.435,
        0.34,
        0.058,
        0.02,
        "8d6f5d",
      );
    }
  }

  for (const [x, z, w, d, trim, top] of [
    [-9.5, 1.85, 4.2, 2.2, "865a4c", "9c6855"],
    [-3.9, 2.44, 3.6, 2.1, "637056", "728062"],
    [1.08, 2.5, 3.1, 2.1, "8b5f55", "a97666"],
    [7.5, 1.96, 5.2, 2.2, "766c4d", "97855f"],
  ]) {
    box(x, 0.086, z, w, 0.027, d, trim);
    box(x, 0.104, z, w - 0.22, 0.012, d - 0.22, top);
  }
  for (const x of [-11.95, -7.5, -3.5, 0, 3.5, 7.5, 11.95]) {
    for (const z of [3.94, -4.25]) {
      box(x, 0.17, z, 0.4, 0.19, 0.42, "8c6653");
      box(x, 0.38, z, 0.145, 0.32, 0.15, peach);
      box(x, 0.56, z, 0.21, 0.055, 0.22, "f1bd95");
    }
  }
  // A large illuminated Ditto tile mosaic along the front edge.
  for (const x of [-0.49, 0.49]) {
    for (const z of [3.73, 4.3]) box(x, 0.105, z, 0.78, 0.035, 0.39, peach);
  }
  return mesh;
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

function cat(mesh, x, y, z, angle, size, coat, stride, time) {
  const [body, chest, stripe] = coat;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const bob = Math.abs(Math.sin(stride)) * 0.037;
  const part = (px, py, pz, w, h, d, color) =>
    mesh.box(
      x + (px * cos - pz * sin) * size,
      y + py * size,
      z + (px * sin + pz * cos) * size,
      w * size,
      h * size,
      d * size,
      color,
      angle,
    );
  part(-0.07, 0.42 + bob, 0, 0.65, 0.37, 0.39, body);
  part(0.21, 0.39 + bob, 0, 0.19, 0.31, 0.34, chest);
  part(0.31, 0.61 + bob, 0, 0.4, 0.35, 0.46, body);
  part(0.459, 0.545 + bob, 0, 0.13, 0.17, 0.31, chest);
  part(0.532, 0.6 + bob, 0, 0.024, 0.05, 0.067, "76544e");
  const blink = time % 4.7 < 0.115;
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
  const sway = Math.sin(time * 4.4) * 0.1;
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

export function mountScene(canvas) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) return;
  const wrapper = canvas.closest("[data-studio]");
  const toggle = wrapper.querySelector("[data-motion-toggle]");
  const fullscreen = wrapper.querySelector("[data-fullscreen]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const building = studio(),
    animation = new Mesh();
  let gpu,
    firstFrame,
    frame = 0,
    previous = 0,
    time = 1.57,
    visible = false,
    paused;
  let pointer = [0, 0],
    camera = [0, 0];

  function initialize() {
    const program = getProgram(gl);
    gl.useProgram(program);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    const names = ["right", "up", "near", "scale", "offset"];
    const uniforms = Object.fromEntries(
      names.map((name) => [name, gl.getUniformLocation(program, name)]),
    );
    const staticBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, building.data(), gl.STATIC_DRAW);
    gpu = {
      uniforms,
      staticBuffer,
      catBuffer: gl.createBuffer(),
      position: gl.getAttribLocation(program, "position"),
      color: gl.getAttribLocation(program, "color"),
    };
    gl.enableVertexAttribArray(gpu.position);
    gl.enableVertexAttribArray(gpu.color);
    firstFrame = true;
  }

  function draw(buffer, count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(gpu.position, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(gpu.color, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count / 6);
  }

  function render() {
    if (!gpu || !canvas.width || !canvas.height) return;
    const aspect = canvas.width / canvas.height;
    const expanded = document.fullscreenElement === wrapper;
    const narrow = aspect < 1;
    const yaw = 0.23 + camera[0] * 0.052;
    const pitch = (narrow ? 0.47 : 0.36) + camera[1] * 0.044;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const tilt = Math.sin(pitch),
      lift = Math.cos(pitch);
    const sx = Math.min(
      narrow ? 0.143 : expanded ? 0.073 : 0.079,
      0.215 / aspect,
    );
    gl.uniform3f(gpu.uniforms.right, cos, 0, -sin);
    gl.uniform3f(gpu.uniforms.up, -sin * tilt, lift, -cos * tilt);
    gl.uniform3f(gpu.uniforms.near, sin * lift, tilt, cos * lift);
    gl.uniform2f(gpu.uniforms.scale, sx, sx * aspect);
    gl.uniform2f(
      gpu.uniforms.offset,
      0,
      expanded ? -0.09 : narrow ? -0.58 : -0.51,
    );
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    draw(gpu.staticBuffer, building.count);

    animation.count = 0;
    for (let i = 0; i < 12; i++) {
      const lane = Math.floor(i / 4);
      const phase =
        time * (0.25 + lane * 0.026) + ((i % 4) * TAU) / 4 + lane * 0.8;
      const x = (lane - 1) * 7.8 + 3.25 * Math.cos(phase);
      const z = (lane === 1 ? 1.6 : 0.85) + 1.9 * Math.sin(phase);
      const angle = Math.atan2(1.9 * Math.cos(phase), -3.25 * Math.sin(phase));
      const size = 1.08 + (i % 3) * 0.14;
      animation.box(x, 0.116, z, 0.75, 0.004, 0.44, "40342f", angle);
      cat(
        animation,
        x,
        0.115,
        z,
        angle,
        size,
        coats[i % coats.length],
        time * 8.6 + i,
        time + i * 0.77,
      );
    }
    for (const [i, x] of [
      [0, -10.3],
      [1, 10.3],
    ]) {
      const phase = time * 1.1 + i * 0.9;
      cat(
        animation,
        x + Math.sin(phase) * 0.78,
        0.922,
        -1.94,
        Math.cos(phase) > 0 ? 0.22 : Math.PI - 0.2,
        0.81,
        coats[6 + i],
        time * 7.3,
        time + i,
      );
    }
    // Lights pop in a sequence along the terrace's edge.
    for (let i = 0; i < 27; i++) {
      const on = (Math.floor(time * 5) + i) % 9 < 3;
      animation.box(
        i * 0.9 - 11.7,
        -0.16,
        4.832,
        0.13,
        0.041,
        0.025,
        on ? "ffd2a0" : "865d4c",
      );
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.catBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, animation.data(), gl.DYNAMIC_DRAW);
    draw(gpu.catBuffer, animation.count);
    if (firstFrame) {
      wrapper.dataset.rendered = "";
      firstFrame = false;
    }
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    const ratio = Math.min(
      devicePixelRatio,
      1.65,
      1920 / Math.max(1, width),
      1080 / Math.max(1, height),
    );
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    render();
  }

  function update(now) {
    time += previous ? Math.min((now - previous) / 1000, 0.05) : 0;
    previous = now;
    camera = camera.map((value, i) => value + (pointer[i] - value) * 0.055);
    render();
    frame = requestAnimationFrame(update);
  }

  function setPlayback() {
    cancelAnimationFrame(frame);
    previous = 0;
    const still = paused ?? motion.matches;
    toggle.hidden = !gpu;
    fullscreen.hidden =
      !gpu || !document.fullscreenEnabled || !wrapper.requestFullscreen;
    toggle.textContent = still ? "Play animation" : "Pause animation";
    if (gpu && !still && visible && !document.hidden)
      frame = requestAnimationFrame(update);
  }

  try {
    initialize();
  } catch {
    return;
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    setPlayback();
  });
  visibility.observe(wrapper);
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
  fullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement === wrapper)
        await document.exitFullscreen();
      else await wrapper.requestFullscreen();
    } catch {
      fullscreen.hidden = true;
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
    gpu = undefined;
    delete wrapper.dataset.rendered;
    setPlayback();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    try {
      initialize();
    } catch {
      return;
    }
    resize();
    setPlayback();
  });
  setPlayback();
}
