import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useIsland } from "../store/island";

// Rust quyết định lúc nào pill "nhận chuột" (chuột đứng yên đủ lâu hoặc giữ Ctrl) rồi báo về đây,
// giao diện chỉ phình pill ra để cho biết nó đã sẵn sàng.
export function usePillHover() {
  useEffect(() => {
    let alive = true;
    let un: (() => void) | undefined;
    listen<boolean>("pill-armed", (e) => {
      const isl = useIsland.getState();
      if (e.payload) {
        if (isl.state === "idle") isl.setState("hover");
      } else if (isl.state === "hover") {
        isl.setState("idle");
      }
    }).then((u) => {
      if (alive) un = u;
      else u();
    });
    return () => { alive = false; un?.(); };
  }, []);
}