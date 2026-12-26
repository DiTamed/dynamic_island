import { create } from "zustand";
import { getStore } from "../lib/storage";

export interface ShelfItem { path: string; name: string }

interface ShelfStore {
  items: ShelfItem[];
  init: () => Promise<void>;
  add: (filePaths: string[]) => void;
  remove: (filePath: string) => void;
  clear: () => void;
}

const fileNameFromPath = (filePath: string) =>
  filePath.split(/[\\/]/).filter(Boolean).pop() ?? filePath;
const persistShelfItems = (items: ShelfItem[]) =>
  getStore().then((store) => store.set("shelf", items)).catch(console.error);

let isShelfInitialized = false;

// Kệ chỉ lưu đường dẫn tới tệp (không sao chép), nên không tốn thêm dung lượng ổ đĩa
export const useShelf = create<ShelfStore>((set, get) => ({
  items: [],

  init: async () => {
    if (isShelfInitialized) return;
    isShelfInitialized = true;
    try {
      const store = await getStore();
      const savedItems = await store.get<ShelfItem[]>("shelf");
      if (savedItems) set({ items: savedItems });
    } catch (error) {
      console.error("[shelf]", error);
    }
  },

  add: (filePaths) => {
    const currentItems = get().items;
    const existingPaths = new Set(currentItems.map((item) => item.path));
    const newItems = filePaths
      .filter((filePath) => !existingPaths.has(filePath))
      .map((filePath) => ({ path: filePath, name: fileNameFromPath(filePath) }));
    if (newItems.length === 0) return;
    const items = [...newItems, ...currentItems].slice(0, 50);
    set({ items });
    persistShelfItems(items);
  },

  remove: (filePath) => {
    const items = get().items.filter((item) => item.path !== filePath);
    set({ items });
    persistShelfItems(items);
  },

  clear: () => {
    set({ items: [] });
    persistShelfItems([]);
  },
}));
