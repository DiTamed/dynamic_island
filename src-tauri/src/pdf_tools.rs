use crate::convert::{dir_of, ext_of, guard, stem_of, unique_path, ConvResult, OutDirGuard};
use lopdf::{dictionary, Document, Object, ObjectId};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

fn load_pdf(p: &Path) -> Result<Document, String> {
    if ext_of(p) != "pdf" {
        return Err("không phải file PDF".into());
    }
    let d = Document::load(p).map_err(|e| e.to_string())?;
    if d.is_encrypted() {
        return Err("PDF có mật khẩu, chưa hỗ trợ".into());
    }
    Ok(d)
}

// Trang PDF có thể "thừa kế" Resources/MediaBox/Rotate từ nút cha. Chép xuống từng trang
// để gộp hoặc xoay không làm mất thuộc tính.
fn flatten_inherited(doc: &mut Document) {
    let ids: Vec<ObjectId> = doc.get_pages().into_values().collect();
    for id in ids {
        let mut add: Vec<(&str, Object)> = Vec::new();
        for key in ["Resources", "MediaBox", "CropBox", "Rotate"] {
            let mut cur = id;
            let mut found = None;
            for _ in 0..32 {
                let Ok(d) = doc.get_dictionary(cur) else { break };
                if let Ok(v) = d.get(key.as_bytes()) {
                    found = Some(v.clone());
                    break;
                }
                match d.get(b"Parent").and_then(|p| p.as_reference()) {
                    Ok(p) => cur = p,
                    Err(_) => break,
                }
            }
            if let Some(v) = found {
                add.push((key, v));
            }
        }
        if let Ok(Object::Dictionary(d)) = doc.get_object_mut(id) {
            for (k, v) in add {
                if !d.has(k.as_bytes()) {
                    d.set(k, v);
                }
            }
        }
    }
}

// "1-3,5,8-" -> [1,2,3,5,8,...,total]
fn parse_spec(spec: &str, total: u32) -> Result<Vec<u32>, String> {
    let num = |s: &str, part: &str| -> Result<u32, String> {
        s.trim().parse::<u32>().map_err(|_| format!("không hiểu: {part}"))
    };
    let mut set = BTreeSet::new();
    for part in spec.split(',') {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        let (a, b) = match part.split_once('-') {
            Some((a, b)) => (
                if a.trim().is_empty() { 1 } else { num(a, part)? },
                if b.trim().is_empty() { total } else { num(b, part)? },
            ),
            None => {
                let n = num(part, part)?;
                (n, n)
            }
        };
        if a == 0 || a > b || b > total {
            return Err(format!("trang ngoài phạm vi 1-{total}: {part}"));
        }
        for n in a..=b {
            set.insert(n);
        }
    }
    if set.is_empty() {
        return Err("chưa nhập số trang".into());
    }
    Ok(set.into_iter().collect())
}

fn save_keep(src: &Path, keep: &[u32], out: &Path) -> Result<(), String> {
    let mut doc = load_pdf(src)?;
    let total = doc.get_pages().len() as u32;
    let del: Vec<u32> = (1..=total).filter(|n| !keep.contains(n)).collect();
    doc.delete_pages(&del);
    doc.prune_objects();
    doc.compress();
    doc.save(out).map_err(|e| e.to_string())?;
    Ok(())
}

// ---------- Gộp ----------

