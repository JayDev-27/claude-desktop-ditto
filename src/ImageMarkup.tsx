import { useEffect, useRef, useState } from "react";
import { Pen, Square, Undo2, Trash2 } from "lucide-react";
import { Modal } from "./UI";
import type { Attachment } from "./model";

type Mark = { tool: "pen" | "box"; color: string; points: [number, number][] };

const COLORS = [
  ["Red", "#ef4444"],
  ["Yellow", "#facc15"],
  ["Blue", "#3b82f6"],
  ["White", "#ffffff"],
] as const;

/** Draw on a staged image before sending it, like Claude Desktop's image markup. */
export function ImageMarkup({
  image,
  close,
  save,
}: {
  image: Attachment;
  close: () => void;
  save: (next: Attachment) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<HTMLImageElement | undefined>(undefined);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [tool, setTool] = useState<Mark["tool"]>("pen");
  const [color, setColor] = useState<string>(COLORS[0][1]);
  const live = useRef<Mark | null>(null);

  const draw = (list: Mark[]) => {
    const c = canvas.current,
      img = picture.current;
    if (!c || !img) return;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    // Lines scale with the picture so they read the same on any size.
    const width = Math.max(3, Math.round(Math.max(c.width, c.height) / 220));
    for (const m of list) {
      g.strokeStyle = m.color;
      g.lineWidth = width;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      if (m.tool === "box") {
        const [[x0, y0]] = m.points,
          [x1, y1] = m.points[m.points.length - 1];
        g.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      } else {
        m.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        if (m.points.length === 1) g.lineTo(m.points[0][0] + 0.1, m.points[0][1]);
        g.stroke();
      }
    }
  };

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      picture.current = img;
      const c = canvas.current;
      if (!c) return;
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      draw([]);
    };
    img.src = "data:" + image.mime + ";base64," + image.content;
  }, [image]);
  useEffect(() => draw(marks), [marks]);

  const at = (e: React.PointerEvent): [number, number] => {
    const c = canvas.current!,
      r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
  };

  return (
    <Modal title="Mark up image" close={close} wide>
      <div className="markup">
        <div className="markup-tools" role="toolbar" aria-label="Markup tools">
          <button aria-label="Pen" aria-pressed={tool === "pen"} onClick={() => setTool("pen")}>
            <Pen />
          </button>
          <button aria-label="Box" aria-pressed={tool === "box"} onClick={() => setTool("box")}>
            <Square />
          </button>
          <span className="markup-sep" />
          {COLORS.map(([name, value]) => (
            <button
              key={value}
              className="markup-color"
              aria-label={name}
              aria-pressed={color === value}
              style={{ background: value }}
              onClick={() => setColor(value)}
            />
          ))}
          <span className="markup-sep" />
          <button aria-label="Undo mark" disabled={!marks.length} onClick={() => setMarks((a) => a.slice(0, -1))}>
            <Undo2 />
          </button>
          <button aria-label="Clear marks" disabled={!marks.length} onClick={() => setMarks([])}>
            <Trash2 />
          </button>
        </div>
        <canvas
          ref={canvas}
          aria-label={"Drawing on " + image.name}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            live.current = { tool, color, points: [at(e)] };
            draw([...marks, live.current]);
          }}
          onPointerMove={(e) => {
            const m = live.current;
            if (!m) return;
            if (m.tool === "box") m.points = [m.points[0], at(e)];
            else m.points.push(at(e));
            draw([...marks, m]);
          }}
          onPointerUp={() => {
            const m = live.current;
            live.current = null;
            if (m) setMarks((a) => [...a, m]);
          }}
        />
        <div className="actions">
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={!marks.length}
            onClick={() => {
              const url = canvas.current!.toDataURL("image/png");
              save({ name: image.name.replace(/\.\w+$/, "") + ".png", mime: "image/png", content: url.split(",")[1] });
            }}
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
