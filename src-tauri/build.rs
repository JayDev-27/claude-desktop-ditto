fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .files(["native/browser.m", "native/voice.m", "native/speech.m"])
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("ditto_desktop_native");
        for framework in ["Cocoa", "AVFoundation", "WebKit", "Speech"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
        println!("cargo:rerun-if-changed=native");
        println!("cargo:rerun-if-changed=Info.plist");
    }
    for path in ["voice/ggml-base-q5_1.bin", "voice/whisper-cli"] {
        println!("cargo:rerun-if-changed={path}");
    }
    tauri_build::build()
}
