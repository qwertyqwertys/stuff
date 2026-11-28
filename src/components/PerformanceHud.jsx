import { useEffect, useState } from "react";

const STORAGE_KEY = "capy-show-perf-hud";

export default function PerformanceHud() {
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem(STORAGE_KEY) === "true"
  );
  const [fps, setFps] = useState(60);
  const [ping, setPing] = useState(null);

  useEffect(() => {
    const syncSetting = () => {
      setEnabled(localStorage.getItem(STORAGE_KEY) === "true");
    };
    window.addEventListener("capy-settings-updated", syncSetting);
    window.addEventListener("storage", syncSetting);
    return () => {
      window.removeEventListener("capy-settings-updated", syncSetting);
      window.removeEventListener("storage", syncSetting);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let frameCount = 0;
    let lastTime = performance.now();
    let rafId;

    const tick = (now) => {
      frameCount++;
      if (now - lastTime >= 500) {
        setFps(Math.round((frameCount * 1000) / (now - lastTime)));
        frameCount = 0;
        lastTime = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    const measurePing = async () => {
      const start = performance.now();
      try {
        await fetch(`${window.location.origin}/favicon.ico?_=${Date.now()}`, {
          method: "HEAD",
          cache: "no-store",
        });
        if (!cancelled) {
          setPing(Math.round(performance.now() - start));
        }
      } catch {
        if (!cancelled) setPing(-1);
      }
    };

    measurePing();
    const interval = setInterval(measurePing, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [enabled]);

  if (!enabled) return null;

  const fpsColor =
    fps >= 50 ? "text-emerald-400" : fps >= 30 ? "text-amber-400" : "text-rose-400";
  const pingColor =
    ping === null
      ? "text-zinc-400"
      : ping < 0
      ? "text-rose-400"
      : ping <= 60
      ? "text-emerald-400"
      : ping <= 130
      ? "text-amber-400"
      : "text-rose-400";

  return (
    <div
      className="fixed top-3 right-3 z-[9999] pointer-events-none select-none flex items-center gap-3 rounded-lg bg-zinc-950/80 backdrop-blur-md px-3 py-1.5 text-xs font-mono tracking-tight text-zinc-200 shadow-lg"
      aria-label="Performance monitor"
    >
      <div className="flex items-center gap-1.5">
        <span className="text-zinc-400">FPS</span>
        <span className={`font-semibold ${fpsColor}`}>{fps}</span>
      </div>

      <span className="h-3 w-px bg-zinc-800" />

      <div className="flex items-center gap-1.5">
        <span className="text-zinc-400">PING</span>
        <span className={`font-semibold ${pingColor}`}>
          {ping === null ? "--" : ping < 0 ? "ERR" : `${ping}ms`}
        </span>
      </div>
    </div>
  );
}
