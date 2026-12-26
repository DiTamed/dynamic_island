import { useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland } from "../store/island";
import { useSpotlight } from "../store/spotlight";

// Vuốt/cuộn: mặc định deltaX > 0 là vuốt sang phải = bài kế. Nếu touchpad của bạn đảo chiều thì đổi dấu ở đây.
const SWIPE_RIGHT_IS_NEXT = true;
const THRESHOLD = 60; // độ dài cuộn tối thiểu để tính là một cử chỉ
const GESTURE_GAP = 450; // khoảng nghỉ cần có để bắt đầu một cử chỉ mới

// Đang cuộn trong một danh sách cuộn được thì để danh sách cuộn bình thường, không coi là cử chỉ
function insideScrollable(el: HTMLElement | null, root: HTMLElement): boolean {
  while (el && el !== root) {
    const s = getComputedStyle(el);
    if ((s.overflowY === "auto" || s.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) return true;
    el = el.parentElement;
  }
  return false;
}

export function useGestures() {
  const gesture = useRef({ x: 0, y: 0, lastEventAt: 0, consumed: false });

  const media = (action: "toggle" | "next" | "prev") =>
    invoke("media_control", { action }).catch(() => {});

  const onWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (useSpotlight.getState().open) return;

    const now = Date.now();
    if (now - gesture.current.lastEventAt > GESTURE_GAP) {
      gesture.current = { x: 0, y: 0, lastEventAt: now, consumed: false };
    }
    gesture.current.lastEventAt = now;

    if (insideScrollable(e.target as HTMLElement, e.currentTarget)) {
      gesture.current.x = 0;
      gesture.current.y = 0;
      gesture.current.consumed = true;
      return;
    }
    if (gesture.current.consumed) return;

    gesture.current.x += e.deltaX;
    gesture.current.y += e.deltaY;
    const { x, y } = gesture.current;
    const isl = useIsland.getState();

    if (Math.abs(x) > Math.abs(y) && Math.abs(x) > THRESHOLD) {
      gesture.current.consumed = true;
      if (isl.state === "expanded" && isl.tab === "media") {
        media((x > 0) === SWIPE_RIGHT_IS_NEXT ? "next" : "prev");
      }
    } else if (Math.abs(y) > THRESHOLD) {
      gesture.current.consumed = true;
      if (y > 0) {
        // Cuộn/vuốt xuống: mở kệ tệp
        isl.setTab("shelf");
        if (isl.state !== "expanded") isl.setState("expanded");
      } else if (isl.state === "expanded") {
        // Cuộn/vuốt lên: về điều khiển nhạc
        isl.setTab("media");
      }
    }
  };

  return {
    onWheel,
    // Chuột giữa: phát / tạm dừng nhạc
    onMouseDown: (e: React.MouseEvent) => { if (e.button === 1) e.preventDefault(); },
    onAuxClick: (e: React.MouseEvent) => {
      if (e.button === 1) { e.preventDefault(); media("toggle"); }
    },
  };
}
