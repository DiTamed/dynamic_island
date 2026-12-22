import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useIsland } from "../store/island";
import { useTasks, dateKey, hhmm, type Task } from "../store/tasks";

let hideT: ReturnType<typeof setTimeout> | undefined;

function fire(key: string, t: Task) {
  // 1) Banner trên island
  const { state, setState, setToast } = useIsland.getState();
  setToast({ id: Date.now(), app: "Nhắc việc", title: t.text, body: `${t.time ?? ""} · hôm nay` });
  if (state !== "expanded") {
    setState("notify");
    clearTimeout(hideT);
    hideT = setTimeout(() => {
      if (useIsland.getState().state === "notify") useIsland.getState().setState("idle");
    }, 8000);
  }
  // 2) Card nổi ở góc phải, nằm trên mọi cửa sổ, không tự đóng cho tới khi bạn bấm
  invoke("notify_card", {
    source: "reminder",
    title: t.text,
    body: t.time ?? "",
    reference: `${key}|${t.id}`,
  }).catch(console.error);
}

export function useReminders() {
  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;

    const check = () => {
      const { loaded, tasks, markNotified } = useTasks.getState();
      if (!loaded) return;
      const now = new Date();
      const key = dateKey(now);
      const hm = hhmm(now);
      // Mỗi lần kiểm tra chỉ nhắc 1 việc để card kịp tạo xong, việc còn lại nhắc ở lần sau
      const due = (tasks[key] ?? []).find((t) => t.time && !t.done && !t.notified && t.time <= hm);
      if (due) {
        markNotified(key, due.id);
        fire(key, due);
      }
    };

    useTasks.getState().init().then(check);
    const timer = setInterval(check, 10000);

    // Bấm nút trên card nhắc việc (Xong / Nhắc lại 10 phút)
    listen<{ ref: string; action: "done" | "snooze" }>("reminder-action", (e) => {
      const [key, idStr] = e.payload.ref.split("|");
      const id = Number(idStr);
      const st = useTasks.getState();
      if (e.payload.action === "done") st.toggleDone(key, id, true);
      else if (e.payload.action === "snooze") st.snooze(key, id, 10);
    }).then((u) => {
      if (alive) unlisten = u;
      else u();
    });

    return () => {
      alive = false;
      clearInterval(timer);
      unlisten?.();
    };
  }, []);
}