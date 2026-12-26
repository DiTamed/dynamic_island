// Spotlight: tìm ứng dụng/shortcut trên Start Menu và Desktop, mở nhanh; hỗ trợ lấy/trả focus bàn phím
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

#[derive(Serialize, Clone)]
pub struct Entry {
    name: String,
    path: String,
    kind: String, // "app" | "folder" | "file"
}

static INDEX: Mutex<Option<(Instant, Vec<Entry>)>> = Mutex::new(None);
static PREV_FG: AtomicIsize = AtomicIsize::new(0);

fn roots() -> Vec<(PathBuf, bool)> {
    // (thư mục, là Desktop?)
    let mut v = Vec::new();
    if let Ok(a) = std::env::var("APPDATA") {
        v.push((PathBuf::from(a).join(r"Microsoft\Windows\Start Menu\Programs"), false));
    }
    if let Ok(p) = std::env::var("ProgramData") {
        v.push((PathBuf::from(p).join(r"Microsoft\Windows\Start Menu\Programs"), false));
    }
    if let Ok(u) = std::env::var("USERPROFILE") {
        v.push((PathBuf::from(u).join("Desktop"), true));
    }
    if let Ok(p) = std::env::var("PUBLIC") {
        v.push((PathBuf::from(p).join("Desktop"), true));
    }
    v
}

fn scan(dir: &Path, desktop: bool, depth: u32, out: &mut Vec<Entry>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let name = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        if name.is_empty() || name.starts_with('.') {
            continue;
        }
        let low = name.to_lowercase();
        if p.is_dir() {
            if desktop && depth == 0 {
                out.push(Entry { name: name.clone(), path: p.to_string_lossy().to_string(), kind: "folder".into() });
            } else if depth < 4 {
                scan(&p, desktop, depth + 1, out);
            }
            continue;
        }
        let ext = p.extension().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
        let is_app = matches!(ext.as_str(), "lnk" | "url" | "exe");
        if is_app {
            if low.contains("uninstall") || low.contains("gỡ cài đặt") {
                continue;
            }
            out.push(Entry { name, path: p.to_string_lossy().to_string(), kind: "app".into() });
        } else if desktop && depth == 0 && ext != "ini" {
            out.push(Entry { name: p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or(name), path: p.to_string_lossy().to_string(), kind: "file".into() });
        }
    }
}

fn build_index() -> Vec<Entry> {
    let mut all = Vec::new();
    for (r, desktop) in roots() {
        scan(&r, desktop, 0, &mut all);
    }
    // Trùng tên (ví dụ có ở cả Start Menu lẫn Desktop) thì giữ cái đầu tiên
    let mut seen = HashSet::new();
    all.retain(|e| seen.insert(e.name.to_lowercase()));
    all
}

fn with_index<T>(f: impl FnOnce(&Vec<Entry>) -> T) -> T {
    let mut g = INDEX.lock().unwrap_or_else(|e| e.into_inner());
    let stale = match g.as_ref() {
        Some((t, _)) => t.elapsed() > Duration::from_secs(300),
        None => true,
    };
    if stale {
        *g = Some((Instant::now(), build_index()));
    }
    f(&g.as_ref().unwrap().1)
}

fn score(name: &str, q: &str) -> Option<i32> {
    let n = name.to_lowercase();
    let len = n.chars().count() as i32;
    if n == q {
        return Some(1000);
    }
    if n.starts_with(q) {
        return Some(800 - len);
    }
    if let Some(i) = n.find(q) {
        let word_start = i == 0 || !n.as_bytes()[i - 1].is_ascii_alphanumeric();
        return Some(if word_start { 600 } else { 400 } - len);
    }
    // khớp rải rác: "vsc" -> "Visual Studio Code"
    let mut it = q.chars();
    let mut cur = it.next();
    for c in n.chars() {
        if Some(c) == cur {
            cur = it.next();
            if cur.is_none() {
                return Some(100 - len);
            }
        }
    }
    None
}

#[tauri::command]
pub async fn spotlight_search(query: String) -> Vec<Entry> {
    tauri::async_runtime::spawn_blocking(move || {
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Vec::new();
        }
        with_index(|idx| {
            let mut hits: Vec<(i32, &Entry)> = idx.iter().filter_map(|e| score(&e.name, &q).map(|s| (s, e))).collect();
            hits.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.name.cmp(&b.1.name)));
            hits.into_iter().take(8).map(|(_, e)| e.clone()).collect()
        })
    })
    .await
    .unwrap_or_default()
}

/// Toàn bộ ứng dụng/shortcut đã quét (cho tab Ứng dụng), sắp theo tên
#[tauri::command]
pub async fn spotlight_all() -> Vec<Entry> {
    tauri::async_runtime::spawn_blocking(|| {
        with_index(|idx| {
            let mut v: Vec<Entry> = idx.iter().filter(|e| e.kind == "app").cloned().collect();
            v.sort_by_key(|e| e.name.to_lowercase());
            v.truncate(500);
            v
        })
    })
    .await
    .unwrap_or_default()
}

/// Chỉ mở những mục có trong chỉ mục (giao diện không thể ép mở đường dẫn tùy ý)
#[tauri::command]
pub async fn spotlight_launch(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let ok = with_index(|idx| idx.iter().any(|e| e.path == path));
        if !ok {
            return Err("mục không có trong danh sách".to_string());
        }
        Command::new("explorer.exe").arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Đưa focus bàn phím vào đảo (nhớ cửa sổ đang dùng để trả lại sau)
#[tauri::command]
pub fn focus_island(app: AppHandle) {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let me = app
        .get_webview_window("main")
        .and_then(|w| w.hwnd().ok())
        .map(|h| h.0 as isize)
        .unwrap_or(0);
    let fg = unsafe { GetForegroundWindow() }.0 as isize;
    if fg != 0 && fg != me {
        PREV_FG.store(fg, Ordering::Relaxed);
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_focus();
    }
}

#[tauri::command]
pub fn restore_focus() {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow;
    let h = PREV_FG.swap(0, Ordering::Relaxed);
    if h != 0 {
        unsafe {
            let _ = SetForegroundWindow(HWND(h as *mut std::ffi::c_void));
        }
    }
}