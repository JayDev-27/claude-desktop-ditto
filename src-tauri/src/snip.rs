//! Windows "Take a screenshot": the Snipping Tool's region picker
//! (`ms-screenclip:`), like macOS's `screencapture -i`. The snip arrives on the
//! clipboard as a bitmap, which is turned into a PNG here. When the Snipping
//! Tool isn't installed the caller falls back to capturing the whole screen.
//!
//! The bitmap conversion and the wait logic are plain Rust and tested on every
//! platform; only the clipboard and process calls are Windows-only.

/// Captures over 3 MiB are scaled to fit 2000 px, like `sips -Z 2000` on macOS.
const MAX_BYTES: usize = 3 * 1024 * 1024;
const MAX_SIDE: usize = 2000;
/// Larger bitmaps than this are refused rather than converted.
const MAX_PIXELS: usize = 120_000_000;

const BI_RGB: u32 = 0;
const BI_BITFIELDS: u32 = 3;
const BI_ALPHABITFIELDS: u32 = 6;

fn u16_at(d: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(d.get(at..at + 2)?.try_into().ok()?))
}
fn u32_at(d: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(d.get(at..at + 4)?.try_into().ok()?))
}

/// One colour channel of a pixel, scaled to 8 bits.
fn channel(px: u32, mask: u32) -> u8 {
    if mask == 0 {
        return 0;
    }
    let shift = mask.trailing_zeros();
    let bits = (mask >> shift).count_ones();
    let v = (px & mask) >> shift;
    if bits >= 8 {
        (v >> (bits - 8)) as u8
    } else {
        ((v * 255) / ((1 << bits) - 1)) as u8
    }
}

/// An RGB image from a packed DIB (CF_DIB or CF_DIBV5): a BITMAPINFOHEADER,
/// BITMAPV4HEADER or BITMAPV5HEADER followed by the pixels. 24- and 32-bit
/// bitmaps, bottom-up or top-down, with or without colour masks.
pub fn decode_dib(d: &[u8]) -> Result<(usize, usize, Vec<u8>), String> {
    let bad = || "The clipboard image couldn't be read.".to_string();
    let header = u32_at(d, 0).ok_or_else(bad)? as usize;
    if header < 40 || header > d.len() {
        return Err(bad());
    }
    let width = u32_at(d, 4).ok_or_else(bad)? as i32;
    let height = u32_at(d, 8).ok_or_else(bad)? as i32;
    let bpp = u16_at(d, 14).ok_or_else(bad)? as usize;
    let compression = u32_at(d, 16).ok_or_else(bad)?;
    let colours_used = u32_at(d, 32).ok_or_else(bad)? as usize;
    if width <= 0 || height == 0 || height == i32::MIN {
        return Err(bad());
    }
    let (w, h) = (width as usize, height.unsigned_abs() as usize);
    if w.saturating_mul(h) > MAX_PIXELS {
        return Err("The screenshot is too large.".into());
    }
    let top_down = height < 0;
    let mut offset = header;
    let (r_mask, g_mask, b_mask) = match (compression, bpp) {
        (BI_RGB, 24 | 32) => (0x00ff_0000, 0x0000_ff00, 0x0000_00ff),
        (BI_BITFIELDS | BI_ALPHABITFIELDS, 32) => {
            // V4/V5 headers carry the masks; a plain header is followed by them.
            let at = if header >= 52 { 40 } else { header };
            if header < 52 {
                offset += if compression == BI_ALPHABITFIELDS { 16 } else { 12 };
            }
            (
                u32_at(d, at).ok_or_else(bad)?,
                u32_at(d, at + 4).ok_or_else(bad)?,
                u32_at(d, at + 8).ok_or_else(bad)?,
            )
        }
        _ => {
            return Err(format!(
                "The clipboard image uses an unsupported format ({bpp}-bit, compression {compression})."
            ))
        }
    };
    // An optional colour table can sit before the pixels even in 24/32-bit bitmaps.
    offset += colours_used.min(256) * 4;
    let stride = (w * bpp).div_ceil(32) * 4;
    let end = stride
        .checked_mul(h)
        .and_then(|n| n.checked_add(offset))
        .ok_or_else(bad)?;
    if end > d.len() {
        return Err(bad());
    }
    let mut rgb = Vec::with_capacity(w * h * 3);
    for y in 0..h {
        let row = if top_down { y } else { h - 1 - y };
        let line = &d[offset + row * stride..][..stride];
        for x in 0..w {
            if bpp == 24 {
                let p = &line[x * 3..x * 3 + 3];
                rgb.extend_from_slice(&[p[2], p[1], p[0]]);
            } else {
                let px = u32::from_le_bytes(line[x * 4..x * 4 + 4].try_into().unwrap());
                rgb.extend_from_slice(&[
                    channel(px, r_mask),
                    channel(px, g_mask),
                    channel(px, b_mask),
                ]);
            }
        }
    }
    Ok((w, h, rgb))
}

