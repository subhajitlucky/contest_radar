"use client";

import { useMemo } from "react";
import {
  Activity,
  Clock,
  Ghost,
  ListChecks,
  TimerReset,
  TrendingUp,
} from "lucide-react";
import { buildGhostReplay } from "@/lib/ghostCoach";
import type { PostmortemSelection } from "@/lib/postmortem";

function formatSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export default function GhostCoachPanel({ selection }: { selection: PostmortemSelection }) {
  const replay = useMemo(() => buildGhostReplay(selection.analytics), [selection.analytics]);
  const maxBucket = Math.max(
    1,
    replay.pace.timingBuckets.under15,
    replay.pace.timingBuckets.from15To30,
    replay.pace.timingBuckets.from30To60,
    replay.pace.timingBuckets.from60To120,
    replay.pace.timingBuckets.over120
  );
  const buckets = [
    { key: "under15", label: "<15m", value: replay.pace.timingBuckets.under15 },
    { key: "from15To30", label: "15–30m", value: replay.pace.timingBuckets.from15To30 },
    { key: "from30To60", label: "30–60m", value: replay.pace.timingBuckets.from30To60 },
    { key: "from60To120", label: "1–2h", value: replay.pace.timingBuckets.from60To120 },
    { key: "over120", label: "2h+", value: replay.pace.timingBuckets.over120 },
  ];

  return (
    <section aria-labelledby="ghost-coach-heading" className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted">
            <Ghost className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Ghost coach &amp; contest replay
          </p>
          <h3
            id="ghost-coach-heading"
            className="display mt-1 text-2xl font-bold tracking-[-0.04em]"
          >
            Replay the round as a ghost.
          </h3>
        </div>
        <span className="chip shrink-0">
          {replay.ghostScore.actualSolved} solved · up to +{replay.ghostScore.estimatedUpside} heuristic upside
        </span>
      </div>

      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{replay.headline}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-panel-2 p-3.5">
          <p className="eyebrow flex items-center gap-1.5">
            <Clock className="h-3 w-3 text-signal" aria-hidden="true" />
            First solve
          </p>
          <p className="mt-1 text-lg font-semibold">{formatSeconds(replay.pace.firstSolveSeconds)}</p>
        </div>
        <div className="rounded-xl border border-line bg-panel-2 p-3.5">
          <p className="eyebrow flex items-center gap-1.5">
            <TimerReset className="h-3 w-3 text-signal" aria-hidden="true" />
            Median solve
          </p>
          <p className="mt-1 text-lg font-semibold">{formatSeconds(replay.pace.medianSolveSeconds)}</p>
        </div>
        <div className="rounded-xl border border-line bg-panel-2 p-3.5">
          <p className="eyebrow flex items-center gap-1.5">
            <TrendingUp className="h-3 w-3 text-signal" aria-hidden="true" />
            Clean first solves
          </p>
          <p className="mt-1 text-lg font-semibold">
            {replay.pace.cleanFirstSolves}/{replay.pace.solvedCount}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-panel-2 p-3.5">
          <p className="eyebrow flex items-center gap-1.5">
            <Activity className="h-3 w-3 text-signal" aria-hidden="true" />
            Wrong submissions
          </p>
          <p className="mt-1 text-lg font-semibold">{replay.pace.wrongSubmissions}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="panel overflow-hidden">
          <div className="border-b border-line px-4 py-3">
            <h4 className="text-sm font-semibold">Replay timeline</h4>
          </div>
          {replay.events.length === 0 ? (
            <p className="p-4 text-xs leading-relaxed text-muted">
              No submissions captured for this round yet — the replay populates after your next contest.
            </p>
          ) : (
            <ol className="divide-y divide-line">
              {replay.events.map((event) => (
                <li key={event.id} className="flex gap-3 px-4 py-3">
                  <span className="mono w-16 shrink-0 text-[10px] text-signal">
                    {formatSeconds(event.atSeconds)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      {event.label}: {event.problemName}
                      {event.problemRating ? ` · ${event.problemRating}` : ""}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{event.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="space-y-4">
          <div className="panel overflow-hidden">
            <div className="border-b border-line px-4 py-3">
              <h4 className="text-sm font-semibold">Where the clock leaked</h4>
            </div>
            {replay.timeSinks.length === 0 ? (
              <p className="p-4 text-xs text-muted">No time sinks detected yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {replay.timeSinks.map((sink) => (
                  <li key={sink.index} className="flex items-start justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">
                        {sink.index} · {sink.name}
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{sink.note}</p>
                    </div>
                    <span className="mono shrink-0 text-[10px] text-muted">{sink.minutes}m</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="panel p-4">
            <h4 className="text-sm font-semibold">Solve-time distribution</h4>
            <ul className="mt-3 space-y-2">
              {buckets.map((bucket) => (
                <li key={bucket.key} className="flex items-center gap-2">
                  <span className="mono w-14 shrink-0 text-[10px] text-muted">{bucket.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-panel-2">
                    <span
                      className="block h-full rounded-full bg-signal"
                      style={{ width: `${Math.round((bucket.value / maxBucket) * 100)}%` }}
                    />
                  </span>
                  <span className="mono w-6 text-right text-[10px] text-muted">{bucket.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="panel p-4">
          <h4 className="text-sm font-semibold">Alternative strategy simulation</h4>
          <ul className="mt-3 space-y-2.5">
            {replay.counterfactuals.map((line) => (
              <li key={line} className="border-l-2 border-signal/60 pl-3 text-xs leading-relaxed text-muted">
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <ListChecks className="h-4 w-4 text-signal" aria-hidden="true" />
            <h4 className="text-sm font-semibold">Ghost drill plan</h4>
          </div>
          {replay.drills.length === 0 ? (
            <p className="p-4 text-xs text-muted">No drill tags yet — solve a tagged problem to populate drills.</p>
          ) : (
            <ul className="divide-y divide-line">
              {replay.drills.map((drill) => (
                <li key={drill.tag} className="px-4 py-3">
                  <p className="text-xs font-semibold">
                    {drill.tag}
                    {drill.setTitle ? ` → ${drill.setTitle}` : ""}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">{drill.reason}</p>
                  {drill.problems.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {drill.problems.map((problem) => (
                        <li key={problem.id}>
                          <a
                            href={problem.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-medium text-signal underline-offset-4 hover:underline"
                          >
                            {problem.title} ({problem.platform})
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="mt-3 text-[10px] leading-relaxed text-muted">{replay.ghostScore.note}</p>
    </section>
  );
}
