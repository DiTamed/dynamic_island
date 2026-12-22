import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Lock } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useNetStore, type NetInfo } from "../store/net";

export const CARD_W = 300;
export const CARD_MAX_H = 330;

type Kind = "wifi" | "bluetooth";

async function toggleRadio(kind: Kind) {
  const { radios, setRadios } = useNetStore.getState();
  const fallback = kind === "wifi" ? "net-settings" : "bt-settings";
  const cur = radios[kind];
  if (cur === null) {
    invoke("sys_action", { action: fallback }).catch(console.error);
    return;
  }
  setRadios({ [kind]: !cur });
  try {
    await invoke("set_radio", { kind, on: !cur });
  } catch (e) {
    console.error("[radio]", e);
    setRadios({ [kind]: cur });
    invoke("sys_action", { action: fallback }).catch(console.error); // Windows từ chối: mở trang cài đặt
  }
}

function Switch({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <span
      onClick={onClick}
      style={{ width: 34, height: 18, borderRadius: 9, background: on ? "var(--accent)" : "#444", position: "relative", cursor: "pointer", flexShrink: 0 }}
    >
      <span style={{ position: "absolute", top: 2, left: on ? 18 : 2, width: 14, height: 14, borderRadius: 7, background: "#fff", transition: "left .15s" }} />
    </span>
  );
}

