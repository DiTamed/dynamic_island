use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU8, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State};

// Chiều cao cửa sổ khi đặt thanh nút ở phía trên (px logic). Vùng trong suốt không chặn chuột.
const BAR_HEIGHT: f64 = 400.0;
const NO_WINDOW: u32 = 0x08000000;

fn init_com() {
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn es(e: windows::core::Error) -> String {
    e.to_string()
}

// ======================================================================
// Cửa sổ trải dài + click-xuyên-qua
// ======================================================================

#[derive(Deserialize, Clone)]
pub struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    #[serde(default)]
    g: String,
}

impl Rect {
    fn contains(&self, px: f64, py: f64, m: f64) -> bool {
        px >= self.x - m
            && px <= self.x + self.w + m
            && py >= self.y - m
            && py <= self.y + self.h + m
    }
}

#[derive(Default)]
struct Regions {
    hit: Vec<Rect>,    // vùng bấm được (đảo, nút điều khiển, card)
    reveal: Vec<Rect>, // vùng rê chuột vào thì hiện nút
}

#[derive(Default)]
pub struct RegionState(Mutex<Regions>);

// Vị trí thanh nút: 0 = trên, 1 = trái, 2 = phải
#[derive(Default)]
pub struct DockState(AtomicU8);

#[tauri::command]
pub fn set_regions(state: State<RegionState>, hit: Vec<Rect>, reveal: Vec<Rect>) {
    *state.0.lock().unwrap_or_else(|e| e.into_inner()) = Regions { hit, reveal };
}

pub fn fit_window(app: &AppHandle) -> tauri::Result<()> {
    let Some(w) = app.get_webview_window("main") else {
        return Ok(());
    };
    if let Some(m) = app.primary_monitor()? {
        let scale = m.scale_factor();
        let side = app.state::<DockState>().0.load(Ordering::Relaxed);
        let width = m.size().width;
        let height = if side == 0 {
            // Nút ở phía trên: chỉ cần một dải phía trên màn hình
            (BAR_HEIGHT * scale).round() as u32
        } else {
            // Nút ở trái/phải: phủ gần hết màn hình. Trừ 2px để Windows không coi là
            // "ứng dụng toàn màn hình" (sẽ chặn thông báo và làm island tự ẩn).
            m.size().height.saturating_sub(2)
        };
        w.set_size(PhysicalSize::new(width, height))?;
        w.set_position(PhysicalPosition::new(m.position().x, m.position().y))?;
    }
    Ok(())
}

pub fn setup_window(app: &AppHandle) -> tauri::Result<()> {
    fit_window(app)?;
    // Mặc định xuyên qua hoàn toàn: nếu có lỗi gì thì ứng dụng bên dưới vẫn bấm được
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_ignore_cursor_events(true);
    }
    Ok(())
}

#[tauri::command]
pub fn set_dock(app: AppHandle, side: String) {
    let v = match side.as_str() {
        "left" => 1,
        "right" => 2,
        _ => 0,
    };
    app.state::<DockState>().0.store(v, Ordering::Relaxed);
    let _ = fit_window(&app);
}

