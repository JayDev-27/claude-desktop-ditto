# Harness benchmark

Runs the same coding tasks on the three harnesses Ditto drives, over the same
protocols Ditto uses: Claude Code's `stream-json` (`claude --print
--input-format stream-json --output-format stream-json`), the Codex App
Server's JSON-RPC (`codex app-server`) and OpenCode's Agent Client Protocol
(`opencode acp`).

```sh
node bench/run.mjs --trials 2      # writes bench/results.json
node bench/run.mjs --only opencode --opencode-model opencode/big-pickle  # one harness, chosen model
node bench/summarize.mjs           # prints the README tables
```

- Each run starts in a fresh git copy of `tasks/<name>/setup`.
- The prompt is `tasks/<name>/prompt.txt`, sent once with no follow-up.
- A hidden check (`check.py`, `check.js` or `check.sh`) that the agent never
  sees decides pass or fail.
- Each CLI uses its own login and default model (OpenCode's default is one of
  its free models, so it needs no account). Runs are unattended: Claude Code
  uses `bypassPermissions`, Codex uses `approvalPolicy: never` with a
  `workspace-write` sandbox, and the OpenCode runner approves every
  `session/request_permission`. OpenCode's tokens come from the
  `session/prompt` result and its cost from `usage_update`.
- Claude Code runs with `--setting-sources ""`, so user hooks, plugins and
  `CLAUDE.md` don't affect it. Codex loads `~/.codex/config.toml` as usual.
- Wall time runs from process start to the end of the turn. It includes
  start-up and depends on network and server load at the time.

| Task | What it checks |
|---|---|
| bugfix | Fix `median` for even-length lists and `mode` ties in Python |
| cli | Write a stdlib-only CSV → JSON summary CLI with an error exit |
| failing-test | Make a Node test suite pass (Unicode slugify) without editing the test |
| feature | Implement a strict `parseDuration("1h2m3s")` with error cases |
| refactor | Rename a function across a three-file package and add type hints |
