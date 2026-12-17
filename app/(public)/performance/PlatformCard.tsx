"use client";

import {
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  PERFORMANCE_PLATFORM_META,
  type PerformanceProfile,
  type PerformanceSelection,
} from "@/lib/performance";
import {
  DeltaValue,
  formatProfileDate,
  formatRatingValue,
} from "./shared";

type EntryStatus = "loading" | "ready" | "error";

export default function PlatformCard({
  selection,
  status,
  profile,
  error,
  warning,
  onRetry,
  onRemove,
}: {
  selection: PerformanceSelection;
  status: EntryStatus;
  profile?: PerformanceProfile;
  error?: string;
  warning?: string;
  onRetry: (selection: PerformanceSelection) => void;
  onRemove: (selection: PerformanceSelection) => void;
}) {
  const meta = PERFORMANCE_PLATFORM_META[selection.platform];
  const headingId = `platform-card-${selection.platform}-${selection.normalizedHandle}`;
  const displayHandle = profile?.handle ?? selection.handle;
  const profileUrl = profile?.profileUrl ?? meta.profileUrl(selection.handle);
  const recentHistory = profile
    ? [...profile.history].slice(-6).reverse()
    : [];

  return (
    <article
      className="panel panel-hover min-w-0 overflow-hidden"
      data-platform={selection.platform}
      aria-labelledby={headingId}
      aria-busy={status === "loading" ? true : undefined}
    >
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <span className="platform-dot" aria-hidden="true" />
            {meta.label}
          </p>
          <h3
            id={headingId}
            className="display mt-2 break-all text-[1.7rem] font-bold leading-none tracking-[-0.045em]"
          >
            {displayHandle}
          </h3>
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-muted transition-colors hover:text-signal"
          >
            View profile
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only"> on {meta.label} (opens in a new tab)</span>
          </a>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {status === "error" && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onRetry(selection)}
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onRemove(selection)}
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Remove
          </button>
        </div>
      </div>

      {status === "loading" && (
        <div
          className="space-y-3 px-4 py-5 sm:px-5"
          role="status"
          aria-live="polite"
        >
          <p className="flex items-center gap-2 text-xs text-muted">
            <LoaderCircle
              className="h-3.5 w-3.5 animate-spin text-signal"
              aria-hidden="true"
            />
            Loading {meta.label} profile…
          </p>
          <div className="grid grid-cols-3 gap-3" aria-hidden="true">
            <div className="h-12 animate-pulse rounded-lg bg-panel-2" />
            <div className="h-12 animate-pulse rounded-lg bg-panel-2" />
            <div className="h-12 animate-pulse rounded-lg bg-panel-2" />
          </div>
          <div
            className="h-3 w-2/3 animate-pulse rounded bg-panel-2"
            aria-hidden="true"
          />
        </div>
      )}

      {status === "error" && (
        <div className="px-4 py-5 sm:px-5" role="alert">
          <p className="text-sm font-medium text-hot">Could not load profile</p>
          <p className="mt-1 break-words text-xs leading-relaxed text-muted">
            {error ?? `Could not load that ${meta.label} profile. Try again shortly.`}
          </p>
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-signal underline-offset-4 hover:underline"
          >
            Open {meta.label} profile
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      )}

      {status === "ready" && profile && (
        <div className="space-y-4 px-4 py-4 sm:px-5">
          {warning && (
            <p
              className="border-l-2 border-line pl-2.5 text-[11px] leading-relaxed text-muted"
              role="status"
            >
              {warning}
            </p>
          )}

          <dl className="grid grid-cols-3 gap-4 border-b border-line pb-4">
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-muted">Rating</dt>
              <dd className="display mt-1.5 text-[clamp(1.4rem,2.4vw,1.9rem)] font-bold leading-none tabular-nums tracking-[-0.04em]">
                {formatRatingValue(profile.rating)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-muted">Peak</dt>
              <dd className="display mt-1.5 text-[clamp(1.4rem,2.4vw,1.9rem)] font-bold leading-none tabular-nums tracking-[-0.04em]">
                {formatRatingValue(profile.maxRating)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-muted">Contests</dt>
              <dd className="display mt-1.5 text-[clamp(1.4rem,2.4vw,1.9rem)] font-bold leading-none tabular-nums tracking-[-0.04em]">
                {profile.contestsCount}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-medium text-foreground">{profile.rankTitle}</span>
            {typeof profile.globalRanking === "number" && (
              <span className="text-muted">
                Global{" "}
                <span className="mono text-foreground">#{profile.globalRanking}</span>
              </span>
            )}
          </div>

          {!profile.capabilities.ratingHistory && (
            <p className="text-[11px] leading-relaxed text-muted">{meta.note}</p>
          )}

          {profile.capabilities.ratingHistory && recentHistory.length === 0 && (
            <p className="text-[11px] leading-relaxed text-muted">
              No rated contests in the recent history yet.
            </p>
          )}

          {recentHistory.length > 0 && (
            <div>
              <p className="text-[11px] font-medium text-muted">Recent contests</p>
              <ul className="mt-1 divide-y divide-line border-t border-line">
                {recentHistory.map((entry, index) => (
                  <li
                    key={`${entry.date}-${entry.contestName}-${index}`}
                    className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-2.5"
                  >
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate text-xs font-medium">
                        {entry.contestName}
                      </p>
                      <p className="mono mt-0.5 text-[10px] text-muted">
                        {formatProfileDate(entry.date)}
                        {typeof entry.rank === "number"
                          ? ` · rank #${entry.rank}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="mono text-[11px] tabular-nums text-muted">
                        {formatRatingValue(entry.rating)}
                      </span>
                      <DeltaValue delta={entry.delta} className="text-[11px]" />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Object.keys(profile.tagStats).length > 0 && (
            <div>
              <p className="text-[11px] font-medium text-muted">Top tags</p>
              <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
                {Object.entries(profile.tagStats)
                  .slice(0, 6)
                  .map(([tag, count]) => (
                    <li key={tag}>
                      <span className="text-foreground">{tag}</span>{" "}
                      <span className="mono tabular-nums">{count}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