/// Averages each block of pixels so the longer side is at most `max`.
pub fn downscale(rgb: &[u8], w: usize, h: usize, max: usize) -> (Vec<u8>, usize, usize) {
    if w.max(h) <= max {
        return (rgb.to_vec(), w, h);
    }
    let scale = max as f64 / w.max(h) as f64;
    let nw = ((w as f64 * scale).round() as usize).clamp(1, max);
    let nh = ((h as f64 * scale).round() as usize).clamp(1, max);
    let mut out = Vec::with_capacity(nw * nh * 3);
    for dy in 0..nh {
        let (y0, y1) = (dy * h / nh, ((dy + 1) * h / nh).max(dy * h / nh + 1));
        for dx in 0..nw {
            let (x0, x1) = (dx * w / nw, ((dx + 1) * w / nw).max(dx * w / nw + 1));
            let mut sum = [0u64; 3];
            for y in y0..y1 {
                for x in x0..x1 {
                    let p = (y * w + x) * 3;
                    for c in 0..3 {
                        sum[c] += rgb[p + c] as u64;
                    }
                }
            }
            let n = ((y1 - y0) * (x1 - x0)) as u64;
            out.extend(sum.iter().map(|s| ((s + n / 2) / n) as u8));
        }
    }
    (out, nw, nh)
}

fn encode_png(rgb: &[u8], w: usize, h: usize) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, w as u32, h as u32);
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(|e| e.to_string())?;
    writer.write_image_data(rgb).map_err(|e| e.to_string())?;
    writer.finish().map_err(|e| e.to_string())?;
    Ok(out)
}

/// A PNG of a clipboard bitmap, scaled down when it would be over 3 MiB.
pub fn dib_to_png(dib: &[u8]) -> Result<Vec<u8>, String> {
    let (w, h, rgb) = decode_dib(dib)?;
    let png = encode_png(&rgb, w, h)?;
    if png.len() <= MAX_BYTES || w.max(h) <= MAX_SIDE {
        return Ok(png);
    }
    let (small, sw, sh) = downscale(&rgb, w, h, MAX_SIDE);
    encode_png(&small, sw, sh)
}

/// What to do after one look at the clipboard and the screen.
#[derive(Debug, PartialEq, Eq)]
pub enum Step {
    Wait,
    Image,
    Cancelled,
    TimedOut,
}

/// Waiting for a snip. The picker is "armed" once its overlay has been in
/// front; if it goes away and no image follows shortly after, Esc was pressed.
#[derive(Default)]
pub struct Watch {
    armed: bool,
    left_at: Option<u64>,
}

impl Watch {
    /// Snipping Tool copies the image just after its overlay closes.
    pub const GRACE_MS: u64 = 2_000;
    /// Ditto stays hidden while it waits, so it gives up after a minute.
    pub const TIMEOUT_MS: u64 = 60_000;

