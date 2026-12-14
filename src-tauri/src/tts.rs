//! Natural voices for read aloud: the Kokoro-82M speech model (Apache-2.0),
//! downloaded once into app data and run natively with ONNX Runtime. The web
//! view turns text into phoneme tokens; this turns tokens into 24 kHz audio.
//! The download is pinned to a known size and SHA-256, so a tampered or
//! truncated file is never used.
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

type Result<T> = std::result::Result<T, String>;

const MODEL_URL: &str =
    "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx";
const MODEL_SIZE: u64 = 92_361_116;
const MODEL_SHA256: &str = "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478";

fn model_path(app: &AppHandle) -> Result<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("voices");
    Ok(dir.join("kokoro-82m-q8.onnx"))
}

fn ready(path: &std::path::Path) -> bool {
    std::fs::metadata(path).is_ok_and(|m| m.len() == MODEL_SIZE)
}

/// Whether the natural voice model is downloaded.
#[tauri::command]
pub fn tts_model_ready(app: AppHandle) -> Result<bool> {
    Ok(ready(&model_path(&app)?))
}

#[derive(Clone, serde::Serialize)]
struct Progress {
    received: u64,
    total: u64,
}

/// Downloads the model, reporting "tts-download" progress, then verifies it.
#[tauri::command]
pub async fn download_tts_model(app: AppHandle) -> Result<()> {
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    {
        let _ = app;
        return Err(NO_NATIVE.into());
    }
    #[allow(unreachable_code)]
    let path = model_path(&app)?;
    if ready(&path) {
        return Ok(());
    }
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let partial = path.with_extension("part");
    let response = reqwest::get(MODEL_URL)
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("Could not download the voice model: {e}"))?;
    let mut file = tokio::fs::File::create(&partial)
        .await
        .map_err(|e| e.to_string())?;
    let mut hash = Sha256::new();
    let mut received = 0u64;
    let mut last = 0u64;
    let mut body = response.bytes_stream();
    while let Some(chunk) = body.next().await {
        let chunk = chunk.map_err(|e| format!("The download stopped: {e}"))?;
        received += chunk.len() as u64;
        if received > MODEL_SIZE {
            break;
        }
        hash.update(&chunk);
        file.write_all(&chunk).await.map_err(|e| e.to_string())?;
        if received - last > 1_000_000 || received == MODEL_SIZE {
            last = received;
            let _ = app.emit(
                "tts-download",
                Progress {
                    received,
                    total: MODEL_SIZE,
                },
            );
        }
    }
    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);
    let digest: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if received != MODEL_SIZE || digest != MODEL_SHA256 {
        let _ = std::fs::remove_file(&partial);
        return Err("The voice model didn't download correctly. Try again.".into());
    }
    std::fs::rename(&partial, &path).map_err(|e| e.to_string())
}

#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
type Model = ort::session::Session;
/// ONNX Runtime has no Intel Mac build, so natural voices aren't available there.
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
type Model = ();
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
const NO_NATIVE: &str =
    "Natural voices need a Mac with Apple silicon. Read aloud uses the system voice instead.";

/// The loaded model, kept for the life of the app once read aloud is used.
#[derive(Default)]
pub struct TtsState(std::sync::Arc<std::sync::Mutex<Option<Model>>>);

#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
fn session(path: &std::path::Path) -> Result<ort::session::Session> {
    let env = ort::init()
        .with_name("ditto-voice")
        .build()
        .map_err(|e| e.to_string())?;
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get().min(8));
    ort::session::Session::builder(&env)
        .and_then(|b| b.with_intra_threads(threads).map_err(Into::into))
        .and_then(|mut b| b.commit_from_file(path))
        .map_err(|e| format!("Could not load the voice model: {e}"))
}

