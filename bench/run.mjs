#!/usr/bin/env node
// Runs the same coding tasks on Claude Code and Codex, the two harnesses Ditto
// drives, over the same protocols Ditto uses: Claude Code's stream-json and
// the Codex App Server's JSON-RPC. Each run starts in a fresh copy of the
// task's files; afterwards a hidden check decides pass or fail.
//
//   node bench/run.mjs [--trials 2] [--only claude|codex] [--task name]
//
// Both CLIs use their own login (Claude subscription, ChatGPT), each with its
// default model. Results go to bench/results.json.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => {
  const i = process.argv.indexOf("--" + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const trials = Number(arg("trials", 2));
const only = arg("only", "");
const onlyTask = arg("task", "");
const TIMEOUT = 300_000;

const tasks = readdirSync(join(here, "tasks")).filter((t) => !onlyTask || t === onlyTask).sort();

function workdir(task) {
  const dir = mkdtempSync(join(tmpdir(), "ditto-bench-" + task + "-"));
  cpSync(join(here, "tasks", task, "setup"), dir, { recursive: true });
  const git = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.name=bench", "-c", "user.email=bench@localhost", "commit", "-qm", "setup");
  return dir;
}

function check(task, dir) {
  const src = join(here, "tasks", task);
  try {
    if (existsSync(join(src, "check.py"))) {
      cpSync(join(src, "check.py"), join(dir, ".check.py"));
      execFileSync("python3", [".check.py"], { cwd: dir, stdio: "pipe", timeout: 30_000 });
    } else if (existsSync(join(src, "check.js"))) {
      cpSync(join(src, "check.js"), join(dir, ".check.js"));
      execFileSync("node", [".check.js"], { cwd: dir, stdio: "pipe", timeout: 30_000 });
    } else {
      const test = join(src, "setup", "test.js");
      const sha = existsSync(test) ? execFileSync("shasum", [test], { encoding: "utf8" }).slice(0, 40) : "";
      execFileSync("bash", [join(src, "check.sh")], {
        cwd: dir,
        stdio: "pipe",
        timeout: 30_000,
        env: { ...process.env, EXPECTED_SHA: sha },
      });
    }
    return { pass: true };
  } catch (e) {
    return { pass: false, why: String(e.stdout || "") + String(e.stderr || "") || String(e.message) };
  }
}

function diffStat(dir) {
  try {
    execFileSync("git", ["add", "-A"], { cwd: dir });
    const out = execFileSync("git", ["diff", "--cached", "--numstat"], { cwd: dir, encoding: "utf8" });
    let added = 0, removed = 0, files = 0;
    for (const line of out.trim().split("\n").filter(Boolean)) {
      const [a, r, f] = line.split("\t");
      if (f.startsWith(".check")) continue;
      added += Number(a) || 0;
      removed += Number(r) || 0;
      files++;
    }
    return { added, removed, files };
  } catch {
    return { added: 0, removed: 0, files: 0 };
  }
}

function lines(child, onLine) {
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      try {
        onLine(JSON.parse(line));
      } catch {}
    }
  });
}

/** Claude Code, as Ditto runs it, with permissions bypassed for unattended runs. */
function runClaude(prompt, dir) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const r = { harness: "claude", tools: 0, first: null, model: "", error: "" };
    const child = spawn(
      "claude",
      [
        "--print", "--verbose",
        "--input-format", "stream-json",
        "--output-format", "stream-json",
        "--include-partial-messages",
        "--permission-mode", "bypassPermissions",
        "--allow-dangerously-skip-permissions",
        // No user hooks, plugins or CLAUDE.md: measure the harness itself.
        "--setting-sources", "",
      ],
      { cwd: dir, stdio: ["pipe", "pipe", "pipe"] },
    );
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => {
      r.error = "timeout";
      child.kill("SIGKILL");
    }, TIMEOUT);
    lines(child, (v) => {
      if (v.type === "system" && v.subtype === "init") r.model = v.model;
      if (v.type === "stream_event" && r.first === null && v.event?.type === "content_block_start")
        r.first = Date.now() - t0;
      if (v.type === "assistant")
        for (const part of v.message?.content ?? []) if (part.type === "tool_use") r.tools++;
      if (v.type === "result") {
        r.turns = v.num_turns;
        r.apiMs = v.duration_api_ms;
        r.costUsd = v.total_cost_usd;
        const u = v.usage ?? {};
        r.inputTokens = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
        r.cachedTokens = u.cache_read_input_tokens ?? 0;
        r.outputTokens = u.output_tokens ?? 0;
        if (v.is_error) r.error = String(v.result || v.subtype);
        child.stdin.end();
      }
    });
    child.on("close", () => {
      clearTimeout(timer);
      r.ms = Date.now() - t0;
      if (!r.error && r.turns === undefined) r.error = err.slice(-400) || "no result";
      resolve(r);
    });
    child.stdin.write(
      JSON.stringify({ type: "user", message: { role: "user", content: prompt }, parent_tool_use_id: null, session_id: "" }) + "\n",
    );
  });
}

