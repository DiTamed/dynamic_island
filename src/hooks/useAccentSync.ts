import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useSettings } from "../store/settings";

// Chữ trên nút nhấn là màu đen nên màu quá tối thì pha thêm trắng cho dễ đọc
function brighten(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum < 0.45) {
    const k = Math.min(0.75, (0.45 - lum) * 1.6 + 0.2);
    r = Math.round(r + (255 - r) * k);
    g = Math.round(g + (255 - g) * k);
    b = Math.round(b + (255 - b) * k);
  }
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Đặt biến CSS --accent: màu bạn chọn, hoặc màu nhấn của Windows khi bật "Theo màu Windows"
export function useAccentSync() {
  const accent = useSettings((s) => s.accent);
  const sync = useSettings((s) => s.syncAccent);

  useEffect(() => {
    let alive = true;
    let t: number | undefined;
    const set = (c: string) => document.documentElement.style.setProperty("--accent", c);

    if (!sync) {
      set(accent);
      return;
    }
    const tick = async () => {
      const c = await invoke<string | null>("get_accent").catch(() => null);
      if (!alive) return;
      set(c ? brighten(c) : accent);
      t = window.setTimeout(tick, 30000); // đổi màu trong Cài đặt Windows thì tự theo sau tối đa 30 giây
    };
    tick();
    return () => { alive = false; clearTimeout(t); };
  }, [accent, sync]);
}