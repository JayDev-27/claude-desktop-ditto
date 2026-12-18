use std::{
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, MutexGuard},
};
use tauri::{AppHandle, Manager};
type Result<T> = std::result::Result<T, String>;

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn ditto_mic_permission() -> i32;
    fn ditto_record(path: *const std::ffi::c_char) -> *mut std::ffi::c_char;
    fn ditto_stop_recording();
    fn ditto_live_available() -> i32;
    fn ditto_live_start(
        owner: *const std::ffi::c_char,
        on_partial: extern "C" fn(*const std::ffi::c_char, *const std::ffi::c_char),
    ) -> *mut std::ffi::c_char;
    fn ditto_live_stop(failure: *mut *mut std::ffi::c_char) -> *mut std::ffi::c_char;
    fn ditto_live_cancel();
}

pub struct VoiceState(Mutex<Option<OwnedRecording>>);
struct OwnedRecording {
    owner: Option<String>,
    input: Recording,
}
enum Recording {
    /// Apple's on-device recognizer, streaming words while you speak.
    #[cfg(target_os = "macos")]
    Live,
    /// A WAV file that Whisper transcribes after you stop.
    Whisper {
        _directory: tempfile::TempDir,
        audio: PathBuf,
        #[cfg(target_os = "windows")]
        recorder: win_rec::Recorder,
    },
}

/// Where live partial transcripts go: the app's windows, as "dictation-partial".
#[cfg(target_os = "macos")]
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
#[cfg(target_os = "macos")]
extern "C" fn on_partial(owner: *const std::ffi::c_char, text: *const std::ffi::c_char) {
    if text.is_null() {
        return;
    }
    let text = unsafe { std::ffi::CStr::from_ptr(text) }
        .to_string_lossy()
        .into_owned();
    if let Some(app) = APP.get() {
        use tauri::Emitter;
        let owner = (!owner.is_null()).then(|| {
            unsafe { std::ffi::CStr::from_ptr(owner) }
                .to_string_lossy()
                .into_owned()
        });
        let _ = app.emit(
            "dictation-partial",
            serde_json::json!({ "owner": owner, "text": text }),
        );
    }
}
/// Takes ownership of a C string the native code allocated.
#[cfg(target_os = "macos")]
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
fn lock(s: &VoiceState) -> Result<MutexGuard<'_, Option<OwnedRecording>>> {
    s.0.lock()
        .map_err(|_| "Voice recorder is unavailable.".into())
}
const WHISPER_BIN: &str = if cfg!(windows) {
    "whisper-cli.exe"
} else {
    "whisper-cli"
};
fn resources(app: &AppHandle) -> Result<PathBuf> {
    let bundled = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("voice");
    if bundled.join(WHISPER_BIN).is_file() {
        return Ok(bundled);
    }
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("voice");
    if dev.join(WHISPER_BIN).is_file() {
        return Ok(dev);
    }
    Err("Local transcription is unavailable. Rebuild Ditto’s voice resources.".into())
}

#[cfg(target_os = "windows")]
mod win_rec {
    use std::{
        path::Path,
        sync::{
            atomic::{AtomicBool, Ordering},
            Arc,
        },
        thread::JoinHandle,
    };

    #[repr(C)]
    struct WaveFormatEx {
        w_format_tag: u16,
        n_channels: u16,
        n_samples_per_sec: u32,
        n_avg_bytes_per_sec: u32,
        n_block_align: u16,
        w_bits_per_sample: u16,
        cb_size: u16,
    }

    #[repr(C)]
    struct WaveHdr {
        lp_data: *mut u8,
        dw_buffer_length: u32,
        dw_bytes_recorded: u32,
        dw_user: usize,
        dw_flags: u32,
        dw_loops: u32,
        lp_next: *mut WaveHdr,
        reserved: usize,
    }

