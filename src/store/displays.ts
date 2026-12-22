import { create } from "zustand";

export interface Display {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  primary: boolean;
}

interface DisplayStore {
  list: Display[];
  set: (l: Display[]) => void;
}

export const useDisplays = create<DisplayStore>((set) => ({
  list: [],
  set: (list) => set({ list }),
}));