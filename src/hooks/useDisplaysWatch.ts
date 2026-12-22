import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useIsland } from "../store/island";
import { useDisplays, type Display } from "../store/displays";

export function useDisplaysWatch() {
  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;
    let hideTimer: ReturnType<typeof setTimeout>;
    let prev = 0;

    const apply = (list: Display[], announce: boolean) => {
      useDisplays.getState().set(list);

      if (announce && list.length !== prev) {
        const extra = list.find((d) => !d.primary);
        const { state, setState, setToast } = useIsland.getState();
        setToast({
          id: Date.now(),
          app: "Màn hình",
          title: list.length > prev ? "Đã kết nối màn hình thứ 2" : "Đã ngắt màn hình phụ",
          body: list.length > prev && extra ? `${extra.w}×${extra.h}` : "",
        });
        if (state !== "expanded") {
          setState("notify");
          clearTimeout(hideTimer);
          hideTimer = setTimeout(() => {
            if (useIsland.getState().state === "notify") useIsland.getState().setState("idle");
          }, 5000);
        }
      }
      prev = list.length;
    };

    invoke<Display[]>("get_displays")
      .then((l) => alive && apply(l, false)) // lần đầu chỉ ghi nhận, không báo
      .catch(console.error);

    listen<Display[]>("displays", (e) => apply(e.payload, true)).then((u) => {
      if (alive) unlisten = u;
      else u();
    });

    return () => {
      alive = false;
      unlisten?.();
      clearTimeout(hideTimer);
    };
  }, []);
}