pub fn start_hit_test(app: AppHandle) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_CONTROL};
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    // Pill thu nhỏ chỉ nhận chuột khi chuột đứng yên trên nó đủ lâu, hoặc đang giữ Ctrl.
    // Nhờ vậy bấm xuyên được xuống tab trình duyệt nằm dưới pill.
    const PILL_DWELL: Duration = Duration::from_millis(600);

    std::thread::spawn(move || {
        let mut ignoring: Option<bool> = None;
        let mut groups_last: Vec<String> = Vec::new();
        let mut pill_since: Option<Instant> = None;
        let mut armed = false;
        let mut armed_last = false;

        loop {
            std::thread::sleep(Duration::from_millis(25));
            let Some(w) = app.get_webview_window("main") else {
                continue;
            };

            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_err() {
                continue;
            }
            let (Ok(pos), Ok(scale)) = (w.outer_position(), w.scale_factor()) else {
                continue;
            };
            let lx = (pt.x - pos.x) as f64 / scale;
            let ly = (pt.y - pos.y) as f64 / scale;
            let ctrl = unsafe { GetAsyncKeyState(VK_CONTROL.0 as i32) } < 0;

            let (in_hit, in_pill, groups) = {
                let st = app.state::<RegionState>();
                let r = st.0.lock().unwrap_or_else(|e| e.into_inner());
                let mut g: Vec<String> = Vec::new();
                let mut hit = false;
                let mut pill = false;
                // Đã nhận chuột thì nới biên ra 8px để không bị "rơi" khi chuột sát mép
                let pill_margin = if armed { 8.0 } else { 2.0 };
                for q in r.hit.iter() {
                    if q.g == "pill" {
                        if q.contains(lx, ly, pill_margin) {
                            pill = true;
                            for name in ["pill", "main"] {
                                if !g.iter().any(|x| x == name) {
                                    g.push(name.to_string());
                                }
                            }
                        }
                    } else if q.contains(lx, ly, 2.0) {
                        hit = true;
                        let name = if q.g.is_empty() { "main" } else { q.g.as_str() };
                        if !g.iter().any(|x| x == name) {
                            g.push(name.to_string());
                        }
                    }
                }
                for q in r.reveal.iter() {
                    if q.contains(lx, ly, 0.0) {
                        let name = if q.g.is_empty() { "main" } else { q.g.as_str() };
                        if !g.iter().any(|x| x == name) {
                            g.push(name.to_string());
                        }
                    }
                }
                g.sort();
                (hit, pill, g)
            };

            if in_pill {
                let since = *pill_since.get_or_insert_with(Instant::now);
                if !armed && (ctrl || since.elapsed() >= PILL_DWELL) {
                    armed = true;
                }
            } else {
                pill_since = None;
                armed = false;
            }
            if armed != armed_last {
                armed_last = armed;
                let _ = app.emit_to("main", "pill-armed", armed);
            }

            let want_ignore = !(in_hit || (in_pill && armed));
            if ignoring != Some(want_ignore) && w.set_ignore_cursor_events(want_ignore).is_ok() {
                ignoring = Some(want_ignore);
            }

            if groups != groups_last {
                groups_last = groups.clone();
                let _ = app.emit_to("main", "hover-zone", groups);
            }
        }
    });
}
// ======================================================================
// Wi-Fi / Bluetooth: bật tắt (Windows.Devices.Radios)
// ======================================================================

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Radios {
    wifi: Option<bool>,
    bluetooth: Option<bool>,
}

fn all_radios() -> windows::core::Result<Vec<windows::Devices::Radios::Radio>> {
    use windows::Devices::Radios::Radio;
    init_com();
    let _ = Radio::RequestAccessAsync()?.get();
    Ok(Radio::GetRadiosAsync()?.get()?.into_iter().collect())
}

