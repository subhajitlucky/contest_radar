"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  ListChecks,
} from "lucide-react";
import { PLATFORM_META } from "@/lib/contestTypes";
import {
  formatMinutesCompact,
  type CalendarMetrics,
  type Clash,
} from "@/lib/calendarPlan";

export interface CalendarSummaryProps {
  includedCount: number;
  visibleCount: number;
  metrics: CalendarMetrics;
  clashes: Clash[];
  feedUrl: string;
  platformsSelected: boolean;
  onResolveClashes: () => void;
  onDownloadIcs: () => void;
  onCopyFeedUrl: () => void;
  onCopyGoogleLinks: () => void;
  announcement: string;
  copiedFeed: boolean;
  copiedGoogle: boolean;
}

export default function CalendarSummary({
  includedCount,
  visibleCount,
  metrics,
  clashes,
  feedUrl,
  platformsSelected,
  onResolveClashes,
  onDownloadIcs,
  onCopyFeedUrl,
  onCopyGoogleLinks,
  announcement,
  copiedFeed,
  copiedGoogle,
}: CalendarSummaryProps) {
  const excludedCount = Math.max(0, visibleCount - includedCount);
  const hasIncluded = includedCount > 0;

  return (
    <aside
      className="panel overflow-hidden lg:sticky lg:top-24"
      aria-label="Export and summary"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <p className="eyebrow text-foreground">Export bundle</p>
        {clashes.length > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {clashes.length} clash{clashes.length === 1 ? "" : "es"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
            <CheckCircle2
              className={`h-3.5 w-3.5 ${
                hasIncluded ? "text-emerald-600 dark:text-emerald-400" : ""
              }`}
              aria-hidden="true"
            />
            {hasIncluded ? "Clash-free" : "Empty"}
          </span>
        )}
      </div>

      <div className="px-5 py-5">
        <dl className="grid grid-cols-3 gap-3">
          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-muted">Rounds</dt>
            <dd className="display mt-1.5 text-[1.7rem] font-bold tabular-nums leading-none tracking-[-0.05em]">
              {metrics.count}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-muted">Hours</dt>
            <dd className="display mt-1.5 text-[1.7rem] font-bold tabular-nums leading-none tracking-[-0.05em]">
              {formatMinutesCompact(metrics.totalMinutes)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] font-medium text-muted">Platforms</dt>
            <dd className="display mt-1.5 text-[1.7rem] font-bold tabular-nums leading-none tracking-[-0.05em]">
              {metrics.platforms.length}
            </dd>
          </div>
        </dl>

        <p className="mt-3.5 text-xs leading-relaxed text-muted">
          {visibleCount} round{visibleCount === 1 ? "" : "s"} in view ·{" "}
          {includedCount} included
          {excludedCount > 0 ? ` · ${excludedCount} skipped` : ""}
        </p>

        {metrics.platforms.length > 0 && (
          <ul
            className="mt-4 flex flex-wrap gap-x-3 gap-y-2 border-t border-line pt-4"
            aria-label="Included rounds by platform"
          >
            {metrics.platforms.map((key) => (
              <li
                key={key}
                data-platform={key}
                className="inline-flex items-center gap-1.5 text-[11px] text-muted"
              >
                <span className="platform-dot" aria-hidden="true" />
                <span>{PLATFORM_META[key].name}</span>
                <span className="mono tabular-nums text-foreground">
                  {metrics.platformCounts[key] ?? 0}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {clashes.length > 0 && (
        <div className="border-t border-amber-500/25 bg-amber-500/[0.06] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                Overlapping rounds detected
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-800/85 dark:text-amber-200/80">
                {clashes.length} clash{clashes.length === 1 ? "" : "es"} between
                included rounds.
              </p>
              <button
                type="button"
                onClick={onResolveClashes}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-amber-600/35 px-3 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-500/15 sm:min-h-8 dark:text-amber-100"
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                Skip clashing rounds
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-4 border-t border-line px-5 py-5">
        <div>
          <button
            type="button"
            onClick={onDownloadIcs}
            disabled={!hasIncluded}
            className="btn btn-signal min-h-11 w-full disabled:pointer-events-none disabled:opacity-45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download .ics
          </button>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">
            {hasIncluded
              ? `${includedCount} checked round${includedCount === 1 ? "" : "s"} · one-time file`
              : "Check at least one round to export."}
          </p>
        </div>

        <div className="border-t border-line pt-4">
          <label
            htmlFor="calendar-feed-url"
            className="text-xs font-semibold text-foreground"
          >
            Live subscribe feed
          </label>
          <input
            id="calendar-feed-url"
            type="text"
            readOnly
            value={
              platformsSelected
                ? feedUrl
                : "Select at least one platform to build a feed"
            }
            aria-label="Subscribe feed URL"
            title={platformsSelected ? feedUrl : undefined}
            onFocus={(event) => event.currentTarget.select()}
            className="field mt-2 h-10 truncate font-mono text-base sm:text-[11px]"
          />
          <button
            type="button"
            onClick={onCopyFeedUrl}
            disabled={!platformsSelected}
            className="btn btn-outline mt-2 min-h-11 w-full disabled:pointer-events-none disabled:opacity-45"
          >
            {copiedFeed ? (
              <Check
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            {copiedFeed ? "Feed URL copied" : "Copy feed URL"}
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Paste into any calendar app. Follows platform picks and window.
          </p>
        </div>

        <div className="border-t border-line pt-4">
          <button
            type="button"
            onClick={onCopyGoogleLinks}
            disabled={!hasIncluded}
            className="btn btn-outline min-h-11 w-full disabled:pointer-events-none disabled:opacity-45"
          >
            {copiedGoogle ? (
              <Check
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <Link2 className="h-4 w-4" aria-hidden="true" />
            )}
            {copiedGoogle ? "Google links copied" : "Copy Google Calendar links"}
          </button>
        </div>

        <p
          role="status"
          aria-live="polite"
          className="min-h-5 text-[11px] font-medium leading-relaxed text-signal"
        >
          {announcement}
        </p>
      </div>

      <div className="border-t border-line bg-panel-2/40 px-5 py-3">
        <p className="text-[11px] leading-relaxed text-muted">
          Free, no login. Preferences stay in this browser.
        </p>
      </div>
    </aside>
  );
}
