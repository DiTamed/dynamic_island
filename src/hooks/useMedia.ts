import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland, Media } from "../store/island";

export function useMedia() {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastKey = "";

    const tick = async () => {
      try {
        const m = await invoke<Media | null>("get_media");
        if (cancelled) return;
        const { setMedia, setArtwork } = useIsland.getState();
        setMedia(m);

        const key = m ? `${m.title}|${m.artist}` : "";
        if (key !== lastKey) {
          lastKey = key;
          if (!m) {
            setArtwork(null);
          } else {
            try {
              const art = await invoke<string | null>("get_artwork");
              if (!cancelled) setArtwork(art);
            } catch {
              if (!cancelled) setArtwork(null);
            }
          }
        }
      } catch (e) {
        console.error("[media]", e);
      } finally {
        // Chỉ hẹn lần poll kế tiếp SAU khi lần này xong, nên không chồng nhau
        if (!cancelled) timer = setTimeout(tick, 1500);
      }
    };

    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
}