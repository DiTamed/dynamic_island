import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland } from "../store/island";

export function ClipboardTab() {
  const { clips, removeClip, clearClips } = useIsland();
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const copy = async (text: string) => {
    setCopyError(null);
    try {
      await invoke("set_clipboard", { text });
      setCopied(text);
      setTimeout(() => setCopied((c) => (c === text ? null : c)), 3000);
    } catch (error) {
      setCopied(null);
      setCopyError(String(error));
    }
  };

  if (clips.length === 0) {
    return (
      <div style={{ textAlign: "center", fontSize: 12, opacity: 0.5 }}>
        Chưa có gì được copy
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, opacity: 0.6 }}>
        <span>{clips.length} mục gần đây</span>
        <span style={{ cursor: "pointer" }} onClick={clearClips}>Xóa tất cả</span>
      </div>
      {copyError && <div style={{ fontSize: 10, color: "#ff8080" }}>Không copy được: {copyError}</div>}
      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4, minHeight: 0 }}>
        {clips.map((c) => (
          <div
            key={c}
            onClick={() => copy(c)}
            style={{
              display: "flex", alignItems: "center", gap: 8,
              background: "#1c1c1e", borderRadius: 10, padding: "6px 10px",
              fontSize: 11, cursor: "pointer", flexShrink: 0,
            }}
          >
            <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {copied === c ? "✓ Đã copy" : c.replace(/\s+/g, " ")}
            </span>
            <span
              onClick={(e) => { e.stopPropagation(); removeClip(c); }}
              style={{ opacity: 0.5, cursor: "pointer" }}
            >
              ✕
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
