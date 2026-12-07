import { useState } from "react";

/** A ```chart block: {"type": "bar" | "line", "title"?, "labels": [...], "series": [{"name", "data": [...]}]} */
export type ChartSpec = {
  type: "bar" | "line";
  title?: string;
  labels: string[];
  series: { name: string; data: number[] }[];
};

/** How models are told about chart blocks. */
export const chartPrompt =
  'To show numbers as a chart, write a ```chart block containing JSON: {"type":"bar" or "line","title":"…","labels":["…"],"series":[{"name":"…","data":[numbers, one per label]}]}. Use at most 6 series.';

export function parseChart(text: string): { spec?: ChartSpec; error?: string } {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { error: "the chart isn't valid JSON." };
  }
  const o = v as Partial<ChartSpec>;
  if (o?.type !== "bar" && o?.type !== "line") return { error: 'type must be "bar" or "line".' };
  if (!Array.isArray(o.labels) || !o.labels.length) return { error: "labels must be a non-empty list." };
  if (!Array.isArray(o.series) || !o.series.length || o.series.length > 6)
    return { error: "series must list 1 to 6 data sets." };
  const labels = o.labels.slice(0, 60).map(String);
  const series = o.series.map((s, i) => ({
    name: String(s?.name ?? `Series ${i + 1}`),
    data: labels.map((_, j) => Number(s?.data?.[j])),
  }));
  if (series.some((s) => s.data.some((n) => !Number.isFinite(n))))
    return { error: "every series needs a number for each label." };
  return { spec: { type: o.type, title: o.title ? String(o.title) : undefined, labels, series } };
}

/** Round axis steps: 1, 2, 2.5 or 5 times a power of ten. */
function ticks(min: number, max: number) {
  const lo = Math.min(0, min),
    hi = Math.max(0, max);
  const raw = (hi - lo || 1) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const start = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let t = start; t <= hi + step * 1e-9; t += step) out.push(+t.toFixed(10));
  if (out[out.length - 1] < hi) out.push(out[out.length - 1] + step);
  return out;
}

const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString() : String(+n.toFixed(2)));

const W = 640,
  H = 300,
  L = 52,
  R = 12,
  T = 14,
  B = 40;

export function Chart({ spec }: { spec: ChartSpec }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const shown = spec.series.filter((s) => !hidden.includes(s.name));
  const values = shown.flatMap((s) => s.data);
  const axis = ticks(Math.min(...values, 0), Math.max(...values, 0));
  const lo = axis[0],
    hi = axis[axis.length - 1];
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const band = (W - L - R) / spec.labels.length;
  const x = (i: number) => L + band * (i + 0.5);
  const color = (name: string) => `var(--chart-${(spec.series.findIndex((s) => s.name === name) % 6) + 1})`;
  const every = Math.ceil(spec.labels.length / 12);
  return (
    <figure className="chart" aria-label={spec.title || "Chart"}>
      {spec.title && <figcaption>{spec.title}</figcaption>}
      <div className="chart-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={spec.title || "Chart"}
          onMouseLeave={() => setHover(null)}
        >
          {axis.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
              <text className="chart-tick" x={L - 8} y={y(t) + 4} textAnchor="end">
                {fmt(t)}
              </text>
            </g>
          ))}
          {spec.labels.map((label, i) =>
            i % every ? null : (
              <text key={i} className="chart-tick" x={x(i)} y={H - B + 18} textAnchor="middle">
                {label.length > 12 ? label.slice(0, 11) + "…" : label}
              </text>
            ),
          )}
          {hover !== null && (
            <rect className="chart-hover" x={L + band * hover} y={T} width={band} height={H - T - B} />
          )}
          {spec.type === "bar"
            ? shown.map((s, k) => {
                const w = (band * 0.72) / shown.length;
                return s.data.map((v, i) => (
                  <rect
                    key={s.name + i}
                    x={L + band * i + band * 0.14 + w * k}
                    y={Math.min(y(v), y(0))}
                    width={Math.max(1, w - 2)}
                    height={Math.abs(y(v) - y(0))}
                    rx={3}
                    fill={color(s.name)}
                  />
                ));
              })
            : shown.map((s) => (
                <g key={s.name}>
                  <polyline
                    fill="none"
                    stroke={color(s.name)}
                    strokeWidth={2}
                    points={s.data.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
                  />
                  {s.data.map((v, i) => (
                    <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 3} fill={color(s.name)} />
                  ))}
                </g>
              ))}
          {spec.labels.map((label, i) => (
            <rect
              key={"hit" + i}
              className="chart-hit"
              x={L + band * i}
              y={T}
              width={band}
              height={H - T - B}
              onMouseEnter={() => setHover(i)}
              aria-label={label}
            />
          ))}
        </svg>
        {hover !== null && (
          <div
            className="chart-tooltip"
            role="tooltip"
            style={{
              left: `${(x(hover) / W) * 100}%`,
              transform: hover > spec.labels.length / 2 ? "translateX(-105%)" : "translateX(5%)",
            }}
          >
            <strong>{spec.labels[hover]}</strong>
            {shown.map((s) => (
              <span key={s.name}>
                <i style={{ background: color(s.name) }} />
                {s.name}: {fmt(s.data[hover])}
              </span>
            ))}
          </div>
        )}
      </div>
      {spec.series.length > 1 && (
        <div className="chart-legend">
          {spec.series.map((s) => (
            <button
              key={s.name}
              type="button"
              aria-pressed={!hidden.includes(s.name)}
              onClick={() =>
                setHidden((h) =>
                  h.includes(s.name)
                    ? h.filter((n) => n !== s.name)
                    : h.length + 1 < spec.series.length
                      ? [...h, s.name]
                      : h,
                )
              }
            >
              <i style={{ background: color(s.name) }} />
              {s.name}
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}