/** Codex App Server, as Ditto runs it, with approvals off for unattended runs. */
function runCodex(prompt, dir) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const r = { harness: "codex", tools: 0, first: null, model: "", error: "", turns: 1 };
    const child = spawn("codex", ["app-server", "--listen", "stdio://"], { cwd: dir, stdio: ["pipe", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    const send = (v) => child.stdin.write(JSON.stringify(v) + "\n");
    const done = () => {
      child.stdin.end();
      setTimeout(() => child.kill(), 500);
    };
    const timer = setTimeout(() => {
      r.error = "timeout";
      child.kill("SIGKILL");
    }, TIMEOUT);
    lines(child, (v) => {
      if (v.id !== undefined && v.method === undefined) {
        if (v.error) {
          r.error = v.error.message;
          return done();
        }
        if (v.id === 0) {
          send({ method: "initialized", params: {} });
          send({ id: 1, method: "thread/start", params: { cwd: dir, sandbox: "workspace-write", approvalPolicy: "never" } });
        } else if (v.id === 1) {
          r.model = v.result?.model ?? v.result?.thread?.model ?? "";
          send({ id: 2, method: "turn/start", params: { threadId: v.result.thread.id, input: [{ type: "text", text: prompt }] } });
        }
        return;
      }
      // Approval requests (none expected with approvalPolicy "never").
      if (v.id !== undefined && /requestApproval$/.test(v.method)) {
        send({ id: v.id, result: { decision: "accept" } });
        return;
      }
      if (r.first === null && /^item\/(agentMessage|reasoning)|^item\/started/.test(v.method ?? "")) r.first = Date.now() - t0;
      if (v.method === "item/started") {
        const kind = v.params?.item?.type ?? "";
        if (!["agentMessage", "userMessage", "reasoning"].includes(kind)) r.tools++;
      }
      if (v.method === "thread/tokenUsage/updated") {
        const t = v.params?.tokenUsage?.total ?? v.params?.tokenUsage ?? {};
        r.inputTokens = t.inputTokens ?? t.input_tokens;
        r.cachedTokens = t.cachedInputTokens ?? t.cached_input_tokens;
        r.outputTokens = (t.outputTokens ?? t.output_tokens ?? 0);
        r.reasoningTokens = t.reasoningOutputTokens ?? t.reasoning_output_tokens;
      }
      if (v.method === "turn/completed") {
        if (v.params?.turn?.status !== "completed") r.error = v.params?.turn?.error?.message || "turn " + v.params?.turn?.status;
        done();
      }
    });
    child.on("close", () => {
      clearTimeout(timer);
      r.ms = Date.now() - t0;
      if (!r.error && r.inputTokens === undefined && !r.tools) r.error = err.slice(-400) || "no result";
      resolve(r);
    });
    send({ id: 0, method: "initialize", params: { clientInfo: { name: "ditto-bench", version: "1" } } });
  });
}

const out = join(here, "results.json");
const results = existsSync(out) && (only || onlyTask) ? JSON.parse(readFileSync(out, "utf8")) : [];
const harnesses = [["claude", runClaude], ["codex", runCodex]].filter(([n]) => !only || n === only);
for (let trial = 1; trial <= trials; trial++)
  for (const task of tasks)
    for (const [name, run] of harnesses) {
      const dir = workdir(task);
      const prompt = readFileSync(join(here, "tasks", task, "prompt.txt"), "utf8").trim();
      process.stdout.write(`trial ${trial} · ${task} · ${name} … `);
      const r = await run(prompt, dir);
      const c = check(task, dir);
      const row = { task, trial, ...r, ...diffStat(dir), pass: c.pass, why: c.pass ? undefined : c.why?.slice(0, 300) };
      results.push(row);
      writeFileSync(out, JSON.stringify(results, null, 2));
      console.log(`${c.pass ? "PASS" : "FAIL"} ${(r.ms / 1000).toFixed(1)}s ${r.tools} tools ${r.error ? "· " + r.error.slice(0, 80) : ""}`);
    }
console.log("wrote", out);
