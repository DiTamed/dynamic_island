import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useIsland } from "../store/island";

// Rust quyết định lúc nào pill "nhận chuột" (chuột đứng yên ~0,6 giây hoặc giữ Ctrl).
// Lúc đó đảo tự mở rộng (hành động "Hover" của Dynamic Island).
export function usePillHover() {
  useEffect(() => {
    let alive = true;
    let un: (() => void) | undefined;
    listen<boolean>("pill-armed", (e) => {
      const isl = useIsland.getState();
      if (e.payload && (isl.state === "idle" || isl.state === "hover")) isl.setState("expanded");
    }).then((u) => {
      if (alive) un = u;
      else u();
    });
    return () => { alive = false; un?.(); };
  }, []);
}