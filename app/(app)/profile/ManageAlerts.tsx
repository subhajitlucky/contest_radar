"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";

interface AlertItem {
  id: string;
  type: "alert";
  channel: string;
  destination: string;
  platforms: string[];
  lead_minutes: number;
  confirmed: boolean;
  paused_until: string | null;
}

interface PushItem {
  id: string;
  type: "push";
  channel: "push";
  endpoint: string;
  platforms: string[];
  lead_minutes: number;
  paused_until: string | null;
}

type ManagedAlert = AlertItem | PushItem;

interface AlertsPayload {
  ok?: boolean;
  error?: string;
  alerts?: AlertItem[];
  push?: PushItem[];
}

function formatPausedUntil(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "later";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ManageAlerts() {
  const [items, setItems] = useState<ManagedAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch("/api/user/alerts", { cache: "no-store" });
      const payload = (await response.json()) as AlertsPayload;
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not load alerts.");
      }
      setItems([
        ...(Array.isArray(payload.alerts) ? payload.alerts : []),
        ...(Array.isArray(payload.push) ? payload.push : []),
      ]);
      setLoading(false);
      return true;
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load alerts."
      );
      setLoading(false);
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePause = async (item: ManagedAlert, resume: boolean) => {
    setBusyKey(`${item.type}:${item.id}`);
    setError("");
    setMessage("");
    try {
      const body = resume
        ? { type: item.type, id: item.id, action: "resume" }
        : {
            type: item.type,
            id: item.id,
            action: "pause",
            until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          };
      const response = await fetch("/api/user/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not update alert.");
      }
      if (await load()) {
        setMessage(resume ? "Alert resumed." : "Alert paused for 24 hours.");
      }
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update alert."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const remove = async (item: ManagedAlert) => {
    setBusyKey(`${item.type}:${item.id}`);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/user/alerts?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not remove alert.");
      }
      if (await load()) {
        setMessage("Alert removed.");
      }
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Could not remove alert."
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Manage alerts</h2>
        </div>
        <Link href="/alerts" className="text-[10px] font-semibold text-muted hover:text-ink">
          Add alerts
        </Link>
      </div>

      {error && (
        <p role="alert" className="border-b border-line px-5 py-2 text-xs text-hot">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="border-b border-line px-5 py-2 text-xs text-signal">
          {message}
        </p>
      )}

      {loading ? (
        <p className="px-5 py-4 text-xs text-muted">Loading alerts…</p>
      ) : items.length === 0 ? (
        <p className="px-5 py-4 text-xs text-muted">
          No alerts saved to your account yet.{" "}
          <Link href="/alerts" className="text-signal hover:underline">
            Set one up
          </Link>
          .
        </p>
      ) : (
        <div className="divide-y divide-line">
          {items.map((item) => {
            const key = `${item.type}:${item.id}`;
            const paused = Boolean(
              item.paused_until &&
                new Date(item.paused_until).getTime() > Date.now()
            );
            const destination =
              item.type === "alert" ? item.destination : item.endpoint;
            const busy = busyKey !== null;

            return (
              <div
                key={key}
                className="flex flex-wrap items-center gap-3 px-5 py-3"
              >
                <span className="mono w-16 shrink-0 text-[10px] uppercase tracking-wider text-muted">
                  {item.channel}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px]">{destination}</p>
                  <p className="mono mt-0.5 text-[10px] uppercase tracking-wider text-muted">
                    {item.platforms.length > 0
                      ? item.platforms.join(", ")
                      : "all platforms"}{" "}
                    · {item.lead_minutes}m
                    {item.type === "alert" && !item.confirmed
                      ? " · pending confirmation"
                      : ""}
                    {paused && item.paused_until
                      ? ` · paused until ${formatPausedUntil(item.paused_until)}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {paused ? (
                    <button
                      type="button"
                      onClick={() => updatePause(item, true)}
                      disabled={busy}
                      className="btn btn-outline btn-sm"
                    >
                      Resume
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updatePause(item, false)}
                      disabled={busy}
                      className="btn btn-outline btn-sm"
                    >
                      Pause 24h
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(item)}
                    disabled={busy}
                    className="btn btn-ghost btn-sm text-hot"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
