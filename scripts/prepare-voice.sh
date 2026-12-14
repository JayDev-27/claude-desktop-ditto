#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest="src-tauri/voice"
mkdir -p "$dest"
rev=4979e04f5dcaccb36057e059bbaed8a2f5288315
modelrev=5359861c739e955e79d9a303bcbc70fb988958b1
digest=422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898
arch="$(uname -m)"
# VOICE_ARCH=universal builds one whisper-cli for Apple silicon and Intel Macs,
# for the universal release build (#13).
osx_archs="$arch"
if [[ "${VOICE_ARCH:-}" == "universal" ]]; then
  arch=universal
  osx_archs="arm64;x86_64"
fi
if [[ ! -x "$dest/whisper-cli" || "$(cat "$dest/build-id" 2>/dev/null || true)" != "$rev-$arch" || ! -f "$dest/LICENSE-whisper.cpp" ]]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch v1.8.2 https://github.com/ggml-org/whisper.cpp.git "$tmp/source"
  [[ "$(git -C "$tmp/source" rev-parse HEAD)" == "$rev" ]]
  cmake -S "$tmp/source" -B "$tmp/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_DEPLOYMENT_TARGET=12.0 "-DCMAKE_OSX_ARCHITECTURES=$osx_archs" -DBUILD_SHARED_LIBS=OFF -DGGML_METAL=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF
  cmake --build "$tmp/build" --target whisper-cli -j 4
  cp "$tmp/build/bin/whisper-cli" "$dest/"
  cp "$tmp/source/LICENSE" "$dest/LICENSE-whisper.cpp"
  printf '%s\n' "$rev-$arch" > "$dest/build-id"
fi
if ! echo "$digest  $dest/ggml-base-q5_1.bin" | shasum -a 256 -c - >/dev/null 2>&1; then
  curl --fail --location --retry 3 -o "$dest/model.part" "https://huggingface.co/ggerganov/whisper.cpp/resolve/$modelrev/ggml-base-q5_1.bin"
  echo "$digest  $dest/model.part" | shasum -a 256 -c -
  mv "$dest/model.part" "$dest/ggml-base-q5_1.bin"
fi
