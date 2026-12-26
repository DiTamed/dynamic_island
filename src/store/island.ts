import { create } from "zustand";

export type IslandState = "idle" | "hover" | "expanded" | "notify";
export type Tab =
  | "overview"
  | "network"
  | "media"
  | "pomodoro"
  | "clipboard"
  | "tools"
  | "calendar"
  | "convert"
  | "settings"
  | "dev"
  | "shelf"
  | "apps"
  | "display";
export type PomoMode = "focus" | "break";

export const SIZES: Record<IslandState, { w: number; h: number }> = {
  idle: { w: 210, h: 36 },
  hover: { w: 240, h: 40 },
  expanded: { w: 400, h: 230 },
  notify: { w: 380, h: 64 },
};

export const POMO_SECONDS: Record<PomoMode, number> = {
  focus: 25 * 60,
  break: 5 * 60,
};

export interface Stats {
  cpu: number;
  ram: number;
  ramUsedGb: number;
  ramTotalGb: number;
}
export interface Battery {
  percent: number | null;
  charging: boolean;
  hasBattery: boolean;
}
export interface Volume {
  level: number;
  muted: boolean;
}
export interface Toast {
  id: number;
  app: string;
  title: string;
  body: string;
}
export interface Media {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  app: string;
}
export interface Pomo {
  mode: PomoMode;
  running: boolean;
  remaining: number; // giây, dùng khi đang dừng
  endAt: number | null; // mốc thời gian kết thúc, dùng khi đang chạy
}

interface IslandStore {
  state: IslandState;
  tab: Tab;
  stats: Stats;
  battery: Battery;
  volume: Volume;
  toast: Toast | null;
  media: Media | null;
  artwork: string | null;
  pomo: Pomo;
  clips: string[];
  setState: (s: IslandState) => void;
  toggleExpand: () => void;
  setTab: (t: Tab) => void;
  setStats: (s: Stats) => void;
  setBattery: (b: Battery) => void;
  setVolume: (v: Volume) => void;
  setToast: (t: Toast | null) => void;
  setMedia: (m: Media | null) => void;
  setArtwork: (a: string | null) => void;
  pomoToggle: () => void;
  pomoReset: () => void;
  pomoSetMode: (m: PomoMode) => void;
  setPomo: (p: Pomo) => void;
  addClip: (clip: string) => void;
  removeClip: (clip: string) => void;
  clearClips: () => void;
}

export const useIsland = create<IslandStore>((set, get) => ({
  state: "idle",
  tab: "overview",
  stats: { cpu: 0, ram: 0, ramUsedGb: 0, ramTotalGb: 0 },
  battery: { percent: null, charging: false, hasBattery: false },
  volume: { level: 0, muted: false },
  toast: null,
  media: null,
  artwork: null,
  pomo: {
    mode: "focus",
    running: false,
    remaining: POMO_SECONDS.focus,
    endAt: null,
  },

  setState: (state) => set({ state }),
  toggleExpand: () =>
    set({ state: get().state === "expanded" ? "idle" : "expanded" }),
  setTab: (tab) => set({ tab }),
  setStats: (stats) => set({ stats }),
  setBattery: (battery) => set({ battery }),
  setVolume: (volume) => set({ volume }),
  setToast: (toast) => set({ toast }),
  setMedia: (media) => set({ media }),
  setArtwork: (artwork) => set({ artwork }),

  pomoToggle: () => {
    const p = get().pomo;
    if (p.running && p.endAt) {
      const remaining = Math.max(0, Math.ceil((p.endAt - Date.now()) / 1000));
      set({ pomo: { ...p, running: false, endAt: null, remaining } });
    } else {
      set({
        pomo: { ...p, running: true, endAt: Date.now() + p.remaining * 1000 },
      });
    }
  },
  pomoReset: () => {
    const p = get().pomo;
    set({
      pomo: {
        ...p,
        running: false,
        endAt: null,
        remaining: POMO_SECONDS[p.mode],
      },
    });
  },
  pomoSetMode: (mode) =>
    set({
      pomo: {
        mode,
        running: false,
        endAt: null,
        remaining: POMO_SECONDS[mode],
      },
    }),
  setPomo: (pomo) => set({ pomo }),
  clips: [],
  addClip: (text) =>
    set({
      clips: [text, ...get().clips.filter((c) => c !== text)].slice(0, 20),
    }),
  removeClip: (text) => set({ clips: get().clips.filter((c) => c !== text) }),
  clearClips: () => set({ clips: [] }),
}));

export function pomoSecondsLeft(p: Pomo): number {
  return p.running && p.endAt
    ? Math.max(0, Math.ceil((p.endAt - Date.now()) / 1000))
    : p.remaining;
}

export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, "0");
  const s = (sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}
