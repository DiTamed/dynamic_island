import { useEffect, useRef } from "react";
import { getCurrentWindow, LogicalSize, LogicalPosition, currentMonitor } from "@tauri-apps/api/window";
import { useIsland, SIZES } from "../store/island";

const PAD_X = 16;
const PAD_Y = 16;

export function useWindowSize() {
  const state = useIsland((s) => s.state);
  const prev = useRef(state);

  useEffect(() => {
    const target = SIZES[state] ?? SIZES.idle;
    const before = SIZES[prev.current] ?? SIZES.idle;
    const shrinking = target.h < before.h || target.w < before.w;
    prev.current = state;

    const apply = async () => {
      const mon = await currentMonitor();
      if (!mon) return;
      const width = target.w + PAD_X * 2;
      const height = target.h + PAD_Y;
      const screenW = mon.size.width / mon.scaleFactor;
      const win = getCurrentWindow();
      await win.setSize(new LogicalSize(width, height));
      await win.setPosition(new LogicalPosition((screenW - width) / 2, 4));
    };

    const t = setTimeout(apply, shrinking ? 350 : 0);
    return () => clearTimeout(t);
  }, [state]);
}