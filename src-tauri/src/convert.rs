use serde::Serialize;
use std::{
    cell::RefCell,
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant},
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvResult {
    pub(crate) input: String,
    pub(crate) output: Option<String>,
    pub(crate) error: Option<String>,
}

const IMG_EXT: [&str; 5] = ["png", "jpg", "jpeg", "webp", "bmp"];

pub(crate) fn ext_of(p: &Path) -> String {
    p.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

pub(crate) fn stem_of(p: &Path) -> String {
    p.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".into())
}

thread_local! {
    // Thư mục lưu do người dùng chọn, chỉ có hiệu lực trong luồng đang xử lý lô hiện tại
    static OUT_DIR: RefCell<Option<PathBuf>> = const { RefCell::new(None) };
}

pub(crate) struct OutDirGuard;

impl OutDirGuard {
    pub(crate) fn set(dir: Option<String>) -> OutDirGuard {
        let d = dir
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .map(PathBuf::from);
        OUT_DIR.with(|o| *o.borrow_mut() = d);
        OutDirGuard
    }
}

impl Drop for OutDirGuard {
    fn drop(&mut self) {
        OUT_DIR.with(|o| *o.borrow_mut() = None);
    }
}

// Thư mục đầu ra: ưu tiên thư mục đã chọn, không có thì lưu cạnh file gốc
pub(crate) fn dir_of(p: &Path) -> Result<PathBuf, String> {
    if let Some(d) = OUT_DIR.with(|o| o.borrow().clone()) {
        fs::create_dir_all(&d).map_err(|e| format!("không tạo được thư mục lưu: {e}"))?;
        return Ok(d);
    }
    p.parent()
        .map(|d| d.to_path_buf())
        .ok_or_else(|| "không xác định được thư mục".to_string())
}

// Không ghi đè: trùng tên thì thêm (1), (2)...
pub(crate) fn unique_path(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut p = dir.join(format!("{stem}.{ext}"));
    let mut n = 1;
    while p.exists() {
        p = dir.join(format!("{stem} ({n}).{ext}"));
        n += 1;
    }
    p
}

// Một file lỗi (panic trong thư viện) không làm hỏng cả lô
pub(crate) fn guard<F: FnOnce() -> Result<PathBuf, String>>(f: F) -> Result<PathBuf, String> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(f))
        .unwrap_or_else(|_| Err("file lỗi hoặc không đọc được".into()))
}

// ---------- Ảnh ↔ ảnh ----------

pub(crate) fn convert_image(src: &Path, target: &str) -> Result<PathBuf, String> {
    use image::{DynamicImage, ImageFormat};

    if !IMG_EXT.contains(&ext_of(src).as_str()) {
        return Err("không phải ảnh được hỗ trợ (PNG, JPG, WebP, BMP)".into());
    }
    let (fmt, out_ext) = match target {
        "png" => (ImageFormat::Png, "png"),
        "jpg" => (ImageFormat::Jpeg, "jpg"),
        "webp" => (ImageFormat::WebP, "webp"),
        "bmp" => (ImageFormat::Bmp, "bmp"),
        _ => return Err("định dạng đích không hợp lệ".into()),
    };
    let img = image::open(src).map_err(|e| e.to_string())?;
    let out = unique_path(&dir_of(src)?, &stem_of(src), out_ext);

    let res = match fmt {
        // JPEG không có kênh trong suốt
        ImageFormat::Jpeg => DynamicImage::ImageRgb8(img.to_rgb8()).save_with_format(&out, fmt),
        ImageFormat::WebP => DynamicImage::ImageRgba8(img.to_rgba8()).save_with_format(&out, fmt),
        _ => img.save_with_format(&out, fmt),
    };
    res.map_err(|e| e.to_string())?;
    Ok(out)
}

// ---------- Ảnh → PDF (mỗi ảnh một trang A4) ----------

