import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland } from "../store/island";
import { useNetStore, type NetInfo, type Radios } from "../store/net";
import { startPoll } from "../lib/poll";

export function useNetPolling() {
  useEffect(() => {
    const netTabOpen = () => {
      const s = useIsland.getState();
      return s.state === "expanded" && s.tab === "network";
    };
    const active = () => useNetStore.getState().revealed || useIsland.getState().state === "expanded";

    const stops = [
      // Tốc độ: 1 giây/lần khi đang xem tab Mạng, còn lại 10 giây/lần (chỉ để cập nhật tên Wi-Fi)
      startPoll(
        async () => {
          const open = netTabOpen();
          useNetStore.getState().setNet(await invoke<NetInfo>("get_net"), open);
        },
        () => (netTabOpen() ? 1000 : 10000)
      ),
      // Trạng thái Wi-Fi / Bluetooth: nhanh khi nút đang hiện, chậm khi không
      startPoll(
        async () => {
          useNetStore.getState().setRadios(await invoke<Radios>("get_radios"));
        },
        () => (active() ? 3000 : 30000)
      ),
      // Độ trễ: chỉ đo khi tab Mạng đang mở
      startPoll(
        async () => {
          if (!netTabOpen()) return;
          useNetStore.getState().setPing(await invoke<number | null>("ping_ms"));
        },
        () => 3000
      ),
    ];
    return () => stops.forEach((s) => s());
  }, []);
}