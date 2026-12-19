import { useEffect } from "react";
import { getStore } from "../lib/storage";
import { useSettings } from "../store/settings";
import { useIsland, POMO_SECONDS, type Pomo } from "../store/island";

export function useBoot() {
  useEffect(() => {
    useSettings.getState().init();

    (async () => {
      try {
        const s = await getStore();
        const p = await s.get<Pomo>("pomo");
        if (p) {
          const expired = p.running && p.endAt !== null && p.endAt <= Date.now();
          useIsland.getState().setPomo(
            expired
              ? { mode: p.mode, running: false, endAt: null, remaining: POMO_SECONDS[p.mode] }
              : p
          );
        }
      } catch (e) {
        console.error("[boot]", e);
      }
    })();

    return useIsland.subscribe((s, prev) => {
      if (s.pomo !== prev.pomo) {
        getStore().then((st) => st.set("pomo", s.pomo)).catch(console.error);
      }
    });
  }, []);
}