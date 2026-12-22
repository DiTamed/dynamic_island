import { create } from "zustand";
import { getStore } from "../lib/storage";

export interface Task {
  id: number;
  text: string;
  time?: string; // "HH:MM", không có thì là việc cả ngày, không nhắc giờ
  done?: boolean;
  notified?: boolean; // đã nhắc rồi
}
export type TaskMap = Record<string, Task[]>; // khóa là ngày "YYYY-MM-DD"

const pad = (n: number) => n.toString().padStart(2, "0");
export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const byTime = (a: Task, b: Task) =>
  (a.time ?? "99:99").localeCompare(b.time ?? "99:99");

interface TasksStore {
  tasks: TaskMap;
  loaded: boolean;
  open: boolean; // card đồng hồ/lịch đang mở
  init: () => Promise<void>;
  setOpen: (v: boolean) => void;
  add: (key: string, text: string, time?: string) => void;
  remove: (key: string, id: number) => void;
  toggleDone: (key: string, id: number, value?: boolean) => void;
  markNotified: (key: string, id: number) => void;
  snooze: (key: string, id: number, minutes: number) => void;
}

export const useTasks = create<TasksStore>((set, get) => {
  // Dùng chung khóa "events" với tab Lịch cũ nên ghi chú cũ vẫn còn
  const commit = (tasks: TaskMap) => {
    set({ tasks });
    getStore()
      .then((s) => s.set("events", tasks))
      .catch(console.error);
  };
  const mapTask = (key: string, id: number, fn: (t: Task) => Task) => {
    const list = get().tasks[key];
    if (!list) return;
    commit({
      ...get().tasks,
      [key]: list.map((t) => (t.id === id ? fn(t) : t)),
    });
  };

  return {
    tasks: {},
    loaded: false,
    open: false,

    init: async () => {
      if (get().loaded) return;
      let data: TaskMap = {};
      try {
        const s = await getStore();
        const saved = await s.get<TaskMap>("events");
        if (saved) {
          data = saved;
        } else {
          const raw = localStorage.getItem("island.events"); // dữ liệu từ bản đầu tiên
          if (raw) {
            try {
              data = JSON.parse(raw);
            } catch {
              /* bỏ qua */
            }
          }
        }
      } catch (e) {
        console.error("[tasks]", e);
      }
      set({ tasks: data, loaded: true });
    },

    setOpen: (open) => set({ open }),

    add: (key, text, time) => {
      if (!get().loaded) return;
      const now = new Date();
      // Giờ đã qua trong hôm nay thì không nhắc ngay lập tức
      const past = !!time && key === dateKey(now) && time <= hhmm(now);
      const t: Task = {
        id: Date.now(),
        text,
        ...(time ? { time } : {}),
        ...(past ? { notified: true } : {}),
      };
      commit({
        ...get().tasks,
        [key]: [...(get().tasks[key] ?? []), t].sort(byTime),
      });
    },

    remove: (key, id) => {
      const list = (get().tasks[key] ?? []).filter((t) => t.id !== id);
      const next = { ...get().tasks };
      if (list.length) next[key] = list;
      else delete next[key];
      commit(next);
    },

    toggleDone: (key, id, value) =>
      mapTask(key, id, (t) => ({ ...t, done: value ?? !t.done })),

    markNotified: (key, id) =>
      mapTask(key, id, (t) => ({ ...t, notified: true })),

    // Nhắc lại sau N phút: chuyển việc sang ngày/giờ mới (có thể sang ngày khác nếu gần nửa đêm)
    snooze: (key, id, minutes) => {
      const t = (get().tasks[key] ?? []).find((x) => x.id === id);
      if (!t) return;
      const d = new Date(Date.now() + minutes * 60000);
      const nk = dateKey(d);
      const rest = (get().tasks[key] ?? []).filter((x) => x.id !== id);
      const next = { ...get().tasks };
      if (rest.length) next[key] = rest;
      else delete next[key];
      next[nk] = [
        ...(next[nk] ?? []),
        { ...t, time: hhmm(d), done: false, notified: false },
      ].sort(byTime);
      commit(next);
    },
  };
});
