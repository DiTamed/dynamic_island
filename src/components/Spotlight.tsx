import { useEffect, useRef } from "react";
import { AppWindow, File as FileIcon, Folder, Search, Sparkles } from "lucide-react";
import { useSpotlight } from "../store/spotlight";

const KIND_ICON = { app: AppWindow, folder: Folder, file: FileIcon } as const;
const KIND_LABEL = { app: "Ứng dụng", folder: "Thư mục", file: "Tệp" } as const;

// Phủ lên vùng nội dung của đảo khi mở Spotlight (Alt+Space)
export function Spotlight() {
  const { mode, query, results, sel, setQuery, move, switchMode, launch, close } = useSpotlight();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Chờ đảo mở rộng xong và Windows trao focus rồi mới focus ô nhập
    const t = window.setTimeout(() => input.current?.focus(), 60);
    return () => clearTimeout(t);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Tab") { e.preventDefault(); switchMode(); }
    else if (e.key === "Enter") { e.preventDefault(); launch(); }
    else if (e.key === "Escape") {
      e.preventDefault();
      // Esc: đang ở chế độ AI thì thoát về Search, còn lại đóng Spotlight
      if (mode === "ai") switchMode(); else close();
    }
  };

  const tab = (on: boolean): React.CSSProperties => ({
    background: on ? "var(--accent)" : "#1c1c1e", color: on ? "#000" : "#fff",
    border: "none", borderRadius: 10, padding: "2px 8px", fontSize: 10.5, cursor: "pointer",
    display: "flex", alignItems: "center", gap: 4,
  });

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "absolute", top: 36, left: 0, right: 0, bottom: 0, background: "#000",
        padding: "6px 16px 10px", display: "flex", flexDirection: "column", gap: 6, zIndex: 5,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#1c1c1e", borderRadius: 12, padding: "6px 10px" }}>
        {mode === "search" ? <Search size={15} style={{ opacity: 0.7 }} /> : <Sparkles size={15} style={{ opacity: 0.7 }} />}
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={mode === "search" ? "Tìm ứng dụng, thư mục, tệp trên Desktop…" : "Hỏi AI…"}
          spellCheck={false}
          style={{ flex: 1, minWidth: 0, background: "none", border: "none", outline: "none", color: "#fff", fontSize: 13, userSelect: "text" }}
        />
        <button style={tab(mode === "search")} onClick={() => mode !== "search" && switchMode()}>Search</button>
        <button style={tab(mode === "ai")} onClick={() => mode !== "ai" && switchMode()}>AI</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 2, overflow: "hidden" }}>
        {mode === "ai" ? (
          <div style={{ fontSize: 11.5, opacity: 0.6, padding: "8px 4px" }}>
            Chế độ AI chưa có. Nhấn Tab hoặc Esc để quay lại Search.
          </div>
        ) : results.length === 0 ? (
          <div style={{ fontSize: 11.5, opacity: 0.5, padding: "8px 4px" }}>
            {query.trim() ? "Không tìm thấy" : "Gõ để tìm. Danh sách lấy từ Start Menu và Desktop."}
          </div>
        ) : (
          results.slice(0, 5).map((r, i) => {
            const Icon = KIND_ICON[r.kind] ?? FileIcon;
            return (
              <div
                key={r.path}
                onMouseMove={() => i !== sel && useSpotlight.setState({ sel: i })}
                onClick={() => { useSpotlight.setState({ sel: i }); launch(); }}
                style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "4px 8px", borderRadius: 8,
                  fontSize: 12, cursor: "pointer", background: i === sel ? "#2a2a2c" : "transparent",
                }}
              >
                <Icon size={14} style={{ opacity: 0.8, flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span>
                <span style={{ fontSize: 10, opacity: 0.45 }}>{KIND_LABEL[r.kind]}</span>
              </div>
            );
          })
        )}
      </div>

      <div style={{ fontSize: 9.5, opacity: 0.4, textAlign: "center" }}>
        ↑↓ chọn · Enter mở · Tab đổi Search/AI · Esc đóng
      </div>
    </div>
  );
}