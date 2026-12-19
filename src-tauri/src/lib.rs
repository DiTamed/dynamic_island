use serde::Serialize;
use std::sync::Mutex;
use sysinfo::System;
use tauri::{Manager, PhysicalPosition, State};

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
        let enumurator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = enumurator.GetDefaultAudioEndpoint(eRender, eConsole)?;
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
        let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        cb.set_text(text).map_err(|e| e.to_string())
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
        .manage(SysState(Mutex::new(sys)))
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
            quit_app
        ])
        .setup(|app| {
            let w = app.get_webview_window("main").unwrap();
            if let Some(m) = w.current_monitor()? {
                let win = w.outer_size()?;
                let x = m.position().x + (m.size().width as i32 - win.width as i32) / 2;
                w.set_position(PhysicalPosition::new(x, m.position().y + 8))?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
