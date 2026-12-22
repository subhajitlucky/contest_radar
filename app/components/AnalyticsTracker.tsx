"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const STORAGE_KEY = "cr-visitor-id";

function visitorId(): string | null {
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_-]{12,64}$/.test(existing)) return existing;
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const fresh = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    window.localStorage.setItem(STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return null;
  }
}

export default function AnalyticsTracker() {
  const pathname = usePathname();
  const lastSent = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname === "/offline") return;
    if (typeof navigator !== "undefined" && navigator.doNotTrack === "1") return;
    if (lastSent.current === pathname) return;
    lastSent.current = pathname;
    const sessionId = visitorId();
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch("/api/analytics/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "page_view",
          path: pathname,
          sessionId,
          referrer: document.referrer || null,
        }),
        keepalive: true,
        signal: controller.signal,
      }).catch(() => {
        // Analytics is best-effort and must never affect the page.
      });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pathname]);

  return null;
}
