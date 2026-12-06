## Requirements

Ditto runs on macOS. The bundled build has been exercised on Apple silicon. Building from source requires the Xcode Command Line Tools, Node.js 22.12 or newer, and stable Rust. Install CMake for the bundled dictation engine.

```sh
xcode-select --install
brew install cmake
```

## Windows

Windows support is under development. Ditto currently ships for macOS.

## Run from source

Clone the repository, then run these commands from its root.

```sh
npm ci
npm run desktop
```

## Build the app bundle

```sh
npm run bundle
```

Open `src-tauri/target/release/bundle/macos/Ditto.app` after the build finishes. The bundle build prepares the pinned CPU Whisper executable and model. To prepare those resources before working on dictation in development, run `npm run prepare:voice`.
