import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { useIsland, type IslandState } from "./island";

export interface SpotEntry { name: string; path: string; kind: "app" | "folder" | "file" }
export type SpotMode = "search" | "ai";

interface SpotStore {
  open: boolean;
  mode: SpotMode;
  query: string;
  results: SpotEntry[];
  sel: number;
  prevState: IslandState | null;
  openIt: () => void;
  close: (restoreFocus?: boolean) => void;
  toggle: () => void;
  setQuery: (q: string) => void;
  move: (d: number) => void;
  switchMode: () => void;
  launch: () => Promise<void>;
}

let reqId = 0;

export const useSpotlight = create<SpotStore>((set, get) => ({
  open: false,
  mode: "search",
  query: "",
  results: [],
  sel: 0,
  prevState: null,

  openIt: () => {
    if (get().open) return;
    const isl = useIsland.getState();
    set({ open: true, mode: "search", query: "", results: [], sel: 0, prevState: isl.state });
    isl.setState("expanded");
    invoke("focus_island").catch(console.error);
  },

  // restoreFocus=false khi vừa mở một ứng dụng (ứng dụng đó tự nhận focus)
  close: (restoreFocus = true) => {
    if (!get().open) return;
    const prev = get().prevState;
    set({ open: false, query: "", results: [], sel: 0, prevState: null });
    // Trước khi mở Spotlight đảo đang thu nhỏ thì thu lại; đang mở rộng thì giữ nguyên
    if (prev !== "expanded") useIsland.getState().setState("idle");
    if (restoreFocus) invoke("restore_focus").catch(() => {});
  },

  toggle: () => (get().open ? get().close() : get().openIt()),

  setQuery: (query) => {
    set({ query });
    const id = ++reqId;
    if (!query.trim()) {
      set({ results: [], sel: 0 });
      return;
    }
    invoke<SpotEntry[]>("spotlight_search", { query })
      .then((results) => { if (id === reqId) set({ results, sel: 0 }); })
      .catch(console.error);
  },

  move: (d) => {
    const n = get().results.length;
    if (n === 0) return;
    set({ sel: (get().sel + d + n) % n });
  },

  switchMode: () => set({ mode: get().mode === "search" ? "ai" : "search" }),

  launch: async () => {
    const { results, sel, mode } = get();
    if (mode !== "search") return; // chế độ AI chưa có
    const r = results[sel];
    if (!r) return;
    try {
      await invoke("spotlight_launch", { path: r.path });
      get().close(false);
    } catch (e) {
      console.error(e);
    }
  },
}));