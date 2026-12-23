import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowDown, ArrowUp, ExternalLink, GitBranch, Plus, Play, RotateCw, Square, X,
} from "lucide-react";
import { getStore } from "../lib/storage";

type Sub = "git" | "docker" | "ports";

interface GitInfo { branch: string; ahead: number; behind: number; changed: number; untracked: number; last: string }
interface Container { id: string; name: string; image: string; status: string; ports: string; running: boolean }
interface PortInfo { port: number; pid: number; name: string }

const chip = (on: boolean): React.CSSProperties => ({
  background: on ? "var(--accent)" : "#1c1c1e", color: on ? "#000" : "#fff",
  border: "none", borderRadius: 10, padding: "3px 8px", fontSize: 10.5, cursor: "pointer",
  display: "flex", alignItems: "center", gap: 4,
});
const iconBtn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff", cursor: "pointer",
  padding: 2, display: "flex", alignItems: "center", opacity: 0.85,
};
const rowStyle: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 6, background: "#1c1c1e",
  borderRadius: 8, padding: "4px 8px", fontSize: 10.5, flexShrink: 0,
};
const ellipsis: React.CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

// Hỏi lại định kỳ, chỉ chạy khi thành phần đang hiển thị
function usePoll(fn: () => Promise<void>, ms: number, deps: unknown[]) {
  useEffect(() => {
    let alive = true;
    let t: number | undefined;
    const tick = async () => {
      await fn().catch(() => {});
      if (alive) t = window.setTimeout(tick, ms);
    };
    tick();
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

function GitPane() {
  const [repos, setRepos] = useState<string[]>([]);
  const [cur, setCur] = useState<string | null>(null);
  const [info, setInfo] = useState<GitInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getStore().then(async (s) => {
      const r = (await s.get<string[]>("devRepos")) ?? [];
      const c = (await s.get<string>("devRepo")) ?? null;
      setRepos(r);
      setCur(c && r.includes(c) ? c : r[0] ?? null);
    }).catch(console.error);
  }, []);

  const save = (r: string[], c: string | null) => {
    setRepos(r); setCur(c);
    getStore().then(async (s) => {
      await s.set("devRepos", r);
      if (c) await s.set("devRepo", c); else await s.delete("devRepo");
    }).catch(console.error);
  };

  const add = async () => {
    const sel = await open({ directory: true, multiple: false });
    if (typeof sel === "string" && !repos.includes(sel)) save([...repos, sel], sel);
  };
  const remove = (r: string) => {
    const next = repos.filter((x) => x !== r);
    save(next, cur === r ? next[0] ?? null : cur);
  };

  const load = async () => {
    if (!cur) { setInfo(null); return; }
    try { setInfo(await invoke<GitInfo>("git_status", { repo: cur })); setErr(null); }
    catch (e) { setInfo(null); setErr(String(e)); }
  };
  usePoll(load, 5000, [cur]);

  const fetchNow = async () => {
    if (!cur) return;
    setBusy(true);
    try { await invoke("git_fetch", { repo: cur }); await load(); }
    catch (e) { setErr(String(e)); }
    setBusy(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
        {repos.map((r) => (
          <span key={r} style={{ display: "flex" }}>
            <button style={{ ...chip(cur === r), borderRadius: "10px 0 0 10px" }} onClick={() => setCur(r)} title={r}>
              {baseName(r)}
            </button>
            <button style={{ ...chip(cur === r), borderRadius: "0 10px 10px 0", padding: "3px 4px" }} onClick={() => remove(r)} title="Bỏ repo">
              <X size={11} />
            </button>
          </span>
        ))}
        <button style={chip(false)} onClick={add}><Plus size={12} /> Thêm repo</button>
      </div>

      {!cur && <div style={{ fontSize: 10.5, opacity: 0.6 }}>Chọn thư mục repo git để theo dõi.</div>}
      {err && <div style={{ fontSize: 10.5, color: "#ff8080" }}>{err}</div>}
      {info && (
        <div style={{ ...rowStyle, flexDirection: "column", alignItems: "stretch", gap: 4, padding: "8px 10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
            <GitBranch size={14} />
            <b style={ellipsis}>{info.branch}</b>
            <span style={{ display: "flex", alignItems: "center", opacity: info.ahead ? 1 : 0.4 }}><ArrowUp size={12} />{info.ahead}</span>
            <span style={{ display: "flex", alignItems: "center", opacity: info.behind ? 1 : 0.4 }}><ArrowDown size={12} />{info.behind}</span>
            <span style={{ flex: 1 }} />
            <button style={chip(false)} onClick={fetchNow} disabled={busy}>
              <RotateCw size={11} /> {busy ? "Đang fetch…" : "Fetch"}
            </button>
          </div>
          <div style={{ opacity: 0.85 }}>
            {info.changed} tệp đã sửa · {info.untracked} tệp mới chưa theo dõi
          </div>
          {info.last && <div style={{ opacity: 0.6, ...ellipsis }} title={info.last}>{info.last}</div>}
        </div>
      )}
    </div>
  );
}

function DockerPane() {
  const [list, setList] = useState<Container[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    try { setList(await invoke<Container[]>("docker_list")); setErr(null); }
    catch (e) { setList([]); setErr(String(e)); }
  };
  usePoll(load, 4000, []);

  const act = async (id: string, action: string) => {
    setBusyId(id);
    try { await invoke("docker_action", { id, action }); } catch (e) { setErr(String(e)); }
    await load();
    setBusyId(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minHeight: 0, overflowY: "auto" }}>
      {err && <div style={{ fontSize: 10.5, color: "#ff8080" }}>{err}</div>}
      {!err && list.length === 0 && <div style={{ fontSize: 10.5, opacity: 0.6 }}>Chưa có container nào.</div>}
      {list.map((c) => (
        <div key={c.id} style={rowStyle}>
          <span style={{ width: 7, height: 7, borderRadius: 4, flexShrink: 0, background: c.running ? "#30d158" : "#636366" }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={ellipsis}><b>{c.name}</b> <span style={{ opacity: 0.55 }}>{c.image}</span></div>
            <div style={{ opacity: 0.55, fontSize: 9.5, ...ellipsis }} title={c.ports}>{c.status}{c.ports ? ` · ${c.ports}` : ""}</div>
          </div>
          {busyId === c.id ? (
            <span style={{ opacity: 0.6 }}>…</span>
          ) : c.running ? (
            <>
              <button style={iconBtn} title="Khởi động lại" onClick={() => act(c.id, "restart")}><RotateCw size={13} /></button>
              <button style={iconBtn} title="Dừng" onClick={() => act(c.id, "stop")}><Square size={13} /></button>
            </>
          ) : (
            <button style={iconBtn} title="Chạy" onClick={() => act(c.id, "start")}><Play size={13} /></button>
          )}
        </div>
      ))}
    </div>
  );
}

function PortsPane() {
  const [list, setList] = useState<PortInfo[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    try { setList(await invoke<PortInfo[]>("list_ports")); setErr(null); }
    catch (e) { setErr(String(e)); }
  };
  usePoll(load, 4000, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minHeight: 0, overflowY: "auto" }}>
      {err && <div style={{ fontSize: 10.5, color: "#ff8080" }}>{err}</div>}
      {!err && list.length === 0 && <div style={{ fontSize: 10.5, opacity: 0.6 }}>Không có cổng nào (≥1024) đang lắng nghe.</div>}
      {list.map((p) => (
        <div key={p.port} style={rowStyle}>
          <b style={{ width: 48 }}>:{p.port}</b>
          <span style={{ flex: 1, opacity: 0.7, ...ellipsis }}>{p.name || "?"} <span style={{ opacity: 0.5 }}>pid {p.pid}</span></span>
          <button style={iconBtn} title="Mở trong trình duyệt" onClick={() => invoke("open_local", { port: p.port }).catch(console.error)}>
            <ExternalLink size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function DevTab() {
  const [sub, setSub] = useState<Sub>("git");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", gap: 4 }}>
        <button style={chip(sub === "git")} onClick={() => setSub("git")}>Git</button>
        <button style={chip(sub === "docker")} onClick={() => setSub("docker")}>Docker</button>
        <button style={chip(sub === "ports")} onClick={() => setSub("ports")}>Cổng localhost</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {sub === "git" && <GitPane />}
        {sub === "docker" && <DockerPane />}
        {sub === "ports" && <PortsPane />}
      </div>
    </div>
  );
}