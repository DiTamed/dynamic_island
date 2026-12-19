import { useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { useIsland, SIZES, Tab, fmtTime } from "./store/island";
import { useWindowSize } from "./hooks/useWindowSize";
import { useSystemInfo } from "./hooks/useSystemInfo";
import { useNotifications } from "./hooks/useNotifications";
import { useMedia } from "./hooks/useMedia";
import { usePomodoro } from "./hooks/usePomodoro";
import { useClipboard } from "./hooks/useClipboard";
import { useBoot } from "./hooks/useBoot";
import { useSettings } from "./store/settings";
import { MediaCard } from "./components/MediaCard";
import { PomodoroTab } from "./components/PomodoroTab";
import { ClipboardTab } from "./components/ClipboardTab";
import { ToolsTab } from "./components/ToolsTab";
import { CalendarTab } from "./components/CalendarTab";
import { SettingsTab } from "./components/SettingsTab";

function Bar({
  label,
  value,
  text,
}: {
  label: string;
  value: number;
  text: string;
}) {
  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11 }}
    >
      <span style={{ width: 32, opacity: 0.6 }}>{label}</span>
      <div style={{ flex: 1, height: 5, borderRadius: 3, background: "#222" }}>
        <motion.div
          animate={{ width: `${Math.min(100, value)}%` }}
          transition={{ duration: 0.4 }}
          style={{
            height: "100%",
            borderRadius: 3,
            background: value > 85 ? "#ff5555" : "var(--accent)",
          }}
        />
      </div>
      <span style={{ width: 70, textAlign: "right", opacity: 0.8 }}>
        {text}
      </span>
    </div>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Home" },
  { id: "media", label: "Media" },
  { id: "pomodoro", label: "Pomo" },
  { id: "clipboard", label: "Clip" },
  { id: "tools", label: "Tools" },
  { id: "calendar", label: "Lịch" },
  { id: "settings", label: "⚙" },
];

export default function App() {
  const {
    state,
    setState,
    toggleExpand,
    stats,
    battery,
    volume,
    setVolume,
    toast,
    tab,
    setTab,
    media,
    pomo,
  } = useIsland();
  const { accent, showStatsOnPill, autoCollapse } = useSettings();

  useBoot();
  useWindowSize();
  useSystemInfo();
  useNotifications();
  useMedia();
  useClipboard();
  const left = usePomodoro();

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent);
  }, [accent]);

  const leaveTimer = useRef<number | undefined>(undefined);

  const { w, h } = SIZES[state] ?? SIZES.idle;
  const expanded = state === "expanded";
  const notify = state === "notify" && !!toast;
  const pomoActive = pomo.running;

  const batteryText = !battery.hasBattery
    ? "🔌"
    : `${battery.charging ? "⚡" : "🔋"} ${battery.percent ?? "--"}%`;

  return (
    <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
      <motion.div
        onMouseEnter={() => {
          window.clearTimeout(leaveTimer.current);
          if (state === "idle") setState("hover");
        }}
        onMouseLeave={() => {
          if (state === "hover") setState("idle");
          if (state === "expanded" && autoCollapse) {
            leaveTimer.current = window.setTimeout(() => {
              if (useIsland.getState().state === "expanded") setState("idle");
            }, 3000);
          }
        }}
        onClick={toggleExpand}
        animate={{ width: w, height: h, borderRadius: expanded ? 28 : h / 2 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        style={{
          width: w,
          height: h,
          maxWidth: "100%",
          flexShrink: 0,
          background: "#000",
          color: "#fff",
          overflow: "hidden",
          cursor: "pointer",
          fontFamily: "Segoe UI, sans-serif",
        }}
      >
        {notify && toast ? (
          <div
            style={{
              height: 64,
              padding: "0 20px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            <div style={{ fontSize: 10, opacity: 0.5 }}>{toast.app}</div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {toast.title}
            </div>
            <div
              style={{
                fontSize: 11,
                opacity: 0.7,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {toast.body}
            </div>
          </div>
        ) : (
          <>
            {/* Hàng trên: luôn hiển thị */}
            <div
              style={{
                height: 36,
                padding: "0 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: 12,
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span>{batteryText}</span>
              <span style={{ opacity: 0.75, fontSize: 11 }}>
                {pomoActive
                  ? `🍅 ${fmtTime(left)}`
                  : showStatsOnPill
                    ? `CPU ${Math.round(stats.cpu)}% · RAM ${Math.round(stats.ram)}%`
                    : ""}
              </span>
            </div>

            <AnimatePresence>
              {expanded && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: 0.1 }}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    padding: "0 20px",
                    display: "flex",
                    flexDirection: "column",
                    height: SIZES.expanded.h - 36,
                  }}
                >
                  {/* Nội dung tab */}
                  <div
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                      gap: 10,
                      minHeight: 0,
                    }}
                  >
                    {tab === "overview" && (
                      <>
                        <Bar
                          label="CPU"
                          value={stats.cpu}
                          text={`${stats.cpu.toFixed(0)}%`}
                        />
                        <Bar
                          label="RAM"
                          value={stats.ram}
                          text={`${stats.ramUsedGb.toFixed(1)}/${stats.ramTotalGb.toFixed(0)} GB`}
                        />
                        {battery.hasBattery && (
                          <Bar
                            label="Pin"
                            value={battery.percent ?? 0}
                            text={
                              battery.charging
                                ? "Đang sạc"
                                : `${battery.percent ?? "--"}%`
                            }
                          />
                        )}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            fontSize: 11,
                          }}
                        >
                          <span
                            style={{ width: 32, cursor: "pointer" }}
                            onClick={() => {
                              const muted = !volume.muted;
                              setVolume({ ...volume, muted });
                              invoke("set_mute", { muted });
                            }}
                          >
                            {volume.muted || volume.level === 0 ? "🔇" : "🔊"}
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(volume.level)}
                            onChange={(e) => {
                              const level = Number(e.target.value);
                              setVolume({ level, muted: false });
                              invoke("set_volume", { level });
                              if (volume.muted)
                                invoke("set_mute", { muted: false });
                            }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              accentColor: "var(--accent)",
                            }}
                          />
                          <span
                            style={{
                              width: 70,
                              textAlign: "right",
                              opacity: 0.8,
                            }}
                          >
                            {volume.muted
                              ? "Tắt"
                              : `${Math.round(volume.level)}%`}
                          </span>
                        </div>
                      </>
                    )}

                    {tab === "media" &&
                      (media ? (
                        <MediaCard />
                      ) : (
                        <div
                          style={{
                            textAlign: "center",
                            fontSize: 12,
                            opacity: 0.5,
                          }}
                        >
                          Chưa có nhạc đang phát
                        </div>
                      ))}

                    {tab === "pomodoro" && <PomodoroTab left={left} />}
                    {tab === "clipboard" && <ClipboardTab />}
                    {tab === "tools" && <ToolsTab />}
                    {tab === "calendar" && <CalendarTab />}
                    {tab === "settings" && <SettingsTab />}
                  </div>

                  {/* Thanh chuyển tab */}
                  <div
                    style={{
                      height: 36,
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {TABS.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setTab(t.id)}
                        style={{
                          background: tab === t.id ? "#2a2a2c" : "transparent",
                          color: tab === t.id ? "#fff" : "#888",
                          border: "none",
                          borderRadius: 12,
                          padding: "4px 7px",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </motion.div>
    </div>
  );
}