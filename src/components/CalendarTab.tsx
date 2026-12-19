import { useState } from "react";
import { usePersisted } from "../lib/storage";
type Events = Record<string, { id: number; text: string }[]>;

const pad = (n: number) => n.toString().padStart(2, "0");
const keyOf = (y: number, m: number, d: number) =>
  `${y}-${pad(m + 1)}-${pad(d)}`;

const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

const navBtn: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "#fff",
  cursor: "pointer",
  fontSize: 13,
  padding: "0 6px",
};

export function CalendarTab() {
  const now = new Date();
  const todayKey = keyOf(now.getFullYear(), now.getMonth(), now.getDate());

  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [selected, setSelected] = useState(todayKey);
  const [events, setEvents] = usePersisted<Events>(
    "events",
    {},
    "island.events",
  );
  const [text, setText] = useState("");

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

  const update = (next: Events) => setEvents(next);
  const add = () => {
    const t = text.trim();
    if (!t) return;
    update({
      ...events,
      [selected]: [...(events[selected] ?? []), { id: Date.now(), text: t }],
    });
    setText("");
  };

  const remove = (id: number) => {
    const list = (events[selected] ?? []).filter((e) => e.id !== id);
    const next = { ...events };
    if (list.length) next[selected] = list;
    else delete next[selected];
    update(next);
  };

  const list = events[selected] ?? [];
  const [sy, sm, sd] = selected.split("-");

  return (
    <div style={{ display: "flex", gap: 14, height: "100%", minHeight: 0 }}>
      {/* Lịch tháng */}
      <div style={{ width: 176, flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 12,
            fontWeight: 600,
            height: 22,
          }}
        >
          <button style={navBtn} onClick={() => shift(-1)}>
            ‹
          </button>
          <span>
            Tháng {view.m + 1}/{view.y}
          </span>
          <button style={navBtn} onClick={() => shift(1)}>
            ›
          </button>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            fontSize: 9,
            opacity: 0.5,
            textAlign: "center",
            height: 14,
          }}
        >
          {WEEK.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 1,
          }}
        >
          {cells.map((d, i) => {
            if (d === null) return <span key={i} />;
            const k = keyOf(view.y, view.m, d);
            const isToday = k === todayKey;
            const isSel = k === selected;
            return (
              <div
                key={i}
                onClick={() => setSelected(k)}
                style={{
                  height: 24,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10,
                  cursor: "pointer",
                  borderRadius: 8,
                  background: isToday
                    ? "#4ade80"
                    : isSel
                      ? "#2a2a2c"
                      : "transparent",
                  color: isToday ? "#000" : "#fff",
                  outline: isSel && isToday ? "1px solid #fff" : "none",
                }}
              >
                <span style={{ lineHeight: "12px" }}>{d}</span>
                <span
                  style={{
                    width: 3,
                    height: 3,
                    borderRadius: 2,
                    background: events[k]
                      ? isToday
                        ? "#000"
                        : "#4ade80"
                      : "transparent",
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Sự kiện của ngày đang chọn */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            height: 22,
            display: "flex",
            alignItems: "center",
          }}
        >
          {sd}/{sm}/{sy}
          {selected === todayKey ? " · Hôm nay" : ""}
        </div>
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          {list.length === 0 && (
            <div style={{ fontSize: 11, opacity: 0.45 }}>Không có sự kiện</div>
          )}
          {list.map((e) => (
            <div
              key={e.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "#1c1c1e",
                borderRadius: 8,
                padding: "5px 8px",
                fontSize: 11,
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {e.text}
              </span>
              <span
                style={{ opacity: 0.5, cursor: "pointer" }}
                onClick={() => remove(e.id)}
              >
                ✕
              </span>
            </div>
          ))}
        </div>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Thêm sự kiện, nhấn Enter"
          style={{
            background: "#1c1c1e",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            padding: "6px 8px",
            fontSize: 11,
            outline: "none",
            userSelect: "text",
          }}
        />
      </div>
    </div>
  );
}
