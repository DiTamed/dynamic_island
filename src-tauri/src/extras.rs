// Phase 7 (rút gọn): phím tắt toàn cục + lưới an toàn + lấy màu nhấn của Windows
use std::os::windows::process::CommandExt as _;
use std::process::Command;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Alt+Space             : mở/đóng Spotlight (tìm ứng dụng)
/// Ctrl+Alt+Space        : mở/thu đảo (dùng khi pill đang xuyên chuột)
/// Ctrl+Alt+Shift+R      : đặt lại giao diện (đóng card, thu đảo, xếp lại cửa sổ)
/// Ctrl+Alt+Shift+Q      : thoát ứng dụng ngay
pub fn register_hotkeys(app: &AppHandle) {
    let ca = Modifiers::CONTROL | Modifiers::ALT;
    let cas = Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT;
    let spotlight = Shortcut::new(Some(Modifiers::ALT), Code::Space);
    let toggle = Shortcut::new(Some(ca), Code::Space);
    let reset = Shortcut::new(Some(cas), Code::KeyR);
    let quit = Shortcut::new(Some(cas), Code::KeyQ);

    let res = app.global_shortcut().on_shortcuts([spotlight, toggle, reset, quit], move |app, sc, ev| {
        if ev.state() != ShortcutState::Pressed {
            return;
        }
        if *sc == spotlight {
            // Phải lấy focus bàn phím ngay trong lúc phím tắt còn hiệu lực thì Windows mới cho phép
            crate::spotlight::focus_island(app.clone());
            let _ = app.emit_to("main", "hotkey-spotlight", ());
        } else if *sc == toggle {
            let _ = app.emit_to("main", "hotkey-toggle", ());
        } else if *sc == reset {
            for label in ["card", "display"] {
                if let Some(w) = app.get_webview_window(label) {
                    let _ = w.close();
                }
            }
            let _ = crate::shell::fit_window(app);
            let _ = app.emit_to("main", "safety-reset", ());
        } else if *sc == quit {
            app.exit(0);
        }
    });
    if let Err(e) = res {
        // Phím đã bị ứng dụng khác chiếm: bỏ qua, không làm sập ứng dụng
        eprintln!("[hotkeys] {e}");
    }
}

/// Màu nhấn (accent) của Windows dạng #rrggbb
#[tauri::command]
pub fn get_accent() -> Option<String> {
    let o = Command::new("reg")
        .args(["query", r"HKCU\Software\Microsoft\Windows\DWM", "/v", "AccentColor"])
        .creation_flags(0x08000000)
        .output()
        .ok()?;
    let t = String::from_utf8_lossy(&o.stdout).to_string();
    let hex = t.split("0x").nth(1)?.split_whitespace().next()?;
    let v = u32::from_str_radix(hex, 16).ok()?;
    // Giá trị lưu theo thứ tự AABBGGRR
    Some(format!("#{:02x}{:02x}{:02x}", v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff))
}