#[tauri::command]
pub async fn get_radios() -> Result<Radios, String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<Radios, String> {
        use windows::Devices::Radios::{RadioKind, RadioState};
        let mut r = Radios {
            wifi: None,
            bluetooth: None,
        };
        for radio in all_radios().map_err(es)? {
            let on = radio.State().map(|s| s == RadioState::On).unwrap_or(false);
            let kind = match radio.Kind() {
                Ok(k) => k,
                Err(_) => continue,
            };
            if kind == RadioKind::WiFi {
                r.wifi = Some(r.wifi.unwrap_or(false) || on);
            } else if kind == RadioKind::Bluetooth {
                r.bluetooth = Some(r.bluetooth.unwrap_or(false) || on);
            }
        }
        Ok(r)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_radio(kind: String, on: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        use windows::Devices::Radios::{RadioAccessStatus, RadioKind, RadioState};
        let want = match kind.as_str() {
            "wifi" => RadioKind::WiFi,
            "bluetooth" => RadioKind::Bluetooth,
            _ => return Err("loại không hợp lệ".into()),
        };
        let state = if on { RadioState::On } else { RadioState::Off };

        let mut found = false;
        for radio in all_radios().map_err(es)? {
            if radio.Kind().map(|k| k == want).unwrap_or(false) {
                found = true;
                let st = radio.SetStateAsync(state).map_err(es)?.get().map_err(es)?;
                if st != RadioAccessStatus::Allowed {
                    return Err("Windows từ chối quyền điều khiển".into());
                }
            }
        }
        if found {
            Ok(())
        } else {
            Err("không tìm thấy thiết bị".into())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

// ======================================================================
// Wi-Fi: quét mạng, kết nối, ngắt (Windows.Devices.WiFi)
// ======================================================================

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNet {
    ssid: String,
    bars: u8,
    secured: bool,
}

fn wifi_adapter() -> Result<windows::Devices::WiFi::WiFiAdapter, String> {
    use windows::Devices::WiFi::{WiFiAccessStatus, WiFiAdapter};
    init_com();
    let st = WiFiAdapter::RequestAccessAsync()
        .map_err(es)?
        .get()
        .map_err(es)?;
    if st != WiFiAccessStatus::Allowed {
        return Err("Windows chưa cho phép truy cập Wi-Fi (thử bật Dịch vụ vị trí)".into());
    }
    let list = WiFiAdapter::FindAllAdaptersAsync()
        .map_err(es)?
        .get()
        .map_err(es)?;
    list.into_iter()
        .next()
        .ok_or_else(|| "máy không có card Wi-Fi".to_string())
}

#[tauri::command]
pub async fn wifi_scan() -> Result<Vec<WifiNet>, String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<Vec<WifiNet>, String> {
        use windows::Networking::Connectivity::NetworkAuthenticationType;

        let ad = wifi_adapter()?;
        ad.ScanAsync().map_err(es)?.get().map_err(es)?;
        let nets = ad
            .NetworkReport()
            .map_err(es)?
            .AvailableNetworks()
            .map_err(es)?;

        let mut out: Vec<WifiNet> = Vec::new();
        for n in nets {
            let ssid = n.Ssid().map(|s| s.to_string()).unwrap_or_default();
            if ssid.is_empty() {
                continue;
            }
            let bars = n.SignalBars().unwrap_or(0);
            let secured = n
                .SecuritySettings()
                .and_then(|s| s.NetworkAuthenticationType())
                .map(|a| a != NetworkAuthenticationType::Open80211)
                .unwrap_or(true);
            if let Some(e) = out.iter_mut().find(|x| x.ssid == ssid) {
                if bars > e.bars {
                    e.bars = bars;
                }
            } else {
                out.push(WifiNet {
                    ssid,
                    bars,
                    secured,
                });
            }
        }
        out.sort_by(|a, b| b.bars.cmp(&a.bars).then(a.ssid.cmp(&b.ssid)));
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

// Trả về "ok", "need-password" hoặc "fail". Mật khẩu chỉ dùng để kết nối, không được lưu hay ghi log.
#[tauri::command]
pub async fn wifi_connect(ssid: String, password: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        use windows::Devices::WiFi::{WiFiConnectionStatus, WiFiReconnectionKind};
        use windows::Security::Credentials::PasswordCredential;
        use windows::core::HSTRING;

        let ad = wifi_adapter()?;
        ad.ScanAsync().map_err(es)?.get().map_err(es)?;
        let net = ad
            .NetworkReport()
            .map_err(es)?
            .AvailableNetworks()
            .map_err(es)?
            .into_iter()
            .find(|n| n.Ssid().map(|s| s.to_string() == ssid).unwrap_or(false))
            .ok_or_else(|| "không thấy mạng này".to_string())?;

        let res = match password.filter(|p| !p.is_empty()) {
            Some(pw) => {
                let cred = PasswordCredential::new().map_err(es)?;
                cred.SetPassword(&HSTRING::from(pw)).map_err(es)?;
                ad.ConnectWithPasswordCredentialAsync(&net, WiFiReconnectionKind::Automatic, &cred)
                    .map_err(es)?
                    .get()
                    .map_err(es)?
            }
            None => ad
                .ConnectAsync(&net, WiFiReconnectionKind::Automatic)
                .map_err(es)?
                .get()
                .map_err(es)?,
        };

        let st = res.ConnectionStatus().map_err(es)?;
        Ok(if st == WiFiConnectionStatus::Success {
            "ok"
        } else if st == WiFiConnectionStatus::InvalidCredential {
            "need-password"
        } else {
            "fail"
        }
        .into())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn wifi_disconnect() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<(), String> {
        wifi_adapter()?.Disconnect().map_err(es)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ======================================================================
// Bluetooth: danh sách thiết bị đã ghép
// ======================================================================

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtDev {
    name: String,
    connected: bool,
}

#[tauri::command]
pub async fn bt_devices() -> Result<Vec<BtDev>, String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<Vec<BtDev>, String> {
        use windows::Devices::Bluetooth::{BluetoothConnectionStatus, BluetoothDevice};
        use windows::Devices::Enumeration::DeviceInformation;

        init_com();
        let sel = BluetoothDevice::GetDeviceSelectorFromPairingState(true).map_err(es)?;
        let list = DeviceInformation::FindAllAsyncAqsFilter(&sel)
            .map_err(es)?
            .get()
            .map_err(es)?;

        let mut out = Vec::new();
        for d in list {
            let name = d.Name().map(|s| s.to_string()).unwrap_or_default();
            if name.is_empty() {
                continue;
            }
            let Ok(id) = d.Id() else { continue };
            let connected = BluetoothDevice::FromIdAsync(&id)
                .ok()
                .and_then(|op| op.get().ok())
                .and_then(|b| b.ConnectionStatus().ok())
                .map(|s| s == BluetoothConnectionStatus::Connected)
                .unwrap_or(false);
            out.push(BtDev { name, connected });
        }
        out.sort_by(|a, b| b.connected.cmp(&a.connected).then(a.name.cmp(&b.name)));
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ======================================================================
// Tốc độ mạng
// ======================================================================

struct NetInner {
    nets: sysinfo::Networks,
    last: Option<(Instant, u64, u64)>,
}

pub struct NetState(Mutex<NetInner>);

impl NetState {
    pub fn new() -> Self {
        Self(Mutex::new(NetInner {
            nets: sysinfo::Networks::new_with_refreshed_list(),
            last: None,
        }))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetInfo {
    down_bps: f64, // bit/giây
    up_bps: f64,
    connected: bool,
    kind: String, // "wifi" | "ethernet" | "none"
    ssid: Option<String>,
    bars: Option<u8>, // 0..5
}

fn net_profile() -> (bool, String, Option<String>, Option<u8>) {
    use windows::Networking::Connectivity::{NetworkConnectivityLevel, NetworkInformation};

    let Ok(p) = NetworkInformation::GetInternetConnectionProfile() else {
        return (false, "none".into(), None, None);
    };
    let online = p
        .GetNetworkConnectivityLevel()
        .map(|l| l == NetworkConnectivityLevel::InternetAccess)
        .unwrap_or(false);
    let wifi = p.IsWlanConnectionProfile().unwrap_or(false);
    let ssid = if wifi {
        p.WlanConnectionProfileDetails()
            .ok()
            .and_then(|d| d.GetConnectedSsid().ok())
            .map(|s| s.to_string())
    } else {
        None
    };
    let bars = p.GetSignalBars().ok().and_then(|r| r.Value().ok());
    (
        online,
        if wifi { "wifi" } else { "ethernet" }.into(),
        ssid,
        bars,
    )
}

#[tauri::command]
pub fn get_net(state: State<NetState>) -> NetInfo {
    let (down, up) = {
        let mut g = state.0.lock().unwrap_or_else(|e| e.into_inner());
        g.nets.refresh(true);
        let totals = g
            .nets
            .iter()
            .filter(|(name, _)| !name.to_lowercase().contains("loopback"))
            .fold((0u64, 0u64), |a, (_, d)| {
                (a.0 + d.total_received(), a.1 + d.total_transmitted())
            });
        let now = Instant::now();
        let rate = match g.last {
            Some((t, r0, t0)) => {
                let dt = now.duration_since(t).as_secs_f64().max(0.001);
                (
                    totals.0.saturating_sub(r0) as f64 * 8.0 / dt,
                    totals.1.saturating_sub(t0) as f64 * 8.0 / dt,
                )
            }
            None => (0.0, 0.0),
        };
        g.last = Some((now, totals.0, totals.1));
        rate
    };

    let (connected, kind, ssid, bars) = net_profile();
    NetInfo {
        down_bps: down,
        up_bps: up,
        connected,
        kind,
        ssid,
        bars,
    }
}

// Độ trễ: đo thời gian bắt tay TCP tới 1.1.1.1:443 (không cần quyền ICMP).
// Chỉ được gọi khi tab Mạng đang mở.
#[tauri::command]
pub async fn ping_ms() -> Result<Option<u32>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        use std::net::{SocketAddr, TcpStream};
        let addr: SocketAddr = "1.1.1.1:443".parse().ok()?;
        let t = Instant::now();
        TcpStream::connect_timeout(&addr, Duration::from_millis(1500)).ok()?;
        Some(t.elapsed().as_millis() as u32)
    })
    .await
    .map_err(|e| e.to_string())
}

// ======================================================================
// Thao tác nhanh
// ======================================================================

const THEME_PS: &str = r#"
$p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$cur = (Get-ItemProperty $p).AppsUseLightTheme
$new = if ($cur -eq 1) { 0 } else { 1 }
Set-ItemProperty $p -Name AppsUseLightTheme -Value $new
Set-ItemProperty $p -Name SystemUsesLightTheme -Value $new
"#;

// Chỉ nhận các hành động có sẵn trong danh sách, giao diện không chạy được lệnh tùy ý
#[tauri::command]
pub fn sys_action(action: String) -> Result<(), String> {
    let mut cmd;
    match action.as_str() {
        "lock" => {
            cmd = Command::new("rundll32.exe");
            cmd.arg("user32.dll,LockWorkStation");
        }
        "theme" => {
            cmd = Command::new("powershell");
            cmd.args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                THEME_PS,
            ]);
        }
        "net-settings" => {
            cmd = Command::new("cmd");
            cmd.args(["/C", "start", "", "ms-settings:network"]);
        }
        "bt-settings" => {
            cmd = Command::new("cmd");
            cmd.args(["/C", "start", "", "ms-settings:bluetooth"]);
        }
        _ => return Err("hành động không hợp lệ".into()),
    }
    cmd.creation_flags(NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

// ======================================================================
// Phát hiện màn hình phụ
// ======================================================================

#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    name: String,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    scale: f64,
    primary: bool,
}

fn list_displays(app: &AppHandle) -> Vec<DisplayInfo> {
    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (m.position().x, m.position().y));
    app.available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| DisplayInfo {
            name: m.name().cloned().unwrap_or_default(),
            x: m.position().x,
            y: m.position().y,
            w: m.size().width,
            h: m.size().height,
            scale: m.scale_factor(),
            primary: primary == Some((m.position().x, m.position().y)),
        })
        .collect()
}

#[tauri::command]
pub fn get_displays(app: AppHandle) -> Vec<DisplayInfo> {
    list_displays(&app)
}

pub fn start_display_watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last = list_displays(&app);
        loop {
            std::thread::sleep(Duration::from_secs(2));
            let now = list_displays(&app);
            if now != last {
                last = now.clone();
                let _ = fit_window(&app); // thanh trải dài co lại theo màn hình chính mới
                let _ = app.emit("displays", now);
            }
        }
    });
}
#[tauri::command]
pub fn cursor_pos() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut pt = POINT::default();
    unsafe { GetCursorPos(&mut pt) }.ok()?;
    Some((pt.x, pt.y))
}
