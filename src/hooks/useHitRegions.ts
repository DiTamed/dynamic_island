import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland } from "../store/island";
import { useNetStore } from "../store/net";
import { useTasks } from "../store/tasks";
import { useSpotlight } from "../store/spotlight";

interface R { x: number; y: number; w: number; h: number; g: string }

// g = nhóm của vùng: giá trị của thuộc tính (data-hit="clock"), "true"/để trống thì là nhóm "main"
const collect = (sel: string): R[] => {
  const attr = sel.slice(1, -1);
  return Array.from(document.querySelectorAll(sel))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const v = el.getAttribute(attr);
      return {
        x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
        g: !v || v === "true" ? "main" : v,
      };
    })
    .filter((r) => r.w > 0 && r.h > 0);
};

const FAST = 80;   // ms, khi giao diện đang thay đổi (animation mở rộng/thu nhỏ, hiện nút...)
const SLOW = 300;  // ms, khi giao diện đứng yên: đỡ phải đo layout liên tục
const FAST_FOR = 900; // giữ nhịp nhanh bao lâu sau mỗi thay đổi

// Báo cho Rust biết những chỗ nào "bấm được" ([data-hit]) và chỗ nào là vùng rê chuột ([data-reveal]).
// Mọi chỗ khác của cửa sổ cho chuột xuyên xuống ứng dụng bên dưới.
export function useHitRegions() {
  useEffect(() => {
    let last = "";
    let fastUntil = Date.now() + FAST_FOR;
    let t: number | undefined;
    let alive = true;

    const tick = () => {
      const hit = collect("[data-hit]");
      const reveal = collect("[data-reveal]");
      const key = JSON.stringify([hit, reveal]);
      if (key !== last) {
        last = key;
        fastUntil = Date.now() + FAST_FOR; // còn đang đổi thì cứ giữ nhịp nhanh
        invoke("set_regions", { hit, reveal }).catch(() => {});
      }
    };

    const loop = () => {
      if (!alive) return;
      tick();
      t = window.setTimeout(loop, Date.now() < fastUntil ? FAST : SLOW);
    };

    // Trạng thái đổi (mở rộng, hiện nút, mở lịch, Spotlight...) thì đo ngay và chạy nhanh một lúc
    const bump = () => {
      fastUntil = Date.now() + FAST_FOR;
      clearTimeout(t);
      loop();
    };
    const unsubs = [
      useIsland.subscribe(bump),
      useNetStore.subscribe(bump),
      useTasks.subscribe(bump),
      useSpotlight.subscribe(bump),
    ];

    loop();
    return () => {
      alive = false;
      clearTimeout(t);
      unsubs.forEach((u) => u());
    };
  }, []);
}