pub(crate) fn images_to_pdf(files: &[String]) -> Result<PathBuf, String> {
    use lopdf::{Dictionary, Document, Object, Stream, dictionary};

    if files.is_empty() {
        return Err("chưa chọn ảnh".into());
    }
    for f in files {
        if !IMG_EXT.contains(&ext_of(Path::new(f)).as_str()) {
            return Err(format!("không phải ảnh được hỗ trợ: {f}"));
        }
    }

    let first = Path::new(&files[0]);
    let out = unique_path(
        &dir_of(first)?,
        &format!("{}_images", stem_of(first)),
        "pdf",
    );

    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let mut kids: Vec<Object> = Vec::new();

    for f in files {
        let img = image::open(f).map_err(|e| format!("{f}: {e}"))?.to_rgb8();
        let (w, h) = img.dimensions();

        let mut stream = Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Image",
                "Width" => w as i64,
                "Height" => h as i64,
                "ColorSpace" => "DeviceRGB",
                "BitsPerComponent" => 8,
            },
            img.into_raw(),
        );
        let _ = stream.compress();
        let img_id = doc.add_object(stream);

        // Vừa khít trang A4, giữ tỉ lệ, xoay trang theo chiều ảnh
        let (mw, mh) = if w >= h {
            (842.0f32, 595.0f32)
        } else {
            (595.0, 842.0)
        };
        let scale = (mw / w as f32).min(mh / h as f32);
        let (pw, ph) = (w as f32 * scale, h as f32 * scale);

        let content = format!("q {:.2} 0 0 {:.2} 0 0 cm /Im0 Do Q", pw, ph);
        let content_id = doc.add_object(Stream::new(Dictionary::new(), content.into_bytes()));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![
                Object::Integer(0), Object::Integer(0),
                Object::Real(pw), Object::Real(ph),
            ],
            "Contents" => content_id,
            "Resources" => dictionary! {
                "XObject" => dictionary! { "Im0" => img_id },
            },
        });
        kids.push(Object::Reference(page_id));
    }

    let count = kids.len() as i64;
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => count,
        }),
    );
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    doc.trailer.set("Root", catalog_id);

    doc.save(&out).map_err(|e| e.to_string())?;
    Ok(out)
}

// ---------- PDF → TXT ----------

pub(crate) fn pdf_to_txt(src: &Path) -> Result<PathBuf, String> {
    if ext_of(src) != "pdf" {
        return Err("không phải file PDF".into());
    }
    let text = pdf_extract::extract_text(src).map_err(|e| e.to_string())?;
    if text.trim().is_empty() {
        return Err("PDF không có lớp chữ (có thể là bản scan, cần OCR)".into());
    }
    let out = unique_path(&dir_of(src)?, &stem_of(src), "txt");
    // BOM để Notepad đời cũ nhận đúng UTF-8
    fs::write(&out, format!("\u{feff}{text}")).map_err(|e| e.to_string())?;
    Ok(out)
}

// ---------- Word/Excel → PDF (thử nghiệm) ----------

pub(crate) fn run_timeout(mut cmd: Command, secs: u64) -> Result<(), String> {
    use std::io::Read;
    use std::os::windows::process::CommandExt;

    let mut child = cmd
        .creation_flags(0x08000000) // không nháy cửa sổ console
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let start = Instant::now();
    loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(st) => {
                let mut err = String::new();
                if let Some(mut s) = child.stderr.take() {
                    let _ = s.read_to_string(&mut err);
                }
                return if st.success() {
                    Ok(())
                } else {
                    Err(err.trim().chars().take(200).collect())
                };
            }
            None => {
                if start.elapsed().as_secs() >= secs {
                    let _ = child.kill();
                    return Err("quá thời gian chờ".into());
                }
                std::thread::sleep(Duration::from_millis(300));
            }
        }
    }
}

pub(crate) fn try_office(src: &Path, out: &Path, word: bool) -> Result<(), String> {
    // Chỉ Quit() khi không còn tài liệu nào đang mở, tránh đóng nhầm Word/Excel của bạn
    let script = if word {
        r#"
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject Word.Application
$app.Visible = $false
$app.DisplayAlerts = 0
try {
  $doc = $app.Documents.Open($env:ISL_IN, $false, $true)
  $doc.ExportAsFixedFormat($env:ISL_OUT, 17)
  $doc.Close(0)
} finally {
  if ($app.Documents.Count -eq 0) { $app.Quit() }
}
"#
    } else {
        r#"
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject Excel.Application
$app.Visible = $false
$app.DisplayAlerts = $false
try {
  $wb = $app.Workbooks.Open($env:ISL_IN, 0, $true)
  $wb.ExportAsFixedFormat(0, $env:ISL_OUT)
  $wb.Close($false)
} finally {
  if ($app.Workbooks.Count -eq 0) { $app.Quit() }
}
"#
    };

    let mut cmd = Command::new("powershell");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
    ])
    .env("ISL_IN", src)
    .env("ISL_OUT", out);
    run_timeout(cmd, 90)
}

