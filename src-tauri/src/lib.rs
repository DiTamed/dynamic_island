use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use sysinfo::System;
use tauri::{Manager, State};

mod convert;
mod dev;
mod display;
mod extras;
mod pdf_tools;
mod shelf;
mod shell;
mod spotlight;

struct SysState(Mutex<System>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Stats {
    cpu: f32,
    ram: f32,
    ram_used_gb: f32,
    ram_total_gb: f32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Battery {
    percent: Option<u8>,
    charging: bool,
    has_battery: bool,
}

#[tauri::command]
fn get_stats(state: State<SysState>) -> Stats {
    let mut sys = state.0.lock().unwrap_or_else(|e| e.into_inner());
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    let used = sys.used_memory() as f64;
    let total = sys.total_memory() as f64;
    let gb = 1024.0 * 1024.0 * 1024.0;
    Stats {
        cpu: sys.global_cpu_usage(),
        ram: if total > 0.0 {
            (used / total * 100.0) as f32
        } else {
            0.0
        },
        ram_used_gb: (used / gb) as f32,
        ram_total_gb: (total / gb) as f32,
    }
}

#[tauri::command]
fn get_battery() -> Battery {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    let mut s = SYSTEM_POWER_STATUS::default();
    let ok = unsafe { GetSystemPowerStatus(&mut s).is_ok() };
    if !ok {
        return Battery {
            percent: None,
            charging: false,
            has_battery: false,
        };
    }
    // BatteryFlag: 128 = không có pin, 255 = không rõ, bit 8 = đang sạc
    let has_battery = s.BatteryFlag != 128 && s.BatteryFlag != 255;
    Battery {
        percent: if s.BatteryLifePercent <= 100 {
            Some(s.BatteryLifePercent)
        } else {
            None
        },
        charging: (s.BatteryFlag & 8) != 0 || s.ACLineStatus == 1,
        has_battery,
    }
}

#[derive(Serialize)]
struct Volume {
    level: f32, // 0..100
    muted: bool,
}

fn endpoint() -> windows::core::Result<windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume>
{
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender,
    };
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
    };

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
        device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
    }
}

#[tauri::command]
fn get_volume() -> Result<Volume, String> {
    let ep = endpoint().map_err(|e| e.to_string())?;
    unsafe {
        let level = ep.GetMasterVolumeLevelScalar().map_err(|e| e.to_string())?;
        let muted = ep.GetMute().map_err(|e| e.to_string())?.as_bool();
        Ok(Volume {
            level: level * 100.0,
            muted,
        })
    }
}

