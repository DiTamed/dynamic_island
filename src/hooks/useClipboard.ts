import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland } from "../store/island";

const MAX_LEN = 2000;

export function useClipboard() {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let last = "";

    const tick = async () => {
      try {
        const text = await invoke<string | null>("get_clipboard");
        if (!cancelled && text && text.trim() && text !== last) {
          last = text;
          useIsland.getState().addClip(text.slice(0, MAX_LEN));
        }
      } catch (e) {
        console.error("[clipboard]", e);
      } finally {
        if (!cancelled) timer = setTimeout(tick, 1000);
      }
    };

    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
}