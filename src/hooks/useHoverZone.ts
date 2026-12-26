import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useIsland } from "../store/island";
import { useSettings } from "../store/settings";
import { useNetStore } from "../store/net";
import { useTasks } from "../store/tasks";
import { useConvert } from "../components/ConvertTab";
import { useSpotlight } from "../store/spotlight";

const typing = () => document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

// Rust báo chuột đang nằm trong những nhóm vùng nào ("main" = đảo, nút, card Wi-Fi/BT; "clock" = đồng hồ và card lịch).
// Cần vì khi cửa sổ xuyên chuột, DOM không nhận được mouseenter/leave.
export function useHoverZone() {
  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;
    let hideT: number | undefined;
    let collapseT: number | undefined;
    let clockT: number | undefined;

    listen<string[]>("hover-zone", (e) => {
      const groups = e.payload;

      // ---- Đảo và thanh nút
      if (groups.includes("main")) {
        window.clearTimeout(hideT);
        window.clearTimeout(collapseT);
        useNetStore.getState().setRevealed(true);
      } else {
        window.clearTimeout(hideT);
        window.clearTimeout(collapseT);
        // Đang mở card Wi-Fi/Bluetooth thì chờ lâu hơn mới ẩn
        const hasPanel = useNetStore.getState().panel !== null;
        hideT = window.setTimeout(() => {
          if (typing()) return; // đang gõ mật khẩu thì không đóng
          const n = useNetStore.getState();
          n.setPanel(null);
          n.setRevealed(false);
        }, hasPanel ? 3000 : 400);

        collapseT = window.setTimeout(() => {
          const isl = useIsland.getState();
          // Không tự thu nhỏ khi đang mở hộp thoại chọn file hoặc đang chuyển đổi
          if (isl.state === "expanded" && useSettings.getState().autoCollapse && !useConvert.getState().busy && !useSpotlight.getState().open) {
            isl.setState("idle");
          }
        }, 3000);
      }

      // ---- Đồng hồ và card lịch
      window.clearTimeout(clockT);
      if (!groups.includes("clock") && useTasks.getState().open) {
        clockT = window.setTimeout(() => {
          if (typing()) return; // đang gõ việc thì không đóng
          useTasks.getState().setOpen(false);
        }, 3000);
      }
    }).then((u) => {
      if (alive) unlisten = u;
      else u();
    });

    return () => {
      alive = false;
      unlisten?.();
      window.clearTimeout(hideT);
      window.clearTimeout(collapseT);
      window.clearTimeout(clockT);
    };
  }, []);
}