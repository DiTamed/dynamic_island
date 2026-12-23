import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useSettings, type DockSide } from "../store/settings";
import { Power } from "lucide-react";
const COLORS = ["#4ade80", "#38bdf8", "#a78bfa", "#fb923c", "#f472b6"];
const DOCKS: { id: DockSide; label: string }[] = [
  { id: "top", label: "Trên" },
  { id: "left", label: "Trái" },
  { id: "right", label: "Phải" },
];

function Toggle({
  label,
  on,
  onClick,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        background: "#1c1c1e",
        borderRadius: 10,
        padding: "4px 9px",
        fontSize: 10.5,
        cursor: "pointer",
      }}
    >
      <span>{label}</span>
      <span
        style={{
          width: 26,
          height: 14,
          borderRadius: 7,
          background: on ? "var(--accent)" : "#444",
          position: "relative",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: on ? 14 : 2,
            width: 10,
            height: 10,
            borderRadius: 5,
            background: "#fff",
            transition: "left .15s",
          }}
        />
      </span>
    </div>
  );
}

export function SettingsTab() {
  const s = useSettings();
  const [auto, setAuto] = useState(false);

  useEffect(() => {
    isEnabled().then(setAuto).catch(console.error);
  }, []);

  const toggleAuto = async () => {
    try {
      if (auto) await disable();
      else await enable();
      setAuto(!auto);
    } catch (e) {
      console.error("[autostart]", e);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        maxHeight: "100%",
        overflowY: "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: 11,
          flexShrink: 0,
        }}
      >
        <span style={{ opacity: 0.6 }}>Màu chủ đạo</span>
        {COLORS.map((c) => (
          <span
            key={c}
            onClick={() => s.update({ accent: c })}
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              background: c,
              cursor: "pointer",
              outline: s.accent === c ? "2px solid #fff" : "none",
              outlineOffset: 2,
            }}
          />
        ))}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          flexShrink: 0,
        }}
      >
        <span style={{ opacity: 0.6, marginRight: 2 }}>Vị trí nút</span>
        {DOCKS.map((d) => (
          <button
            key={d.id}
            onClick={() => s.update({ dock: d.id })}
            style={{
              background: s.dock === d.id ? "var(--accent)" : "#1c1c1e",
              color: s.dock === d.id ? "#000" : "#fff",
              border: "none",
              borderRadius: 10,
              padding: "3px 12px",
              fontSize: 10.5,
              cursor: "pointer",
            }}
          >
            {d.label}
          </button>
        ))}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 5,
          flexShrink: 0,
        }}
      >
        <Toggle label="Chạy cùng Windows" on={auto} onClick={toggleAuto} />
        <Toggle
          label="CPU/RAM trên pill"
          on={s.showStatsOnPill}
          onClick={() => s.update({ showStatsOnPill: !s.showStatsOnPill })}
        />
        <Toggle
          label="Tự thu nhỏ"
          on={s.autoCollapse}
          onClick={() => s.update({ autoCollapse: !s.autoCollapse })}
        />
        <Toggle
          label="Banner thông báo"
          on={s.notifications}
          onClick={() => s.update({ notifications: !s.notifications })}
        />
        <Toggle
          label="Card PDF mới"
          on={s.pdfCard}
          onClick={() => s.update({ pdfCard: !s.pdfCard })}
        />
        <Toggle
          label="Card Zalo"
          on={s.zaloCard}
          onClick={() => s.update({ zaloCard: !s.zaloCard })}
        />
        <Toggle
          label="Ẩn nội dung Zalo"
          on={s.zaloHideBody}
          onClick={() => s.update({ zaloHideBody: !s.zaloHideBody })}
        />
        <Toggle
          label="Ẩn khi fullscreen"
          on={s.hideOnFullscreen}
          onClick={() => s.update({ hideOnFullscreen: !s.hideOnFullscreen })}
        />
        <Toggle
          label="Pill xuyên chuột"
          on={s.passThrough}
          onClick={() => s.update({ passThrough: !s.passThrough })}
        />
        <Toggle
          label="Theo màu Windows"
          on={s.syncAccent}
          onClick={() => s.update({ syncAccent: !s.syncAccent })}
        />
      </div>

      <button
        onClick={() => invoke("quit_app")}
        style={{
          background: "#3a1c1c",
          color: "#ff8080",
          border: "none",
          borderRadius: 10,
          padding: "5px 0",
          fontSize: 11,
          cursor: "pointer",
          flexShrink: 0,
        }}
      >
        <Power size={13} style={{ marginRight: 6, verticalAlign: "-2px" }} />
        Thoát Dynamic Island
      </button>
      <Toggle
        label="Đồng hồ góc phải"
        on={s.showClock}
        onClick={() => s.update({ showClock: !s.showClock })}
      />
    </div>
  );
}
