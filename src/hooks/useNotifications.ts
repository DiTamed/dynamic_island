import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland, Toast } from "../store/island";

export function useNotifications() {
  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    let hideTimer: ReturnType<typeof setTimeout>;
    const seen = new Set<number>();
    let first = true;

    (async () => {
      try {
        const status = await invoke<string>("notif_access");
        console.log("[notifications] access:", status);
        if (status !== "allowed") return;
      } catch (e) {
        console.warn("[notifications] unavailable:", e);
        return;
      }

      const poll = async () => {
        try {
          const list = await invoke<Toast[]>("get_notifications");
          const fresh = list.filter((t) => !seen.has(t.id));
          list.forEach((t) => seen.add(t.id));
          // lần đầu chỉ ghi nhớ thông báo cũ, không hiện
          if (first) { first = false; return; }
          if (fresh.length === 0) return;

          const { state, setState, setToast } = useIsland.getState();
          setToast(fresh[fresh.length - 1]);
          if (state !== "expanded") {
            setState("notify");
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
              if (useIsland.getState().state === "notify") useIsland.getState().setState("idle");
            }, 5000);
          }
        } catch (e) {
          console.error(e);
        }
      };
      poll();
      timer = setInterval(poll, 2000);
    })();

    return () => { clearInterval(timer); clearTimeout(hideTimer); };
  }, []);
}
