"use client";

import type { FormEvent } from "react";
import { ListChecks, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { Contest } from "@/lib/contestTypes";
import {
  MAX_CUSTOM_ITEM_LENGTH,
  type ChecklistItem,
} from "@/lib/companion";

export interface ChecklistCardProps {
  contest: Contest | null;
  scopeKey: string;
  items: ChecklistItem[];
  progress: { done: number; total: number; percent: number };
  inputValue: string;
  error: string | null;
  announcement: string;
  onInputChange: (value: string) => void;
  onAdd: (event: FormEvent<HTMLFormElement>) => void;
  onToggle: (itemId: string) => void;
  onDeleteCustom: (itemId: string) => void;
  onReset: () => void;
}

export default function ChecklistCard({
  contest,
  scopeKey,
  items,
  progress,
  inputValue,
  error,
  announcement,
  onInputChange,
  onAdd,
  onToggle,
  onDeleteCustom,
  onReset,
}: ChecklistCardProps) {
  const progressLabel = contest
    ? `Checklist progress for ${contest.name}`
    : "Daily prep checklist progress";

  return (
    <section
      className="panel min-w-0 overflow-hidden"
      aria-labelledby="companion-checklist-heading"
    >
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5">
              <ListChecks
                className="h-3.5 w-3.5 text-signal"
                aria-hidden="true"
              />
              Contest-day checklist
            </p>
            <h2
              id="companion-checklist-heading"
              className="display mt-2 break-words text-xl font-semibold leading-tight tracking-tight"
            >
              {contest ? contest.name : "Daily prep checklist"}
            </h2>
            <p className="mt-1 break-words text-xs leading-relaxed text-muted">
              {contest
                ? `${contest.platform} · ${contest.type} · tailored for this round`
                : "No live or upcoming round in view — keep the habit warm."}
            </p>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="btn btn-ghost btn-sm min-h-10 shrink-0 px-2.5"
            aria-label="Reset checklist"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
            <span>
              <span className="font-semibold text-ink">{progress.done}</span> /{" "}
              {progress.total} done
            </span>
            <span className="mono tabular-nums">{progress.percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={progressLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            aria-valuetext={`${progress.done} of ${progress.total} items done`}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full border border-line bg-panel-2"
          >
            <div
              className="h-full rounded-full bg-signal transition-[width] duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      </div>

      <ul className="divide-y divide-line/70">
        {items.map((item) => {
          const checkboxId = `checklist-${scopeKey}-${item.id}`;
          return (
            <li
              key={item.id}
              className="flex min-w-0 items-start gap-2.5 px-4 py-3 sm:px-5"
              data-checklist-item={item.id}
            >
              <input
                id={checkboxId}
                type="checkbox"
                checked={item.done}
                onChange={() => onToggle(item.id)}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--signal)]"
              />
              <label
                htmlFor={checkboxId}
                className={`min-w-0 flex-1 cursor-pointer break-words text-sm leading-snug ${
                  item.done ? "text-muted line-through" : "text-ink"
                }`}
              >
                {item.label}
              </label>
              {item.custom && (
                <button
                  type="button"
                  onClick={() => onDeleteCustom(item.id)}
                  aria-label={`Delete custom item: ${item.label}`}
                  className="shrink-0 rounded-md p-1 text-muted transition-colors hover:bg-panel-2 hover:text-ink"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <form
        onSubmit={onAdd}
        className="border-t border-line px-4 py-4 sm:px-5"
      >
        <label htmlFor="companion-checklist-add" className="eyebrow">
          Add a custom item
        </label>
        <div className="mt-2 flex min-w-0 items-center gap-2">
          <input
            id="companion-checklist-add"
            type="text"
            value={inputValue}
            onChange={(event) => onInputChange(event.target.value)}
            maxLength={MAX_CUSTOM_ITEM_LENGTH}
            placeholder="e.g. Charge headphones"
            autoComplete="off"
            aria-describedby={error ? "checklist-add-error" : "checklist-add-hint"}
            aria-invalid={error ? true : undefined}
            className="h-10 w-full min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 text-sm text-ink transition-colors placeholder:text-muted focus:border-ink/40"
          />
          <button type="submit" className="btn btn-signal btn-sm min-h-10 shrink-0 px-3">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
        </div>
        {error ? (
          <p
            id="checklist-add-error"
            role="alert"
            className="mt-2 break-words text-xs text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        ) : (
          <p id="checklist-add-hint" className="mt-2 text-[11px] leading-relaxed text-muted">
            Up to 20 items total. Custom items and checkmarks stay on this
            device.
          </p>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>
      </form>
    </section>
  );
}
