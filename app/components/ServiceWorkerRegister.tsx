"use client";

import { useEffect } from "react";

let registrationStarted = false;

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let cancelled = false;

    const register = () => {
      if (cancelled || registrationStarted) return;
      registrationStarted = true;
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Allow a later mount to retry if registration failed.
        registrationStarted = false;
      });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", register);
    };
  }, []);

  return null;
}
