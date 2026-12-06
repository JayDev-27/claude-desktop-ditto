#!/usr/bin/env node
// Turns bench/results.json into the Markdown tables used in README.md.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const rows = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "results.json"), "utf8"));
const by = (h) => rows.filter((r) => r.harness === h);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const num = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }) : "—");
const name = { claude: "Claude Code", codex: "Codex" };
const model = (h) => [...new Set(by(h).map((r) => r.model).filter(Boolean))].join(", ");

const stat = (h) => {
  const r = by(h);
  return {
    runs: r.length,
    pass: r.filter((x) => x.pass).length,
    ms: r.map((x) => x.ms),
    first: r.map((x) => x.first).filter(Number.isFinite),
    tools: r.map((x) => x.tools),
    input: r.map((x) => x.inputTokens).filter(Number.isFinite),
    cached: r.map((x) => x.cachedTokens).filter(Number.isFinite),
    output: r.map((x) => x.outputTokens).filter(Number.isFinite),
    cost: r.map((x) => x.costUsd).filter(Number.isFinite),
    lines: r.map((x) => (x.added || 0) + (x.removed || 0)),
  };
};
const c = stat("claude"), x = stat("codex");
const out = [];
out.push(`| | Claude Code | Codex |`, `|---|---|---|`);
out.push(`| Model (CLI default, own login) | ${model("claude")} | ${model("codex")} |`);
out.push(`| Tasks passed | **${c.pass}/${c.runs}** | **${x.pass}/${x.runs}** |`);
out.push(`| Median time per task | **${num(med(c.ms) / 1000, 1)} s** | **${num(med(x.ms) / 1000, 1)} s** |`);
out.push(`| Mean time per task | ${num(avg(c.ms) / 1000, 1)} s | ${num(avg(x.ms) / 1000, 1)} s |`);
out.push(`| Total time, all ${c.runs} runs | ${num(c.ms.reduce((a, b) => a + b, 0) / 1000, 0)} s | ${num(x.ms.reduce((a, b) => a + b, 0) / 1000, 0)} s |`);
out.push(`| Median time to first output | ${num(med(c.first) / 1000, 1)} s | ${num(med(x.first) / 1000, 1)} s |`);
out.push(`| Mean tool calls per task | ${num(avg(c.tools), 1)} | ${num(avg(x.tools), 1)} |`);
out.push(`| Mean input tokens per task | ${num(avg(c.input))} | ${num(avg(x.input))} |`);
out.push(`| …of which cached | ${num((100 * c.cached.reduce((a, b) => a + b, 0)) / c.input.reduce((a, b) => a + b, 0), 0)}% | ${num((100 * x.cached.reduce((a, b) => a + b, 0)) / x.input.reduce((a, b) => a + b, 0), 0)}% |`);
out.push(`| Mean output tokens per task | ${num(avg(c.output))} | ${num(avg(x.output))} |`);
out.push(`| Mean lines changed per task | ${num(avg(c.lines), 1)} | ${num(avg(x.lines), 1)} |`);
out.push(`| Reported cost per task | ${c.cost.length ? "$" + num(avg(c.cost), 3) + " (API-equivalent; billed to the subscription)" : "—"} | not reported (ChatGPT plan) |`);
out.push("");
out.push(`| Task | Claude Code time (s) | Codex time (s) | Claude Code tools | Codex tools | Passed (Claude Code / Codex) |`, `|---|---|---|---|---|---|`);
for (const t of [...new Set(rows.map((r) => r.task))]) {
  const a = rows.filter((r) => r.task === t && r.harness === "claude");
  const b = rows.filter((r) => r.task === t && r.harness === "codex");
  out.push(
    `| ${t} | ${a.map((r) => num(r.ms / 1000, 1)).join(" / ")} | ${b.map((r) => num(r.ms / 1000, 1)).join(" / ")} | ${a.map((r) => r.tools).join(" / ")} | ${b.map((r) => r.tools).join(" / ")} | ${a.filter((r) => r.pass).length}/${a.length} · ${b.filter((r) => r.pass).length}/${b.length} |`,
  );
}
console.log(out.join("\n"));