#[tauri::command]
fn set_volume(level: f32) -> Result<(), String> {
    let ep = endpoint().map_err(|e| e.to_string())?;
    unsafe {
        ep.SetMasterVolumeLevelScalar((level / 100.0).clamp(0.0, 1.0), std::ptr::null())
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn set_mute(muted: bool) -> Result<(), String> {
    let ep = endpoint().map_err(|e| e.to_string())?;
    unsafe {
        ep.SetMute(muted, std::ptr::null())
            .map_err(|e| e.to_string())
    }
}

#[derive(Serialize)]
struct Toast {
    id: u32,
    app: String,
    title: String,
    body: String,
}

#[tauri::command]
async fn notif_access() -> Result<String, String> {
    use windows::UI::Notifications::Management::{
        UserNotificationListener, UserNotificationListenerAccessStatus,
    };
    let l = UserNotificationListener::Current().map_err(|e| e.to_string())?;
    let st = l
        .RequestAccessAsync()
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
    Ok(if st == UserNotificationListenerAccessStatus::Allowed {
        "allowed"
    } else if st == UserNotificationListenerAccessStatus::Denied {
        "denied"
    } else {
        "unspecified"
    }
    .into())
}

fn init_com() {
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn read_toasts() -> windows::core::Result<Vec<Toast>> {
    use windows::UI::Notifications::Management::UserNotificationListener;
    use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds};

    init_com();
    let l = UserNotificationListener::Current()?;
    let list = l.GetNotificationsAsync(NotificationKinds::Toast)?.get()?;
    let mut out = Vec::new();

    for n in list {
        let id = match n.Id() {
            Ok(i) => i,
            Err(_) => continue,
        };

        // Tên app: thử DisplayName, không được thì lấy AppUserModelId
        let app = n
            .AppInfo()
            .ok()
            .and_then(|a| {
                a.DisplayInfo()
                    .ok()
                    .and_then(|d| d.DisplayName().ok())
                    .or_else(|| a.AppUserModelId().ok())
            })
            .map(|s| s.to_string())
            .unwrap_or_else(|| "Ứng dụng".to_string());

        // Nội dung: lỗi thì bỏ qua thông báo này, không làm hỏng cả danh sách
        let lines: Vec<String> = (|| -> windows::core::Result<Vec<String>> {
            let binding = n
                .Notification()?
                .Visual()?
                .GetBinding(&KnownNotificationBindings::ToastGeneric()?)?;
            let texts = binding.GetTextElements()?;
            let mut v = Vec::new();
            for i in 0..texts.Size()? {
                v.push(texts.GetAt(i)?.Text()?.to_string());
            }
            Ok(v)
        })()
        .unwrap_or_default();

        if lines.is_empty() {
            continue;
        }

        out.push(Toast {
            id,
            app,
            title: lines.first().cloned().unwrap_or_default(),
            body: lines.iter().skip(1).cloned().collect::<Vec<_>>().join(" "),
        });
    }
    Ok(out)
}

#[tauri::command]
async fn get_notifications() -> Result<Vec<Toast>, String> {
    tauri::async_runtime::spawn_blocking(|| read_toasts().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MediaInfo {
    title: String,
    artist: String,
    album: String,
    playing: bool,
    app: String,
}

fn media_session()
-> windows::core::Result<windows::Media::Control::GlobalSystemMediaTransportControlsSession> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Mgr;
    init_com();
    let mgr = Mgr::RequestAsync()?.get()?;
    mgr.GetCurrentSession()
}

fn read_media() -> windows::core::Result<Option<MediaInfo>> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackStatus as PS;

    let session = match media_session() {
        Ok(s) => s,
        Err(_) => return Ok(None), // không có phiên media nào
    };
    let props = session.TryGetMediaPropertiesAsync()?.get()?;
    let playing = session.GetPlaybackInfo()?.PlaybackStatus()? == PS::Playing;
    let title = props.Title()?.to_string();
    if title.is_empty() {
        return Ok(None);
    }
    Ok(Some(MediaInfo {
        title,
        artist: props.Artist()?.to_string(),
        album: props.AlbumTitle()?.to_string(),
        playing,
        app: session
            .SourceAppUserModelId()
            .map(|s| s.to_string())
            .unwrap_or_default(),
    }))
}

#[tauri::command]
async fn get_media() -> Result<Option<MediaInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| read_media().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

fn read_artwork() -> windows::core::Result<Option<String>> {
    use base64::{Engine, engine::general_purpose::STANDARD};
    use windows::Storage::Streams::DataReader;

    let session = media_session()?;
    let props = session.TryGetMediaPropertiesAsync()?.get()?;
    let thumb = match props.Thumbnail() {
        Ok(t) => t,
        Err(_) => return Ok(None),
    };
    let stream = thumb.OpenReadAsync()?.get()?;
    let size = stream.Size()? as u32;
    if size == 0 {
        return Ok(None);
    }
    let mime = stream.ContentType()?.to_string();
    let input = stream.GetInputStreamAt(0)?;
    let reader = DataReader::CreateDataReader(&input)?;
    reader.LoadAsync(size)?.get()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf)?;
    let mime = if mime.is_empty() {
        "image/jpeg".to_string()
    } else {
        mime
    };
    Ok(Some(format!(
        "data:{};base64,{}",
        mime,
        STANDARD.encode(buf)
    )))
}

#[tauri::command]
async fn get_artwork() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| read_artwork().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn media_control(action: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let s = media_session().map_err(|e| e.to_string())?;
        match action.as_str() {
            "toggle" => s.TryTogglePlayPauseAsync(),
            "next" => s.TrySkipNextAsync(),
            "prev" => s.TrySkipPreviousAsync(),
            _ => return Ok(()),
        }
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_clipboard() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<Option<String>, String> {
        let mut cb = arboard::Clipboard::new().map_err(|e| format!("open: {e}"))?;
        match cb.get_text() {
            Ok(t) => Ok(Some(t)),
            Err(arboard::Error::ContentNotAvailable) => Ok(None), // clipboard trống hoặc không phải chữ
            Err(e) => Err(format!("get_text: {e}")),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_clipboard(text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let mut attempt = 0;
        loop {
            let result = arboard::Clipboard::new()
                .and_then(|mut clipboard| clipboard.set_text(text.clone()));
            match result {
                Ok(()) => return Ok(()),
                Err(arboard::Error::ClipboardOccupied) if attempt < 5 => {
                    attempt += 1;
                    std::thread::sleep(std::time::Duration::from_millis(20 * attempt));
                }
                Err(error) => return Err(format!("không ghi được clipboard: {error}")),
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn launch(target: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    const ALLOWED: [&str; 6] = [
        "notepad",
        "calc",
        "explorer",
        "taskmgr",
        "ms-screenclip:",
        "ms-settings:",
    ];
    if !ALLOWED.contains(&target.as_str()) {
        return Err("target not allowed".into());
    }
    std::process::Command::new("cmd")
        .args(["/C", "start", "", &target])
        .creation_flags(0x08000000) // CREATE_NO_WINDOW: không nháy cửa sổ cmd
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

// ======================================================================
// Floating card (PDF mới + thông báo Zalo) và tự ẩn khi toàn màn hình
// ======================================================================

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct CardInfo {
    kind: String, // "pdf" | "zalo"
    title: String,
    body: String,
    path: Option<String>,
    size_kb: u64,
    reference: Option<String>,
}

struct CardState(Mutex<Option<CardInfo>>);

struct Flags {
    pdf_card: AtomicBool,
    hide_fs: AtomicBool,
    fullscreen: AtomicBool,
}

#[cfg(windows)]
fn no_activate(w: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GWL_EXSTYLE, GetWindowLongPtrW, SetWindowLongPtrW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    };
    if let Ok(h) = w.hwnd() {
        let hwnd = HWND(h.0 as isize as *mut core::ffi::c_void);
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(
                hwnd,
                GWL_EXSTYLE,
                ex | WS_EX_NOACTIVATE.0 as isize | WS_EX_TOOLWINDOW.0 as isize,
            );
        }
    }
}

fn show_card(app: &tauri::AppHandle, info: CardInfo) {
    use tauri::{Emitter, LogicalPosition, WebviewUrl, WebviewWindowBuilder};

    {
        // Đang có ứng dụng toàn màn hình và người dùng bật "ẩn khi fullscreen": không hiện
        let f = app.state::<Flags>();
        if f.hide_fs.load(Ordering::Relaxed) && f.fullscreen.load(Ordering::Relaxed) {
            return;
        }
    }

    *app.state::<CardState>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(info.clone());

    // Card đang mở: chỉ cập nhật nội dung (chống spam cửa sổ)
    if app.get_webview_window("card").is_some() {
        let _ = app.emit_to("card", "card-update", info);
        return;
    }

    let built =
        WebviewWindowBuilder::new(app, "card", WebviewUrl::App("index.html?view=card".into()))
            .title("Card")
            .inner_size(340.0, 112.0)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .focused(false)
            .build();

    match built {
        Ok(w) => {
            if let Ok(Some(m)) = app.primary_monitor() {
                let sc = m.scale_factor();
                let x = (m.position().x as f64 + m.size().width as f64) / sc - 340.0 - 12.0;
                let _ = w.set_position(LogicalPosition::new(x, 56.0));
            }
            #[cfg(windows)]
            no_activate(&w);
        }
        Err(e) => eprintln!("[card] {e}"),
    }
}

fn is_pdf(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false)
}

// File do chính app tạo ra (gộp, tách, xoay...) thì không báo lại
fn is_own_output(p: &Path) -> bool {
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let base: &str = match stem.rfind(" (") {
        Some(i) if stem.ends_with(')') => &stem[..i],
        _ => &stem,
    };
    ["_merged", "_pages", "_rotated", "_images"]
        .iter()
        .any(|s| base.ends_with(s))
        || p.ancestors().skip(1).any(|a| {
            a.file_name()
                .map(|n| {
                    let n = n.to_string_lossy();
                    n.ends_with("_split") || n.contains("_split (")
                })
                .unwrap_or(false)
        })
}

fn watch_dirs(app: &tauri::AppHandle) -> Vec<(PathBuf, &'static str)> {
    let mut v = Vec::new();
    if let Ok(d) = app.path().download_dir() {
        v.push((d, "Downloads"));
    }
    if let Ok(d) = app.path().document_dir() {
        let z = d.join("Zalo Received Files"); // thư mục nhận file mặc định của Zalo
        if z.is_dir() {
            v.push((z, "Zalo"));
        }
    }
    v
}

fn check_pdf(app: &tauri::AppHandle, path: &str) -> Result<PathBuf, String> {
    let real = Path::new(path).canonicalize().map_err(|e| e.to_string())?;
    let in_allowed = watch_dirs(app)
        .iter()
        .filter_map(|(d, _)| d.canonicalize().ok())
        .any(|d| real.starts_with(&d));
    if !real.is_file() || !is_pdf(&real) || !in_allowed {
        return Err("path not allowed".into());
    }
    Ok(real)
}

fn start_pdf_watcher(app: tauri::AppHandle) {
    use notify::{EventKind, RecursiveMode, Watcher};
    use std::{
        collections::{HashMap, HashSet},
        sync::mpsc,
        time::Duration,
    };

    let dirs = watch_dirs(&app);
    if dirs.is_empty() {
        return;
    }

    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel();
        let mut watcher = match notify::recommended_watcher(tx) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("[watcher] {e}");
                return;
            }
        };
        for (d, label) in &dirs {
            let mode = if *label == "Zalo" {
                RecursiveMode::Recursive
            } else {
                RecursiveMode::NonRecursive
            };
            if let Err(e) = watcher.watch(d, mode) {
                eprintln!("[watcher] {}: {e}", d.display());
            }
        }

        let mut pending: HashMap<PathBuf, u64> = HashMap::new();
        let mut done: HashSet<PathBuf> = HashSet::new();

        loop {
            match rx.recv_timeout(Duration::from_millis(700)) {
                Ok(Ok(ev)) => {
                    if matches!(ev.kind, EventKind::Create(_) | EventKind::Modify(_)) {
                        for p in ev.paths {
                            if is_pdf(&p) && !is_own_output(&p) && !done.contains(&p) {
                                pending.entry(p).or_insert(0);
                            }
                        }
                    }
                }
                Ok(Err(_)) => {}
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    let mut ready = Vec::new();
                    pending.retain(|p, last| match std::fs::metadata(p) {
                        Ok(m) => {
                            let s = m.len();
                            if s > 0 && s == *last {
                                ready.push((p.clone(), s));
                                false
                            } else {
                                *last = s;
                                true
                            }
                        }
                        Err(_) => false,
                    });
                    for (p, s) in ready {
                        done.insert(p.clone());
                        if !app.state::<Flags>().pdf_card.load(Ordering::Relaxed) {
                            continue;
                        }
                        let source = dirs
                            .iter()
                            .find(|(d, _)| p.starts_with(d))
                            .map(|(_, l)| *l)
                            .unwrap_or("");
                        show_card(
                            &app,
                            CardInfo {
                                kind: "pdf".into(),
                                title: p
                                    .file_name()
                                    .map(|n| n.to_string_lossy().to_string())
                                    .unwrap_or_default(),
                                body: source.into(),
                                path: Some(p.to_string_lossy().to_string()),
                                size_kb: s / 1024,
                                reference: None,
                            },
                        );
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        drop(watcher);
    });
}

// Ẩn island khi vào game/trình chiếu/video toàn màn hình, hiện lại khi thoát
fn start_fullscreen_watch(app: tauri::AppHandle) {
    use std::time::Duration;
    use windows::Win32::UI::Shell::SHQueryUserNotificationState;

    std::thread::spawn(move || {
        let mut hidden = false;
        loop {
            std::thread::sleep(Duration::from_secs(2));
            // 2 = ứng dụng toàn màn hình, 3 = game D3D toàn màn hình, 4 = trình chiếu
            let fs = unsafe { SHQueryUserNotificationState() }
                .map(|s| matches!(s.0, 2 | 3 | 4))
                .unwrap_or(false);

            let flags = app.state::<Flags>();
            flags.fullscreen.store(fs, Ordering::Relaxed);
            let want_hidden = fs && flags.hide_fs.load(Ordering::Relaxed);

            if want_hidden != hidden {
                hidden = want_hidden;
                if let Some(w) = app.get_webview_window("main") {
                    let _ = if hidden { w.hide() } else { w.show() };
                }
                if hidden {
                    if let Some(c) = app.get_webview_window("card") {
                        let _ = c.close();
                    }
                }
            }
        }
    });
}

#[tauri::command]
fn set_flags(state: State<Flags>, pdf_card: bool, hide_fullscreen: bool) {
    state.pdf_card.store(pdf_card, Ordering::Relaxed);
    state.hide_fs.store(hide_fullscreen, Ordering::Relaxed);
}

#[tauri::command]
fn get_card(state: State<CardState>) -> Option<CardInfo> {
    state.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[tauri::command]
async fn close_card(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("card") {
        let _ = w.close();
    }
}

// async: tạo cửa sổ trong lệnh đồng bộ có thể treo trên Windows
#[tauri::command]
async fn notify_card(
    app: tauri::AppHandle,
    source: String,
    title: String,
    body: String,
    reference: Option<String>,
) {
    if source != "zalo" && source != "reminder" {
        return;
    }
    show_card(
        &app,
        CardInfo {
            kind: source,
            title: title.chars().take(120).collect(),
            body: body.chars().take(300).collect(),
            path: None,
            size_kb: 0,
            reference,
        },
    );
}

#[tauri::command]
fn open_pdf(app: tauri::AppHandle, path: String, reveal: bool) -> Result<(), String> {
    let real = check_pdf(&app, &path)?;
    let mut cmd = std::process::Command::new("explorer");
    if reveal {
        cmd.arg(format!("/select,{}", real.display()));
    } else {
        cmd.arg(&real);
    }
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

// Nút xử lý nhanh trên card: chỉ làm việc với đúng file PDF đang hiện trên card
#[tauri::command]
async fn card_action(
    app: tauri::AppHandle,
    action: String,
) -> Result<Vec<convert::ConvResult>, String> {
    let path = {
        let st = app.state::<CardState>();
        let guard = st.0.lock().unwrap_or_else(|e| e.into_inner());
        let p = guard.as_ref().and_then(|c| c.path.clone());
        p
    }
    .ok_or_else(|| "không có file trên card".to_string())?;
    let real = check_pdf(&app, &path)?.to_string_lossy().to_string();

    match action.as_str() {
        "txt" => convert::convert_files("pdf-txt".into(), vec![real], None).await,
        "rotate" => {
            pdf_tools::pdf_tool("pdf-rotate".into(), vec![real], String::new(), 90, None).await
        }
        "split" => {
            pdf_tools::pdf_tool("pdf-split".into(), vec![real], String::new(), 0, None).await
        }
        _ => Err("hành động không hợp lệ".into()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut sys = System::new();
    sys.refresh_cpu_usage();
    sys.refresh_memory();

    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(SysState(Mutex::new(sys)))
        .manage(CardState(Mutex::new(None)))
        .manage(Flags {
            pdf_card: AtomicBool::new(true),
            hide_fs: AtomicBool::new(true),
            fullscreen: AtomicBool::new(false),
        })
        .manage(shell::RegionState::default())
        .manage(shell::DockState::default())
        .manage(shell::NetState::new())
        .invoke_handler(tauri::generate_handler![
            get_stats,
            get_battery,
            get_volume,
            set_volume,
            set_mute,
            notif_access,
            get_notifications,
            get_media,
            get_artwork,
            media_control,
            get_clipboard,
            set_clipboard,
            launch,
            quit_app,
            convert::convert_files,
            convert::open_output,
            convert::reveal,
            pdf_tools::pdf_tool,
            get_card,
            close_card,
            open_pdf,
            set_flags,
            notify_card,
            card_action,
            shell::set_regions,
            shell::get_radios,
            shell::set_radio,
            shell::get_net,
            shell::ping_ms,
            shell::sys_action,
            shell::get_displays,
            shell::set_dock,
            shell::wifi_scan,
            shell::wifi_connect,
            shell::wifi_disconnect,
            shell::bt_devices,
            shell::cursor_pos,
            dev::git_status,
            dev::git_fetch,
            dev::docker_list,
            dev::docker_action,
            dev::list_ports,
            dev::open_local,
            extras::get_accent,
            display::project_mode,
            display::open_cast,
            spotlight::spotlight_search,
            spotlight::spotlight_launch,
            spotlight::focus_island,
            spotlight::restore_focus,
            spotlight::spotlight_all,
            shelf::shelf_open,
            shelf::shelf_reveal,
            shelf::shelf_copy,
        ])
        .setup(|app| {
            shell::setup_window(app.handle())?;
            shell::start_hit_test(app.handle().clone());
            shell::start_display_watch(app.handle().clone());
            extras::register_hotkeys(app.handle());
            start_pdf_watcher(app.handle().clone());
            start_fullscreen_watch(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
