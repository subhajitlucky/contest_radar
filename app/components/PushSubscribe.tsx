"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Check } from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];
const LEAD_OPTIONS = [5, 15, 30, 60, 120, 240, 720, 1440, 10080];
const REMINDER_OPTIONS = [5, 15, 30, 60, 120];
const MAX_REMINDER_OFFSETS = 3;

function formatLeadLabel(minutes: number): string {
  if (minutes === 60) return "1 hour";
  if (minutes === 120) return "2 hours";
  if (minutes === 240) return "4 hours";
  if (minutes === 720) return "12 hours";
  if (minutes === 1440) return "1 day";
  if (minutes === 10080) return "7 days";
  return `${minutes} minutes`;
}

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
  const [action, setAction] = useState<"enable" | "disable" | "update" | null>(null);
  const [existingEndpoint, setExistingEndpoint] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [platforms, setPlatforms] = useState<PlatformKey[]>([]);
  const [leadMinutes, setLeadMinutes] = useState(60);
  const [platformLeadMinutes, setPlatformLeadMinutes] = useState<
    Partial<Record<PlatformKey, number>>
  >({});
  const [reminderOffsets, setReminderOffsets] = useState<number[]>([]);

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

  const togglePlatform = (key: PlatformKey) => {
    setPlatforms((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  };

  const setPlatformOverride = (key: PlatformKey, rawValue: string) => {
    setPlatformLeadMinutes((current) => {
      const next = { ...current };
      if (rawValue === "") {
        delete next[key];
      } else {
        next[key] = Number(rawValue);
      }
      return next;
    });
  };

  const toggleReminderOffset = (minutes: number) => {
    setReminderOffsets((current) => {
      if (current.includes(minutes)) {
        return current.filter((item) => item !== minutes);
      }
      if (current.length >= MAX_REMINDER_OFFSETS) return current;
      return [...current, minutes].sort((a, b) => a - b);
    });
  };

  const enabledMessage = (): string => {
    const platformSummary =
      platforms.length > 0
        ? platforms.map((key) => PLATFORM_META[key].name).join(", ")
        : "every platform";
    const reminderSummary =
      reminderOffsets.length > 0
        ? ` Extra reminders: ${reminderOffsets
            .map((minutes) => `${formatLeadLabel(minutes)} before`)
            .join(", ")}.`
        : "";
    return `Browser push enabled for ${platformSummary}, ${formatLeadLabel(
      leadMinutes
    )} before start.${reminderSummary}`;
  };

  const postSubscription = async (
    subscription: PushSubscription,
    successMessage: string,
    fallbackError: string
  ) => {
    const activePlatformKeys = platforms.length > 0 ? platforms : PLATFORM_KEYS;
    const overrides: Partial<Record<PlatformKey, number>> = {};
    for (const key of activePlatformKeys) {
      const minutes = platformLeadMinutes[key];
      if (typeof minutes === "number" && Number.isFinite(minutes)) {
        overrides[key] = minutes;
      }
    }

    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        platforms,
        leadMinutes,
        platformLeadMinutes: overrides,
        reminderOffsetsMinutes: reminderOffsets,
      }),
    });
    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      setAction(null);
      setStatus("error");
      setMessage(
        response.status === 503
          ? "Browser push isn't available right now. Try again soon or use calendar feeds."
          : payload.error || fallbackError
      );
      return;
    }

    setAction(null);
    setStatus("enabled");
    setMessage(successMessage);
  };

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

    setAction("enable");
    setStatus("loading");
    setMessage("");

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setAction(null);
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

      await postSubscription(
        subscription,
        enabledMessage(),
        "Could not enable browser push."
      );
    } catch {
      setAction(null);
      setStatus("error");
      setMessage("Could not enable browser push. Try again.");
    }
  };

  const updatePreferences = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("error");
      setMessage("This browser does not support web push.");
      return;
    }

    setAction("update");
    setStatus("loading");
    setMessage("");

    try {
      const registration = await getBrowserRegistration();
      const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;

      if (!subscription) {
        setAction(null);
        setStatus("error");
        setMessage("No browser push subscription was found on this device.");
        return;
      }

      await postSubscription(
        subscription,
        "Browser push preferences updated.",
        "Could not update browser push preferences."
      );
    } catch {
      setAction(null);
      setStatus("error");
      setMessage("Could not update browser push preferences. Try again.");
    }
  };

  const disable = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("error");
      setMessage("This browser does not support web push.");
      return;
    }

    setAction("disable");
    setStatus("loading");
    setMessage("");

    try {
      const registration = await getBrowserRegistration();
      const subscription = registration
        ? await registration.pushManager.getSubscription()
        : null;
      const endpoint = subscription?.endpoint ?? existingEndpoint;

      if (!endpoint) {
        setAction(null);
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
        setAction(null);
        setStatus("error");
        setMessage(
          response.status === 503
            ? "Browser push isn't available right now. Try again soon or use calendar feeds."
            : payload.error || "Could not disable browser push."
        );
        return;
      }

      setAction(null);
      setExistingEndpoint(null);
      setStatus("idle");
      setMessage("Browser push disabled on this device.");
    } catch {
      setAction(null);
      setStatus("error");
      setMessage("Could not disable browser push. Try again.");
    }
  };

  const hasSubscription = status === "enabled" || Boolean(existingEndpoint);
  const busy = status === "loading";

  return (
    <div className="space-y-5">
      <p className="max-w-xl text-sm leading-relaxed text-muted">
        Native notifications before contests start. Works in Chrome, Edge, and
        Android; iOS needs a home-screen install.
      </p>

      <details className="rounded-2xl border border-line bg-panel-2/35 px-4 py-3.5">
        <summary className="cursor-pointer text-[13px] font-semibold text-foreground">
          Push preferences: platforms, lead time, extra reminders &amp; per-platform lead
        </summary>
        <div className="mt-4 space-y-5 border-t border-line pt-4">
          <fieldset>
            <legend className="text-xs font-semibold text-foreground">
              Platforms
            </legend>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {PLATFORM_KEYS.map((key) => (
                <label
                  key={key}
                  className={`chip min-h-11 cursor-pointer select-none px-3.5 text-[12.5px] sm:min-h-9 ${
                    platforms.includes(key) ? "chip-active" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={platforms.includes(key)}
                    onChange={() => togglePlatform(key)}
                    className="sr-only"
                  />
                  <span className="platform-dot" aria-hidden="true" />
                  {PLATFORM_META[key].name}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              Leave all unchecked to receive every platform.
            </p>
          </fieldset>

          <div>
            <label
              htmlFor="push-lead"
              className="block text-xs font-semibold text-foreground"
            >
              Remind me before
            </label>
            <select
              id="push-lead"
              value={leadMinutes}
              onChange={(event) => setLeadMinutes(Number(event.target.value))}
              className="field mt-2"
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
              <option value={240}>4 hours</option>
            </select>
          </div>

          <fieldset>
            <legend className="text-xs font-semibold text-foreground">
              Extra reminders
            </legend>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Add up to {MAX_REMINDER_OFFSETS} more reminders before each contest.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {REMINDER_OPTIONS.map((minutes) => {
                const checked = reminderOffsets.includes(minutes);
                return (
                  <label
                    key={minutes}
                    className={`chip min-h-11 cursor-pointer select-none px-3.5 text-[12.5px] sm:min-h-9 ${
                      checked ? "chip-active" : ""
                    } ${
                      !checked && reminderOffsets.length >= MAX_REMINDER_OFFSETS
                        ? "cursor-not-allowed opacity-50"
                        : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && reminderOffsets.length >= MAX_REMINDER_OFFSETS}
                      onChange={() => toggleReminderOffset(minutes)}
                      className="sr-only"
                    />
                    {formatLeadLabel(minutes)} before
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-xs font-semibold text-foreground">
              Per-platform lead times
            </legend>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(platforms.length > 0 ? platforms : PLATFORM_KEYS).map((key) => (
                <div key={key}>
                  <label
                    htmlFor={`push-platform-lead-${key}`}
                    className="block text-xs font-medium text-muted"
                  >
                    {PLATFORM_META[key].name}
                  </label>
                  <select
                    id={`push-platform-lead-${key}`}
                    value={platformLeadMinutes[key] ?? ""}
                    onChange={(event) => setPlatformOverride(key, event.target.value)}
                    className="field mt-1"
                  >
                    <option value="">Default ({formatLeadLabel(leadMinutes)})</option>
                    {LEAD_OPTIONS.map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {formatLeadLabel(minutes)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </fieldset>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={enable}
          disabled={busy || hasSubscription}
          className="btn btn-signal min-h-11 disabled:pointer-events-none disabled:opacity-55"
        >
          {status === "enabled" ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              Enabled
            </>
          ) : (
            <>
              <BellRing className="h-4 w-4" aria-hidden="true" />
              {action === "enable" ? "Enabling…" : "Enable browser push"}
            </>
          )}
        </button>

        {hasSubscription && (
          <>
            <button
              type="button"
              onClick={updatePreferences}
              disabled={busy}
              className="btn btn-outline min-h-11"
            >
              {action === "update" ? "Saving…" : "Save preferences"}
            </button>
            <button
              type="button"
              onClick={disable}
              disabled={busy}
              className="btn btn-outline min-h-11"
            >
              <BellOff className="h-4 w-4" aria-hidden="true" />
              {action === "disable" ? "Disabling…" : "Disable browser push"}
            </button>
          </>
        )}
      </div>

      {message && (
        <p
          role={status === "error" ? "alert" : "status"}
          className={`text-xs leading-relaxed ${
            status === "error" ? "text-hot" : "text-signal"
          }`}
        >
          {message}
        </p>
      )}
    </div>
  );
}
