import { create } from "zustand";

export interface NetInfo {
  downBps: number;
  upBps: number;
  connected: boolean;
  kind: string;
  ssid: string | null;
  bars: number | null;
}
export interface Radios {
  wifi: boolean | null;
  bluetooth: boolean | null;
}
export interface Sample {
  d: number;
  u: number;
}
export type Panel = "wifi" | "bluetooth" | null;

interface NetStore {
  net: NetInfo;
  radios: Radios;
  ping: number | null;
  hist: Sample[];
  revealed: boolean; // thanh nút điều khiển đang hiện
  panel: Panel; // card Wi-Fi / Bluetooth đang mở
  setNet: (n: NetInfo, record: boolean) => void;
  setRadios: (r: Partial<Radios>) => void;
  setPing: (p: number | null) => void;
  setRevealed: (v: boolean) => void;
  setPanel: (p: Panel) => void;
}

export const useNetStore = create<NetStore>((set, get) => ({
  net: {
    downBps: 0,
    upBps: 0,
    connected: false,
    kind: "none",
    ssid: null,
    bars: null,
  },
  radios: { wifi: null, bluetooth: null },
  ping: null,
  hist: [],
  revealed: false,
  panel: null,
  setNet: (net, record) =>
    set({
      net,
      hist: record
        ? [...get().hist, { d: net.downBps, u: net.upBps }].slice(-40)
        : get().hist,
    }),
  setRadios: (r) => set({ radios: { ...get().radios, ...r } }),
  setPing: (ping) => set({ ping }),
  setRevealed: (revealed) => set({ revealed }),
  setPanel: (panel) => set({ panel, ...(panel ? { revealed: true } : {}) }),
}));
