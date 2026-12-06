# Harness benchmark

Runs the same coding tasks on the two harnesses Ditto drives, over the same
protocols Ditto uses: Claude Code's `stream-json` (`claude --print
--input-format stream-json --output-format stream-json`) and the Codex App
Server's JSON-RPC (`codex app-server`).

```sh
node bench/run.mjs --trials 2      # writes bench/results.json
node bench/summarize.mjs           # prints the README tables
```

- Each run starts in a fresh git copy of `tasks/<name>/setup`.
- The prompt is `tasks/<name>/prompt.txt`, sent once with no follow-up.
- A hidden check (`check.py`, `check.js` or `check.sh`) that the agent never
  sees decides pass or fail.
- Both CLIs use their own login and their default model. Approvals are off so
  runs are unattended: Claude Code uses `bypassPermissions`, and Codex uses
  `approvalPolicy: never` with a `workspace-write` sandbox.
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
