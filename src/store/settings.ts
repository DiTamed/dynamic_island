import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { getStore } from "../lib/storage";

export type DockSide = "top" | "left" | "right";
export const DEFAULT_ACCENT = "#4ade80";

export interface Settings {
  showStatsOnPill: boolean;
  autoCollapse: boolean;
  notifications: boolean;
  pdfCard: boolean;
  zaloCard: boolean;
  zaloHideBody: boolean;
  hideOnFullscreen: boolean;
  dock: DockSide;
  showClock: boolean;
  passThrough: boolean;
  syncAccent: boolean

}

export const DEFAULTS: Settings = {
  showStatsOnPill: true,
  autoCollapse: true,
  notifications: true,
  pdfCard: true,
  zaloCard: true,
  zaloHideBody: false,
  hideOnFullscreen: true,
  dock: "top",
  showClock: true,
  passThrough: true,
  syncAccent: true,
};

interface SettingsStore extends Settings {
  init: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
}

const data = (s: Settings): Settings => ({
  showStatsOnPill: s.showStatsOnPill,
  autoCollapse: s.autoCollapse,
  notifications: s.notifications,
  pdfCard: s.pdfCard,
  zaloCard: s.zaloCard,
  zaloHideBody: s.zaloHideBody,
  hideOnFullscreen: s.hideOnFullscreen,
  dock: s.dock,
  showClock: s.showClock,
  passThrough: s.passThrough,
  syncAccent: s.syncAccent,
});

// Rust cần biết các công tắc này (theo dõi PDF, ẩn khi toàn màn hình và kích thước cửa sổ chạy bên Rust)
function syncFlags(s: Settings) {
  invoke("set_flags", {
    pdfCard: s.pdfCard,
    hideFullscreen: s.hideOnFullscreen,
  }).catch(() => {});
}
function syncDock(s: Settings) {
  invoke("set_dock", { side: s.dock }).catch(() => {});
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...DEFAULTS,
  init: async () => {
    try {
      const s = await getStore();
      const saved = await s.get<Partial<Settings>>("settings");
      if (saved) {
        const settings = Object.fromEntries(
          Object.entries(saved).filter(([key]) => key !== "accent"),
        ) as Partial<Settings>;
        set({ ...DEFAULTS, ...settings });
      }
    } catch (e) {
      console.error("[settings]", e);
    }
    const d = data(get());
    syncFlags(d);
    syncDock(d);
  },
  update: (patch) => {
    set(patch);
    const d = data(get());
    syncFlags(d);
    if (patch.dock !== undefined) syncDock(d);
    getStore()
      .then((s) => s.set("settings", d))
      .catch(console.error);
  },
}));
