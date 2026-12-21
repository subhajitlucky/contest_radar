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

  useEffect(() => {
    if (typeof window === "undefined" || !("caches" in window)) return;

    const handleSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.getAttribute("action") !== "/api/auth/logout") return;

      event.preventDefault();
      const submit = () => HTMLFormElement.prototype.submit.call(form);
      void (async () => {
        try {
          navigator.serviceWorker?.controller?.postMessage({
            type: "CLEAR_PRIVATE_CACHES",
          });
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((key) => key.startsWith("contestradar-pages-"))
              .map((key) => caches.delete(key))
          );
        } catch {
          // Clearing local caches is best-effort; still complete sign-out.
        }
        submit();
      })();
    };

    window.addEventListener("submit", handleSubmit, true);
    return () => window.removeEventListener("submit", handleSubmit, true);
  }, []);

  return null;
}
