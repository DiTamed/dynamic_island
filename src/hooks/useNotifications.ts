import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland, type Toast } from "../store/island";
import { useSettings } from "../store/settings";
import { startPoll } from "../lib/poll";

const isZalo = (t: Toast) => /zalo/i.test(t.app);

export function useNotifications() {
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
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
      if (cancelled) return;

      stop = startPoll(
        async () => {
          const list = await invoke<Toast[]>("get_notifications");
          const ids = new Set(list.map((t) => t.id));
          const fresh = list.filter((t) => !seen.has(t.id));
          seen.forEach((id) => { if (!ids.has(id)) seen.delete(id); });
          list.forEach((t) => seen.add(t.id));

          // Lần đầu chỉ ghi nhớ thông báo có sẵn, không hiện
          if (first) { first = false; return; }
          if (fresh.length === 0) return;

          const s = useSettings.getState();
          const banner: Toast[] = [];

          for (const t of fresh) {
            if (isZalo(t) && s.zaloCard) {
              invoke("notify_card", {
                source: "zalo",
                title: t.title,
                body: s.zaloHideBody ? "" : t.body,
              }).catch(console.error);
            } else {
              banner.push(t);
            }
          }

          if (!s.notifications || banner.length === 0) return;

          const { state, setState, setToast } = useIsland.getState();
          setToast(banner[banner.length - 1]);
          if (state !== "expanded") {
            setState("notify");
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
              if (useIsland.getState().state === "notify") useIsland.getState().setState("idle");
            }, 5000);
          }
        },
        () => 2000
      );
    })();

    return () => {
      cancelled = true;
      stop?.();
      clearTimeout(hideTimer);
    };
  }, []);
}