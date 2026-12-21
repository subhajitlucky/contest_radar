"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Link2,
  Printer,
  RefreshCw,
  Repeat,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import {
  buildPostmortemQuery,
  codeforcesContestUrl,
  formatContestDate,
  formatRatingDelta,
  formatSolveTime,
  toPostMortemMarkdown,
  type PostmortemSelection,
  type TagInsight,
} from "@/lib/postmortem";
import AiCoachCard from "./AiCoachCard";
import GhostCoachPanel from "./GhostCoachPanel";
import UpsolveQueuePanel from "./UpsolveQueuePanel";
import { copyTextToClipboard } from "./clipboard";

function deltaTextClass(delta: number | null): string {
  if (delta === null) return "text-muted";
  if (delta > 0) return "text-emerald-700 dark:text-emerald-400";
  if (delta < 0) return "text-rose-700 dark:text-rose-400";
  return "text-muted";
}

function SummaryMetric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="display mt-2 break-words text-[clamp(2rem,3.4vw,2.9rem)] font-bold leading-none tabular-nums tracking-[-0.05em]">
        {value}
      </dd>
      <dd className="mt-2 break-words text-[11px] leading-snug text-muted">{hint}</dd>
    </div>
  );
}

type NarrativeTone = "positive" | "negative" | "warm" | "signal";

const NARRATIVE_TONES: Record<NarrativeTone, { icon: string; dot: string }> = {
  positive: {
    icon: "text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  negative: {
    icon: "text-rose-700 dark:text-rose-400",
    dot: "bg-rose-600 dark:bg-rose-400",
  },
  warm: {
    icon: "text-amber-700 dark:text-amber-400",
    dot: "bg-amber-600 dark:bg-amber-400",
  },
  signal: {
    icon: "text-signal",
    dot: "bg-signal",
  },
};

