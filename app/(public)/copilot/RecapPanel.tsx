"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ClipboardCheck,
  History,
  Info,
  Minus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  COPILOT_UPSOLVE_STORAGE_KEY,
  formatDelta,
  getCheckedUpsolveIds,
  toggleUpsolveItem,
  type DeltaDirection,
  type RecapContest,
  type RecapResult,
  type RecapSummary,
} from "@/lib/copilot";
import { buildPostmortemQuery } from "@/lib/postmortem";

const UPSOLVE_EVENT = "contestradar:copilot:upsolve-updated";

function subscribeUpsolve(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(UPSOLVE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(UPSOLVE_EVENT, callback);
  };
}

function getUpsolveSnapshot(): string {
  try {
    return window.localStorage.getItem(COPILOT_UPSOLVE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeUpsolve(raw: string): void {
  try {
    window.localStorage.setItem(COPILOT_UPSOLVE_STORAGE_KEY, raw);
    window.dispatchEvent(new Event(UPSOLVE_EVENT));
  } catch {
    // Storage may be unavailable; the in-memory fallback still updates the UI.
  }
}

function formatRecapDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function deltaBadgeClass(direction: DeltaDirection): string {
  switch (direction) {
    case "positive":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "negative":
      return "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-400";
    case "neutral":
    default:
      return "border-line bg-panel-2 text-muted";
  }
}

function deltaTextClass(direction: DeltaDirection): string {
  switch (direction) {
    case "positive":
      return "text-emerald-700 dark:text-emerald-400";
    case "negative":
      return "text-rose-700 dark:text-rose-400";
    case "neutral":
    default:
      return "text-muted";
  }
}

const VOLATILITY_TEXT: Record<RecapSummary["volatility"]["label"], string> = {
  insufficient: "Needs 2+ rounds",
  steady: "Steady",
  moderate: "Moderate",
  volatile: "Volatile",
};

function DeltaIcon({ direction }: { direction: DeltaDirection }) {
  if (direction === "positive") {
    return <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (direction === "negative") {
    return <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  return <Minus className="h-3.5 w-3.5" aria-hidden="true" />;
}

function directionWord(direction: DeltaDirection): string {
  if (direction === "positive") return "rating gain";
  if (direction === "negative") return "rating loss";
  return "no rating change";
}

function RecapCard({
  contest,
  rawUpsolve,
  onToggle,
}: {
  contest: RecapContest;
  rawUpsolve: string;
  onToggle: (contestId: number, itemId: string) => void;
}) {
  const checkedIds = useMemo(
    () => new Set(getCheckedUpsolveIds(rawUpsolve, contest.contestId)),
    [rawUpsolve, contest.contestId],
  );
  const doneCount = contest.upsolve.filter((item) => checkedIds.has(item.id)).length;

  return (
    <li className="panel min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">
            {formatRecapDate(contest.date)} · Rank #{contest.rank}
          </p>
          <h3 className="mt-1.5 text-base font-semibold leading-snug">
            <a
              href={contest.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-start gap-1.5 underline-offset-4 transition-colors hover:text-signal hover:underline"
            >
              <span className="break-words">{contest.contestName}</span>
              <ArrowUpRight
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted"
                aria-hidden="true"
              />
            </a>
          </h3>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums ${deltaBadgeClass(
            contest.deltaDirection,
          )}`}
        >
          <DeltaIcon direction={contest.deltaDirection} />
          <span>{formatDelta(contest.delta)}</span>
          <span className="sr-only"> {directionWord(contest.deltaDirection)}</span>
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] uppercase tracking-wider text-muted">
        <span>Rating</span>
        <span className="text-foreground">
          {contest.oldRating} <span aria-hidden="true">→</span>
          <span className="sr-only"> to </span>
          {contest.newRating}
        </span>
        <span className="h-1 w-1 rounded-full bg-line" aria-hidden="true" />
        <span
          className={`font-semibold normal-case tracking-normal ${deltaTextClass(
            contest.deltaDirection,
          )}`}
        >
          {formatDelta(contest.delta)} points
        </span>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="eyebrow flex items-center gap-1.5">
            <ClipboardCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Upsolve checklist
          </p>
          <span className="mono text-[10px] uppercase tracking-wider text-muted">
            {doneCount}/{contest.upsolve.length} done
          </span>
        </div>

        <ul className="mt-2.5 space-y-2">
          {contest.upsolve.map((item) => {
            const checkboxId = `copilot-upsolve-${contest.contestId}-${item.id}`;
            const checked = checkedIds.has(item.id);
            return (
              <li key={item.id} className="flex items-start gap-2.5">
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(contest.contestId, item.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--signal)]"
                />
                <label
                  htmlFor={checkboxId}
                  className={`cursor-pointer break-words text-xs leading-relaxed ${
                    checked ? "text-muted line-through" : "text-foreground"
                  }`}
                >
                  {item.label}
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
}

export default function RecapPanel({
  recap,
  handle,
}: {
  recap: RecapResult;
  handle?: string | null;
}) {
  const storeRaw = useSyncExternalStore(subscribeUpsolve, getUpsolveSnapshot, () => "");
  const [fallbackRaw, setFallbackRaw] = useState("");
  const raw = storeRaw || fallbackRaw;

  const toggle = (contestId: number, itemId: string) => {
    const next = toggleUpsolveItem(raw, contestId, itemId);
    setFallbackRaw(next);
    writeUpsolve(next);
  };

  const { summary } = recap;

  return (
    <section aria-labelledby="recap-heading" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <p className="eyebrow">After the round</p>
          <h2
            id="recap-heading"
            className="display mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            Post-contest recap.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Your most recent rated rounds from public Codeforces history, with honest form
            insights and an upsolve checklist that stays on this device.
          </p>
        </div>
        {!recap.empty && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="chip">
              Last {recap.contests.length} rated{" "}
              {recap.contests.length === 1 ? "round" : "rounds"}
            </span>
            {handle && (
              <Link
                href={`/postmortem?${buildPostmortemQuery({
                  handle,
                  contestId: recap.contests[0]?.contestId,
                })}`}
                className="btn btn-outline btn-sm"
              >
                Open full post-mortem
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>

      {recap.empty ? (
        <div className="panel mt-5 flex flex-col items-start gap-2 p-5 sm:p-6">
          <History className="h-5 w-5 text-signal" aria-hidden="true" />
          <h3 className="text-base font-semibold">No rated contests yet.</h3>
          <p className="max-w-xl text-sm leading-relaxed text-muted">
            Finish your first rated Codeforces round and your recap will appear here — rank,
            rating change, form insights, and an upsolve checklist for each contest.
          </p>
          <Link href="/contests" className="btn btn-outline btn-sm mt-2">
            Find a round
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel min-w-0 p-4">
              <dt className="eyebrow">Best rank</dt>
              <dd className="mt-1.5 text-2xl font-semibold tracking-tight">
                {summary.bestRank ? `#${summary.bestRank.rank}` : "—"}
              </dd>
              <dd className="mt-1 truncate text-[11px] text-muted">
                {summary.bestRank ? summary.bestRank.contestName : "No rated rounds"}
              </dd>
            </div>
            <div className="panel min-w-0 p-4">
              <dt className="eyebrow">Avg delta</dt>
              <dd
                className={`mt-1.5 text-2xl font-semibold tabular-nums tracking-tight ${deltaTextClass(
                  summary.avgDelta > 0
                    ? "positive"
                    : summary.avgDelta < 0
                      ? "negative"
                      : "neutral",
                )}`}
              >
                {formatDelta(summary.avgDelta)}
              </dd>
              <dd className="mt-1 truncate text-[11px] text-muted">
                {formatDelta(summary.totalDelta)} total across last {summary.count}
              </dd>
            </div>
            <div className="panel min-w-0 p-4">
              <dt className="eyebrow">Current streak</dt>
              <dd className="mt-1.5 break-words text-lg font-semibold leading-tight tracking-tight">
                {summary.streak.label}
              </dd>
              <dd className="mt-1 truncate text-[11px] text-muted">
                Form: {summary.formLabel}
              </dd>
            </div>
            <div className="panel min-w-0 p-4">
              <dt className="eyebrow">Variance</dt>
              <dd className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">
                {summary.volatility.label === "insufficient"
                  ? "—"
                  : `±${summary.volatility.stdDev}`}
              </dd>
              <dd className="mt-1 truncate text-[11px] text-muted">
                {VOLATILITY_TEXT[summary.volatility.label]}
              </dd>
            </div>
          </dl>

          <div className="panel mt-4 flex items-start gap-3 p-4 sm:p-5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
            <p className="text-sm leading-relaxed">{summary.insight}</p>
          </div>

          <ol className="mt-4 space-y-3">
            {recap.contests.map((contest) => (
              <RecapCard
                key={contest.contestId}
                contest={contest}
                rawUpsolve={raw}
                onToggle={toggle}
              />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
