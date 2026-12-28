import { LOW_COMPUTE_MODE } from "@/lib/schedulerMode";
import type { Metadata } from "next";
import Link from "next/link";
import { getTimeZone } from "@/lib/timezoneServer";
import CalendarStudio from "./CalendarStudio";
import CalendarSyncPanel from "./CalendarSyncPanel";

export const metadata: Metadata = {
  title: "Calendar Studio - ContestRadar",
  description:
    "Build a conflict-free contest calendar: pick platforms, choose a 7, 30, or 90 day window, spot overlapping rounds, and export .ics or subscribe with a live feed. Free, no login.",
};

export default async function CalendarPage() {
  const timeZone = await getTimeZone();

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise">Calendar Studio</p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 text-[clamp(2.6rem,9.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              <span className="block sm:inline">Your schedule,</span>{" "}
              <span className="block text-signal sm:inline">on your terms.</span>
            </h1>
            <div className="lg:pb-2 lg:text-right">
              <p className="cr-lede cr-rise cr-rise-2 max-w-sm text-[0.98rem] leading-relaxed lg:ml-auto">
                Pick platforms, catch clashes, and export a clean .ics. Free, no login.
              </p>
              <Link
                href="/timefold"
                className="cr-link-underline mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink"
              >
                Need a clash-free weekly plan? Open Timefold →
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        {LOW_COMPUTE_MODE && (
          <p role="status" className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
            Automatic two-way calendar sync is temporarily paused. Manual Sync Now, calendar feeds, and .ics exports still work.
          </p>
        )}
        <CalendarStudio timeZone={timeZone} />
        <div className="mt-10 sm:mt-12">
          <CalendarSyncPanel />
        </div>
      </section>
    </div>
  );
}
