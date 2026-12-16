"use client";

import { type FormEvent, useState } from "react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export default function EmailAlertForm() {
  const [email, setEmail] = useState("");
  const [platforms, setPlatforms] = useState<PlatformKey[]>(PLATFORM_KEYS);
  const [leadMinutes, setLeadMinutes] = useState(60);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const togglePlatform = (key: PlatformKey) => {
    setPlatforms((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus("loading");
    setMessage("");

    try {
      const response = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, platforms, leadMinutes }),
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
    <form onSubmit={submit} className="mt-5 space-y-5">
      <div>
        <label htmlFor="alert-email" className="eyebrow">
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
        <legend className="eyebrow">Platforms</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PLATFORM_KEYS.map((key) => (
            <label
              key={key}
              data-platform={key}
              className={`chip cursor-pointer ${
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
        <label htmlFor="alert-lead" className="eyebrow">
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

      <button type="submit" disabled={status === "loading"} className="btn btn-signal w-full">
        {status === "loading" ? "Sending…" : "Send confirmation link"}
      </button>

      {status === "success" && (
        <div
          role="status"
          className="rounded-lg border border-signal/40 bg-signal/10 px-3.5 py-3 text-sm"
        >
          <p className="font-medium text-ink">
            Check your inbox and click the confirmation button to activate alerts.
          </p>
          {message && <p className="mt-1 text-xs leading-relaxed text-muted">{message}</p>}
        </div>
      )}

      {status === "error" && message && (
        <p role="alert" className="text-sm text-hot">
          {message}
        </p>
      )}

      <p className="text-xs leading-relaxed text-muted">
        Double opt-in: we email you a confirmation link, and reminders start only after you
        click it. You can pause or remove alerts anytime from your profile.
      </p>
    </form>
  );
}
