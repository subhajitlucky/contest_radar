"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Repeat,
} from "lucide-react";
import {
  POSTMORTEM_UPSOLVE_EVENT,
  POSTMORTEM_UPSOLVE_STORAGE_KEY,
  describeUpsolveDue,
  dueState,
  formatDueDate,
  getUpsolveProblemKey,
  getUpsolveScopeKey,
  markUpsolved,
  parseUpsolveStore,
  practiceAgain,
  toggleUpsolve,
  type UpsolveItemState,
  type UpsolveQueueItem,
} from "@/lib/postmortem";

function subscribeUpsolve(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(POSTMORTEM_UPSOLVE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(POSTMORTEM_UPSOLVE_EVENT, callback);
  };
}

function getUpsolveSnapshot(): string {
  try {
    return window.localStorage.getItem(POSTMORTEM_UPSOLVE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function statusLabel(item: UpsolveItemState, now: number): string {
  const state = dueState(item, now);
  const description = describeUpsolveDue(item, now);
  if (state === "due") return `Queued · ${description}`;
  if (state === "review-due") return description;
  if (state === "scheduled") {
    return item.status === "done"
      ? `${description} · ${formatDueDate(item.dueAt)}`
      : `Queued · due ${formatDueDate(item.dueAt)}`;
  }
  return description;
}

function QueueItemCard({
  item,
  state,
  now,
  onToggle,
  onMarkSolved,
  onPracticeAgain,
}: {
  item: UpsolveQueueItem;
  state: UpsolveItemState | null;
  now: number;
  onToggle: (problemKey: string, item: UpsolveQueueItem) => void;
  onMarkSolved: (problemKey: string, item: UpsolveQueueItem) => void;
  onPracticeAgain: (problemKey: string, item: UpsolveQueueItem) => void;
}) {
  const problemKey = getUpsolveProblemKey(item.contestId, item.index);
  const checkboxId = `upsolve-${item.contestId}-${item.index}`;
  const inUpsolve = Boolean(state);
  const practiceAction = item.actions.find((action) => action.id === "practice");
  const stateDescription = state ? dueState(state, now) : "not-added";
  const attemptText = item.unattempted
    ? "Not attempted in contest"
    : `${item.attempts} attempt${item.attempts === 1 ? "" : "s"} · ${item.wrongAttempts} wrong`;

  return (
    <li className="panel min-w-0 p-4 sm:p-5" data-upsolve-index={item.index}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono text-[11px] font-semibold uppercase tracking-wider text-muted">
              {item.index}
            </span>
            <span className="chip border-line px-2 py-0.5">
              {item.rating !== null ? item.rating : "Unrated"}
            </span>
            {item.unattempted ? (
              <span className="chip border-signal/40 px-2 py-0.5 text-signal">
                Unattempted
              </span>
            ) : (
              <span className="chip px-2 py-0.5">Unsolved</span>
            )}
            <span className="text-[11px] leading-relaxed text-muted">{attemptText}</span>
          </div>

          <p className="mt-2 break-words text-sm font-semibold leading-snug">
            <a
              href={item.problemUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-start gap-1 underline-offset-4 transition-colors hover:text-signal hover:underline"
            >
              <span className="break-words">{item.name}</span>
              <ArrowUpRight
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted"
                aria-hidden="true"
              />
            </a>
          </p>

          {item.tags.length > 0 && (
            <ul
              className="mt-2 flex flex-wrap gap-1.5"
              aria-label={`Tags for problem ${item.index}`}
            >
              {item.tags.map((tag) => (
                <li
                  key={tag}
                  className="chip px-1.5 py-0.5 normal-case tracking-normal"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}

          {practiceAction && (
            <a
              href={practiceAction.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex max-w-full items-center gap-1 break-words text-[11px] font-medium text-signal underline-offset-4 hover:underline"
            >
              <span className="break-words">{practiceAction.label}</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>

        {state && (
          <span
            className={`chip max-w-full shrink-0 whitespace-normal break-words ${
              stateDescription === "review-due"
                ? "border-signal/50 text-signal"
                : state.status === "done"
                  ? "border-emerald-500/35 text-emerald-700 dark:text-emerald-400"
                  : ""
            }`}
          >
            {statusLabel(state, now)}
          </span>
        )}
      </div>

      <div className="pm-no-print mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3">
        <label
          htmlFor={checkboxId}
          className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium"
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={inUpsolve}
            onChange={() => onToggle(problemKey, item)}
            className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--signal)]"
            aria-label={`${inUpsolve ? "Remove from upsolve" : "Add to upsolve"}: ${item.index} ${item.name}`}
          />
          <span>{inUpsolve ? "In upsolve" : "Add to upsolve"}</span>
        </label>

        {state?.status === "queued" && (
          <button
            type="button"
            onClick={() => onMarkSolved(problemKey, item)}
            className="btn btn-signal btn-sm"
            aria-label={`Mark solved & schedule next review for ${item.index} ${item.name}`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Mark solved &amp; schedule next review
          </button>
        )}

        {state?.status === "done" && (
          <button
            type="button"
            onClick={() => onPracticeAgain(problemKey, item)}
            className="btn btn-outline btn-sm"
            aria-label={`Practice again for ${item.index} ${item.name}`}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            Practice again
          </button>
        )}
      </div>
    </li>
  );
}

export default function UpsolveQueuePanel({
  handle,
  contestId,
  queue,
}: {
  handle: string;
  contestId: number;
  queue: UpsolveQueueItem[];
}) {
  const storeRaw = useSyncExternalStore(subscribeUpsolve, getUpsolveSnapshot, () => "");
  const [fallbackRaw, setFallbackRaw] = useState("");
  const raw = storeRaw || fallbackRaw;
  const [announcement, setAnnouncement] = useState("");

  const store = useMemo(() => parseUpsolveStore(raw), [raw]);
  const scopeKey = getUpsolveScopeKey(handle, contestId);
  const scopeItems = store[scopeKey] ?? {};
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const applyRaw = (next: string) => {
    setFallbackRaw(next);
    try {
      window.localStorage.setItem(POSTMORTEM_UPSOLVE_STORAGE_KEY, next);
      window.dispatchEvent(new Event(POSTMORTEM_UPSOLVE_EVENT));
    } catch {
      // Storage may be unavailable; the in-memory fallback still updates the UI.
    }
  };

  const onToggle = (problemKey: string, item: UpsolveQueueItem) => {
    const wasIn = Boolean(scopeItems[problemKey]);
    const current = Date.now();
    const next = toggleUpsolve(raw, handle, contestId, problemKey, current);
    setNow(current);
    applyRaw(next);
    setAnnouncement(
      wasIn
        ? `Removed ${item.index} ${item.name} from upsolve.`
        : `Added ${item.index} ${item.name} to upsolve — due today.`,
    );
  };

  const onMarkSolved = (problemKey: string, item: UpsolveQueueItem) => {
    const current = Date.now();
    const next = markUpsolved(raw, handle, contestId, problemKey, current);
    setNow(current);
    applyRaw(next);
    const nextStore = parseUpsolveStore(next);
    const archived = !nextStore[getUpsolveScopeKey(handle, contestId)]?.[problemKey];
    setAnnouncement(
      archived
        ? `Completed the final spaced review for ${item.index} ${item.name} — archived.`
        : `Marked ${item.index} ${item.name} solved. Next review scheduled in this browser.`,
    );
  };

  const onPracticeAgain = (problemKey: string, item: UpsolveQueueItem) => {
    const current = Date.now();
    const next = practiceAgain(raw, handle, contestId, problemKey, current);
    setNow(current);
    applyRaw(next);
    setAnnouncement(`Queued ${item.index} ${item.name} again — due today.`);
  };

  const attempted = queue.filter((item) => !item.unattempted);
  const unattempted = queue.filter((item) => item.unattempted);

  const renderList = (items: UpsolveQueueItem[]) => (
    <ul className="mt-4 space-y-3">
      {items.map((item) => {
        const problemKey = getUpsolveProblemKey(item.contestId, item.index);
        return (
          <QueueItemCard
            key={`${item.contestId}:${item.index}`}
            item={item}
            state={scopeItems[problemKey] ?? null}
            now={now}
            onToggle={onToggle}
            onMarkSolved={onMarkSolved}
            onPracticeAgain={onPracticeAgain}
          />
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-8">
      <section aria-labelledby="upsolve-heading" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 max-w-2xl">
            <p className="eyebrow">Next actions</p>
            <h3
              id="upsolve-heading"
              className="mt-1 text-lg font-semibold tracking-tight sm:text-xl"
            >
              Upsolve queue
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Attempted-but-unsolved problems first, closest to your pre-contest rating.
              Upsolve progress stays in this browser for @{handle} · contest {contestId}.
            </p>
          </div>
          <span className="chip shrink-0">{attempted.length} to upsolve</span>
        </div>

        {attempted.length === 0 ? (
          <p className="panel mt-4 p-4 text-sm leading-relaxed text-muted">
            No attempted problems were left unsolved for this contest.
          </p>
        ) : (
          renderList(attempted)
        )}
      </section>

      {unattempted.length > 0 && (
        <section aria-labelledby="unattempted-heading" className="min-w-0">
          <div className="min-w-0 max-w-2xl">
            <p className="eyebrow">Optional stretch</p>
            <h4
              id="unattempted-heading"
              className="mt-1 text-base font-semibold tracking-tight"
            >
              Recommended unattempted
            </h4>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              Nearby problems from this contest you did not submit to — shown only when
              contest standings metadata is available.
            </p>
          </div>
          {renderList(unattempted)}
        </section>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
