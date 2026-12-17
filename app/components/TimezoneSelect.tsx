"use client";

import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import {
  DEFAULT_TIME_ZONE,
  TIME_ZONE_OPTIONS,
  isValidTimeZone,
  timeZoneLabel,
} from "@/lib/timezone";

const TIMEZONE_EVENT = "cr-timezone-change";

function readCookie(): string | null {
  if (typeof document === "undefined") return null;

  const match = document.cookie.match(/(?:^|;\s*)cr_tz=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function getSnapshot(): string {
  const stored = readCookie();
  return stored && isValidTimeZone(stored) ? stored : DEFAULT_TIME_ZONE;
}

function getServerSnapshot(): string {
  return DEFAULT_TIME_ZONE;
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(TIMEZONE_EVENT, callback);
  return () => window.removeEventListener(TIMEZONE_EVENT, callback);
}

export default function TimezoneSelect({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const timeZone = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const selected = TIME_ZONE_OPTIONS.find((option) => option.value === timeZone);
  const fullLabel = selected?.label ?? timeZone;

  function change(next: string) {
    document.cookie = `cr_tz=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new Event(TIMEZONE_EVENT));
    router.refresh();
  }

  return (
    <select
      value={timeZone}
      onChange={(event) => change(event.target.value)}
      aria-label="Time zone"
      title={`Time zone: ${fullLabel}`}
      data-variant={compact ? "compact" : "full"}
      className={
        compact
          ? "h-9 w-[5.75rem] shrink-0 rounded-full border border-line bg-panel/40 px-3 text-[11px] font-medium text-muted transition-colors hover:border-ink/30 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
          : "h-10 w-full rounded-xl border border-line bg-panel px-3 text-sm text-ink transition-colors hover:border-ink/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
      }
    >
      {TIME_ZONE_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {compact ? timeZoneLabel(option.value) : option.label}
        </option>
      ))}
    </select>
  );
}
