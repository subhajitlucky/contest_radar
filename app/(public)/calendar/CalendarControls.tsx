"use client";

import { CalendarRange, Globe2, Star } from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestTypes";
import {
  CALENDAR_WINDOWS,
  PLATFORM_KEYS,
  type CalendarWindowDays,
} from "@/lib/calendarPlan";
import { timeZoneLabel } from "@/lib/timezone";

export interface CalendarControlsProps {
  platforms: PlatformKey[];
  windowDays: CalendarWindowDays;
  savedOnly: boolean;
  favoriteCount: number;
  platformCounts: Partial<Record<PlatformKey, number>>;
  timeZone: string;
  onTogglePlatform: (key: PlatformKey) => void;
  onSelectAllPlatforms: () => void;
  onWindowChange: (days: CalendarWindowDays) => void;
  onSavedOnlyChange: (next: boolean) => void;
}

export default function CalendarControls({
  platforms,
  windowDays,
  savedOnly,
  favoriteCount,
  platformCounts,
  timeZone,
  onTogglePlatform,
  onSelectAllPlatforms,
  onWindowChange,
  onSavedOnlyChange,
}: CalendarControlsProps) {
  const allSelected = platforms.length === PLATFORM_KEYS.length;

  return (
    <section className="panel p-4 sm:p-5" aria-label="Calendar controls">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          <p id="calendar-platforms-label" className="eyebrow">
            Platforms
          </p>
          {!allSelected && (
            <button
              type="button"
              onClick={onSelectAllPlatforms}
              className="inline-flex min-h-11 items-center px-1 text-xs font-semibold text-signal underline decoration-signal/40 underline-offset-4 transition-colors hover:decoration-signal sm:min-h-8"
            >
              Select all
            </button>
          )}
        </div>
        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted"
          title={`All times shown in ${timeZone}`}
        >
          <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
          Times in {timeZoneLabel(timeZone)}
        </span>
      </div>

      <div
        role="group"
        aria-labelledby="calendar-platforms-label"
        className="mt-3 flex flex-wrap gap-2"
      >
        {PLATFORM_KEYS.map((key) => {
          const active = platforms.includes(key);
          const count = platformCounts[key] ?? 0;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onTogglePlatform(key)}
              aria-pressed={active}
              data-platform={key}
              title={`${count} round${count === 1 ? "" : "s"} in this window`}
              className={`chip min-h-11 justify-center px-3.5 text-[12.5px] sm:min-h-9 ${
                active ? "chip-active" : ""
              }`}
            >
              <span className="platform-dot" aria-hidden="true" />
              {PLATFORM_META[key].name}
              <span className="mono text-[10px] tabular-nums opacity-65">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p
            id="calendar-window-label"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted"
          >
            <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
            Date window
          </p>
          <div
            role="group"
            aria-labelledby="calendar-window-label"
            className="inline-flex items-center rounded-full border border-line bg-panel-2/60 p-1"
          >
            {CALENDAR_WINDOWS.map((option) => {
              const active = windowDays === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => onWindowChange(option)}
                  aria-pressed={active}
                  data-window={option}
                  className={`inline-flex h-11 min-w-[4.4rem] items-center justify-center rounded-full px-3 text-xs font-semibold tabular-nums transition-colors sm:h-8 ${
                    active
                      ? "bg-foreground text-background shadow-sm"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {option} days
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p
            id="calendar-favorites-label"
            className="text-xs font-medium text-muted"
          >
            Favorites
          </p>
          <div role="group" aria-labelledby="calendar-favorites-label">
            <button
              type="button"
              onClick={() => onSavedOnlyChange(!savedOnly)}
              aria-pressed={savedOnly}
              data-saved-only
              title="Show only rounds you starred on ContestRadar in this browser"
              className={`chip min-h-11 justify-center px-3.5 text-[12.5px] sm:min-h-9 ${
                savedOnly ? "chip-active" : ""
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 ${savedOnly ? "fill-current" : ""}`}
                aria-hidden="true"
              />
              Saved only
              <span className="mono text-[10px] tabular-nums opacity-65">
                {favoriteCount}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
