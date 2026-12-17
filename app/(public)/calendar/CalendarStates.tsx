"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CalendarX2,
  RefreshCw,
} from "lucide-react";
import type { CalendarWindowDays } from "@/lib/calendarPlan";

export function LoadingPanel() {
  return (
    <div
      className="panel overflow-hidden"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div>
          <h2 className="display text-xl font-bold leading-none tracking-[-0.045em]">
            Agenda preview
          </h2>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Loading the latest schedule…
          </p>
        </div>
        <RefreshCw className="h-4 w-4 animate-spin text-muted" aria-hidden="true" />
      </div>
      <div className="divide-y divide-line/70">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="flex gap-3 px-4 py-4 sm:px-5"
            aria-hidden="true"
          >
            <div className="h-5 w-5 shrink-0 animate-pulse rounded-full border border-line bg-panel-2" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="h-2.5 w-32 max-w-[50%] animate-pulse rounded bg-panel-2" />
              <div className="h-3.5 w-2/3 animate-pulse rounded bg-panel-2" />
              <div className="h-2.5 w-1/3 animate-pulse rounded bg-panel-2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="panel flex flex-col items-center gap-3 px-6 py-14 text-center"
      role="alert"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="display text-2xl font-bold tracking-[-0.045em]">
        Couldn&apos;t load the schedule.
      </h2>
      <p className="max-w-md text-sm leading-relaxed text-muted">
        {message} Check your connection and try again. Your saved preferences
        are untouched.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="btn btn-signal mt-1 min-h-11"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}

export function NoContestsPanel({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="panel flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2 text-muted">
        <CalendarDays className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="display text-2xl font-bold tracking-[-0.045em]">
        No upcoming rounds right now.
      </h2>
      <p className="max-w-md text-sm leading-relaxed text-muted">
        The studio reads live from the public schedule, which refreshes every
        few minutes. Check back shortly, or browse the full schedule for the
        latest snapshot.
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="btn btn-signal min-h-11"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
        <Link href="/contests" className="btn btn-outline min-h-11">
          Browse contests
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

export interface EmptyViewProps {
  platformsSelected: boolean;
  savedOnly: boolean;
  windowDays: CalendarWindowDays;
  onSelectAllPlatforms: () => void;
  onShowAllRounds: () => void;
  onExpandWindow: (days: CalendarWindowDays) => void;
  onReset: () => void;
}

export function EmptyView({
  platformsSelected,
  savedOnly,
  windowDays,
  onSelectAllPlatforms,
  onShowAllRounds,
  onExpandWindow,
  onReset,
}: EmptyViewProps) {
  const nextWindow: CalendarWindowDays | null =
    windowDays === 7 ? 30 : windowDays === 30 ? 90 : null;

  let title: string;
  let body: string;
  let primary: { label: string; onClick: () => void };
  let secondary: { label: string; onClick: () => void } | null = null;

  if (!platformsSelected) {
    title = "No platforms selected.";
    body =
      "Pick at least one platform chip above to start building your calendar.";
    primary = { label: "Select all platforms", onClick: onSelectAllPlatforms };
  } else if (savedOnly) {
    title = "No saved rounds in this view.";
    body = `Nothing in your saved list matches the selected platforms in the next ${windowDays} days. Star any round on ContestRadar to keep it here.`;
    primary = { label: "Show all rounds", onClick: onShowAllRounds };
    secondary = { label: "Reset studio", onClick: onReset };
  } else {
    title = `No rounds in the next ${windowDays} days.`;
    body =
      "Live rounds are always included, so this window is genuinely quiet. Try a wider horizon if you want to plan further ahead.";
    primary = nextWindow
      ? {
          label: `Expand to ${nextWindow} days`,
          onClick: () => onExpandWindow(nextWindow),
        }
      : { label: "Reset studio", onClick: onReset };
    secondary = nextWindow ? { label: "Reset studio", onClick: onReset } : null;
  }

  return (
    <div className="panel flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2 text-muted">
        <CalendarX2 className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="display text-2xl font-bold tracking-[-0.045em]">
        {title}
      </h2>
      <p className="max-w-md text-sm leading-relaxed text-muted">{body}</p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={primary.onClick}
          className="btn btn-signal min-h-11"
        >
          {primary.label}
        </button>
        {secondary && (
          <button
            type="button"
            onClick={secondary.onClick}
            className="btn btn-outline min-h-11"
          >
            {secondary.label}
          </button>
        )}
      </div>
    </div>
  );
}