    #[link(name = "winmm")]
    unsafe extern "system" {
        fn waveInOpen(
            phwi: *mut isize,
            u_device_id: u32,
            pwfx: *const WaveFormatEx,
            dw_callback: usize,
            dw_instance: usize,
            fdw_open: u32,
        ) -> u32;
        fn waveInPrepareHeader(hwi: isize, pwh: *mut WaveHdr, cbwh: u32) -> u32;
        fn waveInUnprepareHeader(hwi: isize, pwh: *mut WaveHdr, cbwh: u32) -> u32;
        fn waveInAddBuffer(hwi: isize, pwh: *mut WaveHdr, cbwh: u32) -> u32;
        fn waveInStart(hwi: isize) -> u32;
        fn waveInStop(hwi: isize) -> u32;
        fn waveInReset(hwi: isize) -> u32;
        fn waveInClose(hwi: isize) -> u32;
    }

    pub struct Recorder {
        stop: Arc<AtomicBool>,
        join: Option<JoinHandle<Vec<u8>>>,
    }

    pub fn start() -> Result<Recorder, String> {
        let stop = Arc::new(AtomicBool::new(false));
        let stop_flag = stop.clone();
        let (tx, rx) = std::sync::mpsc::sync_channel::<Result<(), String>>(1);
        let join = std::thread::spawn(move || {
            let fmt = WaveFormatEx {
                w_format_tag: 1, // WAVE_FORMAT_PCM
                n_channels: 1,
                n_samples_per_sec: 16_000,
                n_avg_bytes_per_sec: 32_000,
                n_block_align: 2,
                w_bits_per_sample: 16,
                cb_size: 0,
            };
            let mut hwi = 0isize;
            let res = unsafe { waveInOpen(&mut hwi, 0xFFFF_FFFF, &fmt, 0, 0, 0) };
            if res != 0 {
                let _ = tx.send(Err(format!("Microphone unavailable (error {res}).")));
                return Vec::new();
            }
            const BUF_LEN: usize = 3200; // 100 ms at 16 kHz 16-bit mono
            const NUM_BUFS: usize = 4;
            let mut bufs: Vec<Vec<u8>> = (0..NUM_BUFS).map(|_| vec![0u8; BUF_LEN]).collect();
            let mut hdrs: Vec<WaveHdr> = bufs
                .iter_mut()
                .map(|b| WaveHdr {
                    lp_data: b.as_mut_ptr(),
                    dw_buffer_length: BUF_LEN as u32,
                    dw_bytes_recorded: 0,
                    dw_user: 0,
                    dw_flags: 0,
                    dw_loops: 0,
                    lp_next: std::ptr::null_mut(),
                    reserved: 0,
                })
                .collect();
            let hdr_size = std::mem::size_of::<WaveHdr>() as u32;
            for idx in 0..hdrs.len() {
                if unsafe { waveInPrepareHeader(hwi, &mut hdrs[idx], hdr_size) } != 0 {
                    unsafe {
                        waveInReset(hwi);
                        for prev in &mut hdrs[..idx] {
                            waveInUnprepareHeader(hwi, prev, hdr_size);
                        }
                        waveInClose(hwi);
                    }
                    let _ = tx.send(Err("Could not prepare microphone buffer.".into()));
                    return Vec::new();
                }
                if unsafe { waveInAddBuffer(hwi, &mut hdrs[idx], hdr_size) } != 0 {
                    unsafe {
                        waveInReset(hwi);
                        for prev in &mut hdrs[..=idx] {
                            waveInUnprepareHeader(hwi, prev, hdr_size);
                        }
                        waveInClose(hwi);
                    }
                    let _ = tx.send(Err("Could not queue microphone buffer.".into()));
                    return Vec::new();
                }
            }
            if unsafe { waveInStart(hwi) } != 0 {
                unsafe {
                    waveInReset(hwi);
                    for h in &mut hdrs {
                        waveInUnprepareHeader(hwi, h, hdr_size);
                    }
                    waveInClose(hwi);
                }
                let _ = tx.send(Err("Could not start microphone recording.".into()));
                return Vec::new();
            }
            let _ = tx.send(Ok(()));
            let mut pcm = Vec::new();
            let mut oldest = 0usize;
            const WHDR_DONE: u32 = 0x0000_0001;
            while !stop_flag.load(Ordering::Relaxed) {
                let mut processed = 0;
                while processed < NUM_BUFS && (hdrs[oldest].dw_flags & WHDR_DONE) != 0 {
                    let h = &mut hdrs[oldest];
                    let n = h.dw_bytes_recorded as usize;
                    if n > 0 {
                        let slice = unsafe { std::slice::from_raw_parts(h.lp_data, n) };
                        pcm.extend_from_slice(slice);
                    }
                    h.dw_bytes_recorded = 0;
                    unsafe {
                        waveInAddBuffer(hwi, h, hdr_size);
                    }
                    oldest = (oldest + 1) % NUM_BUFS;
                    processed += 1;
                }
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            unsafe {
                waveInStop(hwi);
                waveInReset(hwi);
            }
            for step in 0..NUM_BUFS {
                let h = &mut hdrs[(oldest + step) % NUM_BUFS];
                let n = h.dw_bytes_recorded as usize;
                if n > 0 {
                    let slice = unsafe { std::slice::from_raw_parts(h.lp_data, n) };
                    pcm.extend_from_slice(slice);
                }
                unsafe {
                    waveInUnprepareHeader(hwi, h, hdr_size);
                }
            }
            unsafe {
                waveInClose(hwi);
            }
            pcm
        });
        rx.recv()
            .map_err(|_| "Voice thread stopped unexpectedly.".to_string())??;
        Ok(Recorder {
            stop,
            join: Some(join),
        })
    }

    pub fn stop_and_write(mut rec: Recorder, path: &Path) -> Result<(), String> {
        rec.stop.store(true, Ordering::Relaxed);
        let pcm = rec
            .join
            .take()
            .and_then(|j| j.join().ok())
            .unwrap_or_default();
        let data_len = pcm.len() as u32;
        let mut wav = Vec::with_capacity(44 + pcm.len());
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&(36 + data_len).to_le_bytes());
        wav.extend_from_slice(b"WAVEfmt ");
        wav.extend_from_slice(&16u32.to_le_bytes());
        wav.extend_from_slice(&1u16.to_le_bytes()); // PCM
        wav.extend_from_slice(&1u16.to_le_bytes()); // mono
        wav.extend_from_slice(&16_000u32.to_le_bytes());
        wav.extend_from_slice(&32_000u32.to_le_bytes());
        wav.extend_from_slice(&2u16.to_le_bytes());
        wav.extend_from_slice(&16u16.to_le_bytes());
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&data_len.to_le_bytes());
        wav.extend_from_slice(&pcm);
        std::fs::write(path, wav).map_err(|e| e.to_string())
    }

    pub fn cancel(mut rec: Recorder) {
        rec.stop.store(true, Ordering::Relaxed);
        if let Some(j) = rec.join.take() {
            let _ = j.join();
        }
    }
}

