// Kệ tệp: mở, hiện trong thư mục và copy tệp
use std::os::windows::ffi::OsStrExt as _;
use std::os::windows::process::CommandExt as _;
use std::path::Path;
use std::process::Command;
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{GlobalFree, HANDLE, HWND, SetLastError, WIN32_ERROR};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
use windows::Win32::System::Ole::CF_HDROP;

#[repr(C)]
struct DropFilesHeader {
    file_list_offset: u32,
    point_x: i32,
    point_y: i32,
    non_client: i32,
    wide_characters: i32,
}

// Không mở thẳng các loại tệp có thể chạy mã
const BLOCKED_EXECUTABLE_EXTENSIONS: [&str; 18] = [
    "exe", "bat", "cmd", "com", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "msi", "msp",
    "scr", "lnk", "reg", "hta", "jar",
];

#[tauri::command]
pub fn shelf_open(path: String) -> Result<(), String> {
    let file_path = Path::new(&path);
    if !file_path.exists() {
        return Err("tệp không còn tồn tại".into());
    }
    if file_path.is_file() {
        let extension = file_path
            .extension()
            .map(|value| value.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if BLOCKED_EXECUTABLE_EXTENSIONS.contains(&extension.as_str()) {
            return Err("không mở thẳng loại tệp này, hãy dùng \"Hiện trong thư mục\"".into());
        }
    }
    Command::new("explorer.exe")
        .arg(&path)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn shelf_reveal(path: String) -> Result<(), String> {
    let file_path = Path::new(&path);
    if !file_path.exists() {
        return Err("tệp không còn tồn tại".into());
    }
    Command::new("explorer.exe")
        .raw_arg(format!("/select,\"{}\"", path))
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

/// Đưa tệp lên clipboard dạng "tệp" để dán (Ctrl+V) vào Explorer, Zalo, mail...
#[tauri::command]
pub fn shelf_copy(app_handle: AppHandle, path: String) -> Result<(), String> {
    let file_path = Path::new(&path);
    if !file_path.exists() {
        return Err("tệp không còn tồn tại".into());
    }
    let mut wide_path: Vec<u16> = file_path.as_os_str().encode_wide().collect();
    wide_path.extend([0, 0]);

    let header_size = std::mem::size_of::<DropFilesHeader>();
    let allocation_size = header_size + wide_path.len() * std::mem::size_of::<u16>();
    let global_memory = unsafe { GlobalAlloc(GMEM_MOVEABLE, allocation_size) }
        .map_err(|error| error.to_string())?;
    let memory_pointer = unsafe { GlobalLock(global_memory) };
    if memory_pointer.is_null() {
        let _ = unsafe { GlobalFree(global_memory) };
        return Err("không cấp phát được dữ liệu clipboard cho tệp".into());
    }

    let header = DropFilesHeader {
        file_list_offset: header_size as u32,
        point_x: 0,
        point_y: 0,
        non_client: 0,
        wide_characters: 1,
    };
    unsafe {
        std::ptr::write(memory_pointer.cast::<DropFilesHeader>(), header);
        std::ptr::copy_nonoverlapping(
            wide_path.as_ptr(),
            memory_pointer.add(header_size).cast::<u16>(),
            wide_path.len(),
        );
    }
    unsafe {
        SetLastError(WIN32_ERROR(0));
    }
    if let Err(error) = unsafe { GlobalUnlock(global_memory) } {
        if std::io::Error::last_os_error().raw_os_error() != Some(0) {
            let _ = unsafe { GlobalFree(global_memory) };
            return Err(error.to_string());
        }
    }

    let clipboard_owner = app_handle
        .get_webview_window("main")
        .and_then(|window| window.hwnd().ok())
        .map(|handle| HWND(handle.0 as *mut std::ffi::c_void))
        .ok_or_else(|| "không lấy được cửa sổ để mở clipboard".to_string())?;
    if let Err(error) = unsafe { OpenClipboard(clipboard_owner) } {
        let _ = unsafe { GlobalFree(global_memory) };
        return Err(error.to_string());
    }
    let clipboard_result = unsafe {
        EmptyClipboard()
            .and_then(|()| SetClipboardData(CF_HDROP.0 as u32, HANDLE(global_memory.0)).map(|_| ()))
    };
    let close_result = unsafe { CloseClipboard() };
    if clipboard_result.is_err() {
        let _ = unsafe { GlobalFree(global_memory) };
    }
    clipboard_result.map_err(|error| error.to_string())?;
    close_result.map_err(|error| error.to_string())
}
