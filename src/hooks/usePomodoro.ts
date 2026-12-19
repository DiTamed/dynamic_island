import { useEffect, useState } from "react";
import { useIsland, POMO_SECONDS, pomoSecondsLeft } from "../store/island";

// Trả về số giây còn lại, re-render mỗi giây khi đang chạy
export function usePomodoro() {
  const pomo = useIsland((s) => s.pomo);
  const [, force] = useState(0);

  useEffect(() => {
    if (!pomo.running) return;
    let hideTimer: ReturnType<typeof setTimeout>;

    const id = setInterval(() => {
      const { pomo: p, setPomo, setToast, setState, state } = useIsland.getState();
      if (!p.running) return;

      if (pomoSecondsLeft(p) <= 0) {
        const next = p.mode === "focus" ? "break" : "focus";
        setPomo({ mode: next, running: false, endAt: null, remaining: POMO_SECONDS[next] });
        setToast({
          id: Date.now(),
          app: "Pomodoro",
          title: p.mode === "focus" ? "Hết giờ tập trung 🍅" : "Hết giờ nghỉ",
          body: p.mode === "focus" ? "Nghỉ 5 phút nhé" : "Bắt đầu phiên tập trung mới",
        });
        if (state !== "expanded") {
          setState("notify");
          hideTimer = setTimeout(() => {
            if (useIsland.getState().state === "notify") useIsland.getState().setState("idle");
          }, 5000);
        }
      } else {
        force((n) => n + 1);
      }
    }, 500);

    return () => {
      clearInterval(id);
      clearTimeout(hideTimer);
    };
  }, [pomo.running]);

  return pomoSecondsLeft(pomo);
}