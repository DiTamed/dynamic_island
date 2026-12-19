import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useSettings } from "../store/settings";

const COLORS = ["#4ade80", "#38bdf8", "#a78bfa", "#fb923c", "#f472b6"];

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#1c1c1e", borderRadius: 10, padding: "6px 10px", fontSize: 11, cursor: "pointer" }}
    >
      <span>{label}</span>
      <span style={{ width: 26, height: 14, borderRadius: 7, background: on ? "var(--accent)" : "#444", position: "relative" }}>
        <span style={{ position: "absolute", top: 2, left: on ? 14 : 2, width: 10, height: 10, borderRadius: 5, background: "#fff", transition: "left .15s" }} />
      </span>
    </div>
  );
}

export function SettingsTab() {
  const { accent, showStatsOnPill, autoCollapse, notifications, update } = useSettings();
  const [auto, setAuto] = useState(false);

  useEffect(() => { isEnabled().then(setAuto).catch(console.error); }, []);

  const toggleAuto = async () => {
    try {
      if (auto) await disable(); else await enable();
      setAuto(!auto);
    } catch (e) {
      console.error("[autostart]", e);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
        <span style={{ opacity: 0.6 }}>Màu chủ đạo</span>
        {COLORS.map((c) => (
          <span
            key={c}
            onClick={() => update({ accent: c })}
            style={{ width: 18, height: 18, borderRadius: 9, background: c, cursor: "pointer", outline: accent === c ? "2px solid #fff" : "none", outlineOffset: 2 }}
          />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <Toggle label="Chạy cùng Windows" on={auto} onClick={toggleAuto} />
        <Toggle label="CPU/RAM trên pill" on={showStatsOnPill} onClick={() => update({ showStatsOnPill: !showStatsOnPill })} />
        <Toggle label="Tự thu nhỏ" on={autoCollapse} onClick={() => update({ autoCollapse: !autoCollapse })} />
        <Toggle label="Hiện thông báo" on={notifications} onClick={() => update({ notifications: !notifications })} />
      </div>
      <button
        onClick={() => invoke("quit_app")}
        style={{ background: "#3a1c1c", color: "#ff8080", border: "none", borderRadius: 10, padding: "6px 0", fontSize: 11, cursor: "pointer" }}
      >
        ⏻ Thoát Dynamic Island
      </button>
    </div>
  );
}