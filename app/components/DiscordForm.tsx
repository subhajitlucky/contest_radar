"use client";

import { type FormEvent, useState } from "react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";

const PLATFORM_KEYS = Object.keys(PLATFORM_META) as PlatformKey[];

export default function DiscordForm() {
  const [webhookUrl, setWebhookUrl] = useState("");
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
      const response = await fetch("/api/alerts/discord", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookUrl, platforms, leadMinutes }),
      });
      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        setStatus("error");
        setMessage(
          response.status === 503
            ? "Discord reminders aren't available right now. Try again soon or use calendar feeds."
            : payload.error || "Could not save the webhook."
        );
        return;
      }

      setStatus("success");
      setMessage(payload.message || "Discord reminders enabled.");
    } catch {
      setStatus("error");
      setMessage("Network error. Try again.");
    }
  };

  return (
    <form onSubmit={submit} className="mt-6 space-y-6">
      <div>
        <label
          htmlFor="discord-webhook"
          className="block text-[13px] font-medium text-foreground"
        >
          Discord webhook URL
        </label>
        <input
          id="discord-webhook"
          type="url"
          required
          value={webhookUrl}
          onChange={(event) => setWebhookUrl(event.target.value)}
          placeholder="https://discord.com/api/webhooks/..."
          className="field mt-2"
        />
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Server Settings → Integrations → Webhooks → New Webhook → Copy URL.
        </p>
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
          htmlFor="discord-lead"
          className="block text-[13px] font-medium text-foreground"
        >
          Remind me before
        </label>
        <select
          id="discord-lead"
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

      <button
        type="submit"
        disabled={status === "loading"}
        className="btn btn-signal min-h-11 w-full disabled:pointer-events-none disabled:opacity-60"
      >
        {status === "loading" ? "Saving…" : "Enable Discord reminders"}
      </button>

      {message && (
        <p
          role={status === "error" ? "alert" : "status"}
          className={`text-sm leading-relaxed ${
            status === "success"
              ? "text-signal"
              : status === "error"
                ? "text-hot"
                : "text-muted"
          }`}
        >
          {message}
        </p>
      )}

      <p className="text-xs leading-relaxed text-muted">
        Stored on the server and used only to post contest reminders.
      </p>
    </form>
  );
}
