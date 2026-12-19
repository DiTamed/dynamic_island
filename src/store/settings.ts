import { create } from "zustand";
import { getStore } from "../lib/storage";

export interface Settings {
  accent: string;
  showStatsOnPill: boolean;
  autoCollapse: boolean;
  notifications: boolean;
}

export const DEFAULTS: Settings = {
  accent: "#4ade80",
  showStatsOnPill: true,
  autoCollapse: true,
  notifications: true,
};

interface SettingsStore extends Settings {
  init: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...DEFAULTS,
  init: async () => {
    try {
      const s = await getStore();
      const saved = await s.get<Settings>("settings");
      if (saved) set({ ...DEFAULTS, ...saved });
    } catch (e) {
      console.error("[settings]", e);
    }
  },
  update: (patch) => {
    set(patch);
    const { accent, showStatsOnPill, autoCollapse, notifications } = get();
    getStore()
      .then((s) => s.set("settings", { accent, showStatsOnPill, autoCollapse, notifications }))
      .catch(console.error);
  },
}));