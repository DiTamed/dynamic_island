import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { Cast, Columns2, Copy, Monitor, MonitorUp, PictureInPicture2 } from "lucide-react";

const MODES = [
  { id: "internal", label: "Chỉ màn hình chính", Icon: Monitor },
  { id: "clone", label: "Nhân đôi", Icon: Copy },
  { id: "extend", label: "Mở rộng + xem trước", Icon: Columns2 },
  { id: "external", label: "Chỉ màn hình phụ", Icon: MonitorUp },
];

const row: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "7px 10px",
  background: "#1c1c1e", color: "#fff", border: "none", borderRadius: 10,
  fontSize: 11.5, cursor: "pointer", textAlign: "left",
};

export function DisplayPanel({ pos, onClose }: { pos: React.CSSProperties; onClose: () => void }) {
  const openCard = () => invoke("open_display_card").catch(console.error);

  const pick = (id: string) => {
    invoke("project_mode", { mode: id }).catch(console.error);
    // Mở rộng: chờ Windows đổi xong rồi mở card xem trước màn hình phụ
    if (id === "extend") setTimeout(openCard, 2500);
    onClose();
  };

  return (
    <motion.div
      data-hit
      initial={{ opacity: 0, y: -6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.96 }}
      style={{
        position: "absolute", width: 210, padding: 8, background: "#000", borderRadius: 16,
        boxShadow: "0 0 0 1px #2a2a2c inset", display: "flex", flexDirection: "column", gap: 5,
        ...pos,
      }}
    >
      {MODES.map((m) => (
        <button key={m.id} style={row} onClick={() => pick(m.id)}>
          <m.Icon size={15} /> {m.label}
        </button>
      ))}
      <button style={row} onClick={() => { openCard(); onClose(); }}>
        <PictureInPicture2 size={15} /> Mở card xem trước
      </button>
      <button style={row} onClick={() => { invoke("open_cast").catch(console.error); onClose(); }}>
        <Cast size={15} /> Chiếu không dây
      </button>
    </motion.div>
  );
}