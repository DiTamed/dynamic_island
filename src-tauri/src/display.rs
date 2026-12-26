// Chọn chế độ chiếu (giống Win+P) và mở chiếu không dây. Không còn xem trước màn hình.
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[tauri::command]
pub fn project_mode(mode: String) -> Result<(), String> {
    let arg = match mode.as_str() {
        "internal" => "/internal",
        "clone" => "/clone",
        "extend" => "/extend",
        "external" => "/external",
        _ => return Err("chế độ không hợp lệ".into()),
    };
    let mut c = Command::new("DisplaySwitch.exe");
    c.arg(arg);
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_cast() -> Result<(), String> {
    let mut c = Command::new("explorer.exe");
    c.arg("ms-settings-connectabledevices:devicediscovery");
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}