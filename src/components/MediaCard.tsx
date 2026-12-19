import { invoke } from "@tauri-apps/api/core";
import { useIsland } from "../store/island";

const btn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff",
  fontSize: 16, cursor: "pointer", padding: 4,
};

export function MediaCard() {
  const media = useIsland((s) => s.media);
  const artwork = useIsland((s) => s.artwork);
  if (!media) return null;

  const ctl = (action: string) => invoke("media_control", { action }).catch(console.error);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{ display: "flex", alignItems: "center", gap: 12, paddingBottom: 4 }}
    >
      <div style={{ width: 52, height: 52, borderRadius: 8, background: "#222", overflow: "hidden", flexShrink: 0 }}>
        {artwork && <img src={artwork} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {media.title}
        </div>
        <div style={{ fontSize: 11, opacity: 0.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {media.artist || media.album || media.app}
        </div>
      </div>
      <button style={btn} onClick={() => ctl("prev")}>⏮</button>
      <button style={btn} onClick={() => ctl("toggle")}>{media.playing ? "⏸" : "▶"}</button>
      <button style={btn} onClick={() => ctl("next")}>⏭</button>
    </div>
  );
}