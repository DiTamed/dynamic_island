import { useEffect } from "react";
import { useUpdater } from "../hooks/useUpdater";

// Dòng "Cập nhật" đặt trong tab Cài đặt. Tự kiểm tra một lần sau khi mở app.
export function UpdateRow() {
  const { status, version, progress, error, check, install } = useUpdater();

  useEffect(() => {
    const t = window.setTimeout(() => useUpdater.getState().check(), 15000);
    return () => clearTimeout(t);
  }, []);

  const btn: React.CSSProperties = {
    background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 10,
    padding: "3px 10px", fontSize: 10.5, cursor: "pointer",
  };

  const text =
    status === "checking" ? "Đang kiểm tra…" :
    status === "none" ? "Bạn đang dùng bản mới nhất" :
    status === "available" ? `Có bản mới ${version}` :
    status === "downloading" ? `Đang tải ${progress}%…` :
    status === "error" ? `Lỗi: ${error}` : "";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 10.5, flexShrink: 0 }}>
      <span style={{ flex: 1, opacity: status === "error" ? 1 : 0.75, color: status === "error" ? "#ff8080" : undefined,
        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={text}>
        {text}
      </span>
      {status === "available" ? (
        <button style={{ ...btn, background: "var(--accent)", color: "#000" }} onClick={install}>Cập nhật & khởi động lại</button>
      ) : (
        <button style={btn} onClick={check} disabled={status === "checking" || status === "downloading"}>
          Kiểm tra cập nhật
        </button>
      )}
    </div>
  );
}