fn find_soffice() -> Option<PathBuf> {
    [
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ]
    .iter()
    .map(PathBuf::from)
    .find(|p| p.exists())
}

fn try_libreoffice(soffice: &Path, src: &Path, out: &Path) -> Result<(), String> {
    let tmp = std::env::temp_dir().join(format!("island-lo-{}", std::process::id()));
    let outdir = tmp.join("out");
    fs::create_dir_all(&outdir).map_err(|e| e.to_string())?;

    // Hồ sơ riêng để không đụng LibreOffice đang mở của bạn
    let profile = format!(
        "-env:UserInstallation=file:///{}",
        tmp.join("profile")
            .to_string_lossy()
            .replace('\\', "/")
            .replace(' ', "%20")
    );

    let mut cmd = Command::new(soffice);
    cmd.arg(profile)
        .args(["--headless", "--convert-to", "pdf", "--outdir"])
        .arg(&outdir)
        .arg(src);
    let res = run_timeout(cmd, 120);

    let produced = outdir.join(format!("{}.pdf", stem_of(src)));
    let copied = if res.is_ok() {
        fs::copy(&produced, out)
            .map(|_| ())
            .map_err(|e| e.to_string())
    } else {
        Ok(())
    };
    let _ = fs::remove_dir_all(&tmp);
    res?;
    copied
}

fn office_to_pdf(src: &Path) -> Result<PathBuf, String> {
    let ext = ext_of(src);
    let word = match ext.as_str() {
        "doc" | "docx" | "rtf" | "odt" => true,
        "xls" | "xlsx" | "csv" | "ods" => false,
        _ => return Err("không phải file Word/Excel được hỗ trợ".into()),
    };
    let out = unique_path(&dir_of(src)?, &stem_of(src), "pdf");

    let office_err = match try_office(src, &out, word) {
        Ok(()) if out.exists() => return Ok(out),
        Ok(()) => "Office không tạo ra file".to_string(),
        Err(e) => e,
    };
    let _ = fs::remove_file(&out);

    match find_soffice() {
        Some(so) => {
            try_libreoffice(&so, src, &out)
                .map_err(|e| format!("Office: {office_err} | LibreOffice: {e}"))?;
            Ok(out)
        }
        None => Err(format!(
            "Không dùng được Office ({office_err}) và chưa cài LibreOffice"
        )),
    }
}

// ---------- Lệnh gọi từ giao diện ----------

#[tauri::command]
pub async fn convert_files(
    kind: String,
    files: Vec<String>,
    out_dir: Option<String>,
) -> Result<Vec<ConvResult>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<ConvResult>, String> {
        let _od = OutDirGuard::set(out_dir);
        let mut results = Vec::new();

        if kind == "img-pdf" {
            let r = guard(|| images_to_pdf(&files));
            results.push(ConvResult {
                input: format!("{} ảnh", files.len()),
                output: r.as_ref().ok().map(|p| p.to_string_lossy().to_string()),
                error: r.err(),
            });
            return Ok(results);
        }

        for f in &files {
            let p = Path::new(f);
            let r = guard(|| match kind.as_str() {
                "png" | "jpg" | "webp" | "bmp" => convert_image(p, &kind),
                "pdf-txt" => pdf_to_txt(p),
                "office-pdf" => office_to_pdf(p),
                _ => Err("loại chuyển đổi không hợp lệ".into()),
            });
            results.push(ConvResult {
                input: f.clone(),
                output: r.as_ref().ok().map(|p| p.to_string_lossy().to_string()),
                error: r.err(),
            });
        }
        Ok(results)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn reveal(path: String) -> Result<(), String> {
    if !Path::new(&path).exists()  {
        return Err("không tìm thấy file".into());
    }
    Command::new("explorer")
        .arg(format!("/select,{}", path))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

// Mở file kết quả (hoặc thư mục) bằng chương trình mặc định. Chỉ cho các loại an toàn.
#[tauri::command]
pub fn open_output(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("không tìm thấy file".into());
    }
    if !p.is_dir() {
        let ok = ["pdf", "txt", "png", "jpg", "jpeg", "webp", "bmp"];
        if !ok.contains(&ext_of(p).as_str()) {
            return Err("loại file này không được mở từ đây".into());
        }
    }
    Command::new("explorer")
        .arg(&path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}