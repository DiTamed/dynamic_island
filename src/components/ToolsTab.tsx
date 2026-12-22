import { invoke } from "@tauri-apps/api/core";
import { Activity, Calculator, FileText, Folder, Scissors, Settings, type LucideIcon } from "lucide-react";
import { usePersisted } from "../lib/storage";

const TOOLS: { Icon: LucideIcon; label: string; target: string }[] = [
  { Icon: Scissors, label: "Chụp màn hình", target: "ms-screenclip:" },
  { Icon: FileText, label: "Notepad", target: "notepad" },
  { Icon: Calculator, label: "Máy tính", target: "calc" },
  { Icon: Folder, label: "Explorer", target: "explorer" },
  { Icon: Activity, label: "Task Manager", target: "taskmgr" },
  { Icon: Settings, label: "Cài đặt Windows", target: "ms-settings:" },
];

export function ToolsTab() {
  // Ghi chú lưu ra file island.json, lần đầu tự chuyển dữ liệu cũ từ localStorage sang
  const [notes, setNotes] = usePersisted<string>("notes", "", "island.notes");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", minHeight: 0 }}>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Ghi chú nhanh..."
        spellCheck={false}
        style={{
          flex: 1, minHeight: 0, resize: "none", background: "#1c1c1e",
          color: "#fff", border: "none", borderRadius: 10, padding: 8,
          fontSize: 12, fontFamily: "inherit", outline: "none", userSelect: "text",
        }}
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
        {TOOLS.map(({ Icon, label, target }) => (
          <button
            key={target}
            title={label}
            onClick={() => invoke("launch", { target }).catch(console.error)}
            style={{
              background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 10,
              height: 34, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Icon size={17} strokeWidth={2} />
          </button>
        ))}
      </div>
    </div>
  );
}