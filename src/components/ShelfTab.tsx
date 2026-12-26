import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Copy, File as FileIcon, FolderOpen, Plus, Trash2, X } from "lucide-react";
import { useShelf } from "../store/shelf";

const chip: React.CSSProperties = {
  background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 10, padding: "3px 8px",
  fontSize: 10.5, cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
};
const iconBtn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 2,
  display: "flex", alignItems: "center", opacity: 0.8,
};

type ShelfActionCommand = "shelf_open" | "shelf_copy" | "shelf_reveal";

export function ShelfTab() {
  const { items, init, add, remove, clear } = useShelf();
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => () => {
    if (statusTimer.current) clearTimeout(statusTimer.current);
  }, []);

  const showStatus = (message: string) => {
    setStatusMessage(message);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => {
      setStatusMessage(null);
      statusTimer.current = null;
    }, 3000);
  };

  const chooseFiles = async () => {
    const selectedPaths = await open({ multiple: true });
    if (selectedPaths) add(Array.isArray(selectedPaths) ? selectedPaths : [selectedPaths]);
  };

  const runShelfAction = (command: ShelfActionCommand, filePath: string) => {
    setErrorMessage(null);
    setStatusMessage(null);
    invoke(command, { path: filePath })
      .then(() => {
        if (command === "shelf_copy") {
          showStatus("Đã copy tệp, hãy dán (Ctrl+V) vào ứng dụng cần gửi");
        }
      })
      .catch((error) => setErrorMessage(String(error)));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
        <b style={{ flex: 1 }}>Kệ tệp <span style={{ opacity: 0.5, fontWeight: 400 }}>({items.length})</span></b>
        <button style={chip} onClick={chooseFiles}><Plus size={12} /> Thêm…</button>
        {items.length > 0 && <button style={chip} onClick={clear}><Trash2 size={12} /> Xóa hết</button>}
      </div>

      {errorMessage && <div style={{ fontSize: 10, color: "#ff8080" }}>{errorMessage}</div>}
      {statusMessage && <div style={{ fontSize: 10, color: "#c7c7cc" }}>{statusMessage}</div>}

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
        {items.length === 0 && (
          <div style={{ fontSize: 11, opacity: 0.55, textAlign: "center", padding: "18px 8px", border: "1.5px dashed #3a3a3c", borderRadius: 10 }}>
            Kéo tệp vào đây để giữ tạm, hoặc bấm Thêm…
          </div>
        )}
        {items.map((item) => (
          <div key={item.path} style={{ display: "flex", alignItems: "center", gap: 6, background: "#1c1c1e", borderRadius: 8, padding: "4px 6px", fontSize: 10.5, flexShrink: 0 }}>
            <FileIcon size={13} style={{ opacity: 0.6, flexShrink: 0 }} />
            <span
              title={item.path}
              onClick={() => runShelfAction("shelf_open", item.path)}
              style={{ flex: 1, minWidth: 0, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
            >
              {item.name}
            </span>
            <button style={iconBtn} title="Copy tệp (rồi dán vào ứng dụng khác)" onClick={() => runShelfAction("shelf_copy", item.path)}><Copy size={13} /></button>
            <button style={iconBtn} title="Hiện trong thư mục" onClick={() => runShelfAction("shelf_reveal", item.path)}><FolderOpen size={13} /></button>
            <button style={iconBtn} title="Bỏ khỏi kệ (không xóa tệp)" onClick={() => remove(item.path)}><X size={13} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