/// Speaks phoneme tokens with a voice style (256 floats); returns little-endian f32 samples.
#[tauri::command]
pub async fn tts_speak(
    app: AppHandle,
    state: tauri::State<'_, TtsState>,
    tokens: Vec<i64>,
    style: Vec<f32>,
    speed: f32,
) -> Result<tauri::ipc::Response> {
    if style.len() != 256 || tokens.is_empty() || tokens.len() > 512 {
        return Err("Invalid speech input.".into());
    }
    let path = model_path(&app)?;
    if !ready(&path) {
        return Err("The voice model isn't downloaded.".into());
    }
    let shared = state.0.clone();
    tokio::task::spawn_blocking(move || speak(shared, &path, tokens, style, speed))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
fn speak(
    _: std::sync::Arc<std::sync::Mutex<Option<Model>>>,
    _: &std::path::Path,
    _: Vec<i64>,
    _: Vec<f32>,
    _: f32,
) -> Result<tauri::ipc::Response> {
    Err(NO_NATIVE.into())
}

#[cfg(not(all(target_os = "macos", target_arch = "x86_64")))]
fn speak(
    shared: std::sync::Arc<std::sync::Mutex<Option<Model>>>,
    path: &std::path::Path,
    tokens: Vec<i64>,
    style: Vec<f32>,
    speed: f32,
) -> Result<tauri::ipc::Response> {
    {
        let mut guard = shared
            .lock()
            .map_err(|_| "Voice engine is busy.".to_string())?;
        if guard.is_none() {
            *guard = Some(session(path)?);
        }
        let model = guard.as_mut().unwrap();
        let n = tokens.len();
        let inputs = ort::inputs![
            "input_ids" => ort::value::Tensor::from_array(([1usize, n], tokens)).map_err(|e| e.to_string())?,
            "style" => ort::value::Tensor::from_array(([1usize, 256], style)).map_err(|e| e.to_string())?,
            "speed" => ort::value::Tensor::from_array(([1usize], vec![speed.clamp(0.5, 2.0)])).map_err(|e| e.to_string())?,
        ];
        let outputs = model.run(inputs).map_err(|e| e.to_string())?;
        let (_, samples) = outputs["waveform"]
            .try_extract_tensor::<f32>()
            .map_err(|e| e.to_string())?;
        Ok(tauri::ipc::Response::new(
            samples
                .iter()
                .flat_map(|s| s.to_le_bytes())
                .collect::<Vec<u8>>(),
        ))
    }
}

/// Removes the downloaded model.
#[tauri::command]
pub fn delete_tts_model(app: AppHandle, state: tauri::State<'_, TtsState>) -> Result<()> {
    if let Ok(mut guard) = state.0.lock() {
        *guard = None;
    }
    let path = model_path(&app)?;
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_complete_model_counts_as_ready() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("m.onnx");
        assert!(!ready(&path));
        std::fs::write(&path, b"short").unwrap();
        assert!(!ready(&path));
        std::fs::File::create(&path)
            .unwrap()
            .set_len(MODEL_SIZE)
            .unwrap();
        assert!(ready(&path));
    }
}

#[cfg(all(test, not(all(target_os = "macos", target_arch = "x86_64"))))]
mod model_tests {
    /// Runs the real model when DITTO_TTS_MODEL points at it: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn the_model_speaks_faster_than_real_time() {
        let Ok(path) = std::env::var("DITTO_TTS_MODEL") else {
            return;
        };
        let mut model = super::session(std::path::Path::new(&path)).unwrap();
        let tokens: Vec<i64> = std::iter::once(0)
            .chain((0..120).map(|i| 16 + (i * 7) % 140))
            .chain(std::iter::once(0))
            .collect();
        let n = tokens.len();
        let start = std::time::Instant::now();
        let outputs = model
            .run(ort::inputs![
                "input_ids" => ort::value::Tensor::from_array(([1usize, n], tokens)).unwrap(),
                "style" => ort::value::Tensor::from_array(([1usize, 256], vec![0.1f32; 256])).unwrap(),
                "speed" => ort::value::Tensor::from_array(([1usize], vec![1f32])).unwrap(),
            ])
            .unwrap();
        let (_, samples) = outputs["waveform"].try_extract_tensor::<f32>().unwrap();
        let audio = samples.len() as f64 / 24_000.0;
        let took = start.elapsed().as_secs_f64();
        eprintln!("{audio:.2}s of audio in {took:.2}s");
        assert!(audio > 1.0 && took < audio);
    }
}

