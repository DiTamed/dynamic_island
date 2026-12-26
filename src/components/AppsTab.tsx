import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useApps } from "../store/apps";

const chip = (on: boolean): React.CSSProperties => ({
  background: on ? "var(--accent)" : "#1c1c1e", color: on ? "#000" : "#fff",
  border: "none", borderRadius: 10, padding: "3px 8px", fontSize: 10.5, cursor: "pointer",
  display: "flex", alignItems: "center", gap: 4, flexShrink: 0,
});
const iconBtn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 2,
  display: "flex", alignItems: "center", opacity: 0.8,
};

export function AppsTab() {
  const { apps, sections, loaded, load, sectionOf, move, addSection, renameSection, removeSection } = useApps();
  const [cur, setCur] = useState<string>("dev");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<null | { id: string | "new"; text: string }>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { load(); }, [load]);

  const bySection = useMemo(() => {
    const m: Record<string, typeof apps> = {};
    for (const a of apps) (m[sectionOf(a)] ??= []).push(a);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps, sections, useApps.getState().assign]);

  const shown = q.trim()
    ? apps.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()))
    : bySection[cur] ?? [];

  const launch = (path: string) => {
    setErr(null);
    invoke("spotlight_launch", { path }).catch((e) => setErr(String(e)));
  };

  const commit = () => {
    if (!editing) return;
    if (editing.id === "new") addSection(editing.text);
    else renameSection(editing.id, editing.text);
    setEditing(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", gap: 3, overflowX: "auto", flexShrink: 0, paddingBottom: 2 }}>
        {sections.map((s) => (
          <button key={s.id} style={chip(!q && cur === s.id)} onClick={() => { setQ(""); setCur(s.id); }}>
            {s.name} <span style={{ opacity: 0.6 }}>{(bySection[s.id] ?? []).length}</span>
          </button>
        ))}
        <button style={chip(false)} onClick={() => setEditing({ id: "new", text: "" })} title="Thêm nhóm"><Plus size={12} /></button>
        <button style={chip(false)} onClick={() => load()} title="Quét lại"><RefreshCw size={12} /></button>
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
        {editing ? (
          <>
            <input
              autoFocus
              value={editing.text}
              onChange={(e) => setEditing({ ...editing, text: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(null); }}
              placeholder={editing.id === "new" ? "Tên nhóm mới" : "Tên nhóm"}
              style={{ flex: 1, minWidth: 0, background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 8, padding: "4px 8px", fontSize: 11, outline: "none", userSelect: "text" }}
            />
            <button style={chip(true)} onClick={commit}>Lưu</button>
            <button style={chip(false)} onClick={() => setEditing(null)}>Hủy</button>
          </>
        ) : (
          <>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Lọc theo tên…"
              style={{ flex: 1, minWidth: 0, background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 8, padding: "4px 8px", fontSize: 11, outline: "none", userSelect: "text" }}
            />
            {!q && cur !== "other" && (
              <>
                <button style={iconBtn} title="Đổi tên nhóm" onClick={() => setEditing({ id: cur, text: sections.find((s) => s.id === cur)?.name ?? "" })}><Pencil size={13} /></button>
                <button style={iconBtn} title="Xóa nhóm (ứng dụng chuyển về Khác)" onClick={() => { removeSection(cur); setCur("other"); }}><Trash2 size={13} /></button>
              </>
            )}
          </>
        )}
      </div>

      {err && <div style={{ fontSize: 10, color: "#ff8080" }}>{err}</div>}

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
        {!loaded && <div style={{ fontSize: 11, opacity: 0.5 }}>Đang quét ứng dụng…</div>}
        {loaded && shown.length === 0 && (
          <div style={{ fontSize: 11, opacity: 0.5, padding: "6px 2px" }}>
            {q ? "Không có ứng dụng khớp." : "Nhóm này chưa có ứng dụng. Đổi nhóm cho ứng dụng ở các nhóm khác."}
          </div>
        )}
        {shown.map((a) => (
          <div key={a.path} style={{ display: "flex", alignItems: "center", gap: 6, background: "#1c1c1e", borderRadius: 8, padding: "3px 8px", fontSize: 11, flexShrink: 0 }}>
            <span title={a.path} onClick={() => launch(a.path)} style={{ flex: 1, minWidth: 0, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {a.name}
            </span>
            <select
              value={sectionOf(a)}
              onChange={(e) => move(a.path, e.target.value)}
              title="Chuyển sang nhóm khác"
              style={{ background: "#2a2a2c", color: "#ddd", border: "none", borderRadius: 6, fontSize: 10, padding: "1px 2px", maxWidth: 70 }}
            >
              {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}