function Frame({
  title, pos, on, onToggle, children,
}: {
  title: string; pos: React.CSSProperties; on: boolean | null; onToggle: () => void; children: React.ReactNode;
}) {
  const setPanel = useNetStore((s) => s.setPanel);
  return (
    <motion.div
      data-hit
      initial={{ opacity: 0, scale: 0.96, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.15 }}
      style={{
        position: "absolute", width: CARD_W, maxHeight: CARD_MAX_H,
        display: "flex", flexDirection: "column", gap: 8,
        background: "#000", color: "#fff", borderRadius: 20, padding: 12,
        boxShadow: "0 0 0 1px #2a2a2c inset, 0 8px 24px rgba(0,0,0,.5)",
        fontFamily: "Segoe UI, sans-serif", ...pos,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{title}</span>
        {on !== null && <Switch on={on} onClick={onToggle} />}
        <span style={{ cursor: "pointer", opacity: 0.5, fontSize: 13 }} onClick={() => setPanel(null)}>✕</span>
      </div>
      {children}
    </motion.div>
  );
}

const small: React.CSSProperties = {
  background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 10,
  padding: "4px 10px", fontSize: 10.5, cursor: "pointer",
};

function Sig({ n }: { n: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "flex-end", gap: 1, height: 12 }}>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} style={{ width: 3, height: 3 + i * 2, borderRadius: 1, background: i <= Math.ceil(n * 0.8) ? "var(--accent)" : "#444" }} />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- Wi-Fi

interface WifiNet { ssid: string; bars: number; secured: boolean }

export function WifiCard({ pos }: { pos: React.CSSProperties }) {
  const on = useNetStore((s) => s.radios.wifi);
  const cur = useNetStore((s) => (s.net.kind === "wifi" ? s.net.ssid : null));

  const [nets, setNets] = useState<WifiNet[]>([]);
  const [scanning, setScanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const scanningRef = useRef(false);
  const busyRef = useRef(false);

  const scan = useCallback(async () => {
    if (scanningRef.current || busyRef.current) return;
    scanningRef.current = true;
    setScanning(true);
    try {
      setNets(await invoke<WifiNet[]>("wifi_scan"));
      setErr(null);
    } catch (e) {
      setErr(String(e));
    } finally {
      scanningRef.current = false;
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    if (!on) return;
    scan();
    const t = setInterval(scan, 12000);
    return () => clearInterval(t);
  }, [on, scan]);

  const refreshNet = () =>
    setTimeout(async () => {
      try {
        useNetStore.getState().setNet(await invoke<NetInfo>("get_net"), false);
      } catch { /* bỏ qua */ }
    }, 1500);

  const connect = async (ssid: string, password?: string) => {
    busyRef.current = true;
    setBusy(ssid);
    setMsg(null);
    try {
      const r = await invoke<string>("wifi_connect", { ssid, password: password ?? null });
      if (r === "ok") {
        setMsg(`Đã kết nối ${ssid}`);
        setAsking(null);
        setPw("");
        refreshNet();
      } else if (r === "need-password") {
        if (password) setMsg("Sai mật khẩu, thử lại");
        else setAsking(ssid);
      } else {
        setMsg("Không kết nối được");
      }
    } catch (e) {
      setMsg(String(e));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const disconnect = async () => {
    try {
      await invoke("wifi_disconnect");
      setMsg("Đã ngắt kết nối");
      refreshNet();
    } catch (e) {
      setMsg(String(e));
    }
  };

  return (
    <Frame title="Wi-Fi" pos={pos} on={on} onToggle={() => toggleRadio("wifi")}>
      {on === null && <div style={{ fontSize: 11, opacity: 0.6 }}>Không tìm thấy card Wi-Fi.</div>}
      {on === false && <div style={{ fontSize: 11, opacity: 0.6 }}>Wi-Fi đang tắt. Gạt công tắc để bật.</div>}

      {on && (
        <>
          {cur && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, background: "#1c1c1e", borderRadius: 10, padding: "6px 10px" }}>
              <span style={{ color: "var(--accent)" }}>●</span>
              <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{cur}</span>
              <button style={small} onClick={disconnect}>Ngắt</button>
            </div>
          )}

          {err && (
            <div style={{ fontSize: 10.5, color: "#ff8080" }}>
              Không quét được: {err}. Nếu Windows chặn, bật Dịch vụ vị trí (Settings, Privacy &amp; security, Location).
            </div>
          )}

          <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 3, minHeight: 0 }}>
            {nets.length === 0 && !err && (
              <div style={{ fontSize: 11, opacity: 0.5 }}>{scanning ? "Đang quét…" : "Không thấy mạng nào"}</div>
            )}
            {nets.map((n) => {
              const isCur = n.ssid === cur;
              return (
                <div key={n.ssid} style={{ flexShrink: 0 }}>
                  <div
                    onClick={() => !isCur && !busy && connect(n.ssid)}
                    style={{
                      display: "flex", alignItems: "center", gap: 8, fontSize: 11.5,
                      padding: "6px 8px", borderRadius: 8, cursor: isCur ? "default" : "pointer",
                      background: asking === n.ssid ? "#1c1c1e" : "transparent",
                    }}
                  >
                    <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {isCur ? "✓ " : ""}{n.ssid}
                    </span>
                    {busy === n.ssid ? <span style={{ opacity: 0.6 }}>…</span> : (
                      <>
                        {n.secured && <Lock size={11} style={{ opacity: 0.5 }} />}
                        <Sig n={n.bars} />
                      </>
                    )}
                  </div>
                  {asking === n.ssid && (
                    <div style={{ display: "flex", gap: 6, padding: "4px 8px 6px" }}>
                      <input
                        type="password"
                        autoFocus
                        value={pw}
                        placeholder="Mật khẩu Wi-Fi"
                        onChange={(e) => setPw(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && pw && connect(n.ssid, pw)}
                        style={{ flex: 1, minWidth: 0, background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 8, padding: "5px 8px", fontSize: 11, outline: "none", userSelect: "text" }}
                      />
                      <button style={{ ...small, background: "var(--accent)", color: "#000" }} disabled={!pw || !!busy} onClick={() => connect(n.ssid, pw)}>
                        Kết nối
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {msg && <div style={{ fontSize: 10.5, opacity: 0.8 }}>{msg}</div>}
        </>
      )}

      <div style={{ display: "flex", gap: 6 }}>
        {on && <button style={small} onClick={scan} disabled={scanning}>{scanning ? "Đang quét…" : "Quét lại"}</button>}
        <button style={{ ...small, marginLeft: "auto" }} onClick={() => invoke("sys_action", { action: "net-settings" }).catch(console.error)}>
          Cài đặt mạng
        </button>
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------- Bluetooth

interface BtDev { name: string; connected: boolean }

export function BluetoothCard({ pos }: { pos: React.CSSProperties }) {
  const on = useNetStore((s) => s.radios.bluetooth);
  const [devs, setDevs] = useState<BtDev[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!on) { setDevs([]); return; }
    let alive = true;
    const load = async () => {
      setLoading(true);
      try {
        const d = await invoke<BtDev[]>("bt_devices");
        if (alive) { setDevs(d); setErr(null); }
      } catch (e) {
        if (alive) setErr(String(e));
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [on]);

  return (
    <Frame title="Bluetooth" pos={pos} on={on} onToggle={() => toggleRadio("bluetooth")}>
      {on === null && <div style={{ fontSize: 11, opacity: 0.6 }}>Không tìm thấy Bluetooth.</div>}
      {on === false && <div style={{ fontSize: 11, opacity: 0.6 }}>Bluetooth đang tắt. Gạt công tắc để bật.</div>}

      {on && (
        <>
          {err && <div style={{ fontSize: 10.5, color: "#ff8080" }}>Không đọc được danh sách: {err}</div>}
          <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 3, minHeight: 0 }}>
            {devs.length === 0 && !err && (
              <div style={{ fontSize: 11, opacity: 0.5 }}>{loading ? "Đang tải…" : "Chưa có thiết bị nào được ghép"}</div>
            )}
            {devs.map((d) => (
              <div key={d.name} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, padding: "6px 8px", flexShrink: 0 }}>
                <span style={{ color: d.connected ? "var(--accent)" : "#555" }}>●</span>
                <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.name}</span>
                <span style={{ fontSize: 10, opacity: 0.55 }}>{d.connected ? "Đã kết nối" : "Đã ghép"}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, opacity: 0.45 }}>
            Windows không cho ứng dụng tự kết nối hay ngắt thiết bị Bluetooth. Dùng nút bên dưới để ghép mới hoặc kết nối.
          </div>
        </>
      )}

      <div style={{ display: "flex" }}>
        <button style={{ ...small, marginLeft: "auto" }} onClick={() => invoke("sys_action", { action: "bt-settings" }).catch(console.error)}>
          Mở cài đặt Bluetooth
        </button>
      </div>
    </Frame>
  );
}