"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

const OFFLINE_MESSAGE = "You're offline — showing last-known schedule";

function formatCachedAt(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return null;
  }
}

export default function OfflineIndicator() {
  // Start online on both server and client to avoid hydration mismatches.
  const [offline, setOffline] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const refreshCachedAt = async () => {
      try {
        const response = await fetch("/api/contests", { cache: "no-store" });
        if (!active) return;
        if (response.headers.get("X-ContestRadar-Offline") !== "1") return;
        const stamp = response.headers.get("X-Cached-At");
        if (stamp) setCachedAt(stamp);
      } catch {
        // The offline banner is already visible from the offline event.
      }
    };

    const handleOffline = () => {
      setOffline(true);
      setFallback(true);
      setCachedAt(null);
      void refreshCachedAt();
    };

    const handleOnline = () => {
      setOffline(false);
      setFallback(false);
      setCachedAt(null);
    };

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null;
      if (data?.type === "OFFLINE_FALLBACK") {
        setFallback(true);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    navigator.serviceWorker?.addEventListener("message", handleServiceWorkerMessage);

    if (!navigator.onLine) {
      handleOffline();
    }

    return () => {
      active = false;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      navigator.serviceWorker?.removeEventListener("message", handleServiceWorkerMessage);
    };
  }, []);

  if (!offline && !fallback) return null;

  const cachedLabel = formatCachedAt(cachedAt);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[100] flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-b border-line bg-panel px-4 py-2 text-xs font-medium text-ink shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-signal" aria-hidden="true" />
      <span>{OFFLINE_MESSAGE}</span>
      {cachedLabel && (
        <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted">
          cached {cachedLabel}
        </span>
      )}
    </div>
  );
}
