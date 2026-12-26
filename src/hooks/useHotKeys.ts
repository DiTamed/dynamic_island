import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useIsland } from "../store/island";
import { useNetStore } from "../store/net";
import { useTasks } from "../store/tasks";
import { useSpotlight } from "../store/spotlight";

// Nhận phím tắt toàn cục từ Rust
export function useHotkeys() {
  useEffect(() => {
    let alive = true;
    const offs: Array<() => void> = [];
    const add = (p: Promise<() => void>) =>
      p.then((u) => { if (alive) offs.push(u); else u(); });

    add(listen("hotkey-toggle", () => useIsland.getState().toggleExpand()));
    add(listen("hotkey-spotlight", () => useSpotlight.getState().toggle()));
    add(listen("safety-reset", () => {
      useSpotlight.getState().close(false);
      useIsland.getState().setState("idle");
      useNetStore.getState().setPanel(null);
      useTasks.getState().setOpen(false);
    }));

    return () => { alive = false; offs.forEach((f) => f()); };
  }, []);
}