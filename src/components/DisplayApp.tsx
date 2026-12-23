import { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Monitor, X } from "lucide-react";

interface Disp { index: number; w: number; h: number; primary: boolean }

const FPS = [
  { v: 15, label: "15" },
  { v: 30, label: "30" },
  { v: 60, label: "60" },
  { v: 120, label: "120 fps" },
];

const chip = (on: boolean): React.CSSProperties => ({
  background: on ? "#fff" : "#2a2a2c", color: on ? "#000" : "#fff",
  border: "none", borderRadius: 10, padding: "2px 8px", fontSize: 10.5, cursor: "pointer",
  display: "flex", alignItems: "center", gap: 4,
});

export default function DisplayApp() {
  const [disps, setDisps] = useState<Disp[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [fps, setFps] = useState(60);
  const [live, setLive] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";
  }, []);

  // Danh sách màn hình; ưu tiên màn hình phụ (không phải chính)
  const refresh = () =>
    invoke<Disp[]>("list_displays").then((d) => {
      setDisps(d);
      setSel((s) => (s !== null && s < d.length ? s : (d.find((x) => !x.primary) ?? d[0])?.index ?? 0));
    }).catch((e) => setErr("list_displays: " + String(e)));

  useEffect(() => {
    refresh();
    const ue = listen<string>("display-error", (e) => setErr(e.payload));
    return () => { ue.then((f) => f()); invoke("stop_stream").catch(() => {}); };
  }, []);

  useEffect(() => {
    if (sel === null) return;
    setLive(false);
    let busy = false;
    let pending: ArrayBuffer | null = null;
    const draw = async (buf: ArrayBuffer) => {
      // Chỉ giữ khung mới nhất: nếu đang giải mã thì khung cũ bị bỏ, không bị trễ dồn
      if (busy) { pending = buf; return; }
      busy = true;
      try {
        const bmp = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }));
        const c = cv.current;
        if (c) {
          if (c.width !== bmp.width || c.height !== bmp.height) { c.width = bmp.width; c.height = bmp.height; }
          c.getContext("2d")?.drawImage(bmp, 0, 0);
          setLive(true);
          setErr(null);
        }
        bmp.close();
      } catch (e) {
        console.error(e);
      }
      busy = false;
      if (pending) { const n = pending; pending = null; draw(n); }
    };
    const ch = new Channel<ArrayBuffer>();
    ch.onmessage = (buf) => { draw(buf); };
    invoke("start_stream", { index: sel, width: 960, fps, onFrame: ch }).catch((e) => setErr("start_stream: " + String(e)));
  }, [sel, fps]);

  return (
    <div style={{
      height: "100vh", boxSizing: "border-box", background: "#000", borderRadius: 18,
      border: "1px solid #2a2a2c", display: "flex", flexDirection: "column", overflow: "hidden",
      color: "#fff", fontFamily: "system-ui, sans-serif",
    }}>
      <div data-tauri-drag-region style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px" }}>
        {disps.map((d) => (
          <button key={d.index} style={chip(sel === d.index)} onClick={() => setSel(d.index)}>
            <Monitor size={12} /> {d.index + 1}{d.primary ? "★" : ""}
          </button>
        ))}
        <span data-tauri-drag-region style={{ flex: 1 }} />
        {FPS.map((f) => (
          <button key={f.v} style={chip(fps === f.v)} onClick={() => setFps(f.v)}>{f.label}</button>
        ))}
        <button
          style={{ ...chip(false), padding: 3 }}
          onClick={() => invoke("close_display_card")}
          title="Đóng"
        >
          <X size={13} />
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 8px 8px" }}>
        <canvas ref={cv} style={{ width: "100%", height: "100%", objectFit: "contain", display: live ? "block" : "none", borderRadius: 8 }} />
        {!live && (
          <span style={{ fontSize: 11, opacity: err ? 1 : 0.5, color: err ? "#ff8080" : "#fff", textAlign: "center", padding: 12 }}>
            {err ?? "Đang kết nối màn hình…"}
          </span>
        )}
      </div>
    </div>
  );
}