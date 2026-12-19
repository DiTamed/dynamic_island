import { useCallback, useEffect, useState } from "react";
import { load, type Store } from "@tauri-apps/plugin-store";

let storePromise: Promise<Store> | null = null;
export function getStore() {
  if (!storePromise)
    storePromise = load("island.json", { defaults: {}, autoSave: true });
  return storePromise;
}

// State được lưu ra file. legacyKey: key localStorage cũ để chuyển dữ liệu sang lần đầu.
export function usePersisted<T>(
  key: string,
  initial: T,
  legacyKey?: string,
): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await getStore();
        let v: T | undefined = await s.get<T>(key);
        if (v === undefined && legacyKey) {
          const raw = localStorage.getItem(legacyKey);
          if (raw !== null) {
            if (typeof initial === "string") v = raw as unknown as T;
            else {
              try {
                v = JSON.parse(raw) as T;
              } catch {
                /* bỏ qua */
              }
            }
          }
        }
        if (alive && v !== undefined) setValue(v);
      } catch (e) {
        console.error("[store]", e);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const set = useCallback(
    (v: T) => {
      setValue(v);
      getStore()
        .then((s) => s.set(key, v))
        .catch(console.error);
    },
    [key],
  );

  return [value, set];
}
