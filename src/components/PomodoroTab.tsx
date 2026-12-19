import { useIsland, POMO_SECONDS, fmtTime } from "../store/island";

const btn: React.CSSProperties = {
  background: "#1c1c1e", border: "none", color: "#fff",
  borderRadius: 14, padding: "6px 14px", fontSize: 12, cursor: "pointer",
};

export function PomodoroTab({ left }: { left: number }) {
  const { pomo, pomoToggle, pomoReset, pomoSetMode } = useIsland();
  const total = POMO_SECONDS[pomo.mode];
  const pct = Math.min(100, ((total - left) / total) * 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      <div style={{ display: "flex", gap: 8 }}>
        {(["focus", "break"] as const).map((m) => (
          <button
            key={m}
            onClick={() => pomoSetMode(m)}
            style={{ ...btn, background: pomo.mode === m ? "#4ade80" : "#1c1c1e", color: pomo.mode === m ? "#000" : "#fff" }}
          >
            {m === "focus" ? "Tập trung 25'" : "Nghỉ 5'"}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 34, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
        {fmtTime(left)}
      </div>
      <div style={{ width: "100%", height: 4, borderRadius: 2, background: "#222" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 2, background: "#4ade80", transition: "width 0.5s linear" }} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button style={btn} onClick={pomoToggle}>{pomo.running ? "⏸ Tạm dừng" : "▶ Bắt đầu"}</button>
        <button style={btn} onClick={pomoReset}>↺ Đặt lại</button>
      </div>
    </div>
  );
}