import { useState } from "react";
import { useTasks, dateKey } from "../store/tasks";

const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const pad = (n: number) => n.toString().padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

const navBtn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff", cursor: "pointer", fontSize: 13, padding: "0 6px",
};

const field: React.CSSProperties = {
  background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 8,
  padding: "5px 8px", fontSize: 11, outline: "none", userSelect: "text", colorScheme: "dark",
};

// Lịch tháng + việc theo ngày/giờ. Dùng chung cho tab Lịch trong đảo và card đồng hồ.
export function CalendarView() {
  const now = new Date();
  const todayKey = dateKey(now);

  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [selected, setSelected] = useState(todayKey);
  const [text, setText] = useState("");
  const [time, setTime] = useState("");

  const tasks = useTasks((s) => s.tasks);
  const add = useTasks((s) => s.add);
  const remove = useTasks((s) => s.remove);
  const toggleDone = useTasks((s) => s.toggleDone);

  const offset = (new Date(view.y, view.m, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const shift = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    add(selected, t, time || undefined);
    setText("");
    setTime("");
  };

  const list = tasks[selected] ?? [];
  const [sy, sm, sd] = selected.split("-");

  return (
    <div style={{ display: "flex", gap: 14, height: "100%", minHeight: 0 }}>
      {/* Lịch tháng */}
      <div style={{ width: 176, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, fontWeight: 600, height: 22 }}>
          <button style={navBtn} onClick={() => shift(-1)}>‹</button>
          <span>Tháng {view.m + 1}/{view.y}</span>
          <button style={navBtn} onClick={() => shift(1)}>›</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", fontSize: 9, opacity: 0.5, textAlign: "center", height: 14 }}>
          {WEEK.map((w) => <span key={w}>{w}</span>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1 }}>
          {cells.map((d, i) => {
            if (d === null) return <span key={i} />;
            const k = keyOf(view.y, view.m, d);
            const isToday = k === todayKey;
            const isSel = k === selected;
            const dayTasks = tasks[k];
            const pending = !!dayTasks?.some((t) => !t.done);
            return (
              <div
                key={i}
                onClick={() => setSelected(k)}
                style={{
                  height: 24, display: "flex", flexDirection: "column", alignItems: "center",
                  justifyContent: "center", fontSize: 10, cursor: "pointer", borderRadius: 8,
                  background: isToday ? "var(--accent)" : isSel ? "#2a2a2c" : "transparent",
                  color: isToday ? "#000" : "#fff",
                  outline: isSel && isToday ? "1px solid #fff" : "none",
                }}
              >
                <span style={{ lineHeight: "12px" }}>{d}</span>
                <span
                  style={{
                    width: 3, height: 3, borderRadius: 2,
                    background: dayTasks ? (pending ? (isToday ? "#000" : "var(--accent)") : "#666") : "transparent",
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Việc của ngày đang chọn */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 600, height: 22, display: "flex", alignItems: "center" }}>
          {sd}/{sm}/{sy}{selected === todayKey ? " · Hôm nay" : ""}
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
          {list.length === 0 && <div style={{ fontSize: 11, opacity: 0.45 }}>Không có việc nào</div>}
          {list.map((t) => (
            <div
              key={t.id}
              style={{
                display: "flex", alignItems: "center", gap: 6, background: "#1c1c1e", borderRadius: 8,
                padding: "5px 8px", fontSize: 11, flexShrink: 0, opacity: t.done ? 0.5 : 1,
              }}
            >
              <span
                onClick={() => toggleDone(selected, t.id)}
                style={{
                  width: 14, height: 14, borderRadius: 7, flexShrink: 0, cursor: "pointer",
                  border: `1.5px solid ${t.done ? "var(--accent)" : "#666"}`,
                  background: t.done ? "var(--accent)" : "transparent",
                  color: "#000", fontSize: 9, display: "inline-flex", alignItems: "center", justifyContent: "center",
                }}
              >
                {t.done ? "✓" : ""}
              </span>
              {t.time && (
                <span style={{ fontSize: 10, color: "var(--accent)", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                  {t.time}
                </span>
              )}
              <span
                style={{
                  flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  textDecoration: t.done ? "line-through" : "none",
                }}
                title={t.text}
              >
                {t.text}
              </span>
              <span style={{ opacity: 0.5, cursor: "pointer" }} onClick={() => remove(selected, t.id)}>✕</span>
            </div>
          ))}
        </div>

        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Việc cần làm…"
          style={field}
        />
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            title="Giờ nhắc (để trống nếu không cần nhắc)"
            style={{ ...field, flex: 1, minWidth: 0, padding: "4px 6px" }}
          />
          <button
            onClick={submit}
            disabled={!text.trim()}
            style={{
              background: "var(--accent)", color: "#000", border: "none", borderRadius: 8,
              padding: "0 12px", fontSize: 11, cursor: "pointer", opacity: text.trim() ? 1 : 0.4,
            }}
          >
            Thêm
          </button>
        </div>
      </div>
    </div>
  );
}