function NarrativeCard({
  title,
  icon: Icon,
  tone,
  items,
}: {
  title: string;
  icon: LucideIcon;
  tone: NarrativeTone;
  items: string[];
}) {
  const styles = NARRATIVE_TONES[tone];
  const entries =
    items.length > 0 ? items : ["Nothing crossed the thresholds for this section."];
  return (
    <article className="pm-print-break min-w-0 border-t border-line pt-4">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 shrink-0 ${styles.icon}`} aria-hidden="true" />
        <h4 className="text-sm font-semibold tracking-tight">{title}</h4>
      </div>
      <ul className="mt-2.5 space-y-2">
        {entries.map((item, index) => (
          <li
            key={`${title}-${index}`}
            className="flex min-w-0 gap-2 text-sm leading-relaxed"
          >
            <span
              className={`mt-[0.42rem] h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`}
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function TagList({
  title,
  items,
  emptyText,
  variant,
}: {
  title: string;
  items: TagInsight[];
  emptyText: string;
  variant: "strength" | "focus";
}) {
  const maxMetric = Math.max(
    1,
    ...items.map((tag) =>
      variant === "strength"
        ? Math.max(1, tag.solvedCount)
        : Math.max(1, tag.unsolvedCount || tag.attemptedCount || 1),
    ),
  );

  return (
    <article className="panel-flat pm-print-break min-w-0 p-5">
      <div className="flex items-center gap-2">
        {variant === "strength" ? (
          <Trophy className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
        ) : (
          <Target className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
        )}
        <h4 className="text-sm font-semibold tracking-tight">{title}</h4>
      </div>
      {items.length === 0 ? (
        <p className="mt-2.5 text-sm leading-relaxed text-muted">{emptyText}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {items.map((tag) => {
            const summary =
              tag.unsolvedCount > 0
                ? `${tag.solvedCount} solved · ${tag.unsolvedCount} unsolved attempt${
                    tag.unsolvedCount === 1 ? "" : "s"
                  } · ${tag.wrongAttempts} wrong`
                : tag.attemptedCount > 0
                  ? `${tag.solvedCount} solved · ${tag.cleanSolvedCount} first try · ${
                      tag.accuracy ?? 0
                    }% accuracy`
                  : "Not practiced yet — add a first rep this week.";
            const metric =
              variant === "strength"
                ? Math.max(1, tag.solvedCount)
                : Math.max(1, tag.unsolvedCount || tag.attemptedCount || 1);
            const width = Math.min(
              100,
              Math.max(8, Math.round((metric / maxMetric) * 100)),
            );
            const status =
              tag.unsolvedCount > 0
                ? "Missed"
                : tag.attemptedCount > 0
                  ? "Practiced"
                  : "Least practiced";
            return (
              <li key={tag.tag} className="min-w-0 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="break-words text-sm font-semibold">{tag.tag}</span>
                  <span className="text-[11px] text-muted">{status}</span>
                </div>
                <div
                  className="mt-2 h-1 overflow-hidden rounded-full bg-panel-2"
                  aria-hidden="true"
                >
                  <div
                    className={`h-1 rounded-full ${
                      variant === "strength" ? "bg-signal" : "bg-signal/55"
                    }`}
                    style={{ width: `${width}%` }}
                  />
                </div>
                <p className="mt-2 break-words text-[11px] leading-relaxed text-muted">
                  {summary}
                </p>
                <a
                  href={tag.practice.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex max-w-full items-center gap-1 break-words text-[11px] font-medium text-signal underline-offset-4 hover:underline"
                >
                  <span className="break-words">{tag.practice.label}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

export default function PostmortemReport({
  handle,
  selected,
  onTryAnother,
}: {
  handle: string;
  selected: PostmortemSelection;
  onTryAnother: () => void;
}) {
  const { contest, analytics, upsolveQueue, narrative } = selected;
  const { stats, tagInsights, solvedProblems } = analytics;
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");

  const markdown = useMemo(
    () => toPostMortemMarkdown({ handle, ...selected }),
    [handle, selected],
  );

  const handleDownload = () => {
    try {
      const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `postmortem-${handle.replace(/[^A-Za-z0-9_.-]/g, "")}-${contest.contestId}.md`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setAnnouncement("Markdown report downloaded.");
    } catch {
      setAnnouncement("Could not download the Markdown report automatically.");
    }
  };

  const handleCopyShare = async () => {
    const query = buildPostmortemQuery({
      handle,
      contestId: contest.contestId,
    });
    const url = `${window.location.origin}/postmortem${query ? `?${query}` : ""}`;
    const ok = await copyTextToClipboard(url);
    setCopyState(ok ? "copied" : "failed");
    setAnnouncement(
      ok
        ? "Share link copied to clipboard."
        : `Could not copy automatically. Share this link: ${url}`,
    );
  };

  return (
    <div className="space-y-10">
      <section aria-labelledby="report-heading" className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-muted">Post-mortem report · @{handle}</p>
            <h2
              id="report-heading"
              className="display mt-2 break-words text-[clamp(1.8rem,3.2vw,2.6rem)] font-bold leading-[1] tracking-[-0.05em]"
            >
              <a
                href={codeforcesContestUrl(contest.contestId)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-start gap-2 underline-offset-4 transition-colors hover:text-signal hover:underline"
              >
                <span className="break-words">{contest.contestName}</span>
                <ArrowUpRight
                  className="mt-1 h-5 w-5 shrink-0 text-muted"
                  aria-hidden="true"
                />
              </a>
            </h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>{formatContestDate(contest.ratingUpdateTimeSeconds)}</span>
              <span aria-hidden="true">·</span>
              <span>Rank #{contest.rank}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-foreground">
                {contest.oldRating} <span aria-hidden="true">→</span>
                <span className="sr-only"> to </span> {contest.newRating}
              </span>
              <span
                className={`font-semibold tabular-nums ${deltaTextClass(
                  contest.delta,
                )}`}
              >
                {formatRatingDelta(contest.delta)} points
              </span>
            </div>
          </div>

          <div className="pm-no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="btn btn-outline btn-sm"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download Markdown
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn btn-outline btn-sm"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print
            </button>
            <button
              type="button"
              onClick={handleCopyShare}
              className="btn btn-outline btn-sm"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              Copy share link
            </button>
            <button
              type="button"
              onClick={onTryAnother}
              className="btn btn-ghost btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try another handle
            </button>
            {copyState !== "idle" && (
              <span role="status" className="text-[11px] text-muted">
                {copyState === "copied"
                  ? "Share link copied."
                  : "Copy failed — use the address bar URL."}
              </span>
            )}
          </div>
        </div>
        <div className="cr-hairline mt-6" />
      </section>

      <section aria-labelledby="summary-heading" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3
            id="summary-heading"
            className="display text-2xl font-bold tracking-[-0.04em]"
          >
            Summary
          </h3>
          <p className="text-xs text-muted">Four signals from one round.</p>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-line py-6 lg:grid-cols-4">
          <SummaryMetric
            label="Solved / attempted"
            value={`${stats.solvedCount} / ${stats.attemptedCount}`}
            hint={`${stats.totalProblems} known problem${
              stats.totalProblems === 1 ? "" : "s"
            } · ${stats.unsolvedAttemptedCount} unsolved attempted`}
          />
          <SummaryMetric
            label="Solved rating gap"
            value={
              stats.ratingGap !== null ? formatRatingDelta(stats.ratingGap) : "—"
            }
            hint={`Avg solved ${stats.averageSolvedRating ?? "—"} · pre-contest ${
              analytics.contest.oldRating ?? "—"
            }`}
          />
          <SummaryMetric
            label="Wrong submissions"
            value={String(stats.wrongSubmissions)}
            hint={`${stats.totalSubmissions} total · ${stats.cleanFirstSolveCount} clean first solve${
              stats.cleanFirstSolveCount === 1 ? "" : "s"
            }`}
          />
          <SummaryMetric
            label="Fastest solve"
            value={formatSolveTime(stats.fastestSolve)}
            hint={`Median ${formatSolveTime(stats.medianSolveTime)}`}
          />
        </dl>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 py-3 text-[11px] leading-relaxed text-muted">
          <span>
            <span className="font-semibold text-foreground">Attempt load:</span> ~
            {stats.attemptLoadMinutes} min
          </span>
          <span>
            <span className="font-semibold text-foreground">First-solve rate:</span>{" "}
            {stats.firstSolveRate !== null ? `${stats.firstSolveRate}%` : "—"}
          </span>
          <span>
            <span className="font-semibold text-foreground">Max solved rating:</span>{" "}
            {stats.maxSolvedRating ?? "—"}
          </span>
        </div>
      </section>

      <section aria-labelledby="narrative-heading" className="min-w-0">
        <h3
          id="narrative-heading"
          className="display text-2xl font-bold tracking-[-0.04em]"
        >
          What the round says.
        </h3>
        <div className="mt-5 grid gap-x-8 gap-y-7 md:grid-cols-2">
          <NarrativeCard
            title="What went well"
            icon={CheckCircle2}
            tone="positive"
            items={narrative.wentWell}
          />
          <NarrativeCard
            title="Where time leaked"
            icon={AlertTriangle}
            tone="negative"
            items={narrative.timeLeaks}
          />
          <NarrativeCard
            title="Patterns to fix"
            icon={Repeat}
            tone="warm"
            items={narrative.patterns}
          />
          <NarrativeCard
            title="Next steps"
            icon={Target}
            tone="signal"
            items={narrative.nextSteps}
          />
        </div>
      </section>

      <section aria-labelledby="solved-heading" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs text-muted">Accepted submissions</p>
            <h3
              id="solved-heading"
              className="display mt-1 text-2xl font-bold tracking-[-0.04em]"
            >
              Solved problems
            </h3>
          </div>
          <span className="text-xs tabular-nums text-muted">
            {solvedProblems.length} solved
          </span>
        </div>

        {solvedProblems.length === 0 ? (
          <p className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-muted">
            No solved problems recorded for this contest yet.
          </p>
        ) : (
          <div className="panel-flat mt-4 w-full max-w-full overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
              <caption className="sr-only">
                Solved problems with rating, tags, attempts, and solve time
              </caption>
              <thead>
                <tr className="border-b border-line text-[11px] text-muted">
                  <th scope="col" className="px-4 py-3 font-medium">
                    Problem
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Rating
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Tags
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Attempts
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Solve time
                  </th>
                </tr>
              </thead>
              <tbody>
                {solvedProblems.map((problem) => (
                  <tr
                    key={problem.index}
                    className="border-b border-line/60 align-top last:border-b-0"
                  >
                    <th scope="row" className="max-w-[280px] px-4 py-3 font-medium">
                      <a
                        href={problem.problemUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-start gap-1 break-words underline-offset-4 transition-colors hover:text-signal hover:underline"
                      >
                        <span className="break-words">
                          <span className="mono mr-1.5 text-[11px] text-muted">
                            {problem.index}
                          </span>
                          {problem.name}
                        </span>
                        <ArrowUpRight
                          className="mt-0.5 h-3 w-3 shrink-0 text-muted"
                          aria-hidden="true"
                        />
                      </a>
                    </th>
                    <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                      {problem.rating ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      {problem.tags.length > 0 ? (
                        <span className="block max-w-[240px] text-[11px] leading-relaxed text-muted">
                          {problem.tags.join(" · ")}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                      {problem.attempts}
                      {problem.wrongAttempts > 0 ? (
                        <span className="text-muted">
                          {" "}
                          · {problem.wrongAttempts} wrong
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                      {formatSolveTime(problem.solveTimeSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <UpsolveQueuePanel
        handle={handle}
        contestId={contest.contestId}
        queue={upsolveQueue}
      />

      <section aria-labelledby="tags-heading" className="min-w-0">
        <div>
          <p className="text-xs text-muted">Tag diagnostics</p>
          <h3
            id="tags-heading"
            className="display mt-1 text-2xl font-bold tracking-[-0.04em]"
          >
            Strengths &amp; focus tags
          </h3>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <TagList
            title="Strengths"
            items={tagInsights.strengths}
            emptyText="No solved-problem tag strengths yet — solve a tagged problem to see them."
            variant="strength"
          />
          <TagList
            title="Focus tags"
            items={tagInsights.focusTags}
            emptyText="No focus tags suggested yet."
            variant="focus"
          />
        </div>
      </section>

      <AiCoachCard key={`${handle}:${contest.contestId}`} selection={selected} />

      <GhostCoachPanel key={`ghost:${handle}:${contest.contestId}`} selection={selected} />

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
