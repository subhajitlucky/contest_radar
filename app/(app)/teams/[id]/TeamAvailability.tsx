"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarClock, Check, Save } from "lucide-react";
import { formatDate, formatTime } from "@/lib/contestService";

type MemberAvailability = {
  userId: string;
  displayName: string;
  dates: string[];
};

type SuggestedContest = {
  id: string;
  name: string;
  platform: string;
  platformKey: string;
  startTime: string;
  url: string;
};

type AvailabilityPayload = {
  ok?: boolean;
  error?: string;
  nextDays?: string[];
  members?: MemberAvailability[];
  commonDates?: string[];
  suggestedContests?: SuggestedContest[];
  viewerUserId?: string;
};

function dayLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

export default function TeamAvailability({
  teamId,
  timeZone,
}: {
  teamId: string;
  timeZone: string;
}) {
  const [payload, setPayload] = useState<AvailabilityPayload | null>(null);
  const [dates, setDates] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async (preserveSelection = false) => {
    try {
      const response = await fetch(`/api/teams/${encodeURIComponent(teamId)}/availability`, {
        cache: "no-store",
      });
      const data = (await response.json()) as AvailabilityPayload;
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not load availability.");
      setPayload(data);
      if (!preserveSelection) {
        const self = data.members?.find((member) => member.userId === data.viewerUserId);
        setDates(self?.dates ?? []);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load availability.");
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (dateKey: string) => {
    setMessage("");
    setDates((previous) =>
      previous.includes(dateKey)
        ? previous.filter((item) => item !== dateKey)
        : [...previous, dateKey].sort(),
    );
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/teams/${encodeURIComponent(teamId)}/availability`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dates }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not save availability.");
      setMessage("Availability saved.");
      await load(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save availability.");
    } finally {
      setSaving(false);
    }
  };

  const nextDays = payload?.nextDays ?? [];
  const members = payload?.members ?? [];
  const commonDates = payload?.commonDates ?? [];
  const suggested = payload?.suggestedContests ?? [];

  return (
    <section className="panel min-w-0 p-5 sm:p-6" aria-labelledby="team-availability-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <CalendarClock className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Availability
          </p>
          <h2 id="team-availability-heading" className="mt-2 text-lg font-semibold tracking-tight">
            Find a common contest slot
          </h2>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted">
            Mark the days you can compete in the next week. Suggested rounds appear when every
            teammate is free.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || loading}
          className="btn btn-signal btn-sm"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          {saving ? "Saving…" : "Save availability"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
          {error}
        </p>
      )}
      {message && (
        <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
          {message}
        </p>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-muted">Loading availability…</p>
      ) : (
        <div className="mt-4 space-y-4">
          <div role="group" aria-label="Days you are available" className="flex flex-wrap gap-2">
            {nextDays.map((dateKey) => {
              const selected = dates.includes(dateKey);
              return (
                <button
                  key={dateKey}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggle(dateKey)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? "border-signal/60 bg-signal/10 text-ink"
                      : "border-line bg-panel-2 text-muted hover:text-ink"
                  }`}
                >
                  <span className="block font-semibold">{dayLabel(dateKey)}</span>
                  <span className="mono mt-0.5 flex items-center gap-1 text-[9px] uppercase tracking-wider">
                    {selected ? (
                      <>
                        <Check className="h-3 w-3 text-signal" aria-hidden="true" /> Free
                      </>
                    ) : (
                      "Unavailable"
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-2">
            <div>
              <p className="eyebrow">Team overlap</p>
              {commonDates.length === 0 ? (
                <p className="mt-2 text-xs text-muted">
                  No day has every teammate marked available yet.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {commonDates.map((dateKey) => (
                    <span key={dateKey} className="chip px-2 py-0.5 text-[10px]">
                      {dayLabel(dateKey)}
                    </span>
                  ))}
                </div>
              )}
              <ul className="mt-3 space-y-1.5">
                {members.map((member) => (
                  <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium">{member.displayName}</span>
                    <span className="mono text-[10px] text-muted">
                      {member.dates.length === 0
                        ? "No days marked"
                        : member.dates.map(dayLabel).join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="eyebrow">Suggested contests</p>
              {suggested.length === 0 ? (
                <p className="mt-2 text-xs text-muted">
                  Rounds on common days will show up here.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {suggested.map((contest) => (
                    <li key={`${contest.platformKey}:${contest.id}`}>
                      <Link
                        href={`/contests/${contest.platformKey}/${encodeURIComponent(contest.id)}`}
                        data-platform={contest.platformKey}
                        className="group flex items-center gap-2.5 py-2.5"
                      >
                        <span className="platform-dot" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium group-hover:text-signal">
                            {contest.name}
                          </span>
                          <span className="mono mt-0.5 block text-[10px] uppercase tracking-wider text-muted">
                            {contest.platform} · {formatDate(contest.startTime, timeZone)} ·{" "}
                            {formatTime(contest.startTime, timeZone)}
                          </span>
                        </span>
                        <ArrowUpRight className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
