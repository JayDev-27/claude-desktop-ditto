## Download

Ditto 0.1.0 is available as a disk image for Apple silicon Macs (M1 or later):

- [Ditto_0.1.0_aarch64.dmg](https://github.com/JayDev-27/claude-desktop-ditto/releases/download/v0.1.0/Ditto_0.1.0_aarch64.dmg), 77 MiB
- [Release notes on GitHub](https://github.com/JayDev-27/claude-desktop-ditto/releases/tag/v0.1.0)

Open the disk image and drag Ditto into **Applications**. This build isn't signed or notarized yet. The first time, right-click Ditto, choose **Open**, then confirm. If macOS says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Ditto.app` once.

## Windows

Windows source builds are checked in CI. The public installer is currently available for Apple silicon Macs.

## Build from source

Building from source works on Apple silicon and Intel Macs. You need the Xcode Command Line Tools, Node.js 22.12 or newer, and stable Rust. Install CMake for the bundled dictation engine.

```sh
xcode-select --install
brew install cmake
git clone https://github.com/JayDev-27/claude-desktop-ditto.git
cd claude-desktop-ditto
npm ci
npm run desktop
```

## Build the app bundle

```sh
npm run bundle
```

Open `src-tauri/target/release/bundle/macos/Ditto.app` after the build finishes. The bundle build prepares the pinned CPU Whisper executable and model. To prepare those resources before working on dictation in development, run `npm run prepare:voice`.

## Install a coding harness

Ditto installs the harness CLIs for you. Open **Settings → Code** and click **Install** next to OpenCode, Claude Code, Codex, DeepSeek Harness or Ditto Code. Claude Code and Codex also need **Sign in** with your Claude or ChatGPT account.
