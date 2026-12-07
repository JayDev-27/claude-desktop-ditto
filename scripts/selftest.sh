#!/bin/sh
# Runs Ditto's in-app self-test in a separate instance (its own app id, data and
# build folder, so a running Ditto and its chats are untouched) and prints the
# report from the real macOS web view. The natural-voice checks need the model
# in "~/Library/Application Support/dev.ditto.verify/voices/".
set -e
out=$(mktemp -d)
target=${TMPDIR:-/tmp}/ditto-selftest-target
CARGO_TARGET_DIR=$target npx tauri dev --no-watch --config "{\"identifier\":\"dev.ditto.verify\",\"productName\":\"Ditto Verify\",\"build\":{\"devUrl\":\"http://127.0.0.1:1430/?selftest=$out\",\"beforeDevCommand\":\"npm run dev -- --port 1430 --strictPort\"}}" >"$out/log" 2>&1 &
pid=$!
while [ ! -f "$out/ditto-selftest.json" ]; do
  kill -0 $pid 2>/dev/null || { tail -20 "$out/log"; exit 1; }
  sleep 2
done
cat "$out/ditto-selftest.json"
pkill -f "$target/debug/Ditto" || true
kill $pid 2>/dev/null || true
