import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

type Status = "idle" | "checking" | "none" | "available" | "downloading" | "error";

interface UpdaterStore {
  status: Status;
  version: string | null;
  notes: string | null;
  progress: number; // 0..100
  error: string | null;
  check: () => Promise<void>;
  install: () => Promise<void>;
}

let pending: Update | null = null;

export const useUpdater = create<UpdaterStore>((set, get) => ({
  status: "idle",
  version: null,
  notes: null,
  progress: 0,
  error: null,

  check: async () => {
    if (get().status === "checking" || get().status === "downloading") return;
    set({ status: "checking", error: null });
    try {
      const u = await check();
      if (u) {
        pending = u;
        set({ status: "available", version: u.version, notes: u.body ?? null });
      } else {
        set({ status: "none" });
      }
    } catch (e) {
      set({ status: "error", error: String(e) });
    }
  },

  install: async () => {
    if (!pending) return;
    set({ status: "downloading", progress: 0, error: null });
    try {
      let total = 0;
      let got = 0;
      await pending.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        else if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          if (total > 0) set({ progress: Math.min(100, Math.round((got / total) * 100)) });
        }
      });
      await relaunch();
    } catch (e) {
      set({ status: "error", error: String(e) });
    }
  },
}));