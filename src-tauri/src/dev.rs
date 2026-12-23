// Phase 11: widget cho dev - Git, Docker, cổng localhost
use serde::Serialize;
use std::collections::BTreeMap;
use std::os::windows::process::CommandExt as _;
use std::path::Path;
use std::process::Command;

fn cmd(program: &str) -> Command {
    let mut c = Command::new(program);
    c.creation_flags(0x08000000); // CREATE_NO_WINDOW: không nháy cửa sổ đen
    c
}

fn run(c: &mut Command) -> Result<String, String> {
    let o = c.output().map_err(|e| e.to_string())?;
    if o.status.success() {
        Ok(String::from_utf8_lossy(&o.stdout).to_string())
    } else {
        Err(String::from_utf8_lossy(&o.stderr).trim().to_string())
    }
}

// ---------- Git ----------
#[derive(Serialize, Default)]
pub struct GitInfo {
    branch: String,
    ahead: u32,
    behind: u32,
    changed: u32,
    untracked: u32,
    last: String,
}

#[tauri::command]
pub async fn git_status(repo: String) -> Result<GitInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !Path::new(&repo).is_dir() {
            return Err("thư mục không tồn tại".to_string());
        }
        let mut c = cmd("git");
        c.args(["-C", repo.as_str(), "status", "--porcelain=v2", "--branch"]);
        let out = run(&mut c).map_err(|e| if e.is_empty() { "không phải repo git".into() } else { e })?;

        let mut g = GitInfo::default();
        for l in out.lines() {
            if let Some(b) = l.strip_prefix("# branch.head ") {
                g.branch = b.to_string();
            } else if let Some(ab) = l.strip_prefix("# branch.ab ") {
                for t in ab.split_whitespace() {
                    if let Some(n) = t.strip_prefix('+') {
                        g.ahead = n.parse().unwrap_or(0);
                    } else if let Some(n) = t.strip_prefix('-') {
                        g.behind = n.parse().unwrap_or(0);
                    }
                }
            } else if l.starts_with("1 ") || l.starts_with("2 ") || l.starts_with("u ") {
                g.changed += 1;
            } else if l.starts_with("? ") {
                g.untracked += 1;
            }
        }
        let mut c = cmd("git");
        c.args(["-C", repo.as_str(), "log", "-1", "--pretty=format:%s (%cr)"]);
        g.last = run(&mut c).unwrap_or_default();
        Ok(g)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Chỉ cho phép fetch (không làm thay đổi code của bạn)
#[tauri::command]
pub async fn git_fetch(repo: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !Path::new(&repo).is_dir() {
            return Err("thư mục không tồn tại".to_string());
        }
        let mut c = cmd("git");
        c.args(["-C", repo.as_str(), "fetch", "--quiet"]);
        run(&mut c).map(|_| ())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------- Docker ----------
#[derive(Serialize)]
pub struct Container {
    id: String,
    name: String,
    image: String,
    status: String,
    ports: String,
    running: bool,
}

#[tauri::command]
pub async fn docker_list() -> Result<Vec<Container>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut c = cmd("docker");
        c.args(["ps", "-a", "--format", "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}|{{.Ports}}"]);
        let out = run(&mut c).map_err(|e| {
            if e.is_empty() || e.contains("daemon") || e.contains("pipe") {
                "Docker chưa chạy".to_string()
            } else {
                e
            }
        })?;
        Ok(out
            .lines()
            .filter_map(|l| {
                let p: Vec<&str> = l.splitn(5, '|').collect();
                if p.len() < 4 {
                    return None;
                }
                Some(Container {
                    id: p[0].into(),
                    name: p[1].into(),
                    image: p[2].into(),
                    status: p[3].into(),
                    ports: p.get(4).unwrap_or(&"").to_string(),
                    running: p[3].starts_with("Up"),
                })
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn docker_action(id: String, action: String) -> Result<(), String> {
    // Chỉ nhận ID dạng hex và 3 hành động an toàn
    if id.len() < 4 || id.len() > 64 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("ID container không hợp lệ".into());
    }
    let act = match action.as_str() {
        "start" | "stop" | "restart" => action,
        _ => return Err("hành động không hợp lệ".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let mut c = cmd("docker");
        c.args([act.as_str(), id.as_str()]);
        run(&mut c).map(|_| ())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------- Cổng đang lắng nghe ----------
#[derive(Serialize)]
pub struct PortInfo {
    port: u16,
    pid: u32,
    name: String,
}

#[tauri::command]
pub async fn list_ports() -> Result<Vec<PortInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut c = cmd("netstat");
        c.args(["-ano", "-p", "tcp"]);
        let out = run(&mut c)?;

        // Dòng đang lắng nghe có địa chỉ đối tác kết thúc bằng ":0" (không phụ thuộc ngôn ngữ Windows)
        let mut map: BTreeMap<u16, u32> = BTreeMap::new();
        for l in out.lines() {
            let t: Vec<&str> = l.split_whitespace().collect();
            if t.len() >= 5 && t[0] == "TCP" && t[2].ends_with(":0") {
                if let (Some(p), Ok(pid)) = (t[1].rsplit(':').next(), t[4].parse::<u32>()) {
                    if let Ok(port) = p.parse::<u16>() {
                        if port >= 1024 {
                            map.entry(port).or_insert(pid);
                        }
                    }
                }
            }
        }

        // pid -> tên tiến trình
        let mut names: BTreeMap<u32, String> = BTreeMap::new();
        let mut c = cmd("tasklist");
        c.args(["/FO", "CSV", "/NH"]);
        if let Ok(o) = run(&mut c) {
            for l in o.lines() {
                let f: Vec<&str> = l.trim().trim_matches('"').split("\",\"").collect();
                if f.len() >= 2 {
                    if let Ok(pid) = f[1].parse::<u32>() {
                        names.insert(pid, f[0].to_string());
                    }
                }
            }
        }

        Ok(map
            .into_iter()
            .take(40)
            .map(|(port, pid)| PortInfo { port, pid, name: names.get(&pid).cloned().unwrap_or_default() })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Chỉ mở http://localhost:PORT hoặc http://127.0.0.1:PORT
#[tauri::command]
pub fn open_local(port: u16) -> Result<(), String> {
    if port < 1 {
        return Err("cổng không hợp lệ".into());
    }
    Command::new("explorer.exe")
        .arg(format!("http://localhost:{port}"))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}