// The page background is a pixel grid. Moving the mouse lights the pixels near
// it in Ditto's colours, and they fade out behind you like a trail.
const palette = [
  [232, 162, 124],
  [246, 211, 101],
  [127, 214, 163],
  [121, 184, 255],
  [199, 155, 255],
  [255, 143, 177],
];
const CELL = 24;

export function mountPixelBackground() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  canvas.className = "px-bg";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const g = canvas.getContext("2d");
  let cols = 0;
  let rows = 0;
  let energy = new Float32Array(0);
  let tone = new Uint8Array(0);
  let frame = 0;
  let dpr = 1;

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    cols = Math.ceil(innerWidth / CELL);
    rows = Math.ceil(innerHeight / CELL);
    energy = new Float32Array(cols * rows);
    tone = new Uint8Array(cols * rows);
  }

  function light(x, y, radius, strength) {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    const shift = Math.floor(performance.now() / 260);
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++) {
        const col = cx + dx;
        const row = cy + dy;
        if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
        const d = Math.hypot(dx, dy);
        if (d > radius) continue;
        const i = row * cols + col;
        const e = strength * (1 - d / (radius + 0.5));
        if (e > energy[i]) {
          energy[i] = e;
          tone[i] = (shift + Math.round(d) + col) % palette.length;
        }
      }
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    let alive = false;
    for (let i = 0; i < energy.length; i++) {
      const e = energy[i];
      if (e < 0.01) continue;
      alive = true;
      const [r, gr, b] = palette[tone[i]];
      g.fillStyle = `rgba(${r},${gr},${b},${(e * 0.42).toFixed(3)})`;
      g.fillRect((i % cols) * CELL + 2, Math.floor(i / cols) * CELL + 2, CELL - 3, CELL - 3);
      energy[i] = e * 0.9;
    }
    if (alive) frame = requestAnimationFrame(draw);
  }

  let last;
  addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    // Fill in between fast moves so the trail has no gaps.
    const from = last ?? [event.clientX, event.clientY];
    const steps = Math.min(8, Math.ceil(Math.hypot(event.clientX - from[0], event.clientY - from[1]) / CELL));
    for (let s = 1; s <= steps; s++)
      light(from[0] + ((event.clientX - from[0]) * s) / steps, from[1] + ((event.clientY - from[1]) * s) / steps, 3, 1);
    if (!steps) light(event.clientX, event.clientY, 3, 1);
    last = [event.clientX, event.clientY];
  }, { passive: true });
  addEventListener("pointerdown", (event) => light(event.clientX, event.clientY, 6, 1), { passive: true });
  document.addEventListener("pointerleave", () => (last = undefined));
  addEventListener("resize", resize);
  resize();
}
