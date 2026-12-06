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

function animateCats(animation, time, dt, activity, hovered, picks, roamers) {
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
    if (hovered && hovered === action.id && (!activity || activity.id !== action.id)) {
      action = {
        ...action,
        earPerk: 0.85,
        headRoll: (action.headRoll ?? 0) + Math.sin(time * 2.2) * 0.14,
      };
    }
    if (activity && activity.id === action.id) {
      const pulse = Math.sin(activity.progress * Math.PI);
      const loft = y > 4;
      const bounce = Math.abs(Math.sin(activity.progress * 2.5 * Math.PI));
      if (action.id !== "moss") {
        y += pulse * (loft ? 0.19 : 0.58) * (0.45 + 0.55 * bounce);
        size *= 1 + pulse * (loft ? 0.08 : 0.14);
      }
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
      const p = action.pose;
      const center = p === "nap" ? 0.28 : p === "crouch" || p === "stretch" ? 0.36 : 0.56;
      const top =
        p === "nap"
          ? 0.68
          : p === "crouch" || p === "stretch"
            ? 0.88
            : action.hat
              ? 1.24
              : 1.12;
      picks.set(action.id, {
        point: [x, y + center * size - 0.65, z],
        size,
        headLift: (top - center) * size,
      });
    }
    cat(mesh, x, y, z, angle, size, coat, stride, clock, action);
  };
  animateActivities(animation, time, actor, coats, activity);

  // Three aisle cats with real autonomous behaviors: trotting, sitting with head tilts,
  // grooming, stretching, crouching with butt-wiggle, and doing playful pounce hops.
  for (const r of roamers) {
    stepRoamer(r, dt, time);
    const happy = activity?.id === r.id;
    const shadowScale = Math.max(0.55, 1 - r.yOff * 0.6);
    animation.box(
      r.x,
      0.162,
      r.z,
      0.72 * shadowScale,
      0.004,
      0.42 * shadowScale,
      "624840",
      r.angle,
    );
    actor(
      animation,
      r.x,
      0.17 + r.yOff,
      r.z,
      r.angle,
      r.size,
      r.coat,
      r.stride,
      time + r.seed,
      {
        id: r.id,
        pose: r.pose,
        gaze: r.gaze,
        headPitch: r.headPitch,
        headRoll: r.headRoll,
        bodyPitch: r.bodyPitch,
        squash: r.squash,
        wiggle: r.wiggle,
        earPerk: happy ? 0.85 : r.earPerk,
        eyes: happy ? "happy" : r.eyes,
        tailMood: happy ? "happy" : r.tailMood,
        paw: r.paw,
        groomSide: r.groomSide,
      },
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

const lerp = (a, b, t) => a + (b - a) * t;
const turnAngle = (from, to, rate) => {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d * Math.min(1, rate);
};
const randRange = (a, b) => a + Math.random() * (b - a);

function createRoamers() {
  return [
    {
      id: "button",
      coat: coats[9],
      size: 1.32,
      bounds: [-11.3, -5.4, 4.05, 4.62],
      x: -8.5,
      z: 4.38,
      yOff: 0,
      angle: 0.78,
      angleTarget: 0.78,
      stride: 0,
      seed: 0.4,
      pose: "sit",
      gaze: 0.25,
      headPitch: 0,
      headRoll: 0.14,
      bodyPitch: 0,
      squash: 0,
      wiggle: 0,
      earPerk: 0.3,
      eyes: undefined,
      tailMood: "normal",
      paw: 0,
      groomSide: 1,
      mode: "sit",
      timer: 1.4,
      dur: 1.4,
    },
    {
      id: "biscuit",
      coat: coats[10],
      size: 1.34,
      bounds: [-2.8, 2.8, 4.15, 4.65],
      x: 0.2,
      z: 4.42,
      yOff: 0,
      angle: 2.35,
      angleTarget: 2.35,
      stride: 1.1,
      seed: 1.9,
      pose: undefined,
      gaze: 0,
      headPitch: 0,
      headRoll: 0,
      bodyPitch: 0,
      squash: 0,
      wiggle: 0,
      earPerk: 0.2,
      eyes: undefined,
      tailMood: "normal",
      paw: 0,
      groomSide: -1,
      mode: "walk",
      tx: -1.4,
      tz: 4.35,
      timer: 0,
      dur: 2.5,
    },
    {
      id: "ash",
      coat: coats[1],
      size: 1.30,
      bounds: [4.9, 10.2, 4.05, 4.62],
      x: 7.4,
      z: 4.38,
      yOff: 0,
      angle: 2.2,
      angleTarget: 2.2,
      stride: 2.4,
      seed: 3.1,
      pose: "sit",
      gaze: -0.25,
      headPitch: 0.05,
      headRoll: -0.15,
      bodyPitch: 0,
      squash: 0,
      wiggle: 0,
      earPerk: 0.2,
      eyes: undefined,
      tailMood: "normal",
      paw: 0,
      groomSide: 1,
      mode: "sit",
      timer: 1.9,
      dur: 1.9,
    },
  ];
}

function nextRoamerAction(r) {
  const [x0, x1, z0, z1] = r.bounds;
  const pick = Math.random();
  r.wiggle = 0;
  r.eyes = undefined;
  r.bodyPitch = 0;
  r.squashTarget = 0;
  if (pick < 0.34) {
    r.mode = "walk";
    r.tx = randRange(x0, x1);
    r.tz = randRange(z0, z1);
    r.dur = 5;
    r.timer = 0;
  } else if (pick < 0.56) {
    r.mode = "sit";
    r.pose = "sit";
    r.angleTarget = randRange(0.55, 2.55);
    r.dur = randRange(1.8, 3.6);
    r.timer = 0;
  } else if (pick < 0.72) {
    r.mode = "groom";
    r.pose = "groom";
    r.groomSide = Math.random() < 0.5 ? 1 : -1;
    r.angleTarget = randRange(0.7, 2.4);
    r.dur = randRange(2.0, 3.0);
    r.timer = 0;
  } else if (pick < 0.86) {
    r.mode = "stretch";
    r.pose = "stretch";
    r.angleTarget = Math.random() < 0.5 ? 0.5 : 2.6;
    r.dur = 1.65;
    r.timer = 0;
  } else {
    // Crouch & butt-wiggle before a playful pounce hop!
    r.mode = "crouch";
    r.pose = "crouch";
    r.tx = Math.max(x0, Math.min(x1, r.x + (Math.random() < 0.5 ? -1 : 1) * randRange(1.1, 2.0)));
    r.tz = randRange(z0, z1);
    r.angleTarget = Math.atan2(r.tz - r.z, r.tx - r.x);
    r.dur = 0.65;
    r.timer = 0;
  }
}

function stepRoamer(r, dt, time) {
  if (dt <= 0) return;
  r.timer += dt;
  let gazeT = 0,
    pitchT = 0,
    rollT = 0,
    bodyPitchT = 0,
    squashT = 0,
    earT = 0.15,
    pawT = 0;
  r.tailMood = "normal";

  if (r.mode === "walk") {
    r.pose = undefined;
    const dx = r.tx - r.x;
    const dz = r.tz - r.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08 || r.timer > r.dur) {
      r.x = dist < 0.08 ? r.tx : r.x;
      r.z = dist < 0.08 ? r.tz : r.z;
      nextRoamerAction(r);
    } else {
      r.angleTarget = Math.atan2(dz, dx);
      const step = Math.min(dist, 1.55 * dt);
      r.x += (dx / dist) * step;
      r.z += (dz / dist) * step;
      r.stride += step * 5.2;
      earT = 0.25;
    }
  } else if (r.mode === "sit") {
    r.pose = "sit";
    gazeT = Math.sin((time + r.seed) * 0.7) * 0.42;
    rollT = Math.sin((time + r.seed) * 0.95) * 0.19;
    pitchT = 0.05 + Math.sin((time + r.seed) * 0.55) * 0.07;
    if (r.timer >= r.dur) nextRoamerAction(r);
  } else if (r.mode === "groom") {
    r.pose = "groom";
    r.eyes = "happy";
    gazeT = r.groomSide * 0.22;
    pitchT = -0.22 - Math.sin(r.timer * 7.5) * 0.06;
    rollT = r.groomSide * 0.22;
    pawT = 0.52 + Math.sin(r.timer * 7.5) * 0.34;
    earT = -0.1;
    if (r.timer >= r.dur) nextRoamerAction(r);
  } else if (r.mode === "stretch") {
    r.pose = "stretch";
    const k = Math.min(1, r.timer / r.dur);
    const curve = Math.sin(k * Math.PI);
    r.eyes = curve > 0.25 ? "happy" : undefined;
    r.tailMood = "happy";
    pitchT = 0.24 * curve;
    bodyPitchT = -0.32 * curve;
    squashT = -0.05 * curve;
    if (k >= 1) nextRoamerAction(r);
  } else if (r.mode === "crouch") {
    r.pose = "crouch";
    const k = Math.min(1, r.timer / r.dur);
    r.wiggle = Math.sin(r.timer * 28) * Math.sin(k * Math.PI);
    r.eyes = "wide";
    r.tailMood = "twitch";
    pitchT = 0.14;
    rollT = r.wiggle * 0.08;
    earT = -0.2;
    if (k >= 1) {
      r.mode = "hop";
      r.wiggle = 0;
      r.sx = r.x;
      r.sz = r.z;
      r.dur = 0.52;
      r.timer = 0;
    }
  } else if (r.mode === "hop") {
    const k = Math.min(1, r.timer / r.dur);
    r.pose = k < 0.12 || k > 0.9 ? "sit" : "leap";
    r.eyes = "wide";
    r.x = lerp(r.sx, r.tx, k);
    r.z = lerp(r.sz, r.tz, k);
    r.yOff = 0.52 * 4 * k * (1 - k);
    bodyPitchT = (0.5 - k) * 0.45;
    squashT = k < 0.2 ? -0.12 : k > 0.88 ? 0.16 : -0.04;
    if (k >= 1) {
      r.yOff = 0;
      r.squash = 0.2;
      nextRoamerAction(r);
    }
  }

  r.angle = turnAngle(r.angle, r.angleTarget, dt * 7);
  const s = Math.min(1, dt * 10);
  r.gaze = lerp(r.gaze, gazeT, s);
  r.headPitch = lerp(r.headPitch, pitchT, s);
  r.headRoll = lerp(r.headRoll, rollT, s);
  r.bodyPitch = lerp(r.bodyPitch, bodyPitchT, s);
  r.squash = lerp(r.squash, squashT, Math.min(1, dt * 12));
  r.earPerk = lerp(r.earPerk, earT, s);
  r.paw = lerp(r.paw, pawT, Math.min(1, dt * 14));
}

export function mountScene(canvas) {
  const wrapper = canvas.closest("[data-studio]");
  const stage = wrapper.querySelector("[data-workshop-stage]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const building = buildWorkshop(Mesh);
  const animation = new Mesh();
  const roamers = createRoamers();
  let painter,
    view,
    gl,
    backup,
    frame = 0,
    previous = 0,
    time = 1.57;
  let visible = false;
  let action = null;
  let hovered = null;
  const interaction = mountCatInteractions(
    stage,
    (id, duration) => {
      action = {
        id,
        duration,
        started: performance.now(),
      };
      render(0);
    },
    (id) => {
      hovered = id;
    },
  );

  function activate(nextPainter) {
    painter = nextPainter;
    const fallback = painter?.mode === "canvas";
    canvas.hidden = fallback;
    if (backup) backup.canvas.hidden = !fallback;
    animation.lowDetail = fallback;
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

  function render(dt = 0) {
    if (!painter || !view) return;
    const progress = action
      ? motion.matches
        ? 0.55
        : (performance.now() - action.started) / (action.duration * 1000)
      : 0;
    if (progress >= 1) action = null;
    const picks = new Map();
    animateCats(animation, time, dt, action && { id: action.id, progress }, hovered, picks, roamers);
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
    render(0);
  }

  function needsFrame() {
    return painter && visible && !document.hidden && !motion.matches;
  }

  function update(now) {
    if (!previous || painter.mode === "webgl" || now - previous >= 30) {
      const elapsed = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      time += elapsed;
      render(elapsed);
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
