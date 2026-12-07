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
}
pub struct VoiceState(Mutex<Option<Recording>>);
struct Recording {
    _directory: tempfile::TempDir,
    audio: PathBuf,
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
pub fn start_recording(app: AppHandle, state: tauri::State<'_, VoiceState>) -> Result<()> {
    let model_dir = resources(&app)?;
    if !model_dir.join("ggml-base-q5_1.bin").is_file() {
        return Err(
            "The local transcription model is missing. Rebuild Ditto’s voice resources.".into(),
        );
    }
    let mut active = lock(&state)?;
    if active.is_some() {
        return Err("A recording is already in progress.".into());
    }
    if unsafe { ditto_mic_permission() } != 1 {
        return Err("Microphone access is off. Allow Ditto in System Settings → Privacy & Security → Microphone.".into());
    }
    let directory = tempfile::Builder::new()
        .prefix("ditto-voice-")
        .tempdir()
        .map_err(|e| e.to_string())?;
    let audio = directory.path().join("dictation.wav");
    let path =
        std::ffi::CString::new(audio.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    let failure = unsafe { ditto_record(path.as_ptr()) };
    if !failure.is_null() {
        let message = unsafe {
            std::ffi::CStr::from_ptr(failure)
                .to_string_lossy()
                .into_owned()
        };
        unsafe { libc::free(failure.cast()) };
        return Err(message);
    }
    *active = Some(Recording {
        _directory: directory,
        audio,
    });
    Ok(())
}
#[tauri::command]
pub async fn stop_recording(app: AppHandle, state: tauri::State<'_, VoiceState>) -> Result<String> {
    let recording = lock(&state)?
        .take()
        .ok_or("Start a recording before transcribing.")?;
    unsafe { ditto_stop_recording() };
    let model_dir = resources(&app)?;
    tokio::task::spawn_blocking(move || {
        let output = recording._directory.path().join("transcript");
        let result = Command::new(model_dir.join("whisper-cli"))
            .args(["-m"])
            .arg(model_dir.join("ggml-base-q5_1.bin"))
            .args(["-f"])
            .arg(&recording.audio)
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
    let recording = lock(&state)?.take();
    if recording.is_some() {
        unsafe { ditto_stop_recording() }
    }
    drop(recording);
    Ok(())
}
