// The embedded browser may disable WebGL. Project the same mesh into Canvas
// so the cats keep moving. The stationary floor and props are projected once
// per view, and only the moving meshes are projected on animation frames.
function projectedFaces(mesh, view, width, height) {
  const { right, up, near, scale, offset } = view;
  const faces = [];
  const data = mesh.data();
  for (let i = 0; i < data.length; i += 36) {
    const points = [];
    let depth = 0;
    for (const point of [0, 6, 12, 30]) {
      const x = data[i + point],
        y = data[i + point + 1] - 0.65,
        z = data[i + point + 2];
      points.push([
        ((1 +
          (x * right[0] + y * right[1] + z * right[2]) * scale[0] +
          offset[0]) *
          width) /
          2,
        ((1 - (x * up[0] + y * up[1] + z * up[2]) * scale[1] - offset[1]) *
          height) /
          2,
      ]);
      depth += x * near[0] + y * near[1] + z * near[2];
    }
    const [[ax, ay], [bx, by], [cx, cy]] = points;
    if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) >= 0) continue;
    if (
      points.every((p) => p[0] < 0) ||
      points.every((p) => p[0] > width) ||
      points.every((p) => p[1] < 0) ||
      points.every((p) => p[1] > height)
    )
      continue;
    const fill = `rgb(${Math.round(data[i + 3] * 255)} ${Math.round(data[i + 4] * 255)} ${Math.round(data[i + 5] * 255)})`;
    faces.push({ points, depth, fill });
  }
  return faces.sort((a, b) => a.depth - b.depth);
}

function paintFace(ctx, { points, fill }) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function createCanvasPainter(canvas, building) {
  let ctx;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    return;
  }
  if (!ctx) return;

  const base = document.createElement("canvas");
  const floor = base.getContext("2d");
  if (!floor) return;

  let props = [];
  let ready = false;
  return {
    mode: "canvas",
    canvas,
    resize() {
      ready = false;
    },
    paint(view, animation) {
      const { width, height } = canvas;
      if (!ready) {
        base.width = width;
        base.height = height;
        for (const mesh of building.floor) {
          for (const face of projectedFaces(mesh, view, width, height))
            paintFace(floor, face);
        }
        props = projectedFaces(building.props, view, width, height);
        ready = true;
      }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(base, 0, 0);
      const moving = projectedFaces(animation, view, width, height);
      let prop = 0,
        part = 0;
      while (prop < props.length && part < moving.length) {
        if (props[prop].depth < moving[part].depth)
          paintFace(ctx, props[prop++]);
        else paintFace(ctx, moving[part++]);
      }
      while (prop < props.length) paintFace(ctx, props[prop++]);
      while (part < moving.length) paintFace(ctx, moving[part++]);
    },
  };
}
