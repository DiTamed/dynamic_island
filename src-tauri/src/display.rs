// Phase 10: xem trước màn hình real-time + chuyển chế độ chiếu (Win+P) + Cast
use serde::Serialize;
use std::io::Cursor;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{Emitter, LogicalPosition, Manager, WebviewUrl, WebviewWindowBuilder};

// Mỗi lần start/stop tăng số này; luồng chụp cũ thấy số đổi thì tự dừng
static GEN: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize)]
pub struct DisplayInfo {
    index: usize,
    w: u32,
    h: u32,
    primary: bool,
}

#[tauri::command]
pub async fn list_displays() -> Result<Vec<DisplayInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let all = scrap::Display::all().map_err(|e| e.to_string())?;
        let p = scrap::Display::primary().ok().map(|d| (d.width(), d.height()));
        let mut marked = false;
        Ok(all
            .iter()
            .enumerate()
            .map(|(i, d)| {
                let is_p = !marked && Some((d.width(), d.height())) == p;
                if is_p { marked = true; }
                DisplayInfo { index: i, w: d.width() as u32, h: d.height() as u32, primary: is_p }
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

// BGRA (DXGI) -> thu nhỏ nearest -> JPEG
fn encode_bgra(frame: &[u8], w: usize, h: usize, width: u32) -> Result<Vec<u8>, String> {
    let stride = frame.len() / h;
    let tw = (width as usize).clamp(160, 1280).min(w);
    let th = (h * tw / w).max(1);
    let mut rgb = Vec::with_capacity(tw * th * 3);
    for y in 0..th {
        let row = &frame[(y * h / th) * stride..];
        for x in 0..tw {
            let i = (x * w / tw) * 4;
            rgb.extend_from_slice(&[row[i + 2], row[i + 1], row[i]]);
        }
    }
    let img = image::RgbImage::from_raw(tw as u32, th as u32, rgb).ok_or("ảnh lỗi")?;
    let mut buf = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(Cursor::new(&mut buf), 60)
        .encode_image(&img)
        .map_err(|e| e.to_string())?;
    Ok(buf)
}

fn grab_one(m: &xcap::Monitor, width: u32) -> Result<Vec<u8>, String> {
    let shot = m.capture_image().map_err(|e| e.to_string())?;
    let (w, h) = (shot.width(), shot.height());
    let img = image::RgbaImage::from_raw(w, h, shot.into_raw()).ok_or("ảnh lỗi")?;
    let tw = width.clamp(160, 1280);
    let th = ((h as f32) * (tw as f32) / (w as f32)).max(1.0) as u32;
    // Nearest nhanh hơn nhiều so với Triangle, đủ đẹp cho bản xem trước
    let small = image::imageops::resize(&img, tw, th, image::imageops::FilterType::Nearest);
    let rgb = image::DynamicImage::ImageRgba8(small).to_rgb8();
    let mut buf = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(Cursor::new(&mut buf), 60)
        .encode_image(&rgb)
        .map_err(|e| e.to_string())?;
    Ok(buf)
}

/// Bắt đầu đẩy khung hình liên tục (DXGI Desktop Duplication, tới 120 fps).
/// Nếu DXGI không dùng được thì tự lùi về xcap (chậm hơn).
#[tauri::command]
pub fn start_stream(
    app: tauri::AppHandle,
    index: usize,
    width: u32,
    fps: u32,
    on_frame: Channel<InvokeResponseBody>,
) {
    let me = GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let frame_t = Duration::from_micros(1_000_000 / fps.clamp(1, 120) as u64);
    std::thread::spawn(move || {
        let alive = || GEN.load(Ordering::SeqCst) == me && app.get_webview_window("display").is_some();
        let fail = |msg: String| {
            eprintln!("[display] {msg}");
            let _ = app.emit_to("display", "display-error", msg);
        };
        let mut last = Instant::now() - frame_t;
        let mut fallback: Option<xcap::Monitor> = None;
        let mut use_xcap = false;

        'outer: while alive() {
            // --- DXGI ---
            if !use_xcap {
                let cap = scrap::Display::all()
                    .map_err(|e| e.to_string())
                    .and_then(|v| v.into_iter().nth(index).ok_or_else(|| format!("không có màn hình số {}", index + 1)))
                    .and_then(|d| scrap::Capturer::new(d).map_err(|e| e.to_string()));
                let mut cap = match cap {
                    Ok(c) => c,
                    Err(e) => {
                        fail(format!("DXGI: {e} (dùng cách chụp dự phòng)"));
                        use_xcap = true;
                        continue;
                    }
                };
                let (w, h) = (cap.width(), cap.height());
                while alive() {
                    match cap.frame() {
                        Ok(fr) => {
                            if last.elapsed() < frame_t {
                                std::thread::sleep(Duration::from_millis(1));
                                continue;
                            }
                            last = Instant::now();
                            match encode_bgra(&fr, w, h, width) {
                                Ok(b) => {
                                    if on_frame.send(InvokeResponseBody::Raw(b)).is_err() {
                                        break 'outer;
                                    }
                                }
                                Err(e) => fail(e),
                            }
                        }
                        Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                            std::thread::sleep(Duration::from_millis(1)); // chưa có khung mới
                        }
                        Err(e) => {
                            fail(format!("DXGI: {e}"));
                            std::thread::sleep(Duration::from_millis(500));
                            continue 'outer; // tạo lại capturer (đổi chế độ màn hình...)
                        }
                    }
                }
                continue;
            }

            // --- xcap dự phòng ---
            if fallback.is_none() {
                fallback = xcap::Monitor::all().ok().and_then(|mut v| {
                    if index < v.len() { Some(v.swap_remove(index)) } else { None }
                });
            }
            let t = Instant::now();
            match fallback.as_ref().map(|m| grab_one(m, width)) {
                Some(Ok(b)) => {
                    if on_frame.send(InvokeResponseBody::Raw(b)).is_err() {
                        break;
                    }
                }
                other => {
                    fail(match other {
                        Some(Err(e)) => e,
                        _ => format!("không tìm thấy màn hình số {}", index + 1),
                    });
                    fallback = None;
                    std::thread::sleep(Duration::from_millis(700));
                }
            }
            if let Some(rest) = frame_t.checked_sub(t.elapsed()) {
                std::thread::sleep(rest);
            }
        }
    });
}

#[tauri::command]
pub fn stop_stream() {
    GEN.fetch_add(1, Ordering::SeqCst);
}

/// Mở (hoặc đưa lên trước) cửa sổ card xem trước màn hình
#[tauri::command]
pub async fn open_display_card(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("display") {
        let _ = w.set_focus();
        return Ok(());
    }
    let w = WebviewWindowBuilder::new(&app, "display", WebviewUrl::App("index.html?view=display".into()))
        .title("Display")
        .inner_size(520.0, 340.0)
        .min_inner_size(300.0, 200.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true)
        .shadow(false)
        .build()
        .map_err(|e| e.to_string())?;
    if let Ok(Some(m)) = app.primary_monitor() {
        let sc = m.scale_factor();
        let x = (m.position().x as f64 + m.size().width as f64) / sc - 520.0 - 12.0;
        let _ = w.set_position(LogicalPosition::new(x, 180.0));
    }
    Ok(())
}

#[tauri::command]
pub fn close_display_card(app: tauri::AppHandle) {
    GEN.fetch_add(1, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("display") {
        let _ = w.close();
    }
}

/// internal = chỉ màn hình chính, clone = nhân đôi, extend = mở rộng, external = chỉ màn hình phụ
#[tauri::command]
pub fn project_mode(mode: String) -> Result<(), String> {
    let arg = match mode.as_str() {
        "internal" => "/internal",
        "clone" => "/clone",
        "extend" => "/extend",
        "external" => "/external",
        _ => return Err("chế độ không hợp lệ".into()),
    };
    Command::new("DisplaySwitch.exe")
        .arg(arg)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_cast() -> Result<(), String> {
    Command::new("explorer.exe")
        .arg("ms-settings-connectabledevices:devicediscovery")
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}