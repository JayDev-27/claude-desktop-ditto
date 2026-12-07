use std::{
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, MutexGuard},
};
use tauri::{AppHandle, Manager};
type Result<T> = std::result::Result<T, String>;
unsafe extern "C" {
    fn ditto_mic_permission() -> i32;
    fn ditto_record(path: *const std::ffi::c_char) -> *mut std::ffi::c_char;
    fn ditto_stop_recording();
    fn ditto_live_available() -> i32;
    fn ditto_live_start(
        on_partial: extern "C" fn(*const std::ffi::c_char),
    ) -> *mut std::ffi::c_char;
    fn ditto_live_stop() -> *mut std::ffi::c_char;
    fn ditto_live_cancel();
}
pub struct VoiceState(Mutex<Option<Recording>>);
enum Recording {
    /// Apple's on-device recognizer, streaming words while you speak.
    Live,
    /// A WAV file that Whisper transcribes after you stop.
    Whisper {
        _directory: tempfile::TempDir,
        audio: PathBuf,
    },
}
/// Where live partial transcripts go: the app's windows, as "dictation-partial".
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
extern "C" fn on_partial(text: *const std::ffi::c_char) {
    if text.is_null() {
        return;
    }
    let text = unsafe { std::ffi::CStr::from_ptr(text) }
        .to_string_lossy()
        .into_owned();
    if let Some(app) = APP.get() {
        use tauri::Emitter;
        let _ = app.emit("dictation-partial", text);
    }
}
/// Takes ownership of a C string the native code allocated.
fn owned(ptr: *mut std::ffi::c_char) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    let text = unsafe { std::ffi::CStr::from_ptr(ptr) }
        .to_string_lossy()
        .into_owned();
    unsafe { libc::free(ptr.cast()) };
    Some(text)
}
impl Default for VoiceState {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}
fn lock(s: &VoiceState) -> Result<MutexGuard<'_, Option<Recording>>> {
    s.0.lock()
        .map_err(|_| "Voice recorder is unavailable.".into())
}
fn resources(app: &AppHandle) -> Result<PathBuf> {
    let bundled = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("voice");
    if bundled.join("whisper-cli").is_file() {
        return Ok(bundled);
    }
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("voice");
    if dev.join("whisper-cli").is_file() {
        return Ok(dev);
    }
    Err("Local transcription is unavailable. Rebuild Ditto’s voice resources.".into())
}
#[tauri::command]
pub fn start_recording(app: AppHandle, state: tauri::State<'_, VoiceState>) -> Result<bool> {
    let mut active = lock(&state)?;
    if active.is_some() {
        return Err("A recording is already in progress.".into());
    }
    if unsafe { ditto_mic_permission() } != 1 {
        return Err("Microphone access is off. Allow Ditto in System Settings → Privacy & Security → Microphone.".into());
    }
    // Live, on-device dictation first; Whisper when this Mac can't do it.
    if unsafe { ditto_live_available() } == 1 {
        let _ = APP.set(app.clone());
        match owned(unsafe { ditto_live_start(on_partial) }) {
            None => {
                *active = Some(Recording::Live);
                return Ok(true);
            }
            Some(e) => eprintln!("Live dictation unavailable, using Whisper: {e}"),
        }
    }
    let model_dir = resources(&app)?;
    if !model_dir.join("ggml-base-q5_1.bin").is_file() {
        return Err(
            "The local transcription model is missing. Rebuild Ditto’s voice resources.".into(),
        );
    }
    let directory = tempfile::Builder::new()
        .prefix("ditto-voice-")
        .tempdir()
        .map_err(|e| e.to_string())?;
    let audio = directory.path().join("dictation.wav");
    let path =
        std::ffi::CString::new(audio.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    if let Some(message) = owned(unsafe { ditto_record(path.as_ptr()) }) {
        return Err(message);
    }
    *active = Some(Recording::Whisper {
        _directory: directory,
        audio,
    });
    Ok(false)
}
#[tauri::command]
pub async fn stop_recording(app: AppHandle, state: tauri::State<'_, VoiceState>) -> Result<String> {
    let recording = lock(&state)?
        .take()
        .ok_or("Start a recording before transcribing.")?;
    let (directory, audio) = match recording {
        Recording::Live => {
            return tokio::task::spawn_blocking(|| {
                owned(unsafe { ditto_live_stop() })
                    .unwrap_or_default()
                    .trim()
                    .to_owned()
            })
            .await
            .map_err(|e| format!("Transcription failed: {e}"));
        }
        Recording::Whisper { _directory, audio } => (_directory, audio),
    };
    unsafe { ditto_stop_recording() };
    let model_dir = resources(&app)?;
    tokio::task::spawn_blocking(move || {
        let output = directory.path().join("transcript");
        let result = Command::new(model_dir.join("whisper-cli"))
            .args(["-m"])
            .arg(model_dir.join("ggml-base-q5_1.bin"))
            .args(["-f"])
            .arg(&audio)
            .args(["-l", "auto", "-otxt", "-of"])
            .arg(&output)
            .args(["-t", "4", "-np", "-ng"])
            .output()
            .map_err(|e| format!("Could not start local transcription: {e}"))?;
        if !result.status.success() {
            return Err(String::from_utf8_lossy(&result.stderr).trim().to_owned());
        }
        let text = std::fs::read_to_string(output.with_extension("txt"))
            .map_err(|e| format!("Could not read the transcript: {e}"))?;
        Ok(text.trim().to_owned())
    })
    .await
    .map_err(|e| format!("Transcription failed: {e}"))?
}
#[tauri::command]
pub fn cancel_recording(state: tauri::State<'_, VoiceState>) -> Result<()> {
    match lock(&state)?.take() {
        Some(Recording::Live) => unsafe { ditto_live_cancel() },
        Some(Recording::Whisper { .. }) => unsafe { ditto_stop_recording() },
        None => {}
    }
    Ok(())
}
