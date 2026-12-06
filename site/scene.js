// Isometric map drawn on a fixed pixel grid. The labels stay in HTML.
export function mountScene(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const palette = {
    lilac: ["#b8a0f4", "#8062ba", "#554181"],
    mint: ["#b2dc83", "#77a04f", "#4e6d33"],
    peach: ["#f3a887", "#b96b55", "#7c483f"],
    ink: ["#292633", "#181620", "#101017"],
  };
  const stage = document.createElement("canvas");
  const background = stage.getContext("2d");
  if (!background) return;
  let width,
    height,
    scale,
    mobile,
    visible = true,
    frame = 0,
    boxes = [];
  const origin = () => [width / 2, height - (mobile ? 35 : 61)];
  const project = (x, y, z = 0) => {
    const [cx, cy] = origin();
    return [
      Math.round(cx + (x - y) * 19 * scale),
      Math.round(cy + (x + y) * 8 * scale - z * scale),
    ];
  };
  function polygon(g, points, color) {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }
  function block(g, x, y, w, h, depth, surface, colors) {
    const a = project(x, y, surface),
      b = project(x + w, y, surface);
    const c = project(x + w, y + h, surface),
      d = project(x, y + h, surface);
    const e = project(x + w, y, surface - depth),
      f = project(x + w, y + h, surface - depth),
      j = project(x, y + h, surface - depth);
    polygon(g, [d, c, f, j], colors[1]);
    polygon(g, [b, c, f, e], colors[2]);
    polygon(g, [a, b, c, d], colors[0]);
  }
  const pet = [
    ".....a.....a.....",
    "....aba...aba....",
    "....abbaaabba....",
    "...abbbbbbbbba...",
    "...abcbcbbcbaaa..",
    "..abbbdddbbbabc..",
    "..abdddedddbaac..",
    "...abdddddbabc...",
    "....abbbbbaabca..",
    "...abbbbbbbabda..",
    "..aabbbdbbbaadda.",
    "..abbbdddbbabdda.",
    "..aabddddbbadda..",
    "...aaaaaaaaaaa...",
  ];
  function drawPet(g, x, y, z, colors, flip = false) {
    const [cx, cy] = project(x, y, z);
    const unit = scale > 0.9 ? 3 : 2;
    pet.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch === ".") return;
        g.fillStyle = colors[ch];
        g.fillRect(
          cx + ((flip ? row.length - i - 1 : i) - 8) * unit,
          cy + (j - pet.length) * unit,
          unit,
          unit,
        );
      }),
    );
  }
  function line(g, a, b, stroke) {
    g.strokeStyle = stroke;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  }
  function setup() {
    const area = canvas.getBoundingClientRect();
    if (!area.width || !area.height) return;
    width = canvas.width = stage.width = Math.round(area.width);
    height = canvas.height = stage.height = Math.round(area.height);
    mobile = width < 650;
    scale = Math.min(1.15, Math.max(0.61, (width - 36) / 1120));
    background.lineWidth = 0.8;
    for (let n = -38; n <= 12; n += 2) {
      line(background, project(n, -38), project(n, 14), "#25212d");
      line(background, project(-38, n), project(14, n), "#25212d");
    }
    const fade = background.createLinearGradient(
      0,
      height * 0.05,
      0,
      height * 0.75,
    );
    fade.addColorStop(0, "#101014");
    fade.addColorStop(0.6, "#101014ee");
    fade.addColorStop(1, "#10101400");
    background.fillStyle = fade;
    background.fillRect(0, 0, width, height);
    const run = Math.round(Math.min(26, width / (43 * scale)));
    boxes = [
      [-run, 0, run, 1.4, 8, 8, palette.ink],
      [0, -run, 1.4, run, 8, 8, palette.ink],
      [-run - 1.4, -0.7, 4.5, 3.5, 27, 32, palette.lilac],
      [-run + 1.2, -3.8, 2.3, 2.1, 26, 41, palette.ink],
      [-run + 6, 2.8, 2, 2, 16, 20, palette.peach],
      [0, -run - 1, 4, 4, 28, 33, palette.mint],
      [-2.2, -run + 4.6, 1.6, 1.6, 18, 24, palette.peach],
      [3, -run + 6, 1.6, 1.6, 10, 14, palette.lilac],
      [-3, -3, 4.5, 4.5, 22, 22, palette.ink],
      [-1.7, -1.7, 2, 2, 9, 31, palette.peach],
    ];
    boxes.slice(0, 2).forEach((tuple) => block(background, ...tuple));
    for (let n = -run + 4; n < -2; n += 2) {
      line(background, project(n, 0, 9), project(n, 1.4, 9), "#3b3447");
      line(background, project(0, n, 9), project(1.4, n, 9), "#3b3447");
    }
    // Draw objects beyond the two tracks, then work forward to the center.
    boxes
      .slice(2)
      .sort((a, b) => a[0] + a[1] - (b[0] + b[1]))
      .forEach((tuple) => block(background, ...tuple));
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 4; x++) {
        const [cx, cy] = project(-run + 1.35 + x * 0.33, -3.56 + y * 0.43, 42);
        background.fillStyle = (x + y) % 3 === 0 ? "#b2dc83" : "#484150";
        background.fillRect(cx, cy, 3, 2);
      }
    drawPet(background, -run + 0.55, 0.85, 33, {
      a: "#261927",
      b: "#ed976b",
      c: "#582e33",
      d: "#ffdab3",
      e: "#3b2229",
    });
    drawPet(
      background,
      1.7,
      -run + 0.45,
      34,
      { a: "#212235", b: "#c9b4ff", c: "#614f8d", d: "#f3e8ff", e: "#3d2f62" },
      true,
    );
    render(0);
  }
  function render(time) {
    if (!width) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(stage, 0, 0);
    const offset = reduced.matches ? 0.34 : (time / 13500) % 1;
    const distance = Math.abs(boxes[0][0]) - 6;
    for (let i = 0; i < 3; i++) {
      const progress = (offset + i / 3) % 1;
      const location = -distance + progress * (distance - 2);
      block(
        ctx,
        location,
        0.34,
        0.65,
        0.65,
        8,
        16,
        [palette.mint, palette.peach, palette.lilac][i],
      );
      block(
        ctx,
        0.34,
        -distance + (1 - progress) * (distance - 2),
        0.65,
        0.65,
        8,
        16,
        [palette.lilac, palette.mint, palette.peach][i],
      );
    }
  }
  function tick(time) {
    render(time);
    frame = requestAnimationFrame(tick);
  }
  function updateMotion() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden && !reduced.matches)
      frame = requestAnimationFrame(tick);
    else render(0);
  }
  const size = new ResizeObserver(setup);
  size.observe(canvas);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateMotion();
  });
  visibility.observe(canvas);
  reduced.addEventListener("change", updateMotion);
  document.addEventListener("visibilitychange", updateMotion);
}
