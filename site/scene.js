import { createCanvasPainter } from "./canvas-scene.js";
import { Mesh, cat, coats } from "./cat-model.js";
import { mountCatInteractions } from "./workshop-interactions.js";
import {
  animateActivities,
  buildWorkshop,
  workshopBounds,
} from "./workshop-layout.js";

const TAU = Math.PI * 2;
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

function cameraView(width, height) {
  const aspect = width / height;
  const pitch = 0.28;
  const tilt = Math.sin(pitch),
    lift = Math.cos(pitch);
  const right = [1, 0, 0],
    up = [0, lift, -tilt],
    near = [0, tilt, lift];
  const [left, rightEdge, minY, maxY, minZ, maxZ] = workshopBounds;
  const bottom = (minY - 0.65) * lift - maxZ * tilt;
  const top = (maxY - 0.65) * lift - minZ * tilt;
  const scaleX = Math.min(
    1.86 / (rightEdge - left),
    1.9 / ((top - bottom) * aspect),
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
  for (const [id, { point, size, headLift }] of cats) {
    const x =
      (1 + dot(view.right, point) * view.scale[0] + view.offset[0]) *
      width *
      0.5;
    const y =
      (1 - dot(view.up, point) * view.scale[1] - view.offset[1]) * height * 0.5;
    const w = Math.max(44, size * view.scale[0] * width * 0.61);
    const h = Math.max(44, size * view.scale[1] * height * 0.64);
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
      headY: y - headLift * view.up[1] * view.scale[1] * height * 0.5,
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
    if (activity && activity.id === action.id) {
      const pulse = Math.sin(activity.progress * Math.PI);
      const loft = y > 4;
      const bounce = Math.abs(Math.sin(activity.progress * 2.5 * Math.PI));
      y += pulse * (loft ? 0.19 : 0.62) * (0.45 + 0.55 * bounce);
      size *= 1 + pulse * (loft ? 0.1 : 0.19);
      // Scatter bright voxels beside the silhouette so the reaction reads at phone size.
      for (let i = 0; i < 5; i++) {
        const direction = i % 2 === 0 ? -1 : 1;
        const spread = size * (0.54 + 0.31 * activity.progress + i * 0.06);
        const altitude = size * (0.36 + i * 0.105 + activity.progress * 0.21);
        const star = (i % 2 === 0 ? 0.18 : 0.13) * pulse;
        const color = i % 2 === 0 ? "ffe4b4" : "ffac89";
        const starX = x + direction * spread;
        const starY = y + altitude;
        mesh.box(starX, starY, z + 0.22, star * 2.5, star, star, color);
        mesh.box(starX, starY, z + 0.23, star, star * 2.5, star, color);
      }
    }
    if (action.id) {
      const center = action.pose === "nap" ? 0.32 : 0.58;
      const top = action.pose === "nap" ? 0.72 : action.hat ? 1.22 : 1.07;
      picks.set(action.id, {
        point: [x, y + center * size - 0.65, z],
        size,
        headLift: (top - center) * size,
      });
    }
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
    animation.box(x, 0.162, z, 0.71, 0.004, 0.38, "624840", angle);
    actor(
      animation,
      x,
      0.17,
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
  const stage = wrapper.querySelector("[data-workshop-stage]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const building = buildWorkshop(Mesh);
  const animation = new Mesh();
  let painter,
    view,
    gl,
    backup,
    frame = 0,
    previous = 0,
    time = 1.57;
  let visible = false;
  let action = null;
  const interaction = mountCatInteractions(stage, (id, duration) => {
    action = {
      id,
      duration,
      started: performance.now(),
    };
    render();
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
    if (!painter || !view) return;
    const progress = action
      ? motion.matches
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
    if (!width || !height) return;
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
    view = cameraView(w, h);
    painter.resize();
    render();
  }

  function needsFrame() {
    return painter && visible && !document.hidden && !motion.matches;
  }

  function update(now) {
    if (!previous || painter.mode === "webgl" || now - previous >= 30) {
      const elapsed = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      time += elapsed;
      render();
    }
    frame = needsFrame() ? requestAnimationFrame(update) : 0;
  }

  function setPlayback() {
    cancelAnimationFrame(frame);
    previous = 0;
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
  motion.addEventListener("change", () => {
    action = null;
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
