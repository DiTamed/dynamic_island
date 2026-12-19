import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useIsland, type Stats, type Battery, type Volume } from "../store/island";
import { useSettings } from "../store/settings";
import { startPoll } from "../lib/poll";

export function useSystemInfo() {
  useEffect(() => {
    const { setStats, setBattery, setVolume } = useIsland.getState();
    const isOpen = () => useIsland.getState().state === "expanded";

    const getStats = async () => setStats(await invoke<Stats>("get_stats"));
    const getBattery = async () => setBattery(await invoke<Battery>("get_battery"));
    const getVolume = async () => setVolume(await invoke<Volume>("get_volume"));

    const stops = [
      startPoll(getStats, () =>
        isOpen() ? 1000 : useSettings.getState().showStatsOnPill ? 3000 : 15000
      ),
      startPoll(getBattery, () => 30000),
      startPoll(getVolume, () => (isOpen() ? 1500 : 10000)),
    ];

    // Vừa bung island thì làm mới ngay, không đợi chu kỳ chậm
    const unsub = useIsland.subscribe((s, prev) => {
      if (s.state === "expanded" && prev.state !== "expanded") {
        getStats().catch(() => {});
        getVolume().catch(() => {});
      }
    });

    return () => { stops.forEach((stop) => stop()); unsub(); };
  }, []);
}