import { invoke } from "@tauri-apps/api/core";
import { Music, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useIsland } from "../store/island";

const btn: React.CSSProperties = {
  background: "none", border: "none", color: "#fff", cursor: "pointer",
  padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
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
      <div
        style={{
          width: 52, height: 52, borderRadius: 8, background: "#222", overflow: "hidden", flexShrink: 0,
          display: "flex", alignItems: "center", justifyContent: "center", color: "#555",
        }}
      >
        {artwork ? (
          <img src={artwork} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <Music size={22} />
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {media.title}
        </div>
        <div style={{ fontSize: 11, opacity: 0.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {media.artist || media.album || media.app}
        </div>
      </div>
      <button style={btn} onClick={() => ctl("prev")} title="Bài trước">
        <SkipBack size={17} fill="currentColor" />
      </button>
      <button style={btn} onClick={() => ctl("toggle")} title={media.playing ? "Tạm dừng" : "Phát"}>
        {media.playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
      </button>
      <button style={btn} onClick={() => ctl("next")} title="Bài sau">
        <SkipForward size={17} fill="currentColor" />
      </button>
    </div>
  );
}
