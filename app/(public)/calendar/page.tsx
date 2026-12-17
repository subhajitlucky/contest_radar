import type { Metadata } from "next";
import {
  CalendarClock,
  CalendarDays,
  Download,
  Link2,
  ListChecks,
  type LucideIcon,
} from "lucide-react";
import { getTimeZone } from "@/lib/timezoneServer";
import CalendarStudio from "./CalendarStudio";
import CalendarSyncPanel from "./CalendarSyncPanel";

export const metadata: Metadata = {
  title: "Calendar Studio - ContestRadar",
  description:
    "Build a conflict-free contest calendar: pick platforms, choose a 7, 30, or 90 day window, spot overlapping rounds, and export .ics or subscribe with a live feed. Free, no login.",
};

const HIGHLIGHTS: Array<{
  icon: LucideIcon;
  title: string;
  copy: string;
}> = [
  {
    icon: CalendarClock,
    title: "7 / 30 / 90-day horizon",
    copy: "Rolling from now. Live rounds stay in view; ended rounds drop out.",
  },
  {
    icon: ListChecks,
    title: "Clash detection",
    copy: "See which included rounds overlap, and by exactly how many minutes.",
  },
  {
    icon: Download,
    title: "Selective .ics export",
    copy: "Uncheck anything you don't want, then download one clean calendar file.",
  },
  {
    icon: Link2,
    title: "Live subscribe feed",
    copy: "Copy a feed URL for Google Calendar, Apple Calendar, or Outlook.",
  },
];

export default async function CalendarPage() {
  const timeZone = await getTimeZone();

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="landing-grid pointer-events-none absolute inset-0 opacity-70"
          aria-hidden="true"
        />
        <div className="relative px-4 pb-10 pt-10 sm:px-6 sm:pb-14 sm:pt-14 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <CalendarDays className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Calendar Studio
          </p>
          <div className="mt-5 grid gap-8 lg:grid-cols-[1.12fr_0.88fr] lg:items-end lg:gap-12">
            <div>
              <h1 className="display max-w-2xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl lg:text-6xl">
                <span className="block">Your schedule,</span>{" "}
                <span className="serif-accent block">on your terms.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
                Choose your platforms, set a horizon, and catch overlapping
                rounds before they land on your calendar. Export a clean .ics,
                subscribe from any calendar app, or send individual rounds to
                Google Calendar — free, no login.
              </p>
            </div>

            <ul
              className="hidden gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid sm:grid-cols-2"
              aria-label="Studio highlights"
            >
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Icon
                        className="h-3.5 w-3.5 shrink-0 text-signal"
                        aria-hidden="true"
                      />
                      <p className="mono text-[11px] font-medium uppercase leading-[1.4] tracking-[0.1em]">
                        {item.title}
                      </p>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">
                      {item.copy}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      <section className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <CalendarStudio timeZone={timeZone} />
        <div className="mt-6">
          <CalendarSyncPanel />
        </div>
      </section>
    </div>
  );
}
