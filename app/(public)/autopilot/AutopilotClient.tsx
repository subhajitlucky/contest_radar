"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  CalendarDays,
  Check,
  Download,
  LoaderCircle,
  MoonStar,
  RefreshCw,
  Users,
} from "lucide-react";

type AutopilotBlock = {
  id: string;
  kind: "contest" | "prep" | "upsolve" | "team-slot";
  title: string;
  startTime: string;
  endTime: string;
  contestKey?: string;
  contestName?: string;
  url?: string;
  notes?: string;
};

type AutopilotPlan = {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  timeZone: string;
  options: {
    timeZone: string;
    days: number;
    weeklyCap: number;
    dailyMinutes: number;
    maxPerDay: number;
    upsolveMinutes: number;
    sleepGuard: { enabled: boolean; startHour: number; endHour: number };
    restDay: number | null;
  };
  selectedContests: Array<{
    key: string;
    name: string;
    platform: string;
    startTime: string;
    endTime: string;
    localDate: string;
    localStart: string;
    localEnd: string;
    url: string;
    teamFriendly: boolean;
  }>;
  blocks: AutopilotBlock[];
  teamCommonDates: string[];
  skippedRequests: Array<{ title: string; reason: string }>;
  notices: Array<{ kind: string; message: string }>;
  totals: {
    blocks: number;
    prepBlocks: number;
    upsolveBlocks: number;
    contestBlocks: number;
    plannedMinutes: number;
    clashesDodged: number;
  };
};