    pub fn observe(
        &mut self,
        elapsed_ms: u64,
        overlay_in_front: bool,
        image_ready: bool,
        user_cancelled: bool,
    ) -> Step {
        if image_ready {
            return Step::Image;
        }
        if user_cancelled {
            return Step::Cancelled;
        }
        if overlay_in_front {
            self.armed = true;
            self.left_at = None;
        } else if self.armed {
            let left = *self.left_at.get_or_insert(elapsed_ms);
            if elapsed_ms.saturating_sub(left) >= Self::GRACE_MS {
                return Step::Cancelled;
            }
        }
        if elapsed_ms >= Self::TIMEOUT_MS {
            return Step::TimedOut;
        }
        Step::Wait
    }
}

/// Processes that draw the snipping overlay: Snip & Sketch on Windows 10,
/// Snipping Tool on Windows 11.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn is_overlay(exe: &str) -> bool {
    matches!(
        exe,
        "screenclippinghost.exe" | "snippingtool.exe" | "screensketch.exe"
    )
}

#[cfg(target_os = "windows")]
pub enum Outcome {
    Png(Vec<u8>),
    Cancelled,
    /// No Snipping Tool: the caller captures the whole screen instead.
    Unavailable,
}

/// The bitmap on the clipboard: `Err` when another app has it open (try again),
/// `Ok(None)` when it holds something that isn't an image.
#[cfg(target_os = "windows")]
fn clipboard_dib() -> Result<Option<Vec<u8>>, ()> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard,
    };
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    use windows::Win32::System::Ole::{CF_DIB, CF_DIBV5};

    let format = [CF_DIBV5, CF_DIB]
        .into_iter()
        .map(|f| f.0 as u32)
        .find(|&f| unsafe { IsClipboardFormatAvailable(f) }.is_ok());
    let Some(format) = format else {
        return Ok(None);
    };
    unsafe { OpenClipboard(None) }.map_err(|_| ())?;
    let bytes = (|| {
        let handle = unsafe { GetClipboardData(format) }.ok()?;
        let global = HGLOBAL(handle.0);
        let ptr = unsafe { GlobalLock(global) };
        if ptr.is_null() {
            return None;
        }
        let len = unsafe { GlobalSize(global) };
        let copy = unsafe { std::slice::from_raw_parts(ptr as *const u8, len) }.to_vec();
        let _ = unsafe { GlobalUnlock(global) };
        Some(copy)
    })();
    let _ = unsafe { CloseClipboard() };
    Ok(bytes)
}

#[cfg(target_os = "windows")]
fn overlay_in_front() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let hwnd = unsafe { GetForegroundWindow() };
    !hwnd.is_invalid() && crate::win::window_exe(hwnd).is_some_and(|exe| is_overlay(&exe))
}