#[tauri::command]
pub async fn start_recording(app: AppHandle, owner: Option<String>) -> Result<bool> {
    tokio::task::spawn_blocking(move || start_input(app, owner))
        .await
        .map_err(|e| format!("Could not start the microphone: {e}"))?
}

pub(crate) fn start_input(app: AppHandle, owner: Option<String>) -> Result<bool> {
    let state = app.state::<VoiceState>();
    let mut active = lock(&state)?;
    if active.is_some() {
        return Err("A recording is already in progress.".into());
    }
    #[cfg(target_os = "macos")]
    {
        match unsafe { ditto_mic_permission() } {
            1 => {}
            -1 => return Err("Microphone access needs the Ditto app bundle. You can type instead.".into()),
            -2 => return Err("Respond to the microphone permission prompt, then try recording again.".into()),
            _ => return Err("Microphone access is off. Allow Ditto in System Settings → Privacy & Security → Microphone.".into()),
        }
        // Live, on-device dictation first; Whisper when this Mac can't do it.
        if unsafe { ditto_live_available() } == 1 {
            let _ = APP.set(app.clone());
            let capture_owner = owner
                .as_deref()
                .map(std::ffi::CString::new)
                .transpose()
                .map_err(|e| e.to_string())?;
            let owner_ptr = capture_owner
                .as_ref()
                .map_or(std::ptr::null(), |value| value.as_ptr());
            match owned(unsafe { ditto_live_start(owner_ptr, on_partial) }) {
                None => {
                    *active = Some(OwnedRecording {
                        owner,
                        input: Recording::Live,
                    });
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
        let path = std::ffi::CString::new(audio.to_string_lossy().as_bytes())
            .map_err(|e| e.to_string())?;
        if let Some(message) = owned(unsafe { ditto_record(path.as_ptr()) }) {
            return Err(message);
        }
        *active = Some(OwnedRecording {
            owner,
            input: Recording::Whisper {
                _directory: directory,
                audio,
            },
        });
        Ok(false)
    }
    #[cfg(target_os = "windows")]
    {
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
        let recorder = win_rec::start()?;
        *active = Some(OwnedRecording {
            owner,
            input: Recording::Whisper {
                _directory: directory,
                audio,
                recorder,
            },
        });
        Ok(false)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = owner;
        Err("Voice recording is not supported on this platform.".into())
    }
}
#[tauri::command]
pub async fn stop_recording(app: AppHandle, owner: Option<String>) -> Result<String> {
    tokio::task::spawn_blocking(move || transcribe(app, owner))
        .await
        .map_err(|e| format!("Transcription failed: {e}"))?
}

pub(crate) fn transcribe(app: AppHandle, owner: Option<String>) -> Result<String> {
    let state = app.state::<VoiceState>();
    let mut active = lock(&state)?;
    let recording =
        take_input(&mut active, owner).ok_or("Start a recording before transcribing.")?;
    let (directory, audio) = match recording {
        #[cfg(target_os = "macos")]
        Recording::Live => {
            let mut failure = std::ptr::null_mut();
            let transcript = owned(unsafe { ditto_live_stop(&mut failure) }).unwrap_or_default();
            return match owned(failure) {
                Some(message) => Err(message),
                None => Ok(transcript.trim().to_owned()),
            };
        }
        #[cfg(target_os = "macos")]
        Recording::Whisper { _directory, audio } => {
            unsafe { ditto_stop_recording() };
            (_directory, audio)
        }
        #[cfg(target_os = "windows")]
        Recording::Whisper {
            _directory,
            audio,
            recorder,
        } => {
            win_rec::stop_and_write(recorder, &audio)?;
            (_directory, audio)
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        Recording::Whisper { _directory, audio } => (_directory, audio),
    };
    drop(active);
    let model_dir = resources(&app)?;
    let output = directory.path().join("transcript");
    let result = Command::new(model_dir.join(WHISPER_BIN))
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
}

fn take_input(active: &mut Option<OwnedRecording>, owner: Option<String>) -> Option<Recording> {
    if active
        .as_ref()
        .is_some_and(|recording| recording.owner == owner)
    {
        active.take().map(|recording| recording.input)
    } else {
        None
    }
}

#[tauri::command]
pub async fn cancel_recording(app: AppHandle, owner: Option<String>) -> Result<()> {
    tokio::task::spawn_blocking(move || cancel_input(app, owner))
        .await
        .map_err(|e| format!("Could not stop the microphone: {e}"))?
}

pub(crate) fn cancel_input(app: AppHandle, owner: Option<String>) -> Result<()> {
    let state = app.state::<VoiceState>();
    let mut active = lock(&state)?;
    match take_input(&mut active, owner) {
        #[cfg(target_os = "macos")]
        Some(Recording::Live) => unsafe { ditto_live_cancel() },
        #[cfg(target_os = "macos")]
        Some(Recording::Whisper { .. }) => unsafe { ditto_stop_recording() },
        #[cfg(target_os = "windows")]
        Some(Recording::Whisper { recorder, .. }) => win_rec::cancel(recorder),
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        Some(Recording::Whisper { .. }) => {}
        None => {}
    }
    Ok(())
}
