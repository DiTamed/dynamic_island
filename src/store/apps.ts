import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { getStore } from "../lib/storage";

export interface AppEntry { name: string; path: string; kind: string }
export interface Section { id: string; name: string }

const DEFAULT_SECTIONS: Section[] = [
  { id: "dev", name: "Dev" },
  { id: "docs", name: "Docs" },
  { id: "media", name: "Media" },
  { id: "games", name: "Games" },
  { id: "other", name: "Khác" },
];

// Phân loại tự động theo từ khóa trong tên; người dùng đổi tay thì ưu tiên lựa chọn của người dùng
const RULES: Record<string, string[]> = {
  dev: ["code", "studio", "git", "docker", "node", "python", "terminal", "powershell", "cmd", "postman", "android", "intellij", "pycharm", "webstorm", "rider", "clion", "rust", "cursor", "sublime", "notepad++", "mysql", "sql", "wsl", "github", "xampp", "laragon", "insomnia", "putty", "vim"],
  docs: ["word", "excel", "powerpoint", "onenote", "outlook", "acrobat", "reader", "pdf", "libreoffice", "office", "notion", "obsidian", "wps", "foxit", "notepad", "sticky", "calendar", "mail"],
  media: ["vlc", "spotify", "music", "photo", "photoshop", "premiere", "davinci", "obs", "audacity", "player", "paint", "gimp", "figma", "capcut", "camera", "video", "illustrator", "lightroom", "after effects", "youtube", "zalo", "telegram", "discord", "chrome", "edge", "firefox", "browser"],
  games: ["steam", "epic", "game", "riot", "valorant", "league", "minecraft", "battle.net", "origin", "ubisoft", "gog", "xbox", "roblox", "genshin", "garena", "fifa"],
};

export function autoSection(name: string): string {
  const n = name.toLowerCase();
  for (const [id, words] of Object.entries(RULES)) {
    if (words.some((w) => n.includes(w))) return id;
  }
  return "other";
}

interface Saved { sections: Section[]; assign: Record<string, string> }

interface AppsStore {
  apps: AppEntry[];
  sections: Section[];
  assign: Record<string, string>; // đường dẫn -> id nhóm (chỉ những mục người dùng đã đổi tay)
  loaded: boolean;
  load: () => Promise<void>;
  sectionOf: (a: AppEntry) => string;
  move: (path: string, section: string) => void;
  addSection: (name: string) => void;
  renameSection: (id: string, name: string) => void;
  removeSection: (id: string) => void;
}

const persist = (s: Saved) =>
  getStore().then((st) => st.set("appSections", s)).catch(console.error);

export const useApps = create<AppsStore>((set, get) => ({
  apps: [],
  sections: DEFAULT_SECTIONS,
  assign: {},
  loaded: false,

  load: async () => {
    try {
      const st = await getStore();
      const saved = await st.get<Saved>("appSections");
      if (saved?.sections?.length) set({ sections: saved.sections, assign: saved.assign ?? {} });
    } catch (e) {
      console.error("[apps]", e);
    }
    try {
      set({ apps: await invoke<AppEntry[]>("spotlight_all"), loaded: true });
    } catch (e) {
      console.error("[apps]", e);
      set({ loaded: true });
    }
  },

  sectionOf: (a) => {
    const { assign, sections } = get();
    const id = assign[a.path] ?? autoSection(a.name);
    return sections.some((s) => s.id === id) ? id : "other";
  },

  move: (path, section) => {
    const assign = { ...get().assign, [path]: section };
    set({ assign });
    persist({ sections: get().sections, assign });
  },

  addSection: (name) => {
    const n = name.trim().slice(0, 16);
    if (!n) return;
    const sections = [...get().sections.filter((s) => s.id !== "other"), { id: "s" + Date.now(), name: n }, ...get().sections.filter((s) => s.id === "other")];
    set({ sections });
    persist({ sections, assign: get().assign });
  },

  renameSection: (id, name) => {
    const n = name.trim().slice(0, 16);
    if (!n) return;
    const sections = get().sections.map((s) => (s.id === id ? { ...s, name: n } : s));
    set({ sections });
    persist({ sections, assign: get().assign });
  },

  removeSection: (id) => {
    if (id === "other") return; // nhóm "Khác" luôn tồn tại
    const sections = get().sections.filter((s) => s.id !== id);
    set({ sections });
    persist({ sections, assign: get().assign });
  },
}));