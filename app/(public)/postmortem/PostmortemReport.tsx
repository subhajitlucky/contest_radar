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
import UpsolveQueuePanel from "./UpsolveQueuePanel";
import { copyTextToClipboard } from "./clipboard";

function deltaTextClass(delta: number | null): string {
  if (delta === null) return "text-muted";
  if (delta > 0) return "text-emerald-700 dark:text-emerald-400";
  if (delta < 0) return "text-rose-700 dark:text-rose-400";
  return "text-muted";
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-panel-2/50 p-4">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1.5 break-words text-xl font-semibold leading-tight tracking-tight tabular-nums sm:text-2xl">
        {value}
      </dd>
      <dd className="mt-1 break-words text-[11px] leading-relaxed text-muted">{hint}</dd>
    </div>
  );
}

type NarrativeTone = "positive" | "negative" | "warm" | "signal";

const NARRATIVE_TONES: Record<
  NarrativeTone,
  { card: string; icon: string; dot: string }
> = {
  positive: {
    card: "border-emerald-500/30 bg-emerald-500/[0.04]",
    icon: "text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  negative: {
    card: "border-rose-500/30 bg-rose-500/[0.04]",
    icon: "text-rose-700 dark:text-rose-400",
    dot: "bg-rose-600 dark:bg-rose-400",
  },
  warm: {
    card: "border-amber-500/30 bg-amber-500/[0.04]",
    icon: "text-amber-700 dark:text-amber-400",
    dot: "bg-amber-600 dark:bg-amber-400",
  },
  signal: {
    card: "border-signal/30 bg-signal/[0.05]",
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
  const entries = items.length > 0 ? items : ["Nothing crossed the thresholds for this section."];
  return (
    <article
      className={`pm-print-break min-w-0 rounded-xl border p-4 sm:p-5 ${styles.card}`}
    >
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
  return (
    <article className="panel pm-print-break min-w-0 p-4 sm:p-5">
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
        <ul className="mt-3 space-y-2.5">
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
            return (
              <li
                key={tag.tag}
                className="min-w-0 rounded-lg border border-line bg-panel-2/40 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-words text-sm font-semibold">{tag.tag}</span>
                  <span className="mono text-[10px] uppercase tracking-wider text-muted">
                    {tag.unsolvedCount > 0
                      ? "Missed"
                      : tag.attemptedCount > 0
                        ? "Practiced"
                        : "Least practiced"}
                  </span>
                </div>
                <p className="mt-1 break-words text-[11px] leading-relaxed text-muted">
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
      ok ? "Share link copied to clipboard." : `Could not copy automatically. Share this link: ${url}`,
    );
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="report-heading" className="min-w-0">
        <div className="panel overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line p-5 sm:p-6">
            <div className="min-w-0">
              <p className="eyebrow">Post-mortem report · @{handle}</p>
              <h2
                id="report-heading"
                className="mt-1.5 break-words text-xl font-semibold leading-snug tracking-tight sm:text-2xl"
              >
                <a
                  href={codeforcesContestUrl(contest.contestId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-start gap-1.5 underline-offset-4 transition-colors hover:text-signal hover:underline"
                >
                  <span className="break-words">{contest.contestName}</span>
                  <ArrowUpRight
                    className="mt-1 h-4 w-4 shrink-0 text-muted"
                    aria-hidden="true"
                  />
                </a>
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] uppercase tracking-wider text-muted">
                <span>{formatContestDate(contest.ratingUpdateTimeSeconds)}</span>
                <span aria-hidden="true">·</span>
                <span>Rank #{contest.rank}</span>
                <span aria-hidden="true">·</span>
                <span className="normal-case tracking-normal text-foreground">
                  {contest.oldRating} <span aria-hidden="true">→</span>
                  <span className="sr-only"> to </span> {contest.newRating}
                </span>
                <span
                  className={`font-semibold normal-case tracking-normal ${deltaTextClass(
                    contest.delta,
                  )}`}
                >
                  {formatRatingDelta(contest.delta)} points
                </span>
              </div>
            </div>
            <span className="chip shrink-0">Free · Local analysis</span>
          </div>

          <div className="pm-no-print flex flex-wrap items-center gap-2 border-b border-line px-5 py-3 sm:px-6">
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

          <p className="px-5 py-3 text-[11px] leading-relaxed text-muted sm:px-6">
            Practice attempt load is a heuristic (known accepted solve minutes + 10 minutes
            per wrong attempt), not an official Codeforces penalty. Data comes from public
            Codeforces submissions and may include post-contest practice solves.
          </p>
        </div>
      </section>

      <section aria-labelledby="summary-heading" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 id="summary-heading" className="text-lg font-semibold tracking-tight">
            Summary
          </h3>
          <p className="text-xs text-muted">One contest, four signals.</p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard
            label="Solved / attempted"
            value={`${stats.solvedCount} / ${stats.attemptedCount}`}
            hint={`${stats.totalProblems} known problem${
              stats.totalProblems === 1 ? "" : "s"
            } · ${stats.unsolvedAttemptedCount} unsolved attempted`}
          />
          <SummaryCard
            label="Solved rating gap"
            value={
              stats.ratingGap !== null ? formatRatingDelta(stats.ratingGap) : "—"
            }
            hint={`Avg solved ${stats.averageSolvedRating ?? "—"} · pre-contest ${
              analytics.contest.oldRating ?? "—"
            }`}
          />
          <SummaryCard
            label="Wrong submissions"
            value={String(stats.wrongSubmissions)}
            hint={`${stats.totalSubmissions} total submission${
              stats.totalSubmissions === 1 ? "" : "s"
            } · ${stats.cleanFirstSolveCount} clean first solve${
              stats.cleanFirstSolveCount === 1 ? "" : "s"
            }`}
          />
          <SummaryCard
            label="Fastest solve"
            value={formatSolveTime(stats.fastestSolve)}
            hint={`Median ${formatSolveTime(stats.medianSolveTime)}`}
          />
        </dl>
        <div className="panel mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-3 text-[11px] leading-relaxed text-muted">
          <span>
            <span className="font-semibold text-foreground">Attempt load (est.):</span> ~
            {stats.attemptLoadMinutes} min
          </span>
          <span>
            <span className="font-semibold text-foreground">Clean first-solve rate:</span>{" "}
            {stats.firstSolveRate !== null ? `${stats.firstSolveRate}%` : "—"}
          </span>
          <span>
            <span className="font-semibold text-foreground">Max solved rating:</span>{" "}
            {stats.maxSolvedRating ?? "—"}
          </span>
        </div>
      </section>

      <section aria-labelledby="narrative-heading" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Coaching narrative</p>
            <h3
              id="narrative-heading"
              className="mt-1 text-lg font-semibold tracking-tight"
            >
              What the round says.
            </h3>
          </div>
          <span className="chip">Deterministic · rule-based</span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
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
            <p className="eyebrow">Accepted submissions</p>
            <h3 id="solved-heading" className="mt-1 text-lg font-semibold tracking-tight">
              Solved problems
            </h3>
          </div>
          <span className="chip shrink-0">
            {solvedProblems.length} solved
          </span>
        </div>

        {solvedProblems.length === 0 ? (
          <p className="panel mt-3 p-4 text-sm leading-relaxed text-muted">
            No solved problems recorded for this contest yet.
          </p>
        ) : (
          <div className="mt-3 w-full max-w-full overflow-x-auto rounded-xl border border-line bg-panel">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
              <caption className="sr-only">
                Solved problems with rating, tags, attempts, and solve time
              </caption>
              <thead>
                <tr className="border-b border-line font-mono text-[10px] uppercase tracking-wider text-muted">
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Problem
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Rating
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Tags
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Attempts
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Solve time
                  </th>
                </tr>
              </thead>
              <tbody>
                {solvedProblems.map((problem) => (
                  <tr
                    key={problem.index}
                    className="border-b border-line/70 align-top last:border-b-0"
                  >
                    <th scope="row" className="max-w-[260px] px-3 py-2.5 font-medium">
                      <a
                        href={problem.problemUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-start gap-1 break-words underline-offset-4 transition-colors hover:text-signal hover:underline"
                      >
                        <span className="break-words">
                          <span className="mono mr-1.5 text-muted">{problem.index}</span>
                          {problem.name}
                        </span>
                        <ArrowUpRight
                          className="mt-0.5 h-3 w-3 shrink-0 text-muted"
                          aria-hidden="true"
                        />
                      </a>
                    </th>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums">
                      {problem.rating ?? "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      {problem.tags.length > 0 ? (
                        <div className="flex max-w-[240px] flex-wrap gap-1">
                          {problem.tags.map((tag) => (
                            <span
                              key={tag}
                              className="chip px-1.5 py-0.5 normal-case tracking-normal"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums">
                      {problem.attempts}
                      {problem.wrongAttempts > 0 ? (
                        <span className="text-muted">
                          {" "}
                          · {problem.wrongAttempts} wrong
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums">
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
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Tag diagnostics</p>
            <h3 id="tags-heading" className="mt-1 text-lg font-semibold tracking-tight">
              Strengths &amp; focus tags
            </h3>
          </div>
          <span className="chip shrink-0">CSCosmos practice links</span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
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

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
