"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, RotateCcw } from "lucide-react";
import {
  COPILOT_CHECKLIST_STORAGE_KEY,
  getCheckedTaskIds,
  toggleChecklistItem,
  type WeeklyPrepPlan,
} from "@/lib/copilot";

const CHECKLIST_EVENT = "contestradar:copilot:checklist-updated";

function subscribeChecklist(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CHECKLIST_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHECKLIST_EVENT, callback);
  };
}

function getChecklistSnapshot(): string {
  try {
    return window.localStorage.getItem(COPILOT_CHECKLIST_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeChecklist(raw: string): void {
  try {
    window.localStorage.setItem(COPILOT_CHECKLIST_STORAGE_KEY, raw);
    window.dispatchEvent(new Event(CHECKLIST_EVENT));
  } catch {
    // Storage may be unavailable; the in-memory fallback still updates the UI.
  }
}

export default function WeeklyPlanPanel({
  plan,
  handle,
}: {
  plan: WeeklyPrepPlan;
  handle: string;
}) {
  const storeRaw = useSyncExternalStore(subscribeChecklist, getChecklistSnapshot, () => "");
  const [fallbackRaw, setFallbackRaw] = useState("");
  const raw = storeRaw || fallbackRaw;

  const checkedIds = useMemo(
    () => new Set(getCheckedTaskIds(raw, handle, plan.weekStart)),
    [raw, handle, plan.weekStart],
  );

  const total = plan.tasks.length;
  const done = plan.tasks.reduce(
    (count, task) => count + (checkedIds.has(task.id) ? 1 : 0),
    0,
  );
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  const commit = (next: string) => {
    setFallbackRaw(next);
    writeChecklist(next);
  };

  const toggle = (taskId: string) => {
    commit(toggleChecklistItem(raw, handle, plan.weekStart, taskId));
  };

  const reset = () => {
    let next = raw;
    for (const taskId of checkedIds) {
      next = toggleChecklistItem(next, handle, plan.weekStart, taskId);
    }
    commit(next);
  };

  return (
    <section aria-labelledby="weekly-plan-heading" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <p className="cr-kicker">This week · {plan.weekLabel}</p>
          <h2
            id="weekly-plan-heading"
            className="display mt-2 text-[clamp(1.9rem,3.4vw,2.6rem)] font-bold leading-[0.95] tracking-[-0.05em]"
          >
            Weekly prep plan.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {plan.insights.summary}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-signal">
            {plan.tier.label} · {plan.tier.rangeLabel}
          </span>
          <Link href="/virtual" className="btn btn-outline btn-sm">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Virtual timer
          </Link>
        </div>
      </div>

      <div className="panel mt-5 min-w-0 overflow-hidden">
        <div className="border-b border-line p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Focus this week</p>
              <p className="mt-1 break-words text-base font-semibold">
                {plan.focusLabel}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {done > 0 && (
                <button
                  type="button"
                  onClick={reset}
                  className="btn btn-ghost btn-sm min-h-10"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
              <p
                className="mono text-right text-sm font-semibold tabular-nums text-signal"
                aria-hidden="true"
              >
                {done}/{total} · {percent}%
              </p>
            </div>
          </div>

          <div
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-panel-2"
            role="progressbar"
            aria-label="Weekly prep plan progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${total} tasks complete`}
          >
            <div
              className="h-full rounded-full bg-signal transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {done} of {total} tasks complete.
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Saved in this browser for @{handle} · week of {plan.weekStart}.
          </p>
        </div>

        <ol className="divide-y divide-line">
          {plan.tasks.map((task, index) => {
            const checked = checkedIds.has(task.id);
            const checkboxId = `copilot-task-${task.id}`;
            const detailId = `${checkboxId}-detail`;

            return (
              <li
                key={task.id}
                className={`flex min-w-0 gap-3 px-5 py-4 transition-colors sm:px-6 ${
                  checked ? "bg-panel-2/40" : ""
                }`}
              >
                <span
                  className="mono mt-0.5 hidden w-5 shrink-0 text-[11px] text-muted sm:block"
                  aria-hidden="true"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(task.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--signal)]"
                  aria-describedby={detailId}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                    <label
                      htmlFor={checkboxId}
                      className={`cursor-pointer break-words text-sm font-semibold leading-snug ${
                        checked ? "text-muted line-through" : "text-ink"
                      }`}
                    >
                      {task.title}
                    </label>
                    <span className="text-[11px] text-muted">
                      {task.category} · {task.minutes} min
                    </span>
                  </div>

                  <p
                    id={detailId}
                    className="mt-1 break-words text-xs leading-relaxed text-muted"
                  >
                    {task.detail}
                  </p>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-[11px] leading-relaxed text-muted">
                      {task.reason}
                    </span>
                    {task.link &&
                      (task.link.href.startsWith("/") ? (
                        <Link
                          href={task.link.href}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-signal underline-offset-4 hover:underline"
                        >
                          {task.link.label}
                          <ArrowUpRight
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </Link>
                      ) : (
                        <a
                          href={task.link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-signal underline-offset-4 hover:underline"
                        >
                          {task.link.label}
                          <ArrowUpRight
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </a>
                      ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
