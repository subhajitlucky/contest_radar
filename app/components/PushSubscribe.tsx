"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Check } from "lucide-react";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToArrayBuffer(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return buffer;
}

async function getBrowserRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;

  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return null;
    return registration.active ? registration : await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export default function PushSubscribe() {
  const [status, setStatus] = useState<"idle" | "loading" | "enabled" | "error">("idle");
  const [existingEndpoint, setExistingEndpoint] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    const detect = async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;

      try {
        const registration = await getBrowserRegistration();
        const subscription = registration
          ? await registration.pushManager.getSubscription()
          : null;

        if (active && subscription) {
          setExistingEndpoint(subscription.endpoint);
          setStatus("enabled");
          setMessage("Browser push is already active on this device.");
        }
      } catch {
        // Detection failures are non-fatal; enabling will surface any real error.
      }
    };

    void detect();
    return () => {
      active = false;
    };
  }, []);

  const enable = async () => {
    if (!VAPID_PUBLIC_KEY) {
      setStatus("error");
      setMessage("Browser push is coming soon on this site. Try calendar feeds in the meantime.");
      return;
    }

    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("error");
      setMessage("This browser does not support web push.");
      return;
    }

    setStatus("loading");
    setMessage("");

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("error");
        setMessage("Notification permission was not granted.");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToArrayBuffer(VAPID_PUBLIC_KEY),
        }));
      setExistingEndpoint(subscription.endpoint);

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          platforms: [],
          leadMinutes: 60,
        }),
      });
      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        setStatus("error");
        setMessage(
          response.status === 503
            ? "Browser push isn't available right now. Try again soon or use calendar feeds."
            : payload.error || "Could not enable browser push."
        );
        return;
      }

      setStatus("enabled");
      setMessage("Browser push enabled for every platform, 1 hour before start.");
    } catch {
      setStatus("error");
      setMessage("Could not enable browser push. Try again.");
    }
  };

  const disable = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("error");
      setMessage("This browser does not support web push.");
      return;
    }

    setStatus("loading");
    setMessage("");

    try {
      const registration = await getBrowserRegistration();
      const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;
      const endpoint = subscription?.endpoint ?? existingEndpoint;

      if (!endpoint) {
        setExistingEndpoint(null);
        setStatus("idle");
        setMessage("No browser push subscription was found on this device.");
        return;
      }

      if (subscription) {
        await subscription.unsubscribe();
      }

      const response = await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        setStatus("error");
        setMessage(
          response.status === 503
            ? "Browser push isn't available right now. Try again soon or use calendar feeds."
            : payload.error || "Could not disable browser push."
        );
        return;
      }

      setExistingEndpoint(null);
      setStatus("idle");
      setMessage("Browser push disabled on this device.");
    } catch {
      setStatus("error");
      setMessage("Could not disable browser push. Try again.");
    }
  };

  const hasSubscription = status === "enabled" || Boolean(existingEndpoint);

  return (
    <div className="space-y-4">
      <p className="max-w-xl text-sm leading-relaxed text-muted">
        Get a native notification before contests start. Push works in Chrome, Edge, and
        Android browsers; iOS requires the site to be installed to the home screen.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={enable}
          disabled={status === "loading" || hasSubscription}
          className="btn btn-signal"
        >
          {status === "enabled" ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              Enabled
            </>
          ) : (
            <>
              <BellRing className="h-4 w-4" aria-hidden="true" />
              {status === "loading"
                ? existingEndpoint
                  ? "Disabling…"
                  : "Enabling…"
                : "Enable browser push"}
            </>
          )}
        </button>

        {hasSubscription && (
          <button
            type="button"
            onClick={disable}
            disabled={status === "loading"}
            className="btn btn-outline"
          >
            <BellOff className="h-4 w-4" aria-hidden="true" />
            {status === "loading" ? "Disabling…" : "Disable browser push"}
          </button>
        )}

        <span className="text-[10px] text-muted">No account required</span>
      </div>

      {message && (
        <p
          role={status === "error" ? "alert" : "status"}
          className={`text-xs leading-relaxed ${status === "error" ? "text-hot" : "text-signal"}`}
        >
          {message}
        </p>
      )}
    </div>
  );
}
