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
  const base = "38312d",
    floor = "4c423b",
    grout = "5b4b40",
    peach = "e9a481";
  box(0, -0.36, 0, 12.2, 0.7, 8.5, base);
  box(0, 0.01, 0, 12, 0.1, 8.3, floor);
  for (let x = -5; x <= 5; x++) box(x, 0.067, 0, 0.021, 0.008, 8.2, grout);
  for (let z = -4; z <= 4; z++) box(0, 0.068, z, 11.9, 0.008, 0.021, grout);
  box(0, -0.19, 4.27, 11.8, 0.07, 0.035, "88614e");
  box(6.12, -0.19, 0, 0.035, 0.07, 8.3, "88614e");
  // Two desks with readable silhouettes, a cat tower and warm floor lights.
  for (const x of [-3.25, 0.85]) {
    box(x, 0.82, -2.65, 3.45, 0.19, 1.5, "9c7060");
    for (const offset of [-1.4, 1.4]) {
      box(x + offset, 0.42, -3.18, 0.16, 0.75, 0.15, "6c5146");
      box(x + offset, 0.42, -2.12, 0.16, 0.75, 0.15, "6c5146");
    }
    box(x, 1.04, -2.85, 0.34, 0.27, 0.25, "5e4c41");
    box(x, 1.78, -2.93, 2.65, 1.46, 0.14, "997c67");
    box(x, 1.78, -2.846, 2.5, 1.32, 0.03, "242221");
    for (let row = 0; row < 4; row++) {
      const code = [1.45, 1, 1.75, 0.69][(row + (x > 0 ? 1 : 0)) % 4];
      box(
        x - 0.93 + code / 2,
        2.04 - row * 0.23,
        -2.824,
        code,
        0.055,
        0.012,
        ["e9a481", "a1b696", "cc9e76", "bea19d"][row],
      );
    }
    box(x, 0.94, -2.2, 1.4, 0.055, 0.4, "57504a");
    for (let key = 0; key < 10; key++)
      box(x - 0.57 + key * 0.125, 0.973, -2.2, 0.077, 0.018, 0.13, "c6b2a1");
    box(x + 1.33, 0.98, -2.42, 0.24, 0.18, 0.25, "a5b18d");
  }
  for (const [x, z, y] of [
    [4.35, -2.15, 0.47],
    [4.85, -2.8, 1.03],
    [4.15, -3.16, 1.64],
  ]) {
    box(x, y / 2, z, 0.27, y, 0.24, "876654");
    box(x, y, z, 1.34, 0.17, 0.96, "bb8d71");
  }
  box(-4.32, 0.085, 0.76, 2.25, 0.03, 1.7, "865a4c");
  box(-4.32, 0.103, 0.76, 2.04, 0.01, 1.49, "9c6855");
  box(0.4, 0.085, 1.65, 3.45, 0.03, 2.1, "5e6655");
  box(0.4, 0.104, 1.65, 3.24, 0.012, 1.89, "6a755f");
  for (const [x, z] of [
    [-5.3, 2.9],
    [5.3, 2.9],
    [-5.4, -3.35],
    [5.4, -3.35],
  ]) {
    box(x, 0.13, z, 0.42, 0.13, 0.42, "8c6653");
    box(x, 0.34, z, 0.16, 0.33, 0.16, peach);
  }
  for (const x of [-0.66, -0.35, -0.04, 0.27])
    box(x, -0.35, 4.296, 0.18, 0.07, 0.035, peach);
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
    uniform vec2 scale;
    varying vec3 shade;
    void main() {
      vec3 p = position - vec3(0.0, 0.65, 0.0);
      gl_Position = vec4(dot(p, right) * scale.x, dot(p, up) * scale.y, -dot(p, near) / 20.0, 1.0);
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
    const names = ["right", "up", "near", "scale"];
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
    const yaw = 0.57 + camera[0] * 0.13,
      pitch = 0.56 + camera[1] * 0.06;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const tilt = Math.sin(pitch),
      lift = Math.cos(pitch);
    const sx = Math.min(0.123, (0.167 * canvas.height) / canvas.width);
    gl.uniform3f(gpu.uniforms.right, cos, 0, -sin);
    gl.uniform3f(gpu.uniforms.up, -sin * tilt, lift, -cos * tilt);
    gl.uniform3f(gpu.uniforms.near, sin * lift, tilt, cos * lift);
    gl.uniform2f(gpu.uniforms.scale, sx, (sx * canvas.width) / canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    draw(gpu.staticBuffer, building.count);

    animation.count = 0;
    for (let i = 0; i < 6; i++) {
      const phase =
        time * 0.26 +
        (i * TAU) / 6 +
        (i % 2 === 0 ? 0 : Math.sin(time * 0.8) * 0.072);
      const x = 4.55 * Math.cos(phase),
        z = 0.63 + 2.47 * Math.sin(phase);
      const angle = Math.atan2(2.47 * Math.cos(phase), -4.55 * Math.sin(phase));
      animation.box(x, 0.113, z, 0.6, 0.006, 0.39, "403732", angle);
      cat(
        animation,
        x,
        0.109,
        z,
        angle,
        i % 2 === 0 ? 1.02 : 0.84,
        coats[i],
        time * 9 + i,
        time + i * 0.77,
      );
    }
    // Two more cats patrol the desks, above the roaming group.
    const perch = Math.sin(time * 1.36);
    cat(
      animation,
      0.84 + perch * 0.84,
      0.925,
      -2.05,
      Math.cos(time * 1.36) > 0 ? 0.26 : Math.PI - 0.24,
      0.7,
      coats[6],
      time * 8.8,
      time + 2,
    );
    const step = Math.sin(time * 1.05 + 1.2);
    cat(
      animation,
      -3.43 + step * 0.78,
      0.925,
      -2.02,
      Math.cos(time * 1.05 + 1.2) > 0 ? 0.24 : Math.PI - 0.22,
      0.66,
      coats[7],
      time * 7.5,
      time + 0.8,
    );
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
    const ratio = Math.min(devicePixelRatio, 1.7, 1360 / Math.max(1, width));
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
