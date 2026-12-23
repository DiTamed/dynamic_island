import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity, Bluetooth, Cast, Lock, Scissors, Settings, SunMoon, Volume2, VolumeX, Wifi,
  type LucideIcon,
} from "lucide-react";
import { useNetStore } from "../store/net";
import { useIsland } from "../store/island";
import { BluetoothCard, WifiCard } from "./ConnCards";
import { DisplayPanel } from "./DisplayPanel";

export type Dock = "top" | "left" | "right";

// Khoảng cách từ tâm màn hình tới nút gần nhất (chỉ dùng khi đặt nút ở phía trên).
// Tăng số này để các nút dạt ra xa hai bên. Đừng đặt sát mép màn hình: nút sẽ che nút
// đóng/thu nhỏ của cửa sổ đang phóng to mỗi khi chuột rê qua.
export const SPREAD = 130;
const BTN = 36;
const GAP = 8;
const EDGE = 8; // khoảng cách tới mép màn hình khi đặt nút ở trái/phải
const GROUP_W = BTN * 4 + GAP * 3;
const COL_H = BTN * 9 + GAP * 8;
export const REVEAL_W = 2 * (SPREAD + GROUP_W + 30);

// Vùng rê chuột để gọi các nút ra. Chỉ phát hiện chuột, không chặn bấm xuống ứng dụng bên dưới.
export function RevealZone({ dock }: { dock: Dock }) {
  const base: React.CSSProperties = { position: "absolute", pointerEvents: "none" };
  if (dock === "top") {
    return (
      <div
        data-reveal
        style={{ ...base, top: 0, left: "50%", transform: "translateX(-50%)", width: REVEAL_W, height: 52 }}
      />
    );
  }
  return (
    <div
      data-reveal
      style={{
        ...base,
        top: `calc(50% - ${COL_H / 2 + 20}px)`,
        height: COL_H + 40,
        width: 14,
        ...(dock === "left" ? { left: 0 } : { right: 0 }),
      }}
    />
  );
}

function Btn({
  icon: Icon, title, active, open, onClick, delay,
}: {
  icon: LucideIcon; title: string; active?: boolean; open?: boolean;
  onClick: () => void; delay: number;
}) {
  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.6 }}
      transition={{ delay, type: "spring", stiffness: 420, damping: 26 }}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.92 }}
      onClick={onClick}
      title={title}
      style={{
        width: BTN, height: BTN, borderRadius: BTN / 2, border: "none", cursor: "pointer", flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 0,
        background: active ? "var(--accent)" : "#000",
        color: active ? "#000" : "#fff",
        boxShadow: open ? "0 0 0 2px #fff inset" : "0 0 0 1px #2a2a2c inset",
      }}
    >
      <Icon size={18} strokeWidth={2} />
    </motion.button>
  );
}

// Vị trí của card Wi-Fi / Bluetooth, nằm cạnh nút theo từng kiểu đặt
function panelStyle(dock: Dock): React.CSSProperties {
  if (dock === "top") return { top: 48, right: `calc(50% + ${SPREAD}px)` };
  const top = `calc(50% - ${COL_H / 2}px)`;
  return dock === "left"
    ? { top, left: EDGE + BTN + 10 }
    : { top, right: EDGE + BTN + 10 };
}

export function SideControls({ dock }: { dock: Dock }) {
  const radios = useNetStore((s) => s.radios);
  const panel = useNetStore((s) => s.panel);
  const setPanel = useNetStore((s) => s.setPanel);
  const [dispOpen, setDispOpen] = useState(false);
  const volume = useIsland((s) => s.volume);
  const setVolume = useIsland((s) => s.setVolume);

  const launch = (target: string) => invoke("launch", { target }).catch(console.error);
  const act = (action: string) => invoke("sys_action", { action }).catch(console.error);
  const muted = volume.muted || volume.level === 0;

  const items = [
    { id: "wifi", icon: Wifi, title: "Wi-Fi", active: radios.wifi === true, open: panel === "wifi", onClick: () => { setDispOpen(false); setPanel(panel === "wifi" ? null : "wifi"); } },
    { id: "bt", icon: Bluetooth, title: "Bluetooth", active: radios.bluetooth === true, open: panel === "bluetooth", onClick: () => { setDispOpen(false); setPanel(panel === "bluetooth" ? null : "bluetooth"); } },
    { id: "disp", icon: Cast, title: "Chiếu màn hình", open: dispOpen, onClick: () => { setPanel(null); setDispOpen(!dispOpen); } },
    { id: "theme", icon: SunMoon, title: "Đổi giao diện sáng/tối", onClick: () => act("theme") },
    { id: "lock", icon: Lock, title: "Khóa máy", onClick: () => act("lock") },
    {
      id: "mute", icon: muted ? VolumeX : Volume2, title: "Tắt/bật tiếng", active: muted,
      onClick: () => {
        const next = !volume.muted;
        setVolume({ ...volume, muted: next });
        invoke("set_mute", { muted: next }).catch(console.error);
      },
    },
    { id: "shot", icon: Scissors, title: "Chụp màn hình", onClick: () => launch("ms-screenclip:") },
    { id: "task", icon: Activity, title: "Task Manager", onClick: () => launch("taskmgr") },
    { id: "set", icon: Settings, title: "Cài đặt Windows", onClick: () => launch("ms-settings:") },
  ];

  const render = (list: typeof items, from: number) =>
    list.map((it, i) => <Btn key={it.id} delay={(from + i) * 0.03} {...it} />);

  const pos = panelStyle(dock);

  return (
    <>
      {dock === "top" ? (
        <>
          <div data-hit style={{ position: "absolute", top: 4, display: "flex", gap: GAP, right: `calc(50% + ${SPREAD}px)` }}>
            {render(items.slice(0, 4), 0)}
          </div>
          <div data-hit style={{ position: "absolute", top: 4, display: "flex", gap: GAP, left: `calc(50% + ${SPREAD}px)` }}>
            {render(items.slice(4), 4)}
          </div>
        </>
      ) : (
        <div
          data-hit
          style={{
            position: "absolute", top: `calc(50% - ${COL_H / 2}px)`,
            display: "flex", flexDirection: "column", gap: GAP,
            ...(dock === "left" ? { left: EDGE } : { right: EDGE }),
          }}
        >
          {render(items, 0)}
        </div>
      )}

      <AnimatePresence>
        {panel === "wifi" && <WifiCard key="wifi" pos={pos} />}
        {panel === "bluetooth" && <BluetoothCard key="bt" pos={pos} />}
        {dispOpen && <DisplayPanel key="disp" pos={pos} onClose={() => setDispOpen(false)} />}
      </AnimatePresence>
    </>
  );
}