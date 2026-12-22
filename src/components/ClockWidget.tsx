import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTasks, dateKey } from "../store/tasks";
import { CalendarView } from "./CalendarView";

// Khoảng cách từ mép phải màn hình. 150px để không che các nút thu nhỏ/phóng to/đóng
// (rộng khoảng 138px) của cửa sổ đang phóng to. Đặt 12 nếu muốn sát góc.
export const CLOCK_RIGHT = 150;

const DAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
const SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const pad = (n: number) => n.toString().padStart(2, "0");

export function ClockWidget() {
  const [now, setNow] = useState(new Date());
  const open = useTasks((s) => s.open);
  const setOpen = useTasks((s) => s.setOpen);
  const pending = useTasks((s) => (s.tasks[dateKey(now)] ?? []).filter((t) => !t.done).length);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const d = now.getDay();

  return (
    <>
      <div
        data-hit="clock"
        onClick={() => setOpen(!open)}
        title="Lịch và việc cần làm"
        style={{
          position: "absolute", top: 4, right: CLOCK_RIGHT, height: 36, padding: "0 14px",
          borderRadius: 18, background: "#000", color: "#fff", cursor: "pointer",
          display: "flex", alignItems: "center", gap: 10,
          boxShadow: open ? "0 0 0 2px #fff inset" : "0 0 0 1px #2a2a2c inset",
          fontFamily: "Segoe UI, sans-serif", fontVariantNumeric: "tabular-nums", userSelect: "none",
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 600 }}>
          {pad(now.getHours())}:{pad(now.getMinutes())}
          <span style={{ fontSize: 10, opacity: 0.45, marginLeft: 3 }}>{pad(now.getSeconds())}</span>
        </span>
        <span style={{ fontSize: 10.5, opacity: 0.7, lineHeight: 1.15 }}>
          {SHORT[d]}
          <br />
          {pad(now.getDate())}/{pad(now.getMonth() + 1)}
        </span>
        {pending > 0 && (
          <span
            style={{
              minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: "var(--accent)",
              color: "#000", fontSize: 10, fontWeight: 700, display: "inline-flex",
              alignItems: "center", justifyContent: "center",
            }}
          >
            {pending}
          </span>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            key="clock-card"
            data-hit="clock"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            style={{
              position: "absolute", top: 48, right: CLOCK_RIGHT, width: 392, height: 276,
              background: "#000", color: "#fff", borderRadius: 20, padding: 14,
              display: "flex", flexDirection: "column", gap: 8,
              boxShadow: "0 0 0 1px #2a2a2c inset, 0 8px 24px rgba(0,0,0,.5)",
              fontFamily: "Segoe UI, sans-serif",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>
                {DAYS[d]}, {now.getDate()} tháng {now.getMonth() + 1}, {now.getFullYear()}
              </span>
              <span style={{ cursor: "pointer", opacity: 0.5, fontSize: 13 }} onClick={() => setOpen(false)}>✕</span>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              <CalendarView />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}