"use client";

import { type FormEvent, useState } from "react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";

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

export default function EmailAlertForm() {
  const [email, setEmail] = useState("");
  const [platforms, setPlatforms] = useState<PlatformKey[]>(PLATFORM_KEYS);
  const [leadMinutes, setLeadMinutes] = useState(60);
  const [platformLeadMinutes, setPlatformLeadMinutes] = useState<
    Partial<Record<PlatformKey, number>>
  >({});
  const [reminderOffsets, setReminderOffsets] = useState<number[]>([]);
  const [digestEnabled, setDigestEnabled] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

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

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus("loading");
    setMessage("");

    const activePlatformKeys = platforms.length > 0 ? platforms : PLATFORM_KEYS;
    const overrides: Partial<Record<PlatformKey, number>> = {};
    for (const key of activePlatformKeys) {
      const minutes = platformLeadMinutes[key];
      if (typeof minutes === "number" && Number.isFinite(minutes)) {
        overrides[key] = minutes;
      }
    }

    try {
      const response = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          platforms,
          leadMinutes,
          platformLeadMinutes: overrides,
          reminderOffsetsMinutes: reminderOffsets,
          digestEnabled,
        }),
      });
      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        setStatus("error");
        setMessage(
          response.status === 503
            ? "Email alerts aren't available right now. Try again soon or use calendar feeds."
            : payload.error || "Could not save your subscription."
        );
        return;
      }

      setStatus("success");
      setMessage(payload.message || "Check your inbox to confirm.");
    } catch {
      setStatus("error");
      setMessage("Network error. Try again.");
    }
  };

  return (
    <form onSubmit={submit} className="mt-6 space-y-6">
      <div>
        <label
          htmlFor="alert-email"
          className="block text-[13px] font-medium text-foreground"
        >
          Email address
        </label>
        <input
          id="alert-email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="field mt-2"
        />
      </div>

      <fieldset>
        <legend className="text-[13px] font-medium text-foreground">
          Platforms
        </legend>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {PLATFORM_KEYS.map((key) => (
            <label
              key={key}
              data-platform={key}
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
          htmlFor="alert-lead"
          className="block text-[13px] font-medium text-foreground"
        >
          Remind me before
        </label>
        <select
          id="alert-lead"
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

      <details className="rounded-2xl border border-line bg-panel-2/35 px-4 py-3.5">
        <summary className="cursor-pointer text-[13px] font-semibold text-foreground">
          Advanced: per-platform lead times &amp; repeated reminders
        </summary>
        <div className="mt-4 space-y-5 border-t border-line pt-4">
          <fieldset>
            <legend className="text-xs font-semibold text-foreground">
              Per-platform lead times
            </legend>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Override the main lead time for specific platforms.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(platforms.length > 0 ? platforms : PLATFORM_KEYS).map((key) => (
                <div key={key}>
                  <label
                    htmlFor={`alert-platform-lead-${key}`}
                    className="block text-xs font-medium text-muted"
                  >
                    {PLATFORM_META[key].name}
                  </label>
                  <select
                    id={`alert-platform-lead-${key}`}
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

          <fieldset>
            <legend className="text-xs font-semibold text-foreground">
              Extra reminders
            </legend>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Send up to {MAX_REMINDER_OFFSETS} additional reminders before each
              contest, in addition to your main lead time.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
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
        </div>
      </details>

      <label className="flex cursor-pointer items-start gap-3 py-1">
        <input
          type="checkbox"
          checked={digestEnabled}
          onChange={(event) => setDigestEnabled(event.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--signal)]"
        />
        <span>
          <span className="block text-[13px] font-medium text-foreground">
            Weekly contest digest
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">
            One weekly email with upcoming contests on your platforms.
          </span>
        </span>
      </label>

      <button
        type="submit"
        disabled={status === "loading"}
        className="btn btn-signal min-h-11 w-full disabled:pointer-events-none disabled:opacity-60"
      >
        {status === "loading" ? "Sending…" : "Send confirmation link"}
      </button>

      {status === "success" && (
        <div
          role="status"
          className="rounded-2xl border border-signal/35 bg-signal/[0.08] px-4 py-3.5 text-sm"
        >
          <p className="font-medium text-foreground">
            Check your inbox and click the confirmation button to activate alerts.
          </p>
          {message && (
            <p className="mt-1 text-xs leading-relaxed text-muted">{message}</p>
          )}
        </div>
      )}

      {status === "error" && message && (
        <p role="alert" className="text-sm text-hot">
          {message}
        </p>
      )}

      <p className="text-xs leading-relaxed text-muted">
        Double opt-in: reminders start after you confirm your email.
      </p>
    </form>
  );
}
