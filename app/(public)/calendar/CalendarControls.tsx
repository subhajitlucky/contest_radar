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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="eyebrow">Tune your studio</p>
        <span className="chip" title={`All times shown in ${timeZone}`}>
          <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
          Times in {timeZoneLabel(timeZone)}
        </span>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p id="calendar-platforms-label" className="eyebrow">
            Platforms
          </p>
          {!allSelected && (
            <button
              type="button"
              onClick={onSelectAllPlatforms}
              className="inline-flex min-h-11 items-center px-1 text-[11px] font-medium text-muted underline underline-offset-4 transition-colors hover:text-ink sm:min-h-9"
            >
              Select all
            </button>
          )}
        </div>
        <div
          role="group"
          aria-labelledby="calendar-platforms-label"
          className="mt-2 flex flex-wrap gap-1.5"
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
                className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                  active ? "chip-active" : ""
                }`}
              >
                <span className="platform-dot" aria-hidden="true" />
                {PLATFORM_META[key].name}
                <span className="tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p id="calendar-window-label" className="eyebrow flex items-center gap-1.5">
            <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
            Date window
          </p>
          <div
            role="group"
            aria-labelledby="calendar-window-label"
            className="mt-2 flex flex-wrap items-center gap-1.5"
          >
            {CALENDAR_WINDOWS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onWindowChange(option)}
                aria-pressed={windowDays === option}
                data-window={option}
                className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                  windowDays === option ? "chip-active" : ""
                }`}
              >
                {option} days
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Rolling from now. Live rounds stay in view; ended rounds drop out.
          </p>
        </div>

        <div className="shrink-0">
          <p id="calendar-favorites-label" className="eyebrow">
            Favorites
          </p>
          <div
            role="group"
            aria-labelledby="calendar-favorites-label"
            className="mt-2"
          >
            <button
              type="button"
              onClick={() => onSavedOnlyChange(!savedOnly)}
              aria-pressed={savedOnly}
              data-saved-only
              title="Show only rounds you starred on ContestRadar in this browser"
              className={`chip min-h-11 justify-center px-3 sm:min-h-9 ${
                savedOnly ? "chip-active" : ""
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 ${savedOnly ? "fill-current" : ""}`}
                aria-hidden="true"
              />
              Saved only
              <span className="tabular-nums opacity-70">{favoriteCount}</span>
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Uses the stars saved on this device.
          </p>
        </div>
      </div>
    </section>
  );
}