fn merge_pdfs(files: &[String]) -> Result<PathBuf, String> {
    if files.len() < 2 {
        return Err("cần ít nhất 2 file PDF".into());
    }
    let mut max_id = 1u32;
    let mut page_ids: Vec<ObjectId> = Vec::new();
    let mut objects: BTreeMap<ObjectId, Object> = BTreeMap::new();

    for f in files {
        let mut doc = load_pdf(Path::new(f)).map_err(|e| format!("{f}: {e}"))?;
        flatten_inherited(&mut doc);
        doc.renumber_objects_with(max_id);
        max_id = doc.max_id + 1;
        page_ids.extend(doc.get_pages().into_values()); // đúng thứ tự trang
        objects.extend(doc.objects);
    }

    let mut out = Document::with_version("1.5");
    for (id, obj) in objects {
        // Bỏ cây trang và mục lục cũ, dựng lại bên dưới
        match obj.type_name().unwrap_or("") {
            "Catalog" | "Pages" | "Outlines" | "Outline" => {}
            _ => {
                out.objects.insert(id, obj);
            }
        }
    }
    out.max_id = max_id;
    let pages_id = out.new_object_id();

    for id in &page_ids {
        if let Ok(Object::Dictionary(d)) = out.get_object_mut(*id) {
            d.set("Parent", pages_id);
        }
    }
    let kids: Vec<Object> = page_ids.iter().map(|i| Object::Reference(*i)).collect();
    let count = kids.len() as i64;
    out.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => count,
        }),
    );
    let catalog_id = out.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    out.trailer.set("Root", catalog_id);
    out.renumber_objects();
    out.compress();

    let first = Path::new(&files[0]);
    let path = unique_path(&dir_of(first)?, &format!("{}_merged", stem_of(first)), "pdf");
    out.save(&path).map_err(|e| e.to_string())?;
    Ok(path)
}

// ---------- Tách ----------

fn extract_pages(src: &Path, spec: &str) -> Result<PathBuf, String> {
    let total = load_pdf(src)?.get_pages().len() as u32;
    let keep = parse_spec(spec, total)?;
    let out = unique_path(&dir_of(src)?, &format!("{}_pages", stem_of(src)), "pdf");
    save_keep(src, &keep, &out)?;
    Ok(out)
}

fn split_pages(src: &Path) -> Result<PathBuf, String> {
    let total = load_pdf(src)?.get_pages().len() as u32;
    if total > 100 {
        return Err("quá 100 trang, hãy dùng 'Tách trang' theo khoảng".into());
    }
    let stem = stem_of(src);
    let base = dir_of(src)?;
    let mut dir = base.join(format!("{stem}_split"));
    let mut n = 1;
    while dir.exists() {
        dir = base.join(format!("{stem}_split ({n})"));
        n += 1;
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for p in 1..=total {
        save_keep(src, &[p], &dir.join(format!("{stem}_p{p:03}.pdf")))?;
    }
    Ok(dir)
}

// ---------- Xoay ----------

fn rotate_pages(src: &Path, spec: &str, angle: i64) -> Result<PathBuf, String> {
    if ![90, 180, 270].contains(&angle) {
        return Err("góc xoay không hợp lệ".into());
    }
    let mut doc = load_pdf(src)?;
    flatten_inherited(&mut doc);
    let pages = doc.get_pages();
    let total = pages.len() as u32;
    let targets = if spec.trim().is_empty() {
        (1..=total).collect()
    } else {
        parse_spec(spec, total)?
    };
    for n in targets {
        if let Some(id) = pages.get(&n) {
            if let Ok(Object::Dictionary(d)) = doc.get_object_mut(*id) {
                let cur = d.get(b"Rotate").and_then(|r| r.as_i64()).unwrap_or(0);
                d.set("Rotate", (cur + angle).rem_euclid(360));
            }
        }
    }
    let out = unique_path(&dir_of(src)?, &format!("{}_rotated", stem_of(src)), "pdf");
    doc.save(&out).map_err(|e| e.to_string())?;
    Ok(out)
}

// ---------- Lệnh gọi từ giao diện ----------

#[tauri::command]
pub async fn pdf_tool(
    kind: String,
    files: Vec<String>,
    spec: String,
    angle: i64,
    out_dir: Option<String>,
) -> Result<Vec<ConvResult>, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<ConvResult>, String> {
        let _od = OutDirGuard::set(out_dir);
        let mk = |input: String, r: Result<PathBuf, String>| ConvResult {
            input,
            output: r.as_ref().ok().map(|p| p.to_string_lossy().to_string()),
            error: r.err(),
        };

        if kind == "pdf-merge" {
            let r = guard(|| merge_pdfs(&files));
            return Ok(vec![mk(format!("{} file", files.len()), r)]);
        }

        let mut out = Vec::new();
        for f in &files {
            let p = Path::new(f);
            let r = guard(|| match kind.as_str() {
                "pdf-extract" => extract_pages(p, &spec),
                "pdf-split" => split_pages(p),
                "pdf-rotate" => rotate_pages(p, &spec, angle),
                _ => Err("loại thao tác không hợp lệ".into()),
            });
            out.push(mk(f.clone(), r));
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}