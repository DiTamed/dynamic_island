import { useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeftRight, BatteryCharging, BatteryFull, BatteryLow, CalendarDays, Clipboard, Cpu,
  Globe, House, Inbox, LayoutGrid, MemoryStick, Monitor, Music, Plug, Settings, Terminal, Timer, Volume2, VolumeX, Wrench,
  type LucideIcon,
} from "lucide-react";
import { useIsland, SIZES, Tab, fmtTime } from "./store/island";
import { useSettings } from "./store/settings";
import { useNetStore } from "./store/net";
import { useSystemInfo } from "./hooks/useSystemInfo";
import { useNotifications } from "./hooks/useNotifications";
import { useMedia } from "./hooks/useMedia";
import { usePomodoro } from "./hooks/usePomodoro";
import { useClipboard } from "./hooks/useClipboard";
import { useBoot } from "./hooks/useBoot";
import { useNetPolling } from "./hooks/useNetPolling";
import { useHitRegions } from "./hooks/useHitRegions";
import { useHoverZone } from "./hooks/useHoverZone";
import { MediaCard } from "./components/MediaCard";
import { PomodoroTab } from "./components/PomodoroTab";
import { ClipboardTab } from "./components/ClipboardTab";
import { ToolsTab } from "./components/ToolsTab";
import { CalendarTab } from "./components/CalendarTab";
import { ConvertTab, useFileDrop } from "./components/ConvertTab";
import { SettingsTab } from "./components/SettingsTab";
import { NetworkTab } from "./components/NetworkTab";
import { DevTab } from "./components/DevTab";
import { usePillHover } from "./hooks/usePillHover";
import { useAccentSync } from "./hooks/useAccentSync";
import { useHotkeys } from "./hooks/useHotKeys";
import { useGestures } from "./hooks/useGestures";
import { useSpotlight } from "./store/spotlight";
import { Spotlight } from "./components/Spotlight";
import { ShelfTab } from "./components/ShelfTab";
import { AppsTab } from "./components/AppsTab";
import { SideControls, RevealZone } from "./components/SideControls";
import { useDisplays } from "./store/displays";
import { useDisplaysWatch } from "./hooks/useDisplaysWatch";
import { ClockWidget } from "./components/ClockWidget";
import { useReminders } from "./hooks/useReminders";
function Bar({
  Icon,
  title,
  value,
  text,
}: {
  Icon: LucideIcon;
  title: string;
  value: number;
  text: string;
}) {
  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11 }}
    >
      <span title={title} style={{ width: 32, opacity: 0.7, display: "flex", alignItems: "center" }}>
        <Icon size={15} strokeWidth={2} />
      </span>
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