const BLOCK_LABELS: Record<string, string> = {
  contest: "Contest",
  prep: "Prep",
  upsolve: "Upsolve buffer",
  "team-slot": "Team slot",
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export default function AutopilotClient({ signedIn }: { signedIn: boolean }) {
  const [weeklyCap, setWeeklyCap] = useState(4);
  const [dailyMinutes, setDailyMinutes] = useState(180);
  const [maxPerDay, setMaxPerDay] = useState(1);
  const [upsolveMinutes, setUpsolveMinutes] = useState(30);
  const [restDay, setRestDay] = useState<string>("");
  const [plan, setPlan] = useState<AutopilotPlan | null>(null);
  const [loading, setLoading] = useState(signedIn);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const query = useCallback(() => {
    const params = new URLSearchParams({
      days: "7",
      weeklyCap: String(weeklyCap),
      dailyMinutes: String(dailyMinutes),
      maxPerDay: String(maxPerDay),
      upsolveMinutes: String(upsolveMinutes),
    });
    if (restDay !== "") params.set("restDay", restDay);
    return params.toString();
  }, [weeklyCap, dailyMinutes, maxPerDay, upsolveMinutes, restDay]);

  const load = useCallback(async () => {
    if (!signedIn) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/calendar/autopilot?${query()}`, { cache: "no-store" });
      const payload = (await response.json()) as { ok?: boolean; plan?: AutopilotPlan; error?: string };
      if (!response.ok || !payload.ok || !payload.plan) {
        throw new Error(payload.error || "Could not build the calendar autopilot plan.");
      }
      setPlan(payload.plan);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not build the autopilot plan.");
    } finally {
      setLoading(false);
    }
  }, [query, signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async () => {
    setApplying(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/calendar/autopilot/apply?${query()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          options: {
            days: 7,
            weeklyCap,
            dailyMinutes,
            maxPerDay,
            upsolveMinutes,
            restDay: restDay === "" ? null : Number(restDay),
          },
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        favoritesAdded?: number;
        appliedAt?: string;
      };
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Could not apply the plan.");
      setMessage(
        `Applied — ${payload.favoritesAdded ?? 0} new favorite${payload.favoritesAdded === 1 ? "" : "s"} saved and the run was logged.`
      );
      await load();
    } catch (applyError) {
      setError(applyError instanceof Error ? applyError.message : "Could not apply the plan.");
    } finally {
      setApplying(false);
    }
  };

  if (!signedIn) {
    return (
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <p className="eyebrow">Signed-in feature</p>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
            Calendar Negotiation Autopilot combines your Timefold plan, team common-free days, and recent schedule
            changes into one exportable calendar. Sign in to build and apply yours.
          </p>
        </div>
        <Link href="/login" className="btn btn-signal btn-sm shrink-0">
          Sign in
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="rounded-lg border border-hot/40 bg-hot/10 px-3 py-2 text-xs text-ink">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-2 text-xs text-ink">
          {message}
        </p>
      )}

      <section className="panel overflow-hidden" aria-labelledby="autopilot-options-heading">
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <CalendarClock className="h-4 w-4 text-signal" aria-hidden="true" />
          <h2 id="autopilot-options-heading" className="text-sm font-semibold">
            Negotiation rules
          </h2>
        </div>
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block">
            <span className="eyebrow">Rounds / week</span>
            <input
              type="number"
              min={1}
              max={14}
              className="field mt-1.5"
              value={weeklyCap}
              onChange={(event) => setWeeklyCap(Number(event.target.value))}
            />
          </label>
          <label className="block">
            <span className="eyebrow">Daily minutes</span>
            <input
              type="number"
              min={30}
              max={720}
              className="field mt-1.5"
              value={dailyMinutes}
              onChange={(event) => setDailyMinutes(Number(event.target.value))}
            />
          </label>
          <label className="block">
            <span className="eyebrow">Max / day</span>
            <input
              type="number"
              min={1}
              max={4}
              className="field mt-1.5"
              value={maxPerDay}
              onChange={(event) => setMaxPerDay(Number(event.target.value))}
            />
          </label>
          <label className="block">
            <span className="eyebrow">Upsolve buffer</span>
            <input
              type="number"
              min={0}
              max={120}
              className="field mt-1.5"
              value={upsolveMinutes}
              onChange={(event) => setUpsolveMinutes(Number(event.target.value))}
            />
          </label>
          <label className="block">
            <span className="eyebrow">Rest day</span>
            <select
              className="field mt-1.5"
              value={restDay}
              onChange={(event) => setRestDay(event.target.value)}
            >
              <option value="">None</option>
              {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map(
                (label, index) => (
                  <option key={label} value={String(index + 1)}>
                    {label}
                  </option>
                )
              )}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn btn-signal btn-sm" onClick={() => void load()} disabled={loading}>
            {loading ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Rebuild plan
          </button>
          <a
            href={`/api/calendar/autopilot.ics?${query()}`}
            className="btn btn-outline btn-sm"
            aria-disabled={!plan}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .ics
          </a>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void apply()}
            disabled={applying || !plan}
          >
            {applying ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Apply &amp; save favorites
          </button>
          <Link href="/agent" className="btn btn-ghost btn-sm">
            Agent profile →
          </Link>
        </div>
      </section>

      {loading && !plan ? (
        <div className="panel flex items-center gap-3 p-5 text-sm text-muted">
          <LoaderCircle className="h-4 w-4 animate-spin text-signal" aria-hidden="true" />
          Negotiating calendar blocks…
        </div>
      ) : plan ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-4">
              <p className="eyebrow">Window</p>
              <p className="mono mt-1 text-xs">{plan.windowStart} → {plan.windowEnd}</p>
              <p className="mt-1 text-[11px] text-muted">{plan.timeZone}</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Contest blocks</p>
              <p className="mt-1 text-2xl font-semibold">{plan.totals.contestBlocks}</p>
              <p className="mt-1 text-[11px] text-muted">{plan.totals.clashesDodged} clashes dodged</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Prep / upsolve</p>
              <p className="mt-1 text-2xl font-semibold">
                {plan.totals.prepBlocks} / {plan.totals.upsolveBlocks}
              </p>
              <p className="mt-1 text-[11px] text-muted">{plan.skippedRequests.length} overlap blocks skipped</p>
            </div>
            <div className="panel p-4">
              <p className="eyebrow">Scheduled time</p>
              <p className="mt-1 text-2xl font-semibold">{formatMinutes(plan.totals.plannedMinutes)}</p>
              <p className="mt-1 text-[11px] text-muted">Includes contests, prep, and upsolve</p>
            </div>
          </section>

          {plan.notices.length > 0 && (
            <section className="space-y-2" aria-label="Autopilot notices">
              {plan.notices.map((notice) => (
                <p
                  key={notice.message}
                  className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                    notice.kind === "warning"
                      ? "border-amber-500/40 bg-amber-500/10 text-ink"
                      : "border-line bg-panel text-muted"
                  }`}
                >
                  {notice.message}
                </p>
              ))}
            </section>
          )}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <section className="panel overflow-hidden" aria-labelledby="autopilot-blocks-heading">
              <div className="flex items-center gap-2 border-b border-line px-5 py-3">
                <CalendarDays className="h-4 w-4 text-signal" aria-hidden="true" />
                <h2 id="autopilot-blocks-heading" className="text-sm font-semibold">
                  Negotiated calendar blocks
                </h2>
              </div>
              {plan.blocks.length === 0 ? (
                <p className="p-5 text-xs leading-relaxed text-muted">
                  No rounds or prep blocks fit inside the current guardrails. Relax the weekly cap, daily minutes, or
                  rest day and rebuild.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {plan.blocks.map((block) => (
                    <li key={block.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
                      <span className="mono w-24 shrink-0 text-[10px] uppercase tracking-wider text-signal">
                        {BLOCK_LABELS[block.kind] ?? block.kind}
                      </span>
                      <div className="min-w-0 flex-1">
                        {block.url ? (
                          <a
                            href={block.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-semibold hover:text-signal"
                          >
                            {block.title}
                          </a>
                        ) : (
                          <p className="text-sm font-semibold">{block.title}</p>
                        )}
                        <p className="mono mt-1 text-[10px] text-muted">
                          {formatDateTime(block.startTime)} → {formatDateTime(block.endTime)}
                        </p>
                        {block.notes && (
                          <p className="mt-1 text-[11px] leading-relaxed text-muted">{block.notes}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="space-y-5">
              <section className="panel overflow-hidden" aria-labelledby="autopilot-selected-heading">
                <div className="flex items-center gap-2 border-b border-line px-5 py-3">
                  <Users className="h-4 w-4 text-signal" aria-hidden="true" />
                  <h2 id="autopilot-selected-heading" className="text-sm font-semibold">
                    Selected rounds &amp; team fit
                  </h2>
                </div>
                <div className="p-5">
                  {plan.selectedContests.length === 0 ? (
                    <p className="text-xs text-muted">No rounds selected for this window.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {plan.selectedContests.map((contest) => (
                        <li key={contest.key} className="rounded-xl border border-line bg-panel-2 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <a
                              href={contest.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold hover:text-signal"
                            >
                              {contest.name}
                            </a>
                            {contest.teamFriendly && (
                              <span className="chip border-emerald-500/35 text-emerald-400">team day</span>
                            )}
                          </div>
                          <p className="mono mt-1 text-[10px] uppercase tracking-wider text-muted">
                            {contest.platform} · {contest.localDate} · {contest.localStart}–{contest.localEnd}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {plan.teamCommonDates.length > 0 && (
                    <div className="mt-4 border-t border-line pt-4">
                      <p className="eyebrow flex items-center gap-1.5">
                        <MoonStar className="h-3 w-3 text-signal" aria-hidden="true" />
                        Team common-free days
                      </p>
                      <p className="mt-1.5 text-xs text-muted">{plan.teamCommonDates.join(", ")}</p>
                    </div>
                  )}
                  <p className="mt-3 text-[10px] leading-relaxed text-muted">
                    Sleep guard {plan.options.sleepGuard.enabled ? "on" : "off"} ({plan.options.sleepGuard.startHour}:00–{plan.options.sleepGuard.endHour}:00) ·{" "}
                    {plan.options.dailyMinutes} min/day · {plan.options.weeklyCap} rounds/week.
                  </p>
                </div>
              </section>

              {plan.skippedRequests.length > 0 && (
                <section className="panel overflow-hidden" aria-labelledby="autopilot-skipped-heading">
                  <div className="border-b border-line px-5 py-3">
                    <h2 id="autopilot-skipped-heading" className="text-sm font-semibold">
                      Skipped to avoid double-booking
                    </h2>
                  </div>
                  <ul className="divide-y divide-line">
                    {plan.skippedRequests.map((item) => (
                      <li key={item.title} className="px-5 py-3">
                        <p className="text-xs font-medium">{item.title}</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.reason}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
