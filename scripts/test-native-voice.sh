#!/usr/bin/env bash
# Exercise the same TCC calls as the app, in builds with no privacy metadata.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
bundle="$scratch/Ditto Voice Test.app/Contents"
mkdir -p "$bundle/MacOS"

cat > "$scratch/probe.m" <<'OBJC'
#include <stdio.h>
extern int ditto_live_available(void);
extern int ditto_mic_permission(void);

int main(void) {
    const int speech = ditto_live_available();
    const int mic = ditto_mic_permission();
    printf("Missing usage descriptions: speech=%d, microphone=%d\n", speech, mic);
    return speech != 0 || mic != -1;
}
OBJC

xcrun clang -fobjc-arc -fblocks -Wno-deprecated-declarations \
  -framework Foundation -framework Speech -framework AVFoundation \
  "$scratch/probe.m" "$root/src-tauri/native/speech.m" "$root/src-tauri/native/voice.m" \
  -o "$scratch/voice-probe"

cat > "$bundle/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.ditto.voice-probe</string>
<key>CFBundleExecutable</key><string>voice-probe</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
PLIST

cp "$scratch/voice-probe" "$bundle/MacOS/voice-probe"
"$scratch/voice-probe"
"$bundle/MacOS/voice-probe"

if [[ $# -gt 0 ]]; then
  app="$1"
  /usr/libexec/PlistBuddy -c 'Print :NSMicrophoneUsageDescription' "$app/Contents/Info.plist"
  /usr/libexec/PlistBuddy -c 'Print :NSSpeechRecognitionUsageDescription' "$app/Contents/Info.plist"
  codesign -d --entitlements - --xml "$app" > "$scratch/entitlements.plist"
  test "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.device.audio-input' "$scratch/entitlements.plist")" = true
  codesign --verify --strict "$app"
fi
