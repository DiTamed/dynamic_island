import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";

interface R { x: number; y: number; w: number; h: number; g: string }

// g = nhóm của vùng. React ghi <div data-hit> thành data-hit="true", nên giá trị "" hoặc "true"
// đều là nhóm "main" (đảo, thanh nút, card Wi-Fi/Bluetooth). Chỉ giá trị riêng như "clock" mới là nhóm khác.
const collect = (attr: "data-hit" | "data-reveal"): R[] =>
  Array.from(document.querySelectorAll(`[${attr}]`))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const v = el.getAttribute(attr);
      return {
        x: Math.round(r.left),
        y: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
        g: !v || v === "true" ? "main" : v,
      };
    })
    .filter((r) => r.w > 0 && r.h > 0);

// Báo cho Rust biết những chỗ nào "bấm được" ([data-hit]) và chỗ nào là vùng rê chuột ([data-reveal]).
// Mọi chỗ khác của cửa sổ cho chuột xuyên xuống ứng dụng bên dưới.
export function useHitRegions() {
  useEffect(() => {
    let last = "";
    const tick = () => {
      const hit = collect("data-hit");
      const reveal = collect("data-reveal");
      const key = JSON.stringify([hit, reveal]);
      if (key !== last) {
        last = key;
        invoke("set_regions", { hit, reveal }).catch(() => {});
      }
    };
    tick();
    const t = setInterval(tick, 80);
    return () => clearInterval(t);
  }, []);
}