const TABS: { id: Tab; Icon: LucideIcon; title: string }[] = [
  { id: "overview", Icon: House, title: "Tổng quan" },
  { id: "network", Icon: Globe, title: "Mạng" },
  { id: "media", Icon: Music, title: "Nhạc" },
  { id: "shelf", Icon: Inbox, title: "Kệ tệp" },
  { id: "pomodoro", Icon: Timer, title: "Pomodoro" },
  { id: "clipboard", Icon: Clipboard, title: "Clipboard" },
  { id: "tools", Icon: Wrench, title: "Công cụ" },
  { id: "apps", Icon: LayoutGrid, title: "Ứng dụng" },
  { id: "calendar", Icon: CalendarDays, title: "Lịch" },
  { id: "convert", Icon: ArrowLeftRight, title: "Chuyển đổi" },
  { id: "dev", Icon: Terminal, title: "Dev" },
  { id: "settings", Icon: Settings, title: "Cài đặt" },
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
  const { showStatsOnPill, dock, showClock, passThrough } = useSettings();
  const revealed = useNetStore((s) => s.revealed);

  useBoot();
  useSystemInfo();
  useNotifications();
  useMedia();
  useClipboard();
  useNetPolling();
  useHitRegions();
  useHoverZone();
  useDisplaysWatch();
  useReminders();
  useFileDrop();
  usePillHover();
  const gestures = useGestures();
  const spotlightOpen = useSpotlight((s) => s.open);
  const hoverT = useRef<number | undefined>(undefined);
  useAccentSync();
  useHotkeys();
  const hasExtra = useDisplays((s) => s.list.length > 1);
  const left = usePomodoro();


  const { w, h } = SIZES[state] ?? SIZES.idle;
  const expanded = state === "expanded";
  const notify = state === "notify" && !!toast;
  const pomoActive = pomo.running;
  // Pill thu nhỏ + bật "xuyên chuột": đánh dấu nhóm "pill", Rust chỉ cho nó nhận chuột khi đã đứng yên đủ lâu hoặc giữ Ctrl
  const pillPass = passThrough && (state === "idle" || state === "hover" || state === "notify");

  const BatteryIcon = !battery.hasBattery
    ? Plug
    : battery.charging
      ? BatteryCharging
      : (battery.percent ?? 100) < 20
        ? BatteryLow
        : BatteryFull;

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
      }}
    >
      <RevealZone dock={dock} />
      {showClock && <ClockWidget />}
      <AnimatePresence>
        {revealed && <SideControls key="controls" dock={dock} />}
      </AnimatePresence>

      {/* Đảo ở giữa */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          paddingTop: 4,
          pointerEvents: "none",
        }}
      >
        <motion.div
          id="pill"
          data-hit={pillPass ? "pill" : "true"}
          {...gestures}
          onMouseEnter={() => {
            if (state !== "idle") return;
            setState("hover");
            // Hover: rê chuột đứng yên ~0,6 giây thì mở rộng đảo
            window.clearTimeout(hoverT.current);
            hoverT.current = window.setTimeout(() => {
              if (useIsland.getState().state === "hover") setState("expanded");
            }, 600);
          }}
          onMouseLeave={() => {
            window.clearTimeout(hoverT.current);
            if (state === "hover") setState("idle");
          }}
          onClick={() => {
            // Bấm vào đảo thì mở thẳng tab Mạng (tốc độ kết nối)
            if (state === "idle" || state === "hover") setTab("network");
            toggleExpand();
          }}
          animate={{ width: w, height: h, borderRadius: expanded ? 28 : h / 2 }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
          style={{
            width: w,
            height: h,
            maxWidth: "100%",
            position: "relative",
            flexShrink: 0,
            background: "#000",
            color: "#fff",
            overflow: "hidden",
            cursor: "pointer",
            fontFamily: "Segoe UI, sans-serif",
            pointerEvents: "auto",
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
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <BatteryIcon size={15} />
                  {battery.hasBattery ? `${battery.percent ?? "--"}%` : ""}
                  {hasExtra && <Monitor size={13} style={{ opacity: 0.7 }} />}
                </span>
                <span style={{ opacity: 0.75, fontSize: 11 }}>
                  {pomoActive ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Timer size={12} />
                      {fmtTime(left)}
                    </span>
                  ) : showStatsOnPill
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
                            Icon={Cpu}
                            title="CPU"
                            value={stats.cpu}
                            text={`${stats.cpu.toFixed(0)}%`}
                          />
                          <Bar
                            Icon={MemoryStick}
                            title="RAM"
                            value={stats.ram}
                            text={`${stats.ramUsedGb.toFixed(1)}/${stats.ramTotalGb.toFixed(0)} GB`}
                          />
                          {battery.hasBattery && (
                            <Bar
                              Icon={BatteryIcon}
                              title="Pin"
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
                              title="Tắt/bật tiếng"
                              style={{ width: 32, cursor: "pointer", display: "flex", alignItems: "center" }}
                              onClick={() => {
                                const muted = !volume.muted;
                                setVolume({ ...volume, muted });
                                invoke("set_mute", { muted });
                              }}
                            >
                              {volume.muted || volume.level === 0 ? (
                                <VolumeX size={15} />
                              ) : (
                                <Volume2 size={15} />
                              )}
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

                      {tab === "network" && <NetworkTab />}

                      {tab === "shelf" && <ShelfTab />}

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
                      {tab === "apps" && <AppsTab />}
                      {tab === "calendar" && <CalendarTab />}
                      {tab === "convert" && <ConvertTab />}
                      {tab === "dev" && <DevTab />}
                      {tab === "settings" && <SettingsTab />}
                    </div>

                    {/* Thanh chuyển tab */}
                    <div
                      style={{
                        height: 36,
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      {TABS.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setTab(t.id)}
                          title={t.title}
                          style={{
                            background:
                              tab === t.id ? "#2a2a2c" : "transparent",
                            color: tab === t.id ? "#fff" : "#888",
                            border: "none",
                            borderRadius: 12,
                            padding: "5px 6px",
                            display: "flex",
                            alignItems: "center",
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          <t.Icon size={15} strokeWidth={2} />
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {spotlightOpen && expanded && <Spotlight />}
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}