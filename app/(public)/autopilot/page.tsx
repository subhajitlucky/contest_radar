import type { Metadata } from "next";
import { CalendarClock } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import AutopilotClient from "./AutopilotClient";

export const metadata: Metadata = {
  title: "Calendar Negotiation Autopilot - ContestRadar",
  description:
    "Negotiate contests, prep blocks, upsolve buffers, sleep guard, and team common-free days into one exportable calendar feed.",
};

export const dynamic = "force-dynamic";

export default async function AutopilotPage() {
  let signedIn = false;
  try {
    signedIn = Boolean(await getSessionUser());
  } catch {
    signedIn = false;
  }

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise flex items-center gap-2">
            <CalendarClock className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Calendar negotiation autopilot
          </p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 text-[clamp(2.6rem,8.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              <span className="block sm:inline">Your calendar,</span>{" "}
              <span className="block text-signal sm:inline">already negotiated.</span>
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 max-w-md text-[0.98rem] leading-relaxed lg:pb-2 lg:text-right">
              Contests, prep, upsolve buffers, sleep guard, recent schedule changes, and team
              common-free days folded into one clash-free export.
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">Timefold-powered</span>
            <span className="chip">Team-aware days</span>
            <span className="chip">Change-aware notices</span>
            <span className="chip">.ics export</span>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        <AutopilotClient signedIn={signedIn} />
      </section>
    </div>
  );
}
