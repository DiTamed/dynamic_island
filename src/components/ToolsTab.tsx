import { invoke } from "@tauri-apps/api/core";
import { usePersisted } from "../lib/storage";

const KEY = "island.notes";


const TOOLS = [
  { icon: "✂️", label: "Chụp màn hình", target: "ms-screenclip:" },
  { icon: "📝", label: "Notepad", target: "notepad" },
  { icon: "🧮", label: "Máy tính", target: "calc" },
  { icon: "📁", label: "Explorer", target: "explorer" },
  { icon: "📊", label: "Task Mgr", target: "taskmgr" },
  { icon: "⚙️", label: "Cài đặt", target: "ms-settings:" },
];

export function ToolsTab() {
  const [notes, setNotes] = usePersisted<string>("notes", "", "island.notes");

  const onChange = (v: string) => {
    setNotes(v);
    try { localStorage.setItem(KEY, v); } catch { /* bỏ qua */ }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", minHeight: 0 }}>
      <textarea
        value={notes}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Ghi chú nhanh..."
        spellCheck={false}
        style={{
          flex: 1, minHeight: 0, resize: "none", background: "#1c1c1e",
          color: "#fff", border: "none", borderRadius: 10, padding: 8,
          fontSize: 12, fontFamily: "inherit", outline: "none", userSelect: "text",
        }}
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
        {TOOLS.map((t) => (
          <button
            key={t.target}
            title={t.label}
            onClick={() => invoke("launch", { target: t.target }).catch(console.error)}
            style={{
              background: "#1c1c1e", border: "none", borderRadius: 10,
              height: 34, fontSize: 16, cursor: "pointer",
            }}
          >
            {t.icon}
          </button>
        ))}
      </div>
    </div>
  );
}