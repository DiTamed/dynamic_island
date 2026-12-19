export function startPoll(fn: () => Promise<void>, delay: () => number) {
  let cancelled = false;
  let t: ReturnType<typeof setTimeout>;
  const run = async () => {
    try { await fn(); } catch (e) { console.error("[poll]", e); }
    finally { if (!cancelled) t = setTimeout(run, delay()); }
  };
  run();
  return () => { cancelled = true; clearTimeout(t); };
}