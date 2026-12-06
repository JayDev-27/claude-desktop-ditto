#!/usr/bin/env node
// Turns bench/results.json into the Markdown tables used in README.md.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const rows = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "results.json"), "utf8"));
const name = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode" };
const harnesses = Object.keys(name).filter((h) => rows.some((r) => r.harness === h));
const by = (h) => rows.filter((r) => r.harness === h);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const avg = (xs) => (xs.length ? sum(xs) / xs.length : NaN);
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const num = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }) : "—");
const model = (h) => [...new Set(by(h).map((r) => r.model).filter(Boolean))].join(", ");
const pick = (h, f) => by(h).map(f).filter(Number.isFinite);
const costNote = {
  claude: (v) => `$${num(v, 3)} (API-equivalent; billed to the subscription)`,
  codex: () => "not reported (ChatGPT plan)",
  opencode: (v) => (v ? `$${num(v, 3)}` : "**$0** (free model)"),
};

const row = (label, f) => `| ${label} | ${harnesses.map(f).join(" | ")} |`;
const out = [];
out.push(`| | ${harnesses.map((h) => name[h]).join(" | ")} |`, `|---|${harnesses.map(() => "---").join("|")}|`);
out.push(row("Model", model));
out.push(row("Tasks passed", (h) => `**${by(h).filter((r) => r.pass).length}/${by(h).length}**`));
out.push(row("Median time per task", (h) => `**${num(med(pick(h, (r) => r.ms)) / 1000, 1)} s**`));
out.push(row("Mean time per task", (h) => `${num(avg(pick(h, (r) => r.ms)) / 1000, 1)} s`));
out.push(row("Median time to first output", (h) => `${num(med(pick(h, (r) => r.first)) / 1000, 1)} s`));
out.push(row("Mean tool calls per task", (h) => num(avg(pick(h, (r) => r.tools)), 1)));
out.push(row("Mean input tokens per task", (h) => num(avg(pick(h, (r) => r.inputTokens)))));
out.push(row("…of which cached", (h) => {
  const i = sum(pick(h, (r) => r.inputTokens)), c = sum(pick(h, (r) => r.cachedTokens));
  return i ? `${num((100 * c) / i)}%` : "—";
}));
out.push(row("Mean output tokens per task", (h) => num(avg(pick(h, (r) => r.outputTokens)))));
out.push(row("Mean lines changed per task", (h) => num(avg(by(h).map((r) => (r.added || 0) + (r.removed || 0))), 1)));
out.push(row("Reported cost per task", (h) => {
  const c = pick(h, (r) => r.costUsd);
  return c.length || h === "codex" ? costNote[h](avg(c)) : "—";
}));
out.push("");
out.push(`| Task | ${harnesses.map((h) => `${name[h]} (s)`).join(" | ")} | Passed (${harnesses.map((h) => name[h]).join(" / ")}) |`, `|---|${harnesses.map(() => "---").join("|")}|---|`);
for (const t of [...new Set(rows.map((r) => r.task))]) {
  const cells = harnesses.map((h) => rows.filter((r) => r.task === t && r.harness === h));
  out.push(`| ${t} | ${cells.map((a) => a.map((r) => num(r.ms / 1000, 1)).join(" / ") || "—").join(" | ")} | ${cells.map((a) => `${a.filter((r) => r.pass).length}/${a.length}`).join(" · ")} |`);
}
console.log(out.join("\n"));