#[cfg(all(test, not(all(target_os = "macos", target_arch = "x86_64"))))]
mod reference_tests {
    /// Same tokens and style as kokoro-js → the same speech, give or take the
    /// duration rounding of a different ONNX Runtime build.
    #[test]
    #[ignore]
    fn matches_the_reference_implementation() {
        let (Ok(model), Ok(input)) = (
            std::env::var("DITTO_TTS_MODEL"),
            std::env::var("DITTO_TTS_REF"),
        ) else {
            return;
        };
        let r: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(input).unwrap()).unwrap();
        let tokens: Vec<i64> = serde_json::from_value(r["tokens"].clone()).unwrap();
        let style: Vec<f32> = serde_json::from_value(r["style"].clone()).unwrap();
        let mut s = super::session(std::path::Path::new(&model)).unwrap();
        let n = tokens.len();
        let out = s
            .run(ort::inputs![
                "input_ids" => ort::value::Tensor::from_array(([1usize, n], tokens)).unwrap(),
                "style" => ort::value::Tensor::from_array(([1usize, 256], style)).unwrap(),
                "speed" => ort::value::Tensor::from_array(([1usize], vec![1f32])).unwrap(),
            ])
            .unwrap();
        let (_, samples) = out["waveform"].try_extract_tensor::<f32>().unwrap();
        eprintln!("rust {} vs reference {}", samples.len(), r["samples"]);
        let expected = r["samples"].as_f64().unwrap();
        assert!((samples.len() as f64 - expected).abs() / expected < 0.03);
    }

    /// Writes speech for kokoro-js tokens and style to a WAV file, to listen to
    /// or transcribe: `DITTO_TTS_MODEL=… DITTO_TTS_REF=in.json DITTO_TTS_WAV=out.wav`.
    #[test]
    #[ignore]
    fn writes_speech_to_a_wav_file() {
        let (Ok(model), Ok(input), Ok(wav)) = (
            std::env::var("DITTO_TTS_MODEL"),
            std::env::var("DITTO_TTS_REF"),
            std::env::var("DITTO_TTS_WAV"),
        ) else {
            return;
        };
        let r: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(input).unwrap()).unwrap();
        let tokens: Vec<i64> = serde_json::from_value(r["tokens"].clone()).unwrap();
        let style: Vec<f32> = serde_json::from_value(r["style"].clone()).unwrap();
        let mut s = super::session(std::path::Path::new(&model)).unwrap();
        let n = tokens.len();
        let out = s
            .run(ort::inputs![
                "input_ids" => ort::value::Tensor::from_array(([1usize, n], tokens)).unwrap(),
                "style" => ort::value::Tensor::from_array(([1usize, 256], style)).unwrap(),
                "speed" => ort::value::Tensor::from_array(([1usize], vec![1f32])).unwrap(),
            ])
            .unwrap();
        let (_, samples) = out["waveform"].try_extract_tensor::<f32>().unwrap();
        let pcm: Vec<u8> = samples
            .iter()
            .flat_map(|v| ((v.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes())
            .collect();
        let mut file = Vec::with_capacity(44 + pcm.len());
        file.extend_from_slice(b"RIFF");
        file.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
        file.extend_from_slice(b"WAVEfmt ");
        for v in [16u32, 1 | (1 << 16), 24_000, 48_000, 2 | (16 << 16)] {
            file.extend_from_slice(&v.to_le_bytes());
        }
        file.extend_from_slice(b"data");
        file.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
        file.extend_from_slice(&pcm);
        std::fs::write(&wav, file).unwrap();
        eprintln!("{:.2}s of speech", samples.len() as f64 / 24_000.0);
    }
}