/// Opens the Snipping Tool's region picker and waits for the snip to reach the
/// clipboard. Blocks; `cancelled` is polled so Ditto can stop waiting when its
/// window comes back.
#[cfg(target_os = "windows")]
pub fn region(cancelled: impl Fn() -> bool) -> Result<Outcome, String> {
    use std::time::{Duration, Instant};
    use windows::Win32::System::DataExchange::GetClipboardSequenceNumber;

    // Let Ditto's window finish hiding: the overlay freezes the screen as it opens.
    std::thread::sleep(Duration::from_millis(250));
    let mut seen = unsafe { GetClipboardSequenceNumber() };
    if crate::win::shell_open("ms-screenclip:").is_err() {
        return Ok(Outcome::Unavailable);
    }
    let start = Instant::now();
    let mut watch = Watch::default();
    loop {
        std::thread::sleep(Duration::from_millis(100));
        let mut image = None;
        let now = unsafe { GetClipboardSequenceNumber() };
        if now != seen {
            match clipboard_dib() {
                // Something else is reading the clipboard: look again next time.
                Err(()) => {}
                Ok(found) => {
                    seen = now;
                    image = found;
                }
            }
        }
        let elapsed = start.elapsed().as_millis() as u64;
        match watch.observe(elapsed, overlay_in_front(), image.is_some(), cancelled()) {
            Step::Wait => {}
            Step::Image => return dib_to_png(&image.unwrap_or_default()).map(Outcome::Png),
            Step::Cancelled => return Ok(Outcome::Cancelled),
            Step::TimedOut => {
                return Err(
                    "No screenshot came back from the Snipping Tool within a minute.".into(),
                )
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A packed DIB with a 40-byte (or larger) header and the given rows.
    fn dib(
        header: usize,
        w: i32,
        h: i32,
        bpp: u16,
        compression: u32,
        extra: &[u8],
        rows: &[u8],
    ) -> Vec<u8> {
        let mut d = vec![0u8; header];
        d[0..4].copy_from_slice(&(header as u32).to_le_bytes());
        d[4..8].copy_from_slice(&w.to_le_bytes());
        d[8..12].copy_from_slice(&h.to_le_bytes());
        d[12..14].copy_from_slice(&1u16.to_le_bytes());
        d[14..16].copy_from_slice(&bpp.to_le_bytes());
        d[16..20].copy_from_slice(&compression.to_le_bytes());
        d.extend_from_slice(extra);
        d.extend_from_slice(rows);
        d
    }

    #[test]
    fn bottom_up_24_bit_rows_are_padded_and_flipped() {
        // 2×2, BGR, each 6-byte row padded to 8. Bottom row first.
        let rows = [
            0, 0, 255, 0, 255, 0, 0, 0, // bottom: red, green
            255, 0, 0, 255, 255, 255, 0, 0, // top: blue, white
        ];
        let (w, h, rgb) = decode_dib(&dib(40, 2, 2, 24, BI_RGB, &[], &rows)).unwrap();
        assert_eq!((w, h), (2, 2));
        assert_eq!(rgb, [0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0]);
    }

    #[test]
    fn top_down_32_bit_with_masks_after_the_header() {
        let masks: Vec<u8> = [0x00ff_0000u32, 0x0000_ff00, 0x0000_00ff]
            .iter()
            .flat_map(|m| m.to_le_bytes())
            .collect();
        let rows = [10, 20, 30, 0, 40, 50, 60, 0];
        let (w, h, rgb) = decode_dib(&dib(40, 2, -1, 32, BI_BITFIELDS, &masks, &rows)).unwrap();
        assert_eq!((w, h), (2, 1));
        assert_eq!(rgb, [30, 20, 10, 60, 50, 40]);
    }

    #[test]
    fn v5_header_carries_its_own_masks() {
        // CF_DIBV5: a 124-byte header with RGBA masks inside, alpha ignored.
        let mut d = dib(124, 1, 1, 32, BI_BITFIELDS, &[], &[0x11, 0x22, 0x33, 0x80]);
        for (i, m) in [0x00ff_0000u32, 0x0000_ff00, 0x0000_00ff, 0xff00_0000]
            .iter()
            .enumerate()
        {
            d[40 + i * 4..44 + i * 4].copy_from_slice(&m.to_le_bytes());
        }
        assert_eq!(decode_dib(&d).unwrap().2, [0x33, 0x22, 0x11]);
    }

    #[test]
    fn five_bit_channels_scale_to_eight() {
        assert_eq!(channel(0b11111 << 10, 0b11111 << 10), 255);
        assert_eq!(channel(0, 0b11111), 0);
        assert_eq!(channel(0xabcd, 0), 0);
    }

    #[test]
    fn bad_bitmaps_are_errors_not_panics() {
        assert!(decode_dib(&[]).is_err());
        assert!(decode_dib(&[40, 0, 0]).is_err());
        // Pixels missing.
        assert!(decode_dib(&dib(40, 4, 4, 24, BI_RGB, &[], &[0; 8])).is_err());
        // Compressed and paletted bitmaps aren't screenshots.
        assert!(decode_dib(&dib(40, 1, 1, 8, BI_RGB, &[], &[0; 4])).is_err());
        assert!(decode_dib(&dib(40, 1, 1, 24, 1, &[], &[0; 4])).is_err());
        assert!(decode_dib(&dib(40, 0, 1, 24, BI_RGB, &[], &[0; 4])).is_err());
        assert!(decode_dib(&dib(40, 1, i32::MIN, 24, BI_RGB, &[], &[0; 4])).is_err());
        assert!(decode_dib(&dib(40, 50_000, 50_000, 24, BI_RGB, &[], &[])).is_err());
    }

    #[test]
    fn png_round_trips() {
        let rows = [1, 2, 3, 4, 5, 6, 0, 0];
        let png = dib_to_png(&dib(40, 2, 1, 24, BI_RGB, &[], &rows)).unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        let mut reader = png::Decoder::new(std::io::Cursor::new(png))
            .read_info()
            .unwrap();
        let mut buf = vec![0; reader.output_buffer_size().unwrap()];
        let info = reader.next_frame(&mut buf).unwrap();
        assert_eq!((info.width, info.height), (2, 1));
        assert_eq!(&buf[..info.buffer_size()], [3, 2, 1, 6, 5, 4]);
    }

    #[test]
    fn downscale_averages_blocks_and_keeps_the_shape() {
        // 4×2: left half black, right half white → 2×1 at max 2.
        let mut rgb = Vec::new();
        for _ in 0..2 {
            rgb.extend([0; 6]);
            rgb.extend([255; 6]);
        }
        let (out, w, h) = downscale(&rgb, 4, 2, 2);
        assert_eq!((w, h), (2, 1));
        assert_eq!(out, [0, 0, 0, 255, 255, 255]);
        let (same, w, h) = downscale(&rgb, 4, 2, 10);
        assert_eq!((w, h, same), (4, 2, rgb.clone()));
        let (_, w, h) = downscale(&vec![0; 5000 * 10 * 3], 5000, 10, 2000);
        assert_eq!((w, h), (2000, 4));
    }

    #[test]
    fn watch_returns_the_image_or_notices_esc() {
        let mut w = Watch::default();
        assert_eq!(w.observe(100, false, false, false), Step::Wait);
        assert_eq!(w.observe(300, true, false, false), Step::Wait);
        // The overlay closes; the image follows within the grace period.
        assert_eq!(w.observe(5_000, false, false, false), Step::Wait);
        assert_eq!(w.observe(5_500, false, true, false), Step::Image);

        // Esc: the overlay closes and nothing is copied.
        let mut w = Watch::default();
        w.observe(300, true, false, false);
        assert_eq!(w.observe(1_000, false, false, false), Step::Wait);
        assert_eq!(w.observe(2_999, false, false, false), Step::Wait);
        assert_eq!(w.observe(3_000, false, false, false), Step::Cancelled);

        // Coming back to the overlay resets the grace period.
        let mut w = Watch::default();
        w.observe(0, true, false, false);
        w.observe(1_000, false, false, false);
        w.observe(2_000, true, false, false);
        assert_eq!(w.observe(3_500, false, false, false), Step::Wait);
    }

    #[test]
    fn watch_stops_when_ditto_returns_or_time_runs_out() {
        let mut w = Watch::default();
        assert_eq!(w.observe(500, false, false, true), Step::Cancelled);
        // Never saw the overlay: only the timeout ends the wait.
        let mut w = Watch::default();
        assert_eq!(w.observe(59_999, false, false, false), Step::Wait);
        assert_eq!(
            w.observe(Watch::TIMEOUT_MS, false, false, false),
            Step::TimedOut
        );
        assert!(is_overlay("snippingtool.exe") && is_overlay("screenclippinghost.exe"));
        assert!(!is_overlay("explorer.exe"